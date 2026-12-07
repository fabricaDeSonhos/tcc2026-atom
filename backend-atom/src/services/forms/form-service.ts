import { createHash, timingSafeEqual } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ulid } from 'ulid';

import type { Schema } from '@/db/schemas/index';
import relations, { PageRelationError, PageRelationRepository } from '@/repositories/page-relation-repository';
import columnLockStore, { ColumnLockStore } from '@/repositories/column-lock-repository';
import formStore, { FormStore } from '@/repositories/form-repository';
import flowStore, { FlowStore } from '@/repositories/flow-repository';
import type { DocumentSubmissionGuard, FormPublicationRecord } from '@/repositories/types/form-repository.types';
import { FlowExecutionError } from '@/services/flows/flow-execution-error';
import flowExecutionService, { FlowExecutionService } from '@/services/flows/flow-execution-service';
import type { FlowExecutionAuthorization } from '@/services/flows/types/flow-execution.types';
import {
  assertFormFlowColumn,
  isJsonRecord,
  isUlid,
  parsePageViewFormConfig,
} from '@/services/pages/views/page-view-parsers';
import { PageViewContextService } from '@/services/pages/views/page-view-context-service';
import { sanitizePublicKeyMetadata } from '@/services/public-key';
import {
  createOpaqueToken,
  hashOpaqueToken,
  isOpaqueToken,
  opaqueTokenHint,
} from '@/services/opaque-token';
import { VALUE_CODECS } from '@/services/value-codec';
import { TITLE_COLUMN_ID, ViewFiltersValidationError } from '@/services/view-filters-v2';
import { projectFormVisibilityRules, visibleFormFieldIds } from '@/services/forms/form-visibility';
import type {
  FormPublicationSecrets,
  FormPublicationStatus,
  FormSubmissionOutcome,
  PublicFormDefinition,
  PublicFormField,
  PublicFormReviewPage,
  PublishedDocumentForm,
} from '@/services/forms/form.types';

export type FormFailureReason = 'not_found' | 'validation' | 'forbidden' | 'conflict' | 'server_error';

export class FormError extends Error {
  public constructor(public readonly reason: FormFailureReason, message: string) {
    super(message);
  }
}

function relationFailure(error: unknown): never {
  if (error instanceof PageRelationError) {
    throw new FormError(error.status === 403 ? 'forbidden' : error.status === 409 ? 'conflict' : 'validation', error.message);
  }
  throw error;
}

interface ResolvedField {
  definition: PublicFormField;
  column: Schema.PageColumn | null;
  title: boolean;
  optionIdsByKey: Map<string, string>;
  optionKeysById: Map<string, string>;
}

function formFieldId(field: ResolvedField): string {
  return field.column?.id ?? TITLE_COLUMN_ID;
}

function isEmptyAnswer(value: unknown): boolean {
  return value == null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.length);
}

interface ResolvedForm {
  definition: PublicFormDefinition;
  publication: FormPublicationRecord;
  page: Schema.Page;
  columns: Schema.PageColumn[];
  flowColumn: Schema.PageColumn;
  fields: ResolvedField[];
  fillFields: ResolvedField[];
}

function active(publication: FormPublicationRecord): boolean {
  return publication.revoked_at == null
    && (publication.expires_at == null || Date.parse(publication.expires_at) > Date.now());
}

export function hashesEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, 'hex');
  const b = Buffer.from(right, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

function payloadHash(fields: Array<{ key: string; value: unknown }>): string {
  const canonical = [...fields]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map(({ key, value }) => [key, value]);
  return createHash('sha256').update(JSON.stringify(canonical), 'utf8').digest('hex');
}

function decodeCursor(value: string | undefined): { createdAt: string; id: string } | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as unknown;
    if (!isJsonRecord(parsed) || typeof parsed.createdAt !== 'string' || !isUlid(parsed.id)) return null;
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    return null;
  }
}

function encodeCursor(createdAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt, id }), 'utf8').toString('base64url');
}

