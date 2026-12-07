import { ulid } from 'ulid';
import { isoTimestamp, requirePreviousWrite, sqlBatch, WriteConflict } from '@/db/client-db';
import formService, { FormError, hashesEqual } from '@/services/forms/form-service';
import type { PublishedDocumentForm } from '@/services/forms/form.types';
import { createOpaqueToken, hashOpaqueToken, isOpaqueToken, opaqueTokenHint } from '@/services/opaque-token';
import { decodePageDocument, type DocumentMark, type DocumentNode } from './page-document-codec.js';
import { decryptPagePublicationKey, encryptPagePublicationKey } from './page-publication-key.js';
import { isUlid } from './views/page-view-parsers.js';
import { readRecursiveConfig, recursiveTable } from './recursive-template.js';
import mentions from '@/repositories/mention-repository';
import { publicPageMentions } from './page-publication-mentions.js';

interface Snapshot {
  title: string | null;
  content: DocumentNode | null;
  forms: Record<string, PublishedDocumentForm | null>;
}

const safeLink = /^(?:https?:\/\/|mailto:)/i;
const safeColor = /^(?:#[0-9a-f]{3,8}|[a-z]{1,20}|(?:rgb|hsl)a?\([0-9.,%\s/+-]+\)|var\(--p-[a-z-]+\)|color-mix\(in oklab, var\(--p-[a-z-]+\) \d{1,3}%, transparent\))$/i;
const plainMarks = new Set(['bold', 'italic', 'strike', 'code', 'underline']);

function publicDocument(node: DocumentNode, mentions: Awaited<ReturnType<typeof publicPageMentions>>): DocumentNode {
  const attrs = node.attrs ?? {};
  const content = node.content?.map((child) => publicDocument(child, mentions));
  const { type } = node;
  const marks = node.marks?.flatMap((mark): DocumentMark[] => {
    if (plainMarks.has(mark.type)) return [{ type: mark.type }];
    if (mark.type === 'link' && typeof mark.attrs?.href === 'string' && safeLink.test(mark.attrs.href)) {
      return [{ type: mark.type, attrs: { href: mark.attrs.href } }];
    }
    if ((mark.type === 'highlight' || mark.type === 'textStyle')
      && typeof mark.attrs?.color === 'string' && safeColor.test(mark.attrs.color)) {
      return [{ type: mark.type, attrs: { color: mark.attrs.color } }];
    }
    return [];
  });
  if (type === 'mention') {
    const label = mentions.label(typeof attrs.id === 'string' ? attrs.id : '');
    return { type, attrs: { label }, ...(marks && { marks }) };
  }
  const projectedAttrs = { ...attrs };
  if (type === 'editableBlock' && (attrs.kind === 'tableRecursive' || attrs.kind === 'calendarRecursive')) {
    const recursive = readRecursiveConfig(attrs.recursive);
    if (attrs.kind === 'calendarRecursive') {
      return { type, attrs: { id: attrs.id, kind: 'richText' }, content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Calendário de dados da página' }] },
      ] };
    }
    const table = recursiveTable(recursive);
    const rows = table.rows.filter((row) => row.mode === 'static');
    if (!rows.length) {
      return { type, attrs: { id: attrs.id, kind: 'richText' }, content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Tabela de dados da página' }] },
      ] };
    }
    projectedAttrs.recursive = {
      ...recursive, relationColumnId: null, dateColumnId: null, fields: [],
      table: { columns: table.columns, rows: rows.map((row) => ({
        ...row, cells: row.cells.map((cell) => ({ ...cell, text: mentions.displayText(cell.text) })),
      })) },
    };
  }
  return { type, ...(node.attrs && { attrs: projectedAttrs }), ...(node.text !== undefined && { text: node.text }),
    ...(content && { content }), ...(marks && { marks }) };
}

function formIds(content: DocumentNode | null): string[] {
  const ids = new Set<string>();
  const visit = (node: DocumentNode) => {
    if (node.type === 'editableBlock' && node.attrs?.kind === 'form' && isUlid(node.attrs.formViewId)) {
      ids.add(node.attrs.formViewId);
    }
    node.content?.forEach(visit);
  };
  if (content) visit(content);
  return [...ids];
}

interface PublicationMetadata {
  id: string; page_id: string; token_hash: string; key_hint: string; encrypted_key: string | null;
  version: number; updated_at: string; revoked_at: string | null;
}
const metadataColumns = 'pp.id, pp.page_id, pp.token_hash, pp.key_hint, pp.encrypted_key, pp.version, pp.updated_at, pp.revoked_at';

async function rows<T>(text: string, ...values: unknown[]): Promise<T[]> {
  const [result] = await sqlBatch<T>([[text, ...values] as SqlBatchStatement], 'query');
  return result ?? [];
}

