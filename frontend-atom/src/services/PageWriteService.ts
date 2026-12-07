import type {
  CellChange,
  ColumnConfigPatch,
  ColumnDataType,
  ColumnOption,
  DataViewKind,
  DataViewType,
  FormViewConfig,
  HeatmapConfig,
  ViewFiltersV2,
} from 'cubs-database'

import { TITLE_COLUMN_ID, type ApiPage, type ApiPageColumn } from '@/lib/databaseParser'
import { apiService } from '@/services/ApiService'
import { AppError } from '@/lib/errors'
import { PageTemplateUnavailableError } from './PageTemplateService'
import type { GridTrashAllRequest, GridTrashAllResult, PageViewRowMoveInput, PageViewRowMoveResult } from '@/shared/cubs-database/pageViewQueryContract'

export interface DeleteRowsResult {
  deletedRowIds: string[]
  failures: Array<{ rowId: string; error: unknown }>
}

/**
 * Escrita da base — o caminho HTTP, e o ÚNICO caminho.
 *
 * O socket não grava nada: a base é rqlite/Raft, então toda mudança entra pela
 * API (que fala com o líder) e só DEPOIS do commit é propagada para a sala.
 * Isso evita escrita duplicada, fora de ordem, ou indo parar num nó que não é
 * líder. Ler `docs/cubs-database-realtime-arquitetura.md` §4.
 *
 * Cada escrita individual RETORNA a promise do `ApiService` — que rejeita com
 * `AppError` num erro. Quem chama (o `usePageDatabase`) é que trata: a célula
 * via `useMutation` (rollback fino + marca), as demais via `.catch` (feedback
 * + reload). Lotes retornam sucessos e falhas por linha, para o caller aplicar
 * somente exclusões confirmadas e exibir um aviso agregado.
 */
export class PageWriteService {
  private readonly pendingCellWrites = new Map<string, Promise<unknown>>()
  private readonly pendingOptionWrites = new Map<string, Promise<void>>()

  /** Only Agenda establishes a default event property; database views keep dateColumnId. */
  ensureScheduleDateColumn(parentId: string): Promise<ApiPageColumn> {
    return apiService.post(`/pages/parent/${parentId}/calendar-date-column`, {})
  }
  moveRow(pageId: string, viewId: string, input: PageViewRowMoveInput): Promise<PageViewRowMoveResult> {
    return apiService.post(`/pages/${pageId}/views/${viewId}/rows/${input.rowId}/move`, input)
  }
  updateTitle(pageId: string, title: string | null): Promise<ApiPage> {
    return apiService.put<ApiPage>(`/pages/${pageId}`, { title })
  }

  /** Adiciona uma view por caminho JSON, preservando as demais views. */
  createView(
    pageId: string,
    view: DataViewKind,
    name: string,
    title?: DataViewType['title'],
    form?: FormViewConfig,
    heatmap?: HeatmapConfig,
  ): Promise<{ viewId: string; view: DataViewType }> {
    return apiService.post(`/pages/${pageId}/views`, {
      name,
      ...(view !== 'table' && { type: view }),
      ...(title && {
        title: { key: 'title', column_name: title.column_name, ...(title.mask && { mask: title.mask }) },
      }),
      ...(form && { form }),
      ...(heatmap && { heatmap }),
    })
  }

  duplicateView(pageId: string, viewId: string): Promise<{ viewId: string; view: DataViewType }> {
    return apiService.post(`/pages/${pageId}/views/${viewId}/duplicate`, {})
  }

  deleteView(pageId: string, viewId: string): Promise<void> {
    return apiService.delete(`/pages/${pageId}/views/${viewId}`)
  }

  /** Persiste a ordem completa em uma única escrita atômica no snapshot. */
  reorderViews(pageId: string, viewIds: string[]): Promise<{ viewIds: string[] }> {
    return apiService.put(`/pages/${pageId}/views/order`, { viewIds })
  }

  /** Cria uma página-filha, com propriedades iniciais quando fornecidas. */
  createRow(parentId: string, input?: {title?: string | null; values?: Record<string, unknown>; templatePageId?: string}): Promise<ApiPage> {
    return apiService.post<ApiPage>(`/pages/${parentId}/page`, input ?? {}).catch(error => {
      if (input?.templatePageId && error instanceof AppError && error.status === 404) {
        throw new PageTemplateUnavailableError()
      }
      throw error
    })
  }