export class FormService {
  public constructor(
    private readonly forms: FormStore = formStore,
    private readonly views = new PageViewContextService(),
    private readonly flows: FlowStore = flowStore,
    private readonly executor: FlowExecutionService = flowExecutionService,
    private readonly locks: ColumnLockStore = columnLockStore,
    private readonly now: () => Date = () => new Date(),
    private readonly relationStore: PageRelationRepository = relations,
  ) {}

  public async publicationStatus(pageId: string, viewId: string): Promise<FormPublicationStatus | null> {
    if (!isUlid(pageId) || !isUlid(viewId)) throw new FormError('validation', 'Formulário inválido');
    await this.resolveView(pageId, viewId);
    const publication = await this.forms.publicationByPageView(pageId, viewId);
    return publication ? this.status(publication) : null;
  }

  public async publish(
    pageId: string,
    viewId: string,
    userId: string,
    rawExpiresAt: unknown,
  ): Promise<FormPublicationSecrets> {
    if (!isUlid(pageId) || !isUlid(viewId) || !isUlid(userId)) {
      throw new FormError('validation', 'Publicação inválida');
    }
    await this.resolveView(pageId, viewId);
    const expiresAt = rawExpiresAt == null ? null : String(rawExpiresAt);
    if (expiresAt !== null && (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now())) {
      throw new FormError('validation', 'Expiração inválida');
    }
    const fillKey = createOpaqueToken('cubs_form_fill_v1_');
    const reviewKey = createOpaqueToken('cubs_form_review_v1_');
    const publication = await this.forms.publish({
      pageId,
      viewId,
      userId,
      submitTokenHash: hashOpaqueToken(fillKey),
      submitTokenHint: opaqueTokenHint(fillKey),
      reviewTokenHash: hashOpaqueToken(reviewKey),
      reviewTokenHint: opaqueTokenHint(reviewKey),
      expiresAt,
    });
    if (!publication) throw new FormError('server_error', 'Não foi possível publicar o formulário');
    return { ...this.status(publication), fillKey, reviewKey };
  }

  public async revoke(pageId: string, viewId: string): Promise<void> {
    if (!isUlid(pageId) || !isUlid(viewId)) throw new FormError('validation', 'Formulário inválido');
    if (!await this.forms.revoke(pageId, viewId)) {
      throw new FormError('not_found', 'Publicação não encontrada');
    }
  }

  public async publicDefinition(publicationId: string, capability: unknown): Promise<PublicFormDefinition> {
    const publication = await this.authorize(publicationId, capability, 'fill');
    const resolved = await this.resolve(publication);
    const locks = await this.locks.list(publication.page_id);
    if (locks === null) throw new FormError('not_found', 'Base do formulário não encontrada');
    return { ...resolved.definition, fields: resolved.fillFields.map((field) => ({
      ...field.definition, readOnly: Boolean(locks[field.title ? 'title' : field.column!.id]),
    })) };
  }

  public async snapshotForDocument(pageId: string, viewId: string): Promise<PublishedDocumentForm> {
    const resolved = await this.resolveForm(pageId, viewId);
    return {
      definition: resolved.definition,
      flowColumnId: resolved.flowColumn.id,
      fields: resolved.fillFields.map((field) => ({ key: field.definition.key, columnId: field.column?.id ?? null })),
    };
  }

  public async assertDocumentFormCurrent(pageId: string, viewId: string, published: PublishedDocumentForm): Promise<void> {
    const current = await this.snapshotForDocument(pageId, viewId);
    const currentFields = new Map(current.definition.fields.map((field, index) =>
      [current.fields[index]?.columnId, field]));
    const compatible = published.flowColumnId === current.flowColumnId
      && published.definition.fields.every((field, index) => {
        const live = currentFields.get(published.fields[index]?.columnId);
        return live?.key === field.key && live.type === field.type && live.mask === field.mask
          && isDeepStrictEqual(live.relation, field.relation)
          && (field.options ?? []).every((option) => live.options?.some((candidate) => candidate.key === option.key));
      });
    if (!compatible) throw new FormError('conflict', 'Atualize a publicação para disponibilizar este formulário.');
  }

