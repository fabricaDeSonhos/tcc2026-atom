import {useCallback, useEffect, useId, useMemo, useRef, useState} from 'react'
import {Icon} from '@iconify/react'
import {useQuery, useQueryClient} from '@tanstack/react-query'
import {useNavigate} from '@tanstack/react-router'
import { Button, Popover } from 'cubs-components'
import { SelectInput } from 'cubs-components/forms'
import {calendarSelectionValue, COLUMN_TYPE_SECTIONS, DatabaseMentionProvider, FlowEditorDialog, type RowData, type CellChange, type CellEditorLabels, type ColumnConfigPatch, type ColumnDataType, type ColumnHeaderMenuLabels, type FlowDefinition, type HeaderCol, type PagePropertyConfiguration} from 'cubs-database'
import {AddPagePropertyBlock} from './AddPagePropertyBlock'
import {ColumnRelationRollupDialog, type ColumnRelationRollupTarget} from './ColumnRelationRollupDialog'
import {FormulaDrawer, type FormulaTarget} from './FormulaDrawer'
import {Modal} from './Modal'
import {PagePropertiesForm, PagePropertiesSkeleton} from './PagePropertiesForm'
import {type ModalControls} from '@/hooks/useModal'
import {useAuth} from '@/contexts/AuthContext'
import {useLanguage} from '@/contexts/LanguageContext'
import {MentionScopeProvider} from '@/contexts/MentionContext'
import {useOptionalMention} from '@/hooks/useMention'
import {usePageRealtime} from '@/hooks/usePageRealtime'
import {useSocket} from '@/hooks/useSocket'
import {pageWriteService} from '@/services/PageWriteService'
import {flowService} from '@/services/FlowService'
import {scheduleService} from '@/services/ScheduleService'
import {FALLBACK_VIEW_ID, TITLE_COLUMN_ID, type ApiPage, type ApiPageColumn} from '@/lib/databaseParser'
import {i18n} from '@/lib/i18n'
import {reorderByIds} from '@/shared/cubs-database/utils'
import {loadCalendarPage, parseModalPropertyColumns, type CalendarPageRequest} from '@/services/CalendarPageService'
import {renewTemplateTitle} from '@/services/PageTemplateService'
import {createPageNavigationState} from '@/lib/pageNavigation'
import {mentionIds, mentionToken} from '@/shared/mentions'

export function CalendarPageModalContent({request, controls}: {request: CalendarPageRequest; controls: ModalControls}) {
  const {user} = useAuth()
  const {socket} = useSocket()
  const draftId = useId()
  const query = useQuery({queryKey: ['calendar-page-modal', user?.id, request.parentPageId, request.workspaceId, request.rowId, request.dateColumnId, request.viewId, request.viewType,
    ...(request.templatePageId ? [request.templatePageId, draftId] : [])],
    queryFn: () => loadCalendarPage(request, user!.id), enabled: Boolean(user), staleTime: 0})
  const refetch = query.refetch
  const parentId = query.data?.parentId
  usePageRealtime(request.subscribeToParent ? parentId : undefined, {onResync: () => {void refetch()}, onAccessDenied: controls.closeModal})
  useEffect(() => {
    if (!socket || !parentId) return
    const refresh = (event: {pageId: string}) => {if (event.pageId === parentId) void refetch()}
    socket.on('cell-updated', refresh); socket.on('column-updated', refresh); socket.on('projection-invalidated', refresh)
    socket.on('column-created', refresh); socket.on('column-deleted', refresh); socket.on('page-updated', refresh); socket.on('row-deleted', refresh); socket.on('view-updated', refresh)
    return () => {
      socket.off('cell-updated', refresh); socket.off('column-updated', refresh); socket.off('projection-invalidated', refresh)
      socket.off('column-created', refresh); socket.off('column-deleted', refresh); socket.off('page-updated', refresh); socket.off('row-deleted', refresh); socket.off('view-updated', refresh)
    }
  }, [socket, parentId, refetch])
  if (query.isPending) return <PagePropertiesSkeleton destinationLabel={request.destinationLabel} editing={Boolean(request.rowId)} calendarActions={Boolean(request.calendarActions)} />
  if (!query.data) return <div role="alert">{query.error?.message}<Button onClick={() => void query.refetch()}>Tentar novamente</Button></div>
  return <MentionScopeProvider scope={{pageId: request.rowId ?? query.data.parentId}}>
    <CalendarPageEditor request={request} controls={controls} data={query.data} refresh={() => { void query.refetch() }} />
  </MentionScopeProvider>
}

