import type { Schema } from '@/db/schemas/index';
import type { FormFieldPresentation } from '@/services/pages/views/types/page-view.types';
import type { FormVisibilityRule } from '@/services/forms/form-visibility';

export type PublicFormFieldType = Exclude<Schema.ColumnType, 'flow' | 'extract_as' | 'formula'>;

export interface PublicFormField {
  readOnly?: boolean;
  required?: boolean;
  key: string;
  label: string;
  type: PublicFormFieldType;
  relation?: Pick<Schema.RelationConfig, 'version' | 'targetDatabaseId' | 'cardinality'>;
  mask?: Schema.TextMask;
  format?: Schema.NumberFormat;
  currency?: Schema.CurrencyCode;
  options?: Array<{ key: string; label: string; color?: Schema.ColorOptions }>;
  presentation?: FormFieldPresentation;
}

export interface PublicFormDefinition {
  version: 1;
  publicationId: string;
  title: string | null;
  name: string;
  submitButton: { label: string; icon: string | null };
  fields: PublicFormField[];
  visibilityRules?: FormVisibilityRule[];
}

export type DocumentFormDefinition = Omit<PublicFormDefinition, 'publicationId'> & { submitDisabled?: boolean };

export interface PublishedDocumentForm {
  definition: DocumentFormDefinition;
  flowColumnId: string;
  fields: Array<{ key: string; columnId: string | null }>;
}

export interface FormPublicationStatus {
  publicationId: string;
  published: boolean;
  revokedAt: string | null;
  expiresAt: string | null;
  fillKeyHint: string;
  reviewKeyHint: string;
}

export interface FormPublicationSecrets extends FormPublicationStatus {
  fillKey: string;
  reviewKey: string;
}

export interface FormSubmissionPayload {
  fields: Array<{ key: string; value: unknown }>;
}

export interface FormSubmissionResult {
  submissionId: string;
  submittedAt: string;
  callback: string | null;
}

/** Metadados internos para publicar o efeito depois do commit HTTP. */
export interface FormSubmissionOutcome {
  result: FormSubmissionResult;
  realtime: {
    pageId: string;
    rowId: string;
    originUserId: string;
    relationColumnIds?: string[];
  } | null;
}

export interface PublicFormReviewPage {
  version: 1;
  publicationId: string;
  form: Pick<PublicFormDefinition, 'title' | 'name' | 'fields'>;
  submissions: Array<{
    submissionId: string;
    submittedAt: string;
    answers: Array<{ key: string; value: unknown }>;
    flow: { status: 'succeeded'; callback: string | null };
  }>;
  nextCursor: string | null;
}