  public async documentDefinition(pageId: string, viewId: string, published: PublishedDocumentForm) {
    await this.assertDocumentFormCurrent(pageId, viewId, published);
    const locks = await this.locks.list(pageId as NonEmptyString);
    if (locks === null) throw new FormError('not_found', 'Base do formulário não encontrada');
    return { ...published.definition, submitDisabled: Boolean(locks[published.flowColumnId]), fields: published.definition.fields.map((field, index) => ({
      ...field, readOnly: Boolean(locks[published.fields[index]?.columnId ?? 'title']),
    })) };
  }

  public async submitFromDocument(
    pageId: string, viewId: string, ownerId: string, published: PublishedDocumentForm,
    guard: DocumentSubmissionGuard, requestId: unknown, payload: unknown,
  ): Promise<FormSubmissionOutcome> {
    await this.assertDocumentFormCurrent(pageId, viewId, published);
    const publication = await this.ensureDraft(pageId, viewId, ownerId);
    return this.submit(publication, requestId, payload, null, true, null, { ...guard, published, ownerId });
  }

  public async relationOptions(
    publicationId: string,
    capability: unknown,
    fieldKey: string,
    input: { search?: string; cursor?: string; limit?: number },
  ) {
    const publication = await this.authorize(publicationId, capability, 'fill');
    const resolved = await this.resolve(publication);
    return this.loadRelationOptions(resolved, publication.created_by_user_id, fieldKey, input);
  }

  public async documentRelationOptions(
    pageId: string, viewId: string, ownerId: string, published: PublishedDocumentForm,
    fieldKey: string, input: { search?: string; cursor?: string; limit?: number },
  ) {
    await this.assertDocumentFormCurrent(pageId, viewId, published);
    if (!published.definition.fields.some((field) => field.key === fieldKey && field.type === 'relation')) {
      throw new FormError('not_found', 'Campo de Relação não encontrado');
    }
    return this.loadRelationOptions(await this.resolveForm(pageId, viewId), ownerId, fieldKey, input);
  }

  private async loadRelationOptions(
    resolved: Pick<ResolvedForm, 'fillFields' | 'page'>, ownerId: string, fieldKey: string,
    input: { search?: string; cursor?: string; limit?: number },
  ) {
    const field = resolved.fillFields.find((candidate) => candidate.definition.key === fieldKey);
    if (field?.column?.type !== 'relation' || !field.column.data.relation) {
      throw new FormError('not_found', 'Campo de Relação não encontrado');
    }
    const locks = await this.locks.list(resolved.page.id);
    if (locks === null) throw new FormError('not_found', 'Base do formulário não encontrada');
    if (locks[field.column.id]) throw new FormError('forbidden', 'Coluna de Relação bloqueada');
    return this.relationStore.listOptions(
      field.column.data.relation.targetDatabaseId, ownerId,
      input.search, input.cursor, input.limit,
    ).catch(relationFailure);
  }

  public async submitPublic(
    publicationId: string,
    capability: unknown,
    clientRequestId: unknown,
    payload: unknown,
  ): Promise<FormSubmissionOutcome> {
    const publication = await this.authorize(publicationId, capability, 'fill');
    return this.submit(publication, clientRequestId, payload, null, true, hashOpaqueToken(String(capability)));
  }

  public async submitAuthenticated(
    pageId: string,
    viewId: string,
    userId: string,
    clientRequestId: unknown,
    payload: unknown,
  ): Promise<FormSubmissionOutcome> {
    await this.resolveView(pageId, viewId);
    const publication = await this.ensureDraft(pageId, viewId, userId);
    return this.submit(publication, clientRequestId, payload, userId, false, null);
  }