  /** Cria apenas a definição da coluna; células EAV continuam ausentes. */
  createColumn(
    parentId: string,
    name: string,
    type: ColumnDataType = 'text',
    config?: ColumnConfigPatch,
  ): Promise<ApiPageColumn> {
    return apiService.post<ApiPageColumn>(`/pages/parent/${parentId}/columns?type=${type}`, {
      name,
      ...config,
    })
  }

  /** Soft delete da página/linha; o backend publica `row-deleted` pós-commit. */
  deleteRow(rowId: string): Promise<unknown> {
    return apiService.delete(`/pages/${rowId}`)
  }

  /** Mantém autorização e realtime de cada DELETE; limita requisições em voo. */
  async deleteRows(rowIds: readonly string[]): Promise<DeleteRowsResult> {
    const ids = [...new Set(rowIds)]
    const outcomes = new Map<string, { error: unknown } | null>()
    let cursor = 0
    await Promise.all(Array.from({ length: Math.min(4, ids.length) }, async () => {
      while (cursor < ids.length) {
        const rowId = ids[cursor++]
        try {
          await this.deleteRow(rowId)
          outcomes.set(rowId, null)
        } catch (error) {
          outcomes.set(rowId, { error })
        }
      }
    }))
    return {
      deletedRowIds: ids.filter((id) => outcomes.get(id) === null),
      failures: ids.flatMap((rowId) => {
        const failure = outcomes.get(rowId)
        return failure ? [{ rowId, error: failure.error }] : []
      }),
    }
  }

  async deleteAllGridRows(pageId: string, viewId: string, input: GridTrashAllRequest): Promise<DeleteRowsResult> {
    const { deletedRowIds } = await apiService.post<GridTrashAllResult>(`/pages/${pageId}/views/${viewId}/rows/trash`, input)
    return { deletedRowIds, failures: [] }
  }

  /** Soft delete da coluna; valores permanecem preservados sob o tombstone. */
  deleteColumn(parentId: string, columnId: string): Promise<unknown> {
    return apiService.delete(`/pages/parent/${parentId}/columns/${columnId}`)
  }

  /**
   * Uma célula. `rowId` é a página-FILHA (a linha) e `columnId` a coluna: é
   * exatamente o par que o backend usa como chave (UNIQUE em
   * `page_columns_values`).
   *
   * Duas ramificações, e as duas vêm do modelo do backend:
   *
   *  - a coluna sintética de TÍTULO não é uma coluna de verdade: mapeia para
   *    `pages.title` da linha, então vai pelo PUT da página;
   *  - a célula VAZIA ainda não tem linha em `page_columns_values`, e o PUT do
   *    valor exige que ela exista (404 quando não). Só `undefined` representa
   *    ausência: `null` pode vir de um registro legado que existe fisicamente;
   *  - limpar remove o registro com DELETE. O codec não aceita
   *    `PUT { value: null }`, e uma célula já ausente não precisa de request.
   */
  saveCell({ rowId, columnId, value, previousValue }: CellChange): Promise<unknown> {
    if (columnId === TITLE_COLUMN_ID) {
      return apiService.put(`/pages/${rowId}`, { title: value ?? null })
    }

    const url = `/pages/${rowId}/column/${columnId}/value`
    const write = (confirmedValue: unknown): Promise<unknown> => {
      if (value == null) return confirmedValue !== undefined ? apiService.delete(url) : Promise.resolve(null)
      return confirmedValue !== undefined ? apiService.put(url, { value }) : apiService.post(url, { value })
    }
    const previous = this.pendingCellWrites.get(url)
    const options = this.pendingOptionWrites.get(columnId)
    if (!previous && !options && !Array.isArray(value) && !Array.isArray(previousValue)) return write(previousValue)

    // Cliques seguidos podem editar uma célula antes de o primeiro POST acabar.
    // Escolha o próximo método HTTP a partir do último valor confirmado.
    const confirmed = previous ?? Promise.resolve(previousValue)
    const result = previous || options
      ? confirmed.then(async (lastValue) => { await options; return write(lastValue) })
      : write(previousValue)
    const settled = result.then(() => value ?? undefined, () => confirmed)
    this.pendingCellWrites.set(url, settled)
    void settled.then(() => {
      if (this.pendingCellWrites.get(url) === settled) this.pendingCellWrites.delete(url)
    })

    return result
  }