function ownerStatus(row: PublicationMetadata) {
  const key = !row.revoked_at && row.encrypted_key ? decryptPagePublicationKey(row.encrypted_key, row.page_id) : undefined;
  return { id: row.id, keyHint: row.key_hint, version: Number(row.version), updatedAt: isoTimestamp(row.updated_at),
    published: row.revoked_at === null, ...(key && hashesEqual(row.token_hash, hashOpaqueToken(key)) && { key }) };
}

interface PageSource { owner_id: string; title: string | null; data: string | null; content: string | null; revision: number | null }

export class PagePublicationService {
  private async assertOwner(pageId: string, userId: string) {
    if (!isUlid(pageId)) throw new FormError('not_found', 'Página não encontrada');
    const [page] = await rows<{ owner_id: string }>('SELECT owner_id FROM pages WHERE id = ? AND deleted_at IS NULL', pageId);
    if (!page) throw new FormError('not_found', 'Página não encontrada');
    if (page.owner_id !== userId) throw new FormError('forbidden', 'Somente o proprietário pode publicar a página');
  }

  public async status(pageId: string, userId: string) {
    await this.assertOwner(pageId, userId);
    const [row] = await rows<PublicationMetadata>(`SELECT ${metadataColumns} FROM page_publications pp
      JOIN pages p ON p.id = pp.page_id AND p.owner_id = ? AND p.deleted_at IS NULL WHERE pp.page_id = ?`, userId, pageId);
    return row ? ownerStatus(row) : null;
  }

  public async publish(pageId: string, userId: string, mode: unknown) {
    if (mode !== 'publish' && mode !== 'update' && mode !== 'rotate') {
      throw new FormError('validation', 'Ação de publicação inválida');
    }
    await this.assertOwner(pageId, userId);
    const [current] = await rows<{ id: string; version: number; token_hash: string; revoked_at: string | null }>(
      'SELECT id, version, token_hash, revoked_at FROM page_publications WHERE page_id = ?', pageId);
    const active = Boolean(current && !current.revoked_at);
    if ((mode === 'publish' && active) || (mode !== 'publish' && !active)) {
      throw new FormError('conflict', 'O estado da publicação mudou. Atualize a tela.');
    }
    const [page] = mode === 'rotate' ? [null] : await rows<PageSource>(`SELECT p.owner_id, p.title, p.data, b.content, b.revision
      FROM pages p LEFT JOIN page_blocks b ON b.page_id = p.id WHERE p.id = ? AND p.deleted_at IS NULL`, pageId);
    if (page === undefined) throw new FormError('not_found', 'Página não encontrada');
    let snapshot: Snapshot | undefined;
    if (page) {
      const document = page.content ? decodePageDocument(JSON.parse(page.content)) : null;
      const resolved = await publicPageMentions(page.title, document, pageId, userId, mentions.resolve.bind(mentions));
      const content = document ? publicDocument(document, resolved) : null;
      const forms: Snapshot['forms'] = {};
      for (const id of formIds(content)) {
        try {
          forms[id] = await formService.snapshotForDocument(pageId, id);
        } catch (error) {
          if (!(error instanceof FormError) || error.reason === 'server_error') throw error;
          forms[id] = null;
        }
      }
      snapshot = { title: resolved.title, content, forms };
    }
    const key = mode === 'update' ? undefined : createOpaqueToken('cubs_page_v1_');
    const credential = key && { token_hash: hashOpaqueToken(key), key_hint: opaqueTokenHint(key),
      encrypted_key: encryptPagePublicationKey(key, pageId) };

    // O snapshot só vale se a página continua do dono e igual ao que foi lido.
    const source = page
      ? ['p.owner_id = ? AND p.title IS ? AND p.data IS ? AND b.revision IS ?', userId, page.title, page.data, page.revision] as const
      : ['p.owner_id = ?', userId] as const;
    const sourceFilter = `EXISTS (SELECT 1 FROM pages p LEFT JOIN page_blocks b ON b.page_id = p.id
      WHERE p.id = ? AND p.deleted_at IS NULL AND ${source[0]})`;
    const id = current?.id ?? ulid();
    let write: SqlBatchStatement;
    if (!current) {
      if (!snapshot || !credential) throw new FormError('conflict', 'O estado da publicação mudou. Atualize a tela.');
      write = [`INSERT INTO page_publications (id, page_id, token_hash, key_hint, encrypted_key, snapshot)
        SELECT ?, ?, ?, ?, ?, ? WHERE ${sourceFilter}
        ON CONFLICT (page_id) DO NOTHING`, id, pageId, credential.token_hash, credential.key_hint, credential.encrypted_key,
      JSON.stringify(snapshot), pageId, ...source.slice(1)];
    } else {
      const fields: string[] = ['revoked_at = NULL'];
      const values: unknown[] = [];
      if (credential) { fields.push('token_hash = ?', 'key_hint = ?', 'encrypted_key = ?'); values.push(credential.token_hash, credential.key_hint, credential.encrypted_key); }
      if (snapshot) { fields.push('snapshot = ?', 'version = version + 1', 'updated_at = CURRENT_TIMESTAMP'); values.push(JSON.stringify(snapshot)); }
      write = [`UPDATE page_publications SET ${fields.join(', ')}
        WHERE id = ? AND version = ? AND token_hash = ? AND revoked_at IS ? AND ${sourceFilter}`,
      ...values, current.id, current.version, current.token_hash, current.revoked_at, pageId, ...source.slice(1)];
    }
    let results: Array<PublicationMetadata[] | boolean | number>;
    try {
      results = await sqlBatch<PublicationMetadata>([
        write,
        requirePreviousWrite,
        [`SELECT ${metadataColumns} FROM page_publications pp WHERE pp.id = ?`, id],
      ], 'request', { transaction: true }) as typeof results;
    } catch (error) {
      if (!(error instanceof WriteConflict)) throw error;
      const [latest] = await rows<{ owner_id: string }>('SELECT owner_id FROM pages WHERE id = ? AND deleted_at IS NULL', pageId);
      if (!latest || latest.owner_id !== userId) throw new FormError('forbidden', 'Somente o proprietário pode publicar a página');
      throw new FormError('conflict', page ? 'A página mudou durante a publicação. Tente novamente.' : 'O estado da publicação mudou. Atualize a tela.');
    }
    const row = (results.at(-1) as PublicationMetadata[] | undefined)?.[0];
    if (!row) throw new FormError('conflict', 'O estado da publicação mudou. Atualize a tela.');
    return ownerStatus(row);
  }