  private async ensureDraft(pageId: string, viewId: string, userId: string): Promise<FormPublicationRecord> {
    let publication = await this.forms.publicationByPageView(pageId, viewId);
    if (!publication) {
      const fillKey = createOpaqueToken('cubs_form_fill_v1_');
      const reviewKey = createOpaqueToken('cubs_form_review_v1_');
      publication = await this.forms.createDraft({
        pageId,
        viewId,
        userId,
        submitTokenHash: hashOpaqueToken(fillKey),
        submitTokenHint: opaqueTokenHint(fillKey),
        reviewTokenHash: hashOpaqueToken(reviewKey),
        reviewTokenHint: opaqueTokenHint(reviewKey),
      });
    }
    if (!publication) throw new FormError('server_error', 'Não foi possível preparar o formulário');
    return publication;
  }

  public async review(
    publicationId: string,
    capability: unknown,
    cursorValue: string | undefined,
    rawLimit: unknown,
  ): Promise<PublicFormReviewPage> {
    const publication = await this.authorize(publicationId, capability, 'review');
    const resolved = await this.resolve(publication);
    const cursor = decodeCursor(cursorValue);
    if (cursorValue && !cursor) throw new FormError('validation', 'Cursor inválido');
    const requestedLimit = Number(rawLimit ?? 50);
    const limit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 50;
    const records = await this.forms.reviewPage(publication.id, limit + 1, cursor);
    const page = records.slice(0, limit);
    const rawValues = await this.forms.responseValues(page.map((record) => record.response_page_id));
    const valuesByPage = new Map<string, Map<string, string>>();
    for (const value of rawValues) {
      const map = valuesByPage.get(value.page_id) ?? new Map<string, string>();
      map.set(value.page_column_id, value.data);
      valuesByPage.set(value.page_id, map);
    }
    return {
      version: 1,
      publicationId: publication.id,
      form: {
        title: resolved.definition.title,
        name: resolved.definition.name,
        // Review mostra também campos ocultos do preenchimento, pois o Flow
        // pode materializá-los (ex.: status calculado após o envio).
        fields: resolved.fields.map((field) => field.definition),
      },
      submissions: page.map((record) => {
        const rowValues = valuesByPage.get(record.response_page_id) ?? new Map();
        const summary = record.flow_data
          ? VALUE_CODECS.flow.decode(record.flow_data) as Schema.FlowExecutionSummary
          : null;
        return {
          submissionId: record.id,
          submittedAt: record.created_at,
          answers: resolved.fields.map((field) => {
            if (field.title) return { key: field.definition.key, value: record.page_title ?? null };
            const raw = field.column ? rowValues.get(field.column.id) : undefined;
            let value = raw === undefined || !field.column
              ? null
              : VALUE_CODECS[field.column.type].decode(raw);
            if (field.column?.type === 'select' && typeof value === 'string') {
              value = field.optionKeysById.get(value) ?? null;
            }
            if (field.column?.type === 'multi-select' && Array.isArray(value)) {
              const selected = new Set(value);
              value = [...field.optionIdsByKey].flatMap(([key, id]) => selected.has(id) ? [key] : []);
            }
            return { key: field.definition.key, value };
          }),
          flow: { status: 'succeeded' as const, callback: summary?.callback ?? null },
        };
      }),
      nextCursor: records.length > limit && page.at(-1)
        ? encodeCursor(page.at(-1)!.created_at, page.at(-1)!.id)
        : null,
    };
  }

