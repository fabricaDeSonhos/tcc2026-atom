import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Icon } from '@iconify/react'
import ReactGridLayout, { useContainerWidth, type Layout } from 'react-grid-layout'
import { verticalCompactor } from 'react-grid-layout/core'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import { Button, Drawer, cn } from 'cubs-components'
import type { ColumnDataType, HeaderCol, ViewFiltersV2 } from 'cubs-database'
import { apiService } from '@/services/ApiService'
import { PageRealtimeChannel } from '@/services/PageRealtimeChannel'
import { useSocket } from '@/hooks/useSocket'
import { ulid } from '@/shared/cubs-database/utils'
import { viewFiltersSemanticSignature } from '@/shared/cubs-database/viewFilterUrl'
import { DASHBOARD_COLUMNS, DASHBOARD_MAX_WIDGETS, type DashboardConfig, type DashboardPosition, type DashboardQuery, type DashboardRecord,
  type DashboardResult, type DashboardWidget, type DashboardWidgetResult } from '@/shared/cubs-database/dashboardContract'
import { DashboardWidgetEditor } from './DashboardWidgetEditor'
import { DashboardWidgetBody } from './DashboardWidgetBody'
import { DashboardVariablesEditor } from './DashboardVariablesEditor'

type Breakpoint = keyof typeof DASHBOARD_COLUMNS;
type PageRequests = NonNullable<DashboardQuery['pages']>;

interface DashboardViewProps {
  pageId: string;
  viewId: string;
  userId: string;
  config: DashboardConfig;
  filters: ViewFiltersV2;
  columns: HeaderCol[];
  headerTarget?: HTMLElement | null;
  onSave?: (config: DashboardConfig) => Promise<boolean>;
  onCreateProperty?: (type: ColumnDataType) => void;
  onOpen: (row: DashboardRecord) => void;
}

const noPages: PageRequests = {};
const iconButton = 'grid size-8 place-items-center rounded-md text-foreground/65 hover:bg-active hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-30';

function defaultPosition(id: string, items: DashboardPosition[], cols: number): DashboardPosition {
  const width = cols >= 12 ? 4 : 3;
  const height = 4;
  for (let y = 0; y <= 500; y++) {
    for (let x = 0; x + width <= cols; x += width) {
      if (!items.some(item => x < item.x + item.w && x + width > item.x && y < item.y + item.h && y + height > item.y)) {
        return { i: id, x, y, w: width, h: height };
      }
    }
  }
  return { i: id, x: 0, y: 0, w: width, h: height };
}

function hasIncompleteWidget(widget: DashboardWidget) {
  return !widget.title.trim() || (widget.kind === 'metric' && ((widget.operation === 'variable' ? !widget.variableId : widget.rowCalculation
    ? !widget.rowCalculation.leftColumnId || !widget.rowCalculation.rightColumnId : widget.operation !== 'rows' && !widget.columnId)
    || (widget.display !== 'indicator' && !widget.groupBy))) || (widget.kind !== 'metric' && !widget.sort.columnId)
    || (widget.comparison?.kind === 'column' && !widget.comparison.columnId)
    || (widget.comparison?.kind === 'period' && (!widget.comparison.columnId || !widget.comparison.from || !widget.comparison.to || widget.comparison.from > widget.comparison.to));
}