  public async revoke(pageId: string, userId: string) {
    await this.assertOwner(pageId, userId);
    await sqlBatch([[`UPDATE page_publications SET revoked_at = CURRENT_TIMESTAMP, encrypted_key = NULL
      WHERE page_id = ? AND revoked_at IS NULL AND EXISTS (
        SELECT 1 FROM pages p WHERE p.id = page_publications.page_id AND p.owner_id = ? AND p.deleted_at IS NULL)`, pageId, userId]], 'execute');
  }

  private async authorize(id: string, key: unknown) {
    if (!isUlid(id) || !isOpaqueToken(key, 'cubs_page_v1_')) throw new FormError('not_found', 'Página pública indisponível');
    const [found] = await rows<{ id: string; page_id: string; token_hash: string; version: number; snapshot: string; owner_id: string }>(
      `SELECT pp.id, pp.page_id, pp.token_hash, pp.version, pp.snapshot, p.owner_id FROM page_publications pp
       JOIN pages p ON p.id = pp.page_id AND p.deleted_at IS NULL WHERE pp.id = ? AND pp.revoked_at IS NULL`, id);
    if (!found || !hashesEqual(found.token_hash, hashOpaqueToken(key))) throw new FormError('not_found', 'Página pública indisponível');
    const row = { ...found, version: Number(found.version), page: { owner_id: found.owner_id } };
    return { row, snapshot: JSON.parse(found.snapshot) as Snapshot };
  }

  public async read(id: string, key: unknown) {
    const { row, snapshot } = await this.authorize(id, key);
    const forms = await Promise.all(Object.entries(snapshot.forms).map(async ([viewId, form]) => {
      if (!form) return [viewId, null] as const;
      try {
        const definition = await formService.documentDefinition(row.page_id, viewId, form);
        return [viewId, { ...definition, fields: definition.fields.map(({ relation, ...field }) => ({
          ...field, ...(relation && { relation: { version: relation.version, cardinality: relation.cardinality } }),
        })) }] as const;
      } catch (error) {
        if (!(error instanceof FormError) || error.reason === 'server_error') throw error;
        return [viewId, null] as const;
      }
    }));
    return { title: snapshot.title, content: snapshot.content, version: row.version, forms: Object.fromEntries(forms) };
  }

  private async form(id: string, key: unknown, viewId: string) {
    const { row, snapshot } = await this.authorize(id, key);
    const form = isUlid(viewId) ? snapshot.forms[viewId] : undefined;
    if (!form) throw new FormError('not_found', 'Formulário indisponível nesta publicação');
    return { row, form };
  }

  public async submit(id: string, key: unknown, viewId: string, version: unknown, requestId: unknown, payload: unknown) {
    const { row, form } = await this.form(id, key, viewId);
    if (version !== row.version) throw new FormError('conflict', 'A publicação mudou. Recarregue a página.');
    return formService.submitFromDocument(row.page_id, viewId, row.page.owner_id, form, {
      id, version: row.version, tokenHash: row.token_hash, ownerId: row.page.owner_id,
    }, requestId, payload);
  }

  public async relationOptions(id: string, key: unknown, viewId: string, fieldKey: string,
    options: { search?: string; cursor?: string; limit?: number }) {
    const { row, form } = await this.form(id, key, viewId);
    return formService.documentRelationOptions(row.page_id, viewId, row.page.owner_id, form, fieldKey, options);
  }
}

export default new PagePublicationService();