  private async submit(
    publication: FormPublicationRecord,
    rawClientRequestId: unknown,
    rawPayload: unknown,
    actorUserId: string | null,
    publicRequest: boolean,
    expectedSubmitTokenHash: string | null,
    document?: DocumentSubmissionGuard & { published: PublishedDocumentForm; ownerId: string },
  ): Promise<FormSubmissionOutcome> {
    const clientRequestId = typeof rawClientRequestId === 'string' ? rawClientRequestId.trim() : '';
    if (!clientRequestId || clientRequestId.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(clientRequestId)) {
      throw new FormError('validation', 'Chave de idempotência inválida');
    }
    if (!isJsonRecord(rawPayload) || !Array.isArray(rawPayload.fields)) {
      throw new FormError('validation', 'Payload do formulário inválido');
    }
    const fields = rawPayload.fields.flatMap((field) =>
      isJsonRecord(field) && typeof field.key === 'string' && 'value' in field
        ? [{ key: field.key, value: field.value }]
        : []);
    if (fields.length !== rawPayload.fields.length || fields.length > 500) {
      throw new FormError('validation', 'Campos do formulário inválidos');
    }
    const keys = new Set(fields.map((field) => field.key));
    if (keys.size !== fields.length) throw new FormError('validation', 'Campo duplicado no formulário');
    const hash = payloadHash(fields);
    const existing = await this.forms.submissionByRequest(publication.id, clientRequestId);
    if (existing) {
      if (existing.payload_hash !== hash) throw new FormError('conflict', 'Chave de idempotência já utilizada');
      const summary = existing.flow_data
        ? VALUE_CODECS.flow.decode(existing.flow_data) as Schema.FlowExecutionSummary
        : null;
      return {
        result: {
          submissionId: existing.id,
          submittedAt: existing.created_at,
          callback: summary?.callback ?? null,
        },
        realtime: null,
      };
    }

    const resolved = await this.resolve(publication);
    const definition = document?.published.definition ?? resolved.definition;
    const definitionsByKey = new Map(definition.fields.map((field) => [field.key, field]));
    const ownerId = (document?.ownerId ?? publication.created_by_user_id) as NonEmptyString;
    const fieldsByKey = new Map(resolved.fillFields.map((field) => [field.definition.key, field]));
    const inputLocks = await this.locks.list(publication.page_id);
    if (inputLocks === null) throw new FormError('not_found', 'Base do formulário não encontrada');
    const answersByKey = new Map(fields.map(({ key, value }) => [key, value]));
    const canAnswer = (field: ResolvedField) => {
      const lock = inputLocks[field.title ? 'title' : field.column!.id];
      return !lock || Boolean(actorUserId && lock.userIds.includes(actorUserId));
    };
    const visibleKeys = visibleFormFieldIds([...definitionsByKey.keys()], definition.visibilityRules, (key) => {
      const field = fieldsByKey.get(key);
      const input = definitionsByKey.get(key);
      if (!field || !input || !canAnswer(field)) return undefined;
      if (!answersByKey.has(key) && input.type === 'checkbox' && !input.required) return false;
      return answersByKey.get(key);
    });
    for (const field of resolved.fillFields) {
      const definition = definitionsByKey.get(field.definition.key);
      if (!definition?.required || !visibleKeys.has(definition.key) || !canAnswer(field)) continue;
      if (isEmptyAnswer(answersByKey.get(definition.key))) {
        throw new FormError('validation', `Preencha o campo ${definition.label}`);
      }
    }
    let title: string | null = null;
    const responseValues: Array<{ columnId: NonEmptyString; data: string }> = [];
    const sourceValues: Schema.PageColumnValue[] = [];
    const now = this.now().toISOString();
    const rowId = ulid() as NonEmptyString;
    for (const answer of fields) {
      const field = fieldsByKey.get(answer.key);
      const definition = definitionsByKey.get(answer.key);
      if (!field || !definition) throw new FormError('validation', `Campo desconhecido: ${answer.key}`);
      if (!canAnswer(field)) {
        throw new FormError('forbidden', `A coluna ${field.definition.label} está bloqueada`);
      }
      if (!visibleKeys.has(answer.key)) {
        throw new FormError('validation', `O campo ${definition.label} está oculto para estas respostas`);
      }
      const presentation = definition.presentation;
      if (presentation?.control === 'textarea' && (typeof answer.value !== 'string' || answer.value.length > presentation.maxLength)) {
        throw new FormError('validation', `Use até ${presentation.maxLength} caracteres no campo ${definition.label}`);
      }
      if (field.title) {
        if (typeof answer.value !== 'string') throw new FormError('validation', 'Título inválido');
        title = answer.value;
        continue;
      }
      const column = field.column!;
      let rawValue = answer.value;
      if (column.type === 'relation') {
        let ids: string[];
        try { ids = VALUE_CODECS.relation.validate(rawValue, column) as string[]; }
        catch (error) { throw new FormError('validation', error instanceof Error ? error.message : 'Relação inválida'); }
        rawValue = await this.relationStore.prepareRelationTargets(
          column, rowId, ids, actorUserId ?? ownerId,
        ).catch(relationFailure);
      }
      if (column.type === 'select' || column.type === 'multi-select') {
        const allowed = new Set(definition.options?.map(({ key }) => key));
        const optionId = (key: unknown) => {
          const id = typeof key === 'string' && allowed.has(key) && field.optionIdsByKey.get(key);
          if (!id) throw new FormError('validation', `Opção inválida para ${field.definition.label}`);
          return id;
        };
        if (column.type === 'multi-select') {
          if (!Array.isArray(rawValue) || rawValue.length > allowed.size) {
            throw new FormError('validation', `Seleção inválida para ${field.definition.label}`);
          }
          rawValue = rawValue.map(optionId);
        } else rawValue = optionId(rawValue);
      }
      const rating = presentation;
      if (rating?.control === 'rating' && (typeof rawValue !== 'number'
        || !Number.isSafeInteger(rawValue) || rawValue < rating.min || rawValue > rating.max)) {
        throw new FormError('validation', `Avaliação fora do intervalo: ${definition.label}`);
      }
      let data: string;
      try {
        const codec = VALUE_CODECS[column.type];
        data = codec.encode(codec.validate(rawValue, column));
      } catch (error) {
        throw new FormError('validation', error instanceof Error ? error.message : 'Valor inválido');
      }
      responseValues.push({ columnId: column.id, data });
      sourceValues.push({
        id: ulid() as NonEmptyString,
        page_id: rowId,
        page_column_id: column.id,
        data,
        created_at: now,
        updated_at: now,
      });
    }

    const catalog = await this.flows.macroCatalog(publication.page_id);
    if (!catalog) throw new FormError('not_found', 'Base do formulário não encontrada');
    const source = {
      ...catalog,
      row: {
        id: rowId,
        title,
        data: {},
        owner_id: ownerId,
        deleted_at: null,
        created_at: now,
        updated_at: now,
      } satisfies Schema.Page,
      flowColumn: resolved.flowColumn,
      values: sourceValues,
    };
    const authorizationUserId = (actorUserId ?? ownerId) as NonEmptyString;
    const authorization: FlowExecutionAuthorization = {
      assertFlowWritable: async (candidate) => {
        if (!candidate.flowColumn.parent_id || !await this.locks.canMutate(
          candidate.flowColumn.parent_id,
          candidate.flowColumn.id,
          authorizationUserId,
        )) throw new FlowExecutionError('forbidden', 'Coluna Flow bloqueada');
      },
      assertColumnWritable: async (column) => {
        if (!column.parent_id || !await this.locks.canMutate(column.parent_id, column.id, authorizationUserId)) {
          throw new FlowExecutionError('forbidden', `A coluna ${column.name ?? 'de destino'} está bloqueada`);
        }
      },
    };
    let plan;
    try {
      plan = await this.executor.plan(source, authorization, {
        allowRespondentControlledEmailRecipients: !publicRequest,
        newResponsePage: true,
      });
    } catch (error) {
      if (error instanceof FlowExecutionError) throw new FormError(error.reason, error.message);
      throw error;
    }
    const submissionId = ulid() as NonEmptyString;
    const committed = await this.forms.commitSubmission({
      publication,
      expectedSubmitTokenHash,
      ...(document && { documentGuard: document }),
      submissionId,
      rowId,
      title,
      responseValues,
      clientRequestId,
      payloadHash: hash,
      flow: {
        executionId: plan.executionId,
        actorUserId: actorUserId as NonEmptyString | null,
        source,
        flowColumnData: plan.flowColumnData,
        summary: plan.summary,
        values: plan.values,
        emails: plan.emails,
        alerts: plan.alerts,
      },
    }).catch(relationFailure);
    if (!committed) {
      const raced = await this.forms.submissionByRequest(publication.id, clientRequestId);
      if (raced?.payload_hash === hash) {
        const summary = raced.flow_data
          ? VALUE_CODECS.flow.decode(raced.flow_data) as Schema.FlowExecutionSummary
          : null;
        return {
          result: {
            submissionId: raced.id,
            submittedAt: raced.created_at,
            callback: summary?.callback ?? null,
          },
          realtime: null,
        };
      }
      if (raced) throw new FormError('conflict', 'Chave de idempotência já utilizada');
      throw new FormError('conflict', 'Publicação revogada ou formulário alterado');
    }
    const relationColumnIds = responseValues.flatMap((value) =>
      resolved.columns.some((column) => column.id === value.columnId && column.type === 'relation') ? [value.columnId] : []);
    return {
      result: { submissionId, submittedAt: now, callback: plan.summary.callback },
      realtime: {
        pageId: publication.page_id,
        rowId,
        originUserId: actorUserId ?? `public-form:${publication.id}`,
        ...(relationColumnIds.length > 0 && { relationColumnIds }),
      },
    };
  }

