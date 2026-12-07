import { i18n } from '@/lib/i18n'
import type { PageBreadcrumb } from '@/lib/pageWorkspace'
import {
  parseDatabase,
  parseHeaderCols,
  parseViewSettings,
  type ApiDatasetRow,
  type ApiPage,
  type ApiPageColumn,
  type ParsedDatabase,
} from '@/lib/databaseParser'
import { apiService } from '@/services/ApiService'
import type { PageViewQueryProjection, PageViewQueryRequest } from '@/shared/cubs-database/pageViewQueryContract'

/**
 * Leitura de uma base do Cub's.
 *
 * O modelo é RECURSIVO: `page_edges` liga parent → child entre páginas, e não
 * existe um tipo especial de página "raiz". Qualquer página pode ser parent de
 * outras, então qualquer página é uma base em potencial — suas filhas são as
 * linhas, e `/pages/:id/page` responde para qualquer id. A workspace só resolve
 * o PONTO DE ENTRADA (a página por onde se começa a navegar); dali para baixo é
 * página → página, e o que muda é só o id.
 *
 * Por isso a unidade aqui é `loadPage(pageId)`. Descer para uma filha é a
 * MESMA chamada com outro id.
 *
 * O contrato de dados e a tradução para o modelo da lib `cubs-database` ficam
 * em `@/lib/databaseParser`; aqui só mora o I/O.
 *
 * Nada aqui assume uma workspace única: o shell sabe qual workspace está em
 * foco, mas este service só recebe o `pageId` canônico por parâmetro. O
 * `WorkspaceContext` nunca substitui a página consultada.
 */
export class DatabaseService {
  listRelationDatabases(workspaceId: string, input: { search?: string; cursor?: string; limit?: number } = {}): Promise<{ items: Array<{ id: string; title: string | null }>; nextCursor: string | null }> {
    const query = new URLSearchParams()
    if (input.search) query.set('search', input.search)
    if (input.cursor) query.set('cursor', input.cursor)
    if (input.limit) query.set('limit', String(input.limit))
    const suffix = query.size ? `?${query.toString()}` : ''
    return apiService.get(`/workspaces/${workspaceId}/relation-databases${suffix}`)
  }

  listRelationOptions(databaseId: string, input: { search?: string; cursor?: string; limit?: number } = {}): Promise<{ items: Array<{ id: string; title: string | null }>; nextCursor: string | null }> {
    const query = new URLSearchParams()
    if (input.search) query.set('search', input.search)
    if (input.cursor) query.set('cursor', input.cursor)
    if (input.limit) query.set('limit', String(input.limit))
    const suffix = query.size ? `?${query.toString()}` : ''
    return apiService.get(`/pages/${databaseId}/relation-options${suffix}`)
  }

  /** A página em si — `data` guarda as views salvas. */
  getPage(pageId: string): Promise<ApiPage> {
    return apiService.get<ApiPage>(`/pages/${pageId}`)
  }

  /**
   * Página de entrada da workspace vinculada ao membro autenticado.
   * Único ponto do fluxo que fala de workspace — o resto fala de página.
   */
  getEntryPage(workspaceId: string): Promise<ApiPage> {
    return apiService.get<ApiPage>(`/workspaces/${workspaceId}/page_root`)
  }

  /** Cadeia de ancestrais usada para recuperar o contexto de um deep-link. */
  getWorkspaceContext(pageId: string): Promise<{ workspaceId: string | null }> {
    return apiService.get(`/pages/${pageId}/workspace-context`)
  }

  getBreadcrumb(pageId: string): Promise<PageBreadcrumb[]> {
    return apiService.get<PageBreadcrumb[]>(`/pages/${pageId}/breadcrumb`)
  }

  /**
   * Definição das colunas da página parent. É a fonte da verdade dos headers:
   * o dataset parte dos VALORES, então uma coluna ainda sem nenhum valor
   * preenchido não apareceria por lá.
   */
  getColumns(parentId: string): Promise<ApiPageColumn[]> {
    return apiService.get<ApiPageColumn[]>(`/pages/parent/${parentId}/columns`)
  }

  /** Filhas da página (as linhas da base) com seus valores por coluna. */
  getChildren(parentId: string): Promise<ApiDatasetRow[]> {
    return apiService.get<ApiDatasetRow[]>(`/pages/${parentId}/page`)
  }

  /**
   * Abre QUALQUER página como base, pronta para `<CubsDatabase />`.
   *
   * Metadados não incluem linhas. A visualização ativa consulta sua projeção
   * separadamente, evitando carregar filhas ao abrir documentos/formulários.
   */
  async loadPage(pageId: string): Promise<ParsedDatabase> {
    const { page, columns } = await apiService.get<{ page: ApiPage; columns: ApiPageColumn[] }>(`/pages/${pageId}/view-metadata`)

    return parseDatabase({
      page,
      columns,
      dataset: [],
      titleLabel: i18n('pages.app.cubs-database.coluna-titulo'),
      fallbackViewName: i18n('pages.app.cubs-database.view-padrao'),
    })
  }

  queryView(pageId: string, viewId: string, input: PageViewQueryRequest, signal?: AbortSignal): Promise<PageViewQueryProjection> {
    return apiService.post(`/pages/${pageId}/views/${viewId}/query`, input, { signal })
  }

  /**
   * Upgrade idempotente de snapshots legados. A resposta já contém os dois
   * catálogos alteráveis, permitindo adotá-la sem uma segunda carga completa.
   */
  async reconcileFilterKeys(pageId: string): Promise<
    Pick<ParsedDatabase, 'settings' | 'headerCols'>
  > {
    const response = await apiService.post<{
      data: Record<string, unknown>
      columns: ApiPageColumn[]
    }>(`/pages/${pageId}/filter-keys/reconcile`)
    const titleLabel = i18n('pages.app.cubs-database.coluna-titulo')
    return {
      settings: parseViewSettings(response.data, titleLabel),
      headerCols: parseHeaderCols(response.columns, titleLabel),
    }
  }

}

export const databaseService = new DatabaseService()