export default function DashboardView({ pageId, viewId, userId, config, filters, columns, headerTarget, onSave, onCreateProperty, onOpen }: DashboardViewProps) {
  const [draft, setDraft] = useState<DashboardConfig>()
  const [selected, setSelected] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [writeError, setWriteError] = useState('')
  const [variablesOpen, setVariablesOpen] = useState(false)
  const [previewRequest, setPreviewRequest] = useState<{ input: NonNullable<DashboardQuery['preview']>; pages?: PageRequests }>()
  const editorTrigger = useRef<HTMLElement>(null)
  const [navigation, setNavigation] = useState<{ revision: number; filters: string; pages: PageRequests }>()
  const { mounted, width, containerRef } = useContainerWidth()
  const breakpoint: Breakpoint = width >= 960 ? 'desktop' : 'tablet'
  const stacked = width < 600
  const filterKey = viewFiltersSemanticSignature(filters)
  const pages = navigation?.revision === config.revision && navigation.filters === filterKey ? navigation.pages : noPages
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['dashboard', userId, pageId, viewId, config.revision, filterKey, pages],
    queryFn: ({ signal }) => apiService.post<DashboardResult>(`/pages/${pageId}/views/${viewId}/dashboard/query`, { pages }, { signal }),
    enabled: config.widgets.length > 0,
    placeholderData: (previous, query) => query?.queryKey[4] === config.revision && query.queryKey[5] === filterKey ? previous : undefined,
    refetchInterval: 45_000,
    retry: false,
  })
  const { socket } = useSocket(Boolean(query.data?.dependencies.length))
  const dependencies = query.isError ? '' : query.data?.dependencies.slice(0, 16).join(',') ?? ''
  useEffect(() => {
    if (!socket || !dependencies) return
    const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['dashboard', userId, pageId, viewId] }) }
    const channels = dependencies.split(',').filter(id => id !== pageId).map(id => new PageRealtimeChannel(socket, id, {
      onEvent: refresh, onStructureChanged: refresh, onDatabaseUpdated: refresh, onProjectionInvalidated: refresh, onAccessDenied: refresh, onResync: refresh,
    }))
    channels.forEach(channel => channel.subscribe())
    return () => channels.forEach(channel => channel.dispose())
  }, [dependencies, pageId, queryClient, socket, userId, viewId])

  const editing = Boolean(draft && onSave)
  const active = editing ? draft! : config
  const current = active.widgets.find(widget => widget.id === selected)
  const variables = active.variables ?? []
  const previewInput = current && { widget: current, variables }
  const previewMatches = Boolean(previewRequest && previewInput && JSON.stringify(previewRequest.input) === JSON.stringify(previewInput))
  const preview = useQuery({
    queryKey: ['dashboard-preview', userId, pageId, viewId, config.revision, filterKey, previewRequest],
    queryFn: ({ signal }) => apiService.post<DashboardResult>(`/pages/${pageId}/views/${viewId}/dashboard/query`,
      { preview: previewRequest!.input, pages: previewRequest!.pages }, { signal }),
    enabled: editing && previewMatches && !variablesOpen,
    retry: false,
    gcTime: 0,
    placeholderData: previous => previous,
  })
  const staleDraft = Boolean(draft && draft.revision !== config.revision)
  const results = !query.isError && query.data?.revision === config.revision ? query.data.widgets : undefined

  function addWidget() {
    if (!draft || saving || draft.widgets.length >= DASHBOARD_MAX_WIDGETS) return
    const id = ulid()
    const widget: DashboardWidget = { id, title: 'Novo widget', kind: 'metric', display: 'indicator', operation: 'rows', conditions: [] }
    setDraft({ ...draft, widgets: [...draft.widgets, widget], layouts: {
      desktop: [...draft.layouts.desktop, defaultPosition(id, draft.layouts.desktop, DASHBOARD_COLUMNS.desktop)],
      tablet: [...draft.layouts.tablet, defaultPosition(id, draft.layouts.tablet, DASHBOARD_COLUMNS.tablet)],
    } })
    setSelected(id)
  }

  function closeEditor() {
    setSelected(undefined)
    setPreviewRequest(undefined)
    const trigger = editorTrigger.current
    requestAnimationFrame(() => trigger?.focus())
  }

  function moveWidget(id: string, direction: -1 | 1) {
    if (!draft || saving) return
    const positions = draft.layouts[breakpoint]
    const order = stacked ? draft.widgets.map(widget => widget.id) : [...positions].sort((a, b) => a.y - b.y || a.x - b.x).map(position => position.i)
    const index = order.indexOf(id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= order.length) return
    if (stacked) {
      const widgets = [...draft.widgets]
      ;[widgets[index], widgets[target]] = [widgets[target]!, widgets[index]!]
      setDraft({ ...draft, widgets })
      return
    }
    const otherId = order[target]
    const first = positions.find(position => position.i === id)!
    const second = positions.find(position => position.i === otherId)!
    const cols = DASHBOARD_COLUMNS[breakpoint]
    const swapped = positions.map(position => position.i === id ? { ...position, x: Math.min(second.x, cols - position.w), y: second.y }
      : position.i === otherId ? { ...position, x: Math.min(first.x, cols - position.w), y: first.y } : position)
    const compacted = verticalCompactor.compact(swapped, cols).map(({ i, x, y, w, h }) => ({ i, x, y, w, h }))
    setDraft({ ...draft, layouts: { ...draft.layouts, [breakpoint]: compacted } })
  }

  function removeWidget(id: string) {
    if (!draft || saving) return
    setDraft({ ...draft, widgets: draft.widgets.filter(widget => widget.id !== id), layouts: {
      desktop: draft.layouts.desktop.filter(item => item.i !== id), tablet: draft.layouts.tablet.filter(item => item.i !== id),
    } })
    if (selected === id) closeEditor()
  }

  function saveLayout(layout: Layout) {
    if (!editing || saving) return
    const positions = layout.map(({ i, x, y, w, h }) => ({ i, x, y, w, h }))
    setDraft(previous => previous && { ...previous, layouts: { ...previous.layouts, [breakpoint]: positions } })
  }

  async function save() {
    if (!draft || !onSave || saving || staleDraft) return
    const invalid = draft.widgets.find(hasIncompleteWidget)
    if (invalid) { setSelected(invalid.id); setWriteError('Preencha as opções obrigatórias do widget.'); return }
    setSaving(true)
    setWriteError('')
    try {
      if (await onSave(draft)) { setDraft(undefined); setSelected(undefined); setNavigation(undefined) }
      else setWriteError('Não foi possível salvar. Confira a configuração e tente novamente.')
    } finally { setSaving(false) }
  }

  const visualOrder = stacked ? active.widgets.map(widget => widget.id)
    : [...active.layouts[breakpoint]].sort((a, b) => a.y - b.y || a.x - b.x).map(position => position.i)

  function renderCard(widget: DashboardWidget) {
    const index = visualOrder.indexOf(widget.id)
    const original = config.widgets.find(item => item.id === widget.id)
    const changedVariable = widget.kind === 'metric' && widget.operation === 'variable' && draft?.variables !== config.variables
    const result = original && (!draft || (!changedVariable && JSON.stringify(original) === JSON.stringify(widget))) ? results?.[widget.id] : undefined
    return <div key={widget.id} className={cn('min-w-0', stacked && 'min-h-32')}>
      <article className={cn('flex h-full min-h-0 min-w-0 flex-col rounded-xl border border-divider bg-background p-4', selected === widget.id && editing && 'border-primary')}>
        <header className="mb-3 flex shrink-0 items-center gap-1.5">
          {editing && !stacked && <span aria-hidden="true" className="dashboard-drag-handle grid size-7 shrink-0 cursor-grab touch-none place-items-center text-foreground/50 active:cursor-grabbing"><Icon icon="lucide:grip-vertical" /></span>}
          <h3 className="min-w-0 flex-1 truncate text-sm font-medium" title={widget.title}>{widget.title.trim() || 'Widget'}</h3>
          {editing && <>
            <button type="button" className={iconButton} aria-label={`Mover ${widget.title} acima`} disabled={saving || index === 0} onClick={() => moveWidget(widget.id, -1)}><Icon icon="lucide:chevron-up" /></button>
            <button type="button" className={iconButton} aria-label={`Mover ${widget.title} abaixo`} disabled={saving || index === active.widgets.length - 1} onClick={() => moveWidget(widget.id, 1)}><Icon icon="lucide:chevron-down" /></button>
            <button type="button" className={iconButton} aria-label={`Configurar ${widget.title}`} disabled={saving}
              onClick={event => { editorTrigger.current = event.currentTarget; setSelected(widget.id) }}><Icon icon="lucide:settings-2" /></button>
          </>}
        </header>
        <div className={cn('min-h-0 min-w-0 flex-1 overflow-auto', stacked && widget.kind === 'metric' && widget.display !== 'indicator' && 'h-52',
          stacked && widget.kind === 'records' && 'max-h-80')}>
          <DashboardWidgetBody widget={widget} columns={columns} variables={variables} result={result} loading={query.isFetching} onOpen={onOpen}
            onPage={(side, page) => setNavigation({ revision: config.revision, filters: filterKey, pages: { ...pages, [widget.id]: { ...pages[widget.id], [side]: page } } })} />
        </div>
      </article>
    </div>
  }

  const headerActions = onSave && <div className="flex flex-wrap items-center justify-end gap-2">
      {editing ? <>
        <Button variant="outlined" color="from-theme" disabled={saving || active.widgets.length >= DASHBOARD_MAX_WIDGETS}
          onClick={event => { editorTrigger.current = event.currentTarget; addWidget() }}>Adicionar widget</Button>
        <Button variant="outlined" color="from-theme" disabled={saving} onClick={event => { editorTrigger.current = event.currentTarget; setVariablesOpen(true) }}>Variáveis</Button>
        <Button variant="text" color="from-theme" disabled={saving} onClick={() => { setDraft(undefined); setSelected(undefined); setPreviewRequest(undefined); setWriteError('') }}>Cancelar</Button>
        <Button variant="filled" color="primary" disabled={saving || staleDraft} onClick={() => void save()}>{saving ? 'Salvando…' : 'Salvar Dashboard'}</Button>
      </> : <Button variant="outlined" color="from-theme" onClick={() => setDraft(config)}><Icon icon="lucide:layout-dashboard" />Editar Dashboard</Button>}
    </div>
  const previewResult: DashboardWidgetResult | undefined = current && preview.data?.widgets[current.id]
  return <section aria-label="Dashboard" ref={containerRef} className="min-w-0 [--dashboard-reference:var(--brand-800)] dark:[--dashboard-reference:var(--brand-200)]">
    {headerTarget ? createPortal(headerActions, headerTarget) : headerTarget === undefined && headerActions}
    {staleDraft && <p role="alert" className="mb-3 rounded-md border border-divider px-3 py-2 text-sm">O Dashboard mudou em outra sessão. Cancele a edição para carregar a versão atual.</p>}
    {writeError && <p role="alert" className="mb-3 rounded-md border border-divider px-3 py-2 text-sm">{writeError}</p>}
    {query.isError ? <div role="alert" className="rounded-xl border border-divider p-4 text-sm">Não foi possível carregar os widgets. <button type="button" className="text-primary-ink underline" onClick={() => void query.refetch()}>Tentar novamente</button></div> : null}
    {active.widgets.length === 0 ? <p className="rounded-xl border border-dashed border-divider p-8 text-center text-sm text-foreground/65">{editing ? 'Adicione um widget para começar.' : 'Nenhum widget neste Dashboard.'}</p>
      : mounted && (stacked ? <div className="grid gap-3">{active.widgets.map(renderCard)}</div>
        : <ReactGridLayout width={width} layout={active.layouts[breakpoint].map(position => ({ ...position, minW: 2, minH: 3, maxH: 24 }))}
          gridConfig={{ cols: DASHBOARD_COLUMNS[breakpoint], rowHeight: 40, margin: [12, 12], containerPadding: [0, 0] }}
          dragConfig={{ enabled: editing && !saving, handle: '.dashboard-drag-handle' }} resizeConfig={{ enabled: editing && !saving }}
          onDragStop={saveLayout} onResizeStop={saveLayout}>
          {active.widgets.map(renderCard)}
        </ReactGridLayout>)}
    <Drawer open={Boolean(editing && (current || variablesOpen))} onOpenChange={open => {
      if (open) return
      if (variablesOpen) { setVariablesOpen(false); if (!current) closeEditor() }
      else closeEditor()
    }} accessibleTitle={variablesOpen ? 'Variáveis do Dashboard' : 'Configurar widget'} showTitle
      closeLabel="Fechar configuração do widget" panelClassName="w-full max-w-xl" className="pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      {editing && draft && variablesOpen && <DashboardVariablesEditor variables={variables} widgets={draft.widgets} columns={columns}
        onChange={variables => setDraft({ ...draft, variables })} onClose={() => { setVariablesOpen(false); if (!current) closeEditor() }} />}
      {editing && draft && current && !variablesOpen && <fieldset disabled={saving}>
        <DashboardWidgetEditor key={current.id} widget={current} columns={columns} variables={variables} onVariables={() => setVariablesOpen(true)} onCreateProperty={onCreateProperty}
          onChange={widget => setDraft({ ...draft, widgets: draft.widgets.map(item => item.id === widget.id ? widget : item) })} />
        <div className="mt-5 grid gap-3 rounded-lg border border-divider p-3 [--dashboard-reference:var(--brand-800)] dark:[--dashboard-reference:var(--brand-200)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Prévia do resultado</h3>
            <Button variant="outlined" color="from-theme" disabled={hasIncompleteWidget(current) || (previewMatches && preview.isFetching)}
              onClick={() => {
                if (previewMatches && previewRequest?.pages === undefined) void preview.refetch()
                else setPreviewRequest({ input: previewInput! })
              }}>Ver resultado</Button>
          </div>
          {hasIncompleteWidget(current) && <p className="text-xs text-foreground/70">Complete os campos acima para conferir o resultado.</p>}
          {previewMatches && (preview.isError ? <p role="alert" className="text-sm">Não foi possível gerar a prévia. Revise os campos e tente novamente.</p>
            : <div className={cn('min-w-0', current.kind === 'metric' && current.display !== 'indicator' ? 'h-52' : 'max-h-72 overflow-auto')}>
              <DashboardWidgetBody widget={current} columns={columns} variables={variables} result={previewResult} loading={preview.isFetching}
                onOpen={row => { closeEditor(); onOpen(row) }} onPage={(side, page) => previewRequest && setPreviewRequest({ ...previewRequest,
                  pages: { [current.id]: { ...previewRequest.pages?.[current.id], [side]: page } } })} />
            </div>)}
        </div>
        <div className="mt-5 flex flex-wrap justify-between gap-2 border-t border-divider pt-4">
          <Button variant="text" color="red" onClick={() => removeWidget(current.id)}>Remover widget</Button>
          <Button variant="filled" color="primary" disabled={hasIncompleteWidget(current)} onClick={closeEditor}>Concluir</Button>
        </div>
      </fieldset>}
    </Drawer>
  </section>
}