  private async authorize(
    publicationId: string,
    rawCapability: unknown,
    kind: 'fill' | 'review',
  ): Promise<FormPublicationRecord> {
    if (!isUlid(publicationId)) throw new FormError('not_found', 'Formulário não encontrado');
    const prefix = kind === 'fill' ? 'cubs_form_fill_v1_' : 'cubs_form_review_v1_';
    if (!isOpaqueToken(rawCapability, prefix)) throw new FormError('forbidden', 'Chave inválida');
    const publication = await this.forms.publicationById(publicationId);
    const expected = kind === 'fill' ? publication?.submit_token_hash : publication?.review_token_hash;
    const actual = hashOpaqueToken(rawCapability);
    if (!publication || !active(publication) || !expected || !hashesEqual(actual, expected)) {
      throw new FormError('not_found', 'Formulário não encontrado');
    }
    return publication;
  }

  private async resolveView(pageId: string, viewId: string) {
    const context = await this.views.load(pageId);
    const view = context?.snapshot.active(viewId);
    if (!context || !view || view.view !== 'form') throw new FormError('not_found', 'Formulário não encontrado');
    let config;
    try {
      config = parsePageViewFormConfig(view.form);
      assertFormFlowColumn(config, context.columns);
    } catch (error) {
      if (error instanceof ViewFiltersValidationError) throw new FormError('conflict', error.message);
      throw error;
    }
    return { context, view, config };
  }

