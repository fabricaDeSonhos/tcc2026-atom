import type { Input } from "@/db/schemas/inputs";

export type PageChildCreationData = Input.CreateChildPage;

export interface ParentPageRow {
  parent_id: NonEmptyString;
}

export interface PageDatasetDatabaseRow {
  page_id: NonEmptyString;
  page_title: string | null;
  page_columns: string;
}

export interface PageDatasetRow {
  page_id: NonEmptyString;
  page_title: string | null;
  page_columns: Record<string, unknown>;
}

export interface PageBreadcrumbRow {
  id: NonEmptyString;
  parent_id: NonEmptyString;
  depth: number;
}