  /** Options de uma coluna select — o array COMPLETO, na ordem exibida. */
  saveColumnOptions(
    parentId: string,
    columnId: string,
    options: ColumnOption[],
  ): Promise<ApiPageColumn> {
    const write = () => apiService.put<ApiPageColumn>(`/pages/parent/${parentId}/columns/${columnId}`, {
      // A API fala `value` onde a lib fala `label` (ver `databaseParser`), e a
      // tradução de volta mora aqui — do mesmo jeito que a de ida mora lá.
      options: options.map((option) => ({
        id: option.id,
        value: option.label,
        ...(option.color && { color: option.color }),
      })),
    })
    const previous = this.pendingOptionWrites.get(columnId)
    const result = previous ? previous.then(write) : write()
    const settled = result.then(() => {}, () => {})
    this.pendingOptionWrites.set(columnId, settled)
    void settled.then(() => {
      if (this.pendingOptionWrites.get(columnId) === settled) this.pendingOptionWrites.delete(columnId)
    })
    return result
  }

  renameColumn(parentId: string, columnId: string, name: string): Promise<ApiPageColumn> {
    return apiService.put(`/pages/parent/${parentId}/columns/${columnId}`, { name })
  }

  /**
   * Troca o TIPO da coluna por atualização parcial. Manda só `type`; config e
   * valores existentes ficam intactos.
   */
  changeColumnType(parentId: string, columnId: string, type: string, config?: ColumnConfigPatch): Promise<ApiPageColumn> {
    return apiService.put(`/pages/parent/${parentId}/columns/${columnId}`, { type, ...config })
  }

  /**
   * Config da coluna (formato/moeda/máscara). O `patch` vem da lib com `null`
   * para LIMPAR uma chave; o backend mescla (não apaga o que não veio).
   */
  saveColumnConfig(
    parentId: string,
    columnId: string,
    patch: ColumnConfigPatch,
  ): Promise<ApiPageColumn> {
    return apiService.put(`/pages/parent/${parentId}/columns/${columnId}`, patch)
  }

  /**
   * Personalização atômica de uma view já materializada. Filtros e urlKey são
   * deliberadamente excluídos: filtros têm endpoint próprio e a key pública é
   * carimbada/reconciliada pelo servidor ao renomear.
   */
  patchView(
    pageId: string,
    viewId: string,
    patch: Partial<DataViewType>,
  ): Promise<{ viewId: string; view: DataViewType }> {
    const body: Record<string, unknown> = {}
    if (patch.view !== undefined) body.view = patch.view
    if (patch.name !== undefined) body.name = patch.name
    if (patch.createPageButtonLabel !== undefined) body.createPageButtonLabel = patch.createPageButtonLabel
    if (patch.defaultPageTemplateId !== undefined) body.defaultPageTemplateId = patch.defaultPageTemplateId
    if (patch.orderedHeaderCols !== undefined) {
      body.orderedHeaderCols = patch.orderedHeaderCols
    }
    if (patch.orderedRows !== undefined) body.orderedRows = patch.orderedRows
    if (patch.columnWidths !== undefined) body.columnWidths = patch.columnWidths
    if (patch.tileSize !== undefined) body.tileSize = patch.tileSize
    if (patch.gridPropertyIds !== undefined) body.gridPropertyIds = patch.gridPropertyIds
    if (patch.gridShowPropertyLabels !== undefined) body.gridShowPropertyLabels = patch.gridShowPropertyLabels
    if (patch.dateColumnId !== undefined) body.dateColumnId = patch.dateColumnId
    if (patch.colorColumnId !== undefined) body.colorColumnId = patch.colorColumnId
    if (patch.calendarPropertyIds !== undefined) body.calendarPropertyIds = patch.calendarPropertyIds
    if (patch.calendarShowPropertyLabels !== undefined) body.calendarShowPropertyLabels = patch.calendarShowPropertyLabels
    if (patch.form !== undefined) body.form = patch.form
    if (patch.heatmap !== undefined) body.heatmap = patch.heatmap
    if (patch.dashboard !== undefined) body.dashboard = patch.dashboard
    if (patch.board !== undefined) body.board = patch.board
    if (patch.title !== undefined) {
      body.title = {
        key: patch.title.key,
        column_name: patch.title.column_name,
        ...(patch.title.mask && { mask: patch.title.mask }),
      }
    }
    return apiService.patch(`/pages/${pageId}/views/${viewId}`, body)
  }

  /** Documento canônico; `updatedAt` nunca é aceito do cliente. */
  saveViewFilters(
    pageId: string,
    viewId: string,
    filters: ViewFiltersV2,
  ): Promise<{ viewId: string; filters: ViewFiltersV2 }> {
    return apiService.put(`/pages/${pageId}/views/${viewId}/filters`, {
      version: 2,
      clauses: filters.clauses,
      groupBy: filters.groupBy,
      passthrough: filters.passthrough,
    })
  }
}

export const pageWriteService = new PageWriteService()