  private async resolve(publication: FormPublicationRecord): Promise<ResolvedForm> {
    const resolved = await this.resolveForm(publication.page_id, publication.view_id);
    return { ...resolved, publication, definition: { ...resolved.definition, publicationId: publication.id } };
  }

  private async resolveForm(pageId: string, viewId: string) {
    const { context, view, config } = await this.resolveView(pageId, viewId);
    const titleConfig = isJsonRecord(view.title) ? view.title : null;
    const titleKey = sanitizePublicKeyMetadata(titleConfig?.publicKey);
    if (!titleConfig || typeof titleConfig.column_name !== 'string' || !titleKey) {
      throw new FormError('conflict', 'Chaves públicas do formulário precisam ser reconciliadas');
    }
    const requiredFieldIds = new Set(config.requiredFieldIds ?? []);
    const titlePresentation = config.fieldPresentation?.[TITLE_COLUMN_ID];
    const fields: ResolvedField[] = [{
      definition: {
        key: titleKey.key,
        label: titleConfig.column_name,
        type: 'text',
        ...(requiredFieldIds.has(TITLE_COLUMN_ID) && { required: true }),
        ...(titlePresentation?.control === 'textarea' && { presentation: titlePresentation }),
        ...(typeof titleConfig.mask === 'string' && { mask: titleConfig.mask as Schema.TextMask }),
      },
      column: null,
      title: true,
      optionIdsByKey: new Map(),
      optionKeysById: new Map(),
    }];
    for (const column of context.columns) {
      if (column.type === 'flow' || column.type === 'formula' || column.type === 'extract_as') continue;
      const key = sanitizePublicKeyMetadata(column.data?.publicKey);
      if (!key) throw new FormError('conflict', 'Chaves públicas do formulário precisam ser reconciliadas');
      const hasOptions = column.type === 'select' || column.type === 'multi-select';
      const options = hasOptions ? (column.data?.options ?? []).map((option) => {
        const optionKey = sanitizePublicKeyMetadata(option.publicKey);
        if (!optionKey) throw new FormError('conflict', 'Chaves públicas das opções precisam ser reconciliadas');
        return { id: option.id, key: optionKey.key, label: option.value, color: option.color };
      }) : [];
      const presentation = config.fieldPresentation?.[column.id];
      fields.push({
        definition: {
          key: key.key,
          label: column.name ?? '',
          type: column.type,
          ...(requiredFieldIds.has(column.id) && { required: true }),
          ...((column.type === 'numeric' && presentation?.control === 'rating'
            || column.type === 'text' && presentation?.control === 'textarea'
            || column.type === 'select' && presentation?.control === 'radio'
            || column.type === 'multi-select' && presentation?.control === 'checkboxes') && { presentation }),
          ...(column.type === 'relation' && column.data.relation && { relation: {
            version: column.data.relation.version,
            targetDatabaseId: column.data.relation.targetDatabaseId,
            ...(column.data.relation.cardinality && { cardinality: column.data.relation.cardinality }),
          } }),
          ...(column.type === 'text' && column.data?.mask && { mask: column.data.mask }),
          ...(column.type === 'numeric' && column.data?.format && { format: column.data.format }),
          ...(column.type === 'numeric' && column.data?.currency && { currency: column.data.currency }),
          ...(hasOptions && {
            options: options.map(({ key: optionKey, label, color }) => ({
              key: optionKey,
              label,
              ...(color && { color }),
            })),
          }),
        },
        column,
        title: false,
        optionIdsByKey: new Map(options.map((option) => [option.key, option.id])),
        optionKeysById: new Map(options.map((option) => [option.id, option.key])),
      });
    }
    const order = Array.isArray(view.orderedHeaderCols)
      ? view.orderedHeaderCols.filter((id): id is string => typeof id === 'string')
      : [];
    const indexById = new Map(order.map((id, index) => [id, index]));
    fields.sort((a, b) => {
      return (indexById.get(formFieldId(a)) ?? Number.MAX_SAFE_INTEGER)
        - (indexById.get(formFieldId(b)) ?? Number.MAX_SAFE_INTEGER);
    });
    const flowColumn = context.columns.find((column) => column.id === config.flowColumnId)!;
    const hiddenFieldIds = new Set(config.hiddenFieldIds ?? []);
    const fillFields = fields.filter((field) => !hiddenFieldIds.has(formFieldId(field)));
    const visibilityRules = projectFormVisibilityRules(config.visibilityRules, fillFields.map((field) => ({
      id: formFieldId(field),
      key: field.definition.key,
      type: field.definition.type,
      options: field.optionKeysById,
    })));
    return {
      page: context.page,
      columns: context.columns,
      flowColumn,
      fields,
      fillFields,
      definition: {
        version: 1 as const,
        title: context.page.title,
        name: typeof view.name === 'string' ? view.name : 'Formulário',
        submitButton: config.submitButton,
        fields: fillFields.map((field) => field.definition),
        ...(visibilityRules.length > 0 && { visibilityRules }),
      },
    };
  }

  private status(publication: FormPublicationRecord): FormPublicationStatus {
    return {
      publicationId: publication.id,
      published: active(publication),
      revokedAt: publication.revoked_at,
      expiresAt: publication.expires_at,
      fillKeyHint: publication.submit_token_hint,
      reviewKeyHint: publication.review_token_hint,
    };
  }
}

export default new FormService();
