import type {CalendarCreateSelection} from 'cubs-components'
import type {CalendarPinInput, RowData, DataViewType, DataViewKind, HeaderCol} from 'cubs-database'
import {reorderByIds} from '@/shared/cubs-database/utils'
import {databaseService} from './DatabaseService'
import {accessService, can} from './AccessService'
import {columnLockService, lockedColumnKeysFor} from './ColumnLockService'
import {pageWriteService} from './PageWriteService'
import {pageTemplateDefaults, readPageTemplate} from './PageTemplateService'
import {FALLBACK_VIEW_ID, createFallbackViewSettings, parseViewSettings, parseHeaderCols, parseRows, type ApiPageColumn} from '@/lib/databaseParser'

export interface CalendarPageRequest {
  parentPageId?: string
  workspaceId?: string
  destinationLabel: string
  dateColumnId?: string
  viewId?: string
  viewType?: DataViewKind
  /** Nested Graph nodes have a parent that the outer page has not joined. */
  subscribeToParent?: boolean
  selection?: CalendarCreateSelection
  initialValues?: Record<string, unknown>
  templatePageId?: string
  rowId?: string
  /** Only Agenda creates a personal pin; database creation remains local to its base. */
  pinOnCreate?: boolean
  onCreated?: (row: RowData) => void
  onDateColumn?: (columnId: string) => void
  onViewOrderSaved?: (viewId: string, view: DataViewType) => void
  calendarActions?: {
    pinned: boolean
    colorColumnId?: string | null
    onPin: (input: CalendarPinInput) => void | boolean | Promise<boolean>
    onUnpin: (pageId: string) => void | boolean | Promise<boolean>
    onRequestPin?: (input: CalendarPinInput) => void
  }
}

export function scheduledDateColumn(columns: ApiPageColumn[]): ApiPageColumn | undefined {
  return columns.find(column => column.data?.publicKey?.key === 'agendado_para' || column.data?.publicKey?.aliases?.includes('agendado_para')
    || (!column.data?.publicKey && column.name?.trim().toLocaleLowerCase() === 'agendado para'))
}

export function parseModalPropertyColumns(columns: ApiPageColumn[], relationTargets?: HeaderCol['relationTargets']): HeaderCol[] {
  return parseHeaderCols(columns, 'Título').map(column => column.type === 'relation' && column.relation ? {
    ...column,
    loadRelationOptions: (input: {search?: string; cursor?: string; limit?: number}) => databaseService.listRelationOptions(column.relation!.targetDatabaseId, input),
    relationTargets,
  } : column)
}

export async function loadCalendarPage(request: CalendarPageRequest, userId: string) {
  const parentId = request.parentPageId ?? (request.workspaceId ? (await databaseService.getEntryPage(request.workspaceId)).id : undefined)
  if (!parentId) throw new Error('Selecione um espaço de trabalho para criar uma página.')
  const [columns, permission, lockConfig, page, parentPage, titleLock, rowPermission, projection, template] = await Promise.all([
    databaseService.getColumns(parentId), accessService.current('page', parentId), columnLockService.get(parentId),
    request.rowId ? databaseService.getPage(request.rowId) : Promise.resolve(null),
    databaseService.getPage(parentId),
    request.rowId ? columnLockService.titleStatus(request.rowId) : null,
    request.rowId ? accessService.current('page', request.rowId) : null,
    request.rowId ? databaseService.queryView(parentId, FALLBACK_VIEW_ID, {view: 'table', metadataOnly: true, includeRowIds: [request.rowId]}) : null,
    request.templatePageId && !request.rowId ? readPageTemplate(parentId, request.templatePageId) : null,
  ])
  const row = projection ? parseRows(projection.includedRows ?? []).find(row => row.id === request.rowId) : undefined
  if (request.rowId && !row) throw new Error('A página não está disponível nesta base.')
  let effectiveColumns = columns
  let dateColumn: ApiPageColumn | undefined
  if (request.pinOnCreate) {
    const schedule = parentPage.data?.schedule
    const trackedId = schedule && typeof schedule === 'object' && !Array.isArray(schedule)
      ? (schedule as Record<string, unknown>).dateColumnId : undefined
    if (trackedId != null) {
      dateColumn = columns.find(column => column.id === trackedId)
      if (dateColumn?.type !== 'date') throw new Error('A propriedade vinculada à Agenda foi removida ou deixou de ser uma data. O vínculo não foi substituído.')
    } else {
      dateColumn = scheduledDateColumn(columns)
      if (dateColumn && dateColumn.type !== 'date') throw new Error('A chave Agendado para pertence a uma propriedade de outro tipo.')
      if (dateColumn) {
        dateColumn = await pageWriteService.ensureScheduleDateColumn(parentId)
        effectiveColumns = [...columns.filter(column => column.id !== dateColumn!.id), dateColumn]
      }
    }
  } else {
    dateColumn = request.dateColumnId ? columns.find(column => column.type === 'date' && column.id === request.dateColumnId) : columns.find(column => column.type === 'date')
  }
  const headers = parseModalPropertyColumns(effectiveColumns, projection?.relationTargets ?? template?.relationTargets)
  const lockedKeys = lockedColumnKeysFor(lockConfig.locks, userId)
  const templateDefaults = template ? pageTemplateDefaults(template.row, headers, lockedKeys) : undefined
  const savedViews = parseViewSettings(parentPage.data, 'Título')
  const views = Object.keys(savedViews).length ? savedViews : createFallbackViewSettings(headers, 'Tabela')
  const entries = Object.entries(views)
  const selected = request.viewId && request.viewId !== FALLBACK_VIEW_ID
    ? entries.find(([id]) => id === request.viewId)
    : entries.find(([, view]) => view.view === (request.viewType ?? 'calendar') && view.dateColumnId === dateColumn?.id)
      ?? entries.find(([, view]) => view.view === (request.viewType ?? 'calendar')) ?? entries[0]
  const [viewId, view] = selected ?? []
  return {parentId, columns: reorderByIds(headers, view?.orderedHeaderCols ?? []), viewId, view, dateColumnId: dateColumn?.id, row, page, lockedKeys,
    ...(templateDefaults && {templateDefaults}),
    canCreate: can(permission, 'write', 'create'), canConfigure: can(permission, 'write', 'update'),
    canEdit: Boolean(rowPermission && can(rowPermission, 'write', 'update') && can(permission, 'write', 'edit_subpages')),
    titleLocked: Boolean(titleLock?.locked && !titleLock.canEdit) || (!request.rowId && lockedKeys.has('title'))}
}
