import type { Schema } from "@/db/schemas/index";
import type {
  PageColumnJsonUpdate,
  PageJsonPathUpdate,
} from "@/repositories/types/page-json.types";
import type { JsonRecord } from "@/services/types/json.types";
import type { PageViewSnapshot } from "@/services/pages/views/page-view-snapshot";
import type { FormVisibilityRule } from '@/services/forms/form-visibility';

export type PageViewKind =
  | "table"
  | "grid"
  | "board"
  | "calendar"
  | "timeline"
  | "graph"
  | "form"
  | "heatmap"
  | "dashboard";

export interface PageViewHeatmapConfig {
  version: 2;
  dateColumnId: string;
  checkboxColumnIds: string[];
  period: { mode: 'months'; monthCount: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 }
    | { mode: 'year' };
}

export type FormFieldPresentation =
  | { control: 'radio' | 'checkboxes' }
  | { control: 'textarea'; maxLength: number }
  | { control: 'rating'; min: number; max: number; icon: string };

export interface PageViewFormConfig {
  version: 1;
  flowColumnId: string;
  /** Campos ocultos somente do preenchimento; continuam na base e no review. */
  hiddenFieldIds?: string[];
  requiredFieldIds?: string[];
  fieldPresentation?: Record<string, FormFieldPresentation>;
  visibilityRules?: FormVisibilityRule[];
  submitButton: {
    label: string;
    icon: string | null;
  };
}

export interface PageViewBoardConfig {
  selectColumnId?: string;
  optionOrder?: string[];
  collapsedOptionIds?: string[];
  propertyIds?: string[];
  showPropertyLabels?: boolean;
}

export interface PageViewTitleInput {
  key: "title";
  column_name: string;
  mask?: Schema.TextMask;
}

export interface PageViewCreateInput {
  kind: PageViewKind;
  name: string;
  title: PageViewTitleInput;
  form?: PageViewFormConfig;
  heatmap?: PageViewHeatmapConfig;
}

export interface PageViewContext {
  page: Schema.Page;
  columns: Schema.PageColumn[];
  snapshot: PageViewSnapshot;
}

export interface PageViewDraft {
  viewId: string;
  view: JsonRecord;
}

export interface PageViewPatchPlan {
  patches: PageJsonPathUpdate[];
}

export interface FilterKeyCatalog {
  views: Array<{ id: string; urlKey: Schema.PublicKeyMetadata }>;
  columns: Array<{
    id: string;
    publicKey: Schema.PublicKeyMetadata;
    options: Array<{ id: string; publicKey: Schema.PublicKeyMetadata }>;
  }>;
}

export interface FilterKeyReconcilePlan {
  pagePatches: PageJsonPathUpdate[];
  columnUpdates: PageColumnJsonUpdate[];
  reconciledColumns: Schema.PageColumn[];
  catalog: FilterKeyCatalog;
}