type PageModalData = Awaited<ReturnType<typeof loadCalendarPage>>

function propertyMenuLabels(): ColumnHeaderMenuLabels & CellEditorLabels {
  const label = (key: string) => i18n(`pages.app.cubs-database.${key}`)
  return {
    columnActions: label('acoes-coluna'), renameColumn: label('renomear-coluna'),
    columnTypes: Object.fromEntries(Object.values(COLUMN_TYPE_SECTIONS).flat().map(type => [type, label(`tipos.${type}`)])),
    columnTypeSections: Object.fromEntries(Object.keys(COLUMN_TYPE_SECTIONS).map(section => [section, label(`secoes-tipos.${section}`)])),
    changeType: label('coluna.tipo'), optionsMenu: label('coluna.opcoes'),
    formatMenu: label('coluna.formato'), maskMenu: label('coluna.mascara'),
    formatPercentage: label('coluna.percentual'), formatCurrency: label('coluna.moeda'),
    currencyBRL: label('coluna.brl'), none: label('coluna.nenhum'),
    addOption: label('coluna.adicionar-opcao'), selectOption: label('coluna.selecionar-opcao'),
    deleteOption: label('coluna.excluir-opcao'), optionColor: label('coluna.cor-opcao'),
    optionNamePlaceholder: label('coluna.nome-opcao'), dragOption: label('arrastar-option'),
    flowConfig: label('coluna.configurar-flow'),
    masks: {cpf: label('mascaras.cpf'), cep: label('mascaras.cep'), 'phone-br': label('mascaras.telefone'), date: label('mascaras.data'), email: label('mascaras.email')},
    moveToTrash: label('mover-para-lixeira'), confirmMoveToTrash: label('confirmar-lixeira'),
  }
}

function applyPropertyPatches(column: HeaderCol, patches: ReadonlySet<Partial<HeaderCol>> | undefined): HeaderCol {
  return patches?.size ? Object.assign({}, column, ...patches) : column
}

