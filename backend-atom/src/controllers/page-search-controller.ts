import { PAGE_SEARCH_KINDS, type PageSearchInput, type PageSearchResult } from '@/contracts/page-search';
import searchStore, { PageSearchStore } from '@/repositories/page-search-repository';
import { isUlid } from '@/utils/ulid';

export function parsePageSearch(input: Record<string, unknown>): PageSearchInput | null {
  const { q = '', scope, scopeId, currentPageId, kind } = input;
  if (typeof q !== 'string' || q.length > 120 || q.includes('\0') || (scope !== 'workspace' && scope !== 'page')
    || !isUlid(scopeId) || (currentPageId !== undefined && !isUlid(currentPageId))) return null;
  const query = q.trim();
  if (query.length === 1) return null;
  const resultKind = PAGE_SEARCH_KINDS.find(candidate => candidate === kind);
  if (kind !== undefined && !resultKind) return null;
  return { query, scope, scopeId, ...(currentPageId && { currentPageId }), ...(resultKind && { kind: resultKind }) };
}

export class PageSearchController {
  constructor(private readonly store: PageSearchStore = searchStore) {}

  async search(actor: string, query: Record<string, unknown>): Promise<
    { ok: true; data: PageSearchResult } | { ok: false; status: 400 | 500; message: string }
  > {
    const input = parsePageSearch(query);
    if (!input) return { ok: false, status: 400, message: 'Parâmetros de busca inválidos' };
    try {
      return { ok: true, data: await this.store.search(actor, input) };
    } catch (error) {
      console.error('[PAGE_SEARCH]', error instanceof Error ? error.name : 'UnknownError');
      return { ok: false, status: 500, message: 'Não foi possível buscar páginas' };
    }
  }
}

export default new PageSearchController();
