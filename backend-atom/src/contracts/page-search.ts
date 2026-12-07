export const PAGE_SEARCH_KINDS = ['page', 'record', 'view'] as const;

export type PageSearchKind = typeof PAGE_SEARCH_KINDS[number];

export interface PageSearchInput {
  query: string;
  scope: 'workspace' | 'page';
  scopeId: string;
  currentPageId?: string;
  kind?: PageSearchKind;
}

export interface PageSearchItem {
  kind: PageSearchKind;
  id: string;
  pageId: string;
  title: string | null;
  contextTitle: string | null;
  viewKind: string | null;
  viewKey: string | null;
}

export interface PageSearchResult {
  items: PageSearchItem[];
  hasMore: boolean;
}