export function CalendarPageEditor({request, controls, data, refresh}: {request: CalendarPageRequest; controls: ModalControls; data: PageModalData; refresh: () => void}) {
  const queryClient = useQueryClient()
  const mentions = useOptionalMention()
  const registerMentions = mentions?.register
  const trackMention = useCallback((text: string) => registerMentions?.(mentionIds(text)), [registerMentions])
  const mentionInput = useMemo(() => mentions ? { options: mentions.options, resolve: mentions.resolve, token: mentionToken,
    track: trackMention, label: i18n('mentions.label'), empty: i18n('mentions.empty'), unavailable: i18n('mentions.unavailable') } : undefined,
  [mentions?.options, mentions?.resolve, trackMention])
  const navigate = useNavigate()
  const {slug: lang} = useLanguage()
  const [templateInstant] = useState(() => data.templateDefaults?.title ? new Date().toISOString() : null)
  const [title, setTitle] = useState(() => templateInstant && data.templateDefaults?.title
    ? renewTemplateTitle(data.templateDefaults.title, templateInstant)
    : data.page?.title ?? '')
  const [columns, setColumns] = useState(data.columns)
  const unconfirmedColumns = useRef(new Map<string, HeaderCol>())
  const deletedColumns = useRef(new Set<string>())
  const columnPatches = useRef(new Map<string, Set<Partial<HeaderCol>>>())
  const [propertyTarget, setPropertyTarget] = useState<ColumnRelationRollupTarget | null>(null)
  const [formulaTarget, setFormulaTarget] = useState<FormulaTarget | null>(null)
  const [flowColumnId, setFlowColumnId] = useState<string | null>(null)
  const orderRevision = useRef(0)
  const localOrder = useRef<string[] | null>(null)
  const confirmedOrder = useRef(data.view?.orderedHeaderCols ?? data.columns.map(column => column.id))
  const viewContext = useRef({viewId: data.viewId, view: data.view})
  const [dateColumnId, setDateColumnId] = useState(data.dateColumnId)
  const [row, setRow] = useState<RowData>(() => data.row ?? {id: 'draft', cells: {
    ...Object.fromEntries(Object.entries({...data.templateDefaults?.values, ...request.initialValues}).map(([id, value]) => [id, {value}])),
    ...(data.dateColumnId && request.selection ? {[data.dateColumnId]: {value: calendarSelectionValue(request.selection)}} : {}),
  }})
  const draftCells = useRef(row.cells)
  const [pending, setPending] = useState(false)
  const inFlight = useRef(false)
  const sorting = useRef(false)
  const writes = useRef(new Map<string, Promise<void>>())
  const confirmedValues = useRef(data.row?.cells ?? {})
  const writeFailed = useRef(false)
  const [saving, setSaving] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [createdPage, setCreatedPage] = useState<ApiPage | null>(null)
  const [pinned, setPinned] = useState(request.calendarActions?.pinned ?? false)
  const [confirmingUnpin, setConfirmingUnpin] = useState(false)
  const [colorColumnId, setColorColumnId] = useState<string | null>(request.calendarActions?.colorColumnId ?? data.columns.find(column => column.type === 'select')?.id ?? null)
  const active = useRef(true)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  const savedTitle = useRef(data.page?.title ?? '')
  useEffect(() => {
    // Keep the latest local gesture through intermediate HTTP/socket refetches.
    // Fresh definitions still add/remove properties; reopening reads the saved view.
    const loadedIds = new Set(data.columns.map(column => column.id))
    for (const id of deletedColumns.current) {
      if (!loadedIds.has(id)) deletedColumns.current.delete(id)
    }
    const nextColumns = data.columns.filter(column => !deletedColumns.current.has(column.id)).map(column => {
      const local = writes.current.has(column.id) ? unconfirmedColumns.current.get(column.id) : undefined
      if (!writes.current.has(column.id)) unconfirmedColumns.current.delete(column.id)
      return applyPropertyPatches(local ?? column, columnPatches.current.get(column.id))
    })
    for (const column of unconfirmedColumns.current.values()) {
      if (!loadedIds.has(column.id)) nextColumns.push(applyPropertyPatches(column, columnPatches.current.get(column.id)))
    }
    setColumns(localOrder.current ? reorderByIds(nextColumns, localOrder.current) : nextColumns)
    if (request.rowId && data.row && !writes.current.size) {
      setRow(data.row); confirmedValues.current = data.row.cells
      setTitle(data.page?.title ?? ''); savedTitle.current = data.page?.title ?? ''
    }
  }, [data, request.rowId])
  // The parent database remains subscribed. The child subscription updates title
  // and access without joining/leaving the parent's existing room.
  usePageRealtime(request.rowId, {onPageUpdated: payload => { setTitle(payload.title ?? ''); savedTitle.current = payload.title ?? '' }, onAccessDenied: () => controls.closeModal()})
  const fail = (failure: unknown) => { if (active.current) setError(failure instanceof Error ? failure.message : 'Não foi possível salvar.') }
  const enqueue = <T,>(key: string, write: () => Promise<T>) => {
    writeFailed.current = false
    setSaving(count => count + 1); setError(null); controls.updateModal({dismissible: false})
    const previous = writes.current.get(key) ?? Promise.resolve()
    const result = previous.then(write)
    const task = result.then(() => undefined).catch(failure => {writeFailed.current = true; fail(failure)})
    writes.current.set(key, task)
    void task.finally(() => {
      if (writes.current.get(key) === task) writes.current.delete(key)
      if (!active.current) return
      setSaving(count => count - 1)
      if (!writes.current.size) {controls.updateModal({dismissible: !inFlight.current && !sorting.current}); refresh()}
    })
    return result
  }
  const change = (change: CellChange) => {
    if (data.lockedKeys.has(change.columnId)) return
    if (!request.rowId) draftCells.current = {...draftCells.current, [change.columnId]: {value: change.value}}
    setRow(current => ({...current, cells: {...current.cells, [change.columnId]: {value: change.value}}}))
    if (request.rowId) void enqueue(change.columnId, async () => {
      await pageWriteService.saveCell({...change, previousValue: confirmedValues.current[change.columnId]?.value})
      confirmedValues.current = {...confirmedValues.current, [change.columnId]: {value: change.value}}
    })
  }
  const reorderProperties = (ids: string[]) => {
    if (!data.canConfigure || !viewContext.current.view || !viewContext.current.viewId) return
    const orderedHeaderCols = [...new Set(ids)]
    const revision = ++orderRevision.current
    localOrder.current = orderedHeaderCols
    setColumns(current => reorderByIds(current, orderedHeaderCols))
    void enqueue('property-order', async () => {
      try {
        let {viewId, view} = viewContext.current
        if (!viewId || !view) throw new Error('View indisponível para ordenar propriedades.')
        if (viewId === FALLBACK_VIEW_ID) {
          // Retain the real id even if the following PATCH fails, so retrying
          // or another drag never creates a second fallback view.
          const created = await pageWriteService.createView(data.parentId, view.view, view.name, view.title)
          viewContext.current = created
          viewId = created.viewId
        }
        const saved = await pageWriteService.patchView(data.parentId, viewId, {orderedHeaderCols})
        viewContext.current = saved
        confirmedOrder.current = saved.view.orderedHeaderCols
        if (active.current) request.onViewOrderSaved?.(saved.viewId, saved.view)
      } catch (failure) {
        if (revision !== orderRevision.current) return
        localOrder.current = confirmedOrder.current
        if (active.current) setColumns(current => reorderByIds(current, confirmedOrder.current))
        throw failure
      }
    })
  }
  const saveTitle = () => {
    if (!request.rowId || !data.canEdit || data.titleLocked || title === savedTitle.current) return
    savedTitle.current = title
    return enqueue('title', () => pageWriteService.updateTitle(request.rowId!, title || null))
  }
  const finish = async (openPage = false) => {
    if (sorting.current || inFlight.current) return
    saveTitle()
    await Promise.all(writes.current.values())
    if (!active.current || writeFailed.current) return
    controls.closeModal()
    if (openPage && request.rowId) void navigate({to: '/$lang/page/$pageId', params: {lang, pageId: request.rowId}, search: {}, state: createPageNavigationState(request.rowId, title)})
  }
  const pin = async (unpin = false, nextColorColumnId = colorColumnId) => {
    const actions = request.calendarActions
    if (!actions || !request.rowId || !dateColumnId || inFlight.current) return
    inFlight.current = true; setPending(true); setError(null)
    try {
      const saved = await (unpin ? actions.onUnpin(request.rowId) : actions.onPin({pageId: request.rowId, dateColumnId, colorColumnId: nextColorColumnId}))
      if (saved !== false && active.current) {setPinned(!unpin); setConfirmingUnpin(false)}
    } catch (failure) {fail(failure)}
    finally {inFlight.current = false; if (active.current) setPending(false)}
  }
  const showProperty = (header: HeaderCol) => {
    if (!active.current) return
    unconfirmedColumns.current.set(header.id, header)
    const displayed = applyPropertyPatches(header, columnPatches.current.get(header.id))
    setColumns(current => current.some(item => item.id === header.id)
      ? current.map(item => item.id === header.id ? displayed : item)
      : [...current, displayed])
  }
  const acceptProperty = (column: ApiPageColumn) => {
    const relationTargets = data.columns.find(item => item.id === column.id)?.relationTargets
    const header = parseModalPropertyColumns([column], relationTargets).find(item => item.id === column.id)
    if (header) showProperty(header)
    return header
  }
  const discardDraftValue = (id: string) => {
    if (request.rowId || !draftCells.current[id]) return
    const cells = {...draftCells.current}
    delete cells[id]
    draftCells.current = cells
    if (active.current) setRow(current => ({...current, cells}))
  }
  const updateProperty = (id: string, write: () => Promise<ApiPageColumn>, optimistic?: Partial<HeaderCol>) => {
    const column = columns.find(item => item.id === id)
    if (!data.canConfigure || data.lockedKeys.has(id) || !column) return Promise.resolve()
    const confirmed = unconfirmedColumns.current.get(id) ?? data.columns.find(item => item.id === id) ?? column
    if (optimistic) {
      const patches = columnPatches.current.get(id) ?? new Set()
      patches.add(optimistic)
      columnPatches.current.set(id, patches)
      setColumns(current => current.map(item => item.id === id ? {...item, ...optimistic} : item))
    }
    return enqueue(id, async () => {
      const settlePatch = () => {
        if (!optimistic) return
        const patches = columnPatches.current.get(id)
        patches?.delete(optimistic)
        if (!patches?.size) columnPatches.current.delete(id)
      }
      let saved: ApiPageColumn
      try { saved = await write() }
      catch (failure) {
        settlePatch()
        const restored = unconfirmedColumns.current.get(id) ?? confirmed
        showProperty(restored)
        const value = draftCells.current[id]?.value
        if (optimistic?.options?.some(option => option.id === value)
          && !applyPropertyPatches(restored, columnPatches.current.get(id)).options?.some(option => option.id === value)) discardDraftValue(id)
        throw failure
      }
      settlePatch()
      const before = unconfirmedColumns.current.get(id) ?? confirmed
      const next = acceptProperty(saved)
      const value = draftCells.current[id]?.value
      if (next && (next.type !== before.type || ((next.type === 'select' || next.type === 'multi-select')
        && before.options?.some(option => option.id === value) && !next.options?.some(option => option.id === value)))) discardDraftValue(id)
    })
  }
  const deleteProperty = (id: string) => {
    if (!data.canConfigure || data.lockedKeys.has(id)) return
    void enqueue(id, async () => {
      await pageWriteService.deleteColumn(data.parentId, id)
      unconfirmedColumns.current.delete(id)
      deletedColumns.current.add(id)
      discardDraftValue(id)
      if (active.current) setColumns(current => current.filter(column => column.id !== id))
    })
  }
  const onFormulaSaved = (column: ApiPageColumn) => {
    if (columns.find(item => item.id === column.id)?.type !== 'formula') discardDraftValue(column.id)
    acceptProperty(column)
    refresh()
  }
  const createProperty = async (type: ColumnDataType, config?: ColumnConfigPatch) => {
    if (!data.canConfigure || inFlight.current || sorting.current) return
    inFlight.current = true; setPending(true); setError(null); controls.updateModal({dismissible: false})
    try {
      acceptProperty(await pageWriteService.createColumn(data.parentId, i18n('pages.app.cubs-database.nova-coluna'), type, config))
      refresh()
    } finally {
      inFlight.current = false
      if (active.current) {setPending(false); controls.updateModal({dismissible: !writes.current.size && !sorting.current})}
    }
  }
  const selectProperty = (type: ColumnDataType) => {
    if (type === 'formula') {setFormulaTarget({}); return}
    if (type === 'relation' || type === 'extract_as') {setPropertyTarget({mode: 'create', type}); return}
    void createProperty(type).catch(fail)
  }
  const changePropertyType = (column: HeaderCol, type: ColumnDataType) => {
    if (type === 'formula') {setFormulaTarget({column}); return}
    if (type === 'relation' || type === 'extract_as') {setPropertyTarget({mode: 'update', columnId: column.id, type}); return}
    if (column.type !== type) void updateProperty(column.id, () => pageWriteService.changeColumnType(data.parentId, column.id, type))
  }
  const savePropertyConfig = (id: string, patch: ColumnConfigPatch) =>
    updateProperty(id, () => pageWriteService.saveColumnConfig(data.parentId, id, patch))
  const loadFlowMacros = useCallback(({columnId, rowId}: {columnId: string; rowId?: string}) =>
    flowService.macros(data.parentId, columnId, rowId), [data.parentId])
  const saveFlow = (id: string, flow: FlowDefinition) => enqueue(id, async () => {
    const saved = await flowService.save(data.parentId, id, flow)
    const column = unconfirmedColumns.current.get(id) ?? columns.find(item => item.id === id)
    if (column) showProperty({...column, flow: saved})
    return saved
  })
  const ensureDate = async () => {
    if (inFlight.current) return
    inFlight.current = true; setPending(true); setError(null); controls.updateModal({dismissible: false})
    try {
      const column = await pageWriteService.ensureScheduleDateColumn(data.parentId)
      if (!active.current) return
      const [header] = parseModalPropertyColumns([column]).filter(column => column.key !== 'title')
      setColumns(current => [...current.filter(candidate => candidate.id !== column.id), header])
      setDateColumnId(column.id)
      if (request.selection) {
        const cells = {...draftCells.current, [column.id]: {value: calendarSelectionValue(request.selection)}}
        draftCells.current = cells
        setRow(current => ({...current, cells}))
      }
      request.onDateColumn?.(column.id)
    } catch (failure) { fail(failure) }
    finally { inFlight.current = false; if (active.current) {setPending(false); controls.updateModal({dismissible: true})} }
  }
  const submit = async (formValues: {title: string}) => {
    if (inFlight.current || sorting.current) return
    if (!writes.current.size) writeFailed.current = false
    inFlight.current = true; setPending(true); setError(null); controls.updateModal({dismissible: false})
    try {
      await Promise.all(writes.current.values())
      if (writeFailed.current) return
      const cells = draftCells.current
      if (request.pinOnCreate && (!dateColumnId || !cells[dateColumnId]?.value)) {setError('Preencha Agendado para para criar na Agenda.'); return}
      let page = createdPage
      if (!page) {
        const values = Object.fromEntries(Object.entries(cells).filter(([,cell]) => cell?.value != null).map(([id,cell]) => [id,cell!.value]))
        const finalTitle = templateInstant
          ? formValues.title.replaceAll(mentionToken(templateInstant), mentionToken(new Date().toISOString()))
          : formValues.title
        page = await pageWriteService.createRow(data.parentId, {title: finalTitle || null, values,
          ...(request.templatePageId && {templatePageId: request.templatePageId})})
        if (!active.current) return
        setCreatedPage(page)
        request.onCreated?.({id: page.id, cells: {...cells, [TITLE_COLUMN_ID]: {value: page.title}}})
      }
      if (request.pinOnCreate && request.workspaceId && dateColumnId) {
        await scheduleService.pin(request.workspaceId, page.id, {dateColumnId})
        await queryClient.invalidateQueries({queryKey: ['schedule']})
      }
      if (active.current) controls.closeModal()
    } catch (failure) {fail(failure)}
    finally {inFlight.current = false; if (active.current) {setPending(false); controls.updateModal({dismissible: true})}}
  }
  const needsDate = Boolean(request.pinOnCreate && !request.rowId && !dateColumnId)
  if (needsDate) return <section>
    <h2 className="text-lg font-semibold">Criar propriedade <em>Agendado para</em> em {request.destinationLabel}</h2>
    <p className="mt-3 text-sm">Essa propriedade de data será usada para agendar as páginas.</p>
    {error && <p role="alert" className="mt-3 text-p-red">{error}</p>}
    {!data.canConfigure && <p role="alert">Você não tem permissão para criar propriedades nesta base.</p>}
    <div className="mt-5 flex justify-end gap-2"><Button onClick={controls.closeModal} disabled={pending}>Cancelar</Button><Button color="primary" disabled={pending || !data.canConfigure} onClick={() => void ensureDate()}>{pending ? 'Criando…' : 'Criar propriedade'}</Button></div>
  </section>
  const readOnly = request.rowId ? !data.canEdit : !data.canCreate
  const calendarActions = request.calendarActions
  const canPin = Boolean(calendarActions && request.rowId && dateColumnId)
  const pinLabel = i18n(pinned ? 'pages.app.schedule.unpin' : 'pages.app.schedule.pin')
  const pinButton = <Button variant="outlined" color="from-theme" className="min-w-10 px-0" disabled={pending} aria-label={pinLabel} title={pinLabel}
    onClick={pinned ? undefined : () => void pin()}>
    <Icon icon={pinned ? 'lucide:pin-off' : 'lucide:pin'} className="size-4" aria-hidden="true" />
  </Button>
  const colorColumns = calendarActions ? columns.filter(column => column.type === 'select') : []
  const requestPinLabel = 'Solicitar fixação'
  const footer = <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
    {(colorColumns.length > 0 || (calendarActions?.onRequestPin && canPin)) && <div className="flex min-w-0 flex-wrap items-end justify-start gap-2">
      {colorColumns.length > 0 && <SelectInput label="Cor pela propriedade" className="w-44 max-w-full"
        value={colorColumnId ?? ''} options={colorColumns.map(column => ({value: column.id, label: column.title}))}
        onValueChange={next => {setColorColumnId(next); if (pinned) void pin(false, next)}} disabled={pending} />}
      {calendarActions?.onRequestPin && request.rowId && dateColumnId && <Button type="button" variant="outlined" color="from-theme"
        className="min-h-10 min-w-10 px-2 sm:px-3" aria-label={requestPinLabel} title={requestPinLabel} disabled={pending}
        onClick={() => calendarActions.onRequestPin?.({pageId: request.rowId!, dateColumnId, colorColumnId})}>
        <Icon icon="lucide:user-plus" className="size-4" aria-hidden="true" />
        <span className="hidden sm:inline">{requestPinLabel}</span>
      </Button>}
    </div>}
    <div className="ml-auto flex flex-wrap justify-end gap-2">
      {request.rowId ? <>
        <Button type="button" variant="outlined" color="from-theme" disabled={pending} onClick={() => void finish(true)}>
          Abrir página <Icon icon="lucide:arrow-up-right" className="size-4" aria-hidden="true" />
        </Button>
        {canPin && (pinned ? <Popover open={confirmingUnpin} onOpenChange={setConfirmingUnpin} side="top" align="end" surface="paper"
          contentLabel={i18n('pages.app.schedule.unpinTitle')} className="p-3" trigger={pinButton}>
          <p className="mb-3 text-sm font-medium">{i18n('pages.app.schedule.unpinTitle')}</p>
          <div className="flex justify-end gap-2">
            <Button variant="text" color="from-theme" onClick={() => setConfirmingUnpin(false)} disabled={pending}>{i18n('pages.app.schedule.cancel')}</Button>
            <Button variant="outlined" color="from-theme" onClick={() => void pin(true)} disabled={pending}>{i18n('pages.app.schedule.unpinConfirm')}</Button>
          </div>
        </Popover> : pinButton)}
        <Button type="submit" color="primary" className="px-5 py-2 text-base" disabled={pending}>
          {saving ? 'Salvando…' : <>Concluir <Icon icon="lucide:chevron-right" className="size-4" aria-hidden="true" /></>}
        </Button>
      </> : <>
        <Button type="button" variant="text" disabled={pending || saving > 0} onClick={controls.closeModal}>Cancelar</Button>
        <Button type="submit" color="primary" className="px-5 py-2 text-base" disabled={pending || readOnly}>
          {pending ? 'Salvando…' : createdPage ? 'Tentar fixar novamente' : <>Criar <Icon icon="lucide:chevron-right" className="size-4" aria-hidden="true" /></>}
        </Button>
      </>}
    </div>
  </div>
  const configuration: PagePropertyConfiguration | undefined = data.canConfigure && !createdPage ? {
    labels: propertyMenuLabels(),
    onRename: (id, name) => {void updateProperty(id, () => pageWriteService.renameColumn(data.parentId, id, name), {title: name})},
    onOptionsChange: (id, options) => {void updateProperty(id, () => pageWriteService.saveColumnOptions(data.parentId, id, options), {options})},
    onConfigChange: (id, patch) => {void savePropertyConfig(id, patch)},
    onTypeChange: changePropertyType,
    onDelete: deleteProperty,
    onFlowConfigure: column => setFlowColumnId(column.id),
  } : undefined
  const flowColumn = columns.find(column => column.id === flowColumnId && column.type === 'flow')
  const flowLocked = Boolean(flowColumn && data.lockedKeys.has(flowColumn.id))
  return <DatabaseMentionProvider value={mentionInput}><PagePropertiesForm destinationLabel={request.destinationLabel} title={title} onTitleChange={setTitle} onTitleBlur={saveTitle}
    titleReadOnly={readOnly || pending || Boolean(createdPage) || data.titleLocked}
    columns={columns} row={row} lockedKeys={data.lockedKeys} onChange={readOnly || createdPage ? undefined : change}
    configuration={configuration}
    onOrderChange={data.canConfigure && data.view && data.viewId && !createdPage ? reorderProperties : undefined}
    onSortingChange={active => {sorting.current = active; controls.updateModal({dismissible: !active && !writes.current.size && !inFlight.current})}} disabled={pending || Boolean(createdPage)}
    afterProperties={data.canConfigure && !createdPage && <AddPagePropertyBlock busy={pending} workspaceId={request.workspaceId} onSelect={selectProperty} />}
    onSubmit={values => request.rowId ? finish() : submit(values)} footer={footer}>
    {error && <p role="alert" className="text-sm text-p-red">{createdPage ? 'A página foi criada, mas não foi possível fixá-la. Tente fixar novamente. ' : ''}{error}</p>}
    {readOnly && <p className="text-sm">Você não tem permissão para {request.rowId ? 'editar' : 'criar'} esta página.</p>}
  </PagePropertiesForm>
    {propertyTarget && <Modal open size="sm" dismissible={!pending} onOpenChange={open => {if (!open) setPropertyTarget(null)}}>
      <ColumnRelationRollupDialog target={propertyTarget} workspaceId={request.workspaceId} columns={columns}
        onClose={() => setPropertyTarget(null)} onSave={(target, config) => target.mode === 'create'
          ? createProperty(target.type, config)
          : updateProperty(target.columnId, () => pageWriteService.changeColumnType(data.parentId, target.columnId, target.type, config))} />
    </Modal>}
    {formulaTarget && <FormulaDrawer pageId={data.parentId} target={formulaTarget} onClose={() => setFormulaTarget(null)} onSaved={onFormulaSaved} />}
    {flowColumn && <FlowEditorDialog open mode="configure" column={flowColumn} row={request.rowId ? row : undefined} columns={columns}
      readOnly={flowLocked || !data.canConfigure} onOpenChange={open => {if (!open) setFlowColumnId(null)}} loadMacros={loadFlowMacros}
      onSave={data.canConfigure && !flowLocked ? saveFlow : undefined}
      onButtonChange={data.canConfigure && !flowLocked ? (id, patch) => {void savePropertyConfig(id, patch)} : undefined} />}
  </DatabaseMentionProvider>
}
