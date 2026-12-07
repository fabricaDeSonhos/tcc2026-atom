import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Icon } from '@iconify/react'
import { FormProvider, useForm } from 'react-hook-form'
import { Button, Chip, Drawer, Tooltip, cn, useMediaQuery, type IconPickerLabels } from 'cubs-components'
import { SelectInput, TextInput } from 'cubs-components/forms'

import type { ColumnLockEditor, ColumnLockMap, DataViewKind, DataViewSettings, DataViewType, FormViewConfig, HeatmapConfig, HeaderCol, RowData } from '../types'
import { DATA_VIEW_KINDS, VIEW_KIND_ICON } from '../viewKinds'
import {
  filterColumnType,
  mappedFilters,
  parseViewFilters,
  VIEW_FILTERS_VERSION,
  type FilterCondition,
  type ParsedViewFilters,
  type ViewFilterClause,
  type ViewFiltersV2,
} from '../viewFilters'
import { resolveColumnTypes } from '../utils'
import {
  DatabaseViewSyncStatus,
  type DatabaseViewToolbarSyncStatus,
} from './DatabaseViewSyncStatus'
import { FilterChip } from './FilterChip'
import { FilterPopover } from './FilterPopover'
import { PrioritySelect } from './PrioritySelect'
import { ViewSettingsForm } from './ViewSettingsForm'
import { DEFAULT_VIEW_MOCK_SETTINGS, type ViewMockSettings } from '../viewSettings'
import { AccessSettings, type AccessFocusRequest, type AccessSettingsTab } from './ColumnLockSettings'
import { DatabaseMentionText } from '../mentions'

interface DatabaseHeaderControls {
  groupBy: boolean
  filters: boolean
  filterChips: boolean
  createRow: boolean
}

/** Controles válidos por projeção; evita condicionais divergentes no header e na drawer. */
const DATABASE_HEADER_CONTROLS = {
  table: { groupBy: true, filters: true, filterChips: true, createRow: true },
  grid: { groupBy: true, filters: true, filterChips: true, createRow: true },
  board: { groupBy: false, filters: true, filterChips: true, createRow: true },
  calendar: { groupBy: false, filters: true, filterChips: true, createRow: true },
  timeline: { groupBy: false, filters: true, filterChips: true, createRow: true },
  graph: { groupBy: false, filters: true, filterChips: true, createRow: true },
  form: { groupBy: false, filters: false, filterChips: false, createRow: false },
  heatmap: { groupBy: false, filters: true, filterChips: true, createRow: true },
  dashboard: { groupBy: false, filters: true, filterChips: true, createRow: false },
} satisfies Record<DataViewKind, DatabaseHeaderControls>

export interface DatabaseViewToolbarLabels {
  newPage: string
  createPageButtonLabel?: string
  createPageButtonPlaceholder?: string
  setDefaultPageTemplate?: string
  defaultPageTemplate?: string
  removeDefaultPageTemplate?: string
  viewType: string
  viewTypes: Record<DataViewKind, string>
  presets: string
  showMore?: string
  closePresets: string
  groupBy: string
  filters: string
  searchColumns: string
  noColumns: string
  dragGroup: string
  selectGroup: string
  priority: string
  clearGroups?: string
  where: string
  column: string
  condition: string
  value: string
  valueFrom: string
  valueTo: string
  addFilter: string
  removeFilter: string
  clearFilters?: string
  true: string
  false: string
  conditions: Record<FilterCondition, string>
  dateProperty?: string
  colorProperty?: string
  defaultColor?: string
  visibleProperties?: string
  dragProperty?: string
  selectProperty?: string
  hideAllProperties?: string
  showPropertyLabels?: string
  columnLocks?: string
  columnLocksDescription?: string
  columnLockSearch?: string
  columnLockEmpty?: string
  columnLockAllowed?: string
  columnLocked?: string
  /** Tab-group de acesso (bloqueio de edição × quem pode ver). */
  accessTabs?: string
  columnLockTab?: string
  viewersTab?: string
  viewersDescription?: string
  viewersSearch?: string
  viewersEmpty?: string
  viewersAllowed?: string
  viewRestricted?: string
  /** Item do menu da tab que torna a view a primeira (a que abre por padrão). */
  mainView?: string
  formFlow?: string
  formButtonLabel?: string
  formButtonIcon?: string
  formIconPicker?: IconPickerLabels
}

export interface DatabaseViewToolbarProps {
  mobileViewSelect?: ReactNode
  selectionAction?: { label: string; onSelect: () => void }
  board?: DataViewType['board']
  onBoardChange?: (patch: NonNullable<DataViewType['board']>) => void
  columns: HeaderCol[]
  rows: RowData[]
  viewKind: DataViewKind
  /** Documento canônico em memória; a conversão para keys públicas é da URL. */
  filters: ViewFiltersV2
  labels: DatabaseViewToolbarLabels
  onViewKindChange?: (view: DataViewKind) => void
  availableViewKinds?: readonly DataViewKind[]
  onChange?: (filters: ViewFiltersV2) => void
  /** Estado de persistência/realtime já localizado pelo app host. */
  syncStatus?: DatabaseViewToolbarSyncStatus
  /** Aciona o fluxo de criação da visualização atual. */
  onAddRow?: () => void
  createPageButtonLabel?: string
  onCreatePageButtonLabelChange?: (label: string) => void
  hasDefaultPageTemplate?: boolean
  defaultPageTemplateTitle?: string
  selectedPageIsDefaultTemplate?: boolean
  onSetDefaultPageTemplate?: () => void
  onRemoveDefaultPageTemplate?: () => void
  templateWritePending?: boolean
  settings?: ViewMockSettings
  onSettingsChange?: (patch: Partial<ViewMockSettings>) => void
  calendar?: Pick<DataViewType, 'dateColumnId' | 'colorColumnId' | 'calendarShowPropertyLabels'>
  onCalendarChange?: (patch: Pick<DataViewType, 'dateColumnId' | 'colorColumnId' | 'calendarShowPropertyLabels'>) => void
  calendarPropertyIds?: string[]
  onCalendarPropertyIdsChange?: (columnIds: string[]) => void
  gridPropertyIds?: string[]
  onGridPropertyIdsChange?: (columnIds: string[]) => void
  gridShowPropertyLabels?: boolean
  onGridShowPropertyLabelsChange?: (showLabels: boolean) => void
  form?: FormViewConfig
  onFormChange?: (form: FormViewConfig) => void
  heatmap?: HeatmapConfig
  onHeatmapChange?: (heatmap: HeatmapConfig) => void
  /** Slot no header principal para controles específicos da FormView. */
  formHeaderPortalRef?: (node: HTMLDivElement | null) => void
  dashboardHeaderPortalRef?: (node: HTMLDivElement | null) => void
  formHeaderAction?: React.ReactNode
  columnLocks?: ColumnLockMap
  columnLockEditors?: ColumnLockEditor[]
  canManageColumnLocks?: boolean
  currentUserId?: string
  onColumnLockChange?: (columnKey: string, userIds: string[]) => void
  /** Todas as views (inclusive ocultas) para a aba "Quem pode ver?". */
  views?: DataViewSettings
  viewViewers?: ColumnLockEditor[]
  onViewViewersChange?: (viewId: string, userIds: string[]) => void
  /** Abre a drawer numa aba de acesso e foca a coluna/view pedida. */
  accessRequest?: AccessFocusRequest
}

function updateDocument(
  document: ParsedViewFilters,
  patch: Partial<Pick<ParsedViewFilters, 'clauses' | 'groupBy'>>,
): ViewFiltersV2 {
  return {
    ...document,
    version: VIEW_FILTERS_VERSION,
    ...patch,
  }
}

/** Controles da view: agrupamento por prioridade e filtros como chips. */
export function DatabaseViewToolbar({
  mobileViewSelect,
  columns,
  rows,
  viewKind,
  filters,
  labels,
  onViewKindChange,
  availableViewKinds = DATA_VIEW_KINDS,
  onChange,
  syncStatus,
  selectionAction,
  onAddRow,
  createPageButtonLabel = '',
  onCreatePageButtonLabelChange,
  hasDefaultPageTemplate,
  defaultPageTemplateTitle,
  selectedPageIsDefaultTemplate,
  onSetDefaultPageTemplate,
  onRemoveDefaultPageTemplate,
  templateWritePending,
  settings = DEFAULT_VIEW_MOCK_SETTINGS,
  onSettingsChange,
  calendar,
  onCalendarChange,
  calendarPropertyIds,
  onCalendarPropertyIdsChange,
  gridPropertyIds,
  onGridPropertyIdsChange,
  gridShowPropertyLabels,
  onGridShowPropertyLabelsChange,
  board,
  onBoardChange,
  form,
  onFormChange,
  heatmap,
  onHeatmapChange,
  formHeaderPortalRef,
  dashboardHeaderPortalRef,
  formHeaderAction,
  columnLocks = {},
  columnLockEditors = [],
  canManageColumnLocks = false,
  currentUserId,
  onColumnLockChange,
  views = {},
  viewViewers = [],
  onViewViewersChange,
  accessRequest,
}: DatabaseViewToolbarProps) {
  const [presetsOpen, setPresetsOpen] = useState(false)
  const [accessTab, setAccessTab] = useState<AccessSettingsTab>('lock')
  useEffect(() => {
    if (!accessRequest) return
    setAccessTab(accessRequest.tab)
    setPresetsOpen(true)
  }, [accessRequest])
  const mobile = useMediaQuery('(width < 48rem)')
  const createButtonForm = useForm({ values: { createPageButtonLabel } })
  const createButtonName = createPageButtonLabel || labels.newPage
  // O tipo público já é v2. A leitura tolerante mantém o pacote seguro para
  // consumidores JS e garante arrays novos antes de qualquer edição local.
  const document = useMemo(() => parseViewFilters(filters), [filters])
  const columnTypes = useMemo(() => resolveColumnTypes(columns, rows), [columns, rows])
  const columnsById = useMemo(
    () => new Map(columns.map((column) => [column.id, column])),
    [columns],
  )
  const groupColumns = useMemo(
    () => columns.filter((column) => !['flow', 'relation', 'extract_as', 'formula'].includes(columnTypes[column.id])),
    [columnTypes, columns],
  )
  const filterTypes = useMemo(() => Object.fromEntries(columns.flatMap(column => {
    const type = filterColumnType(column, columnTypes[column.id])
    return type && mappedFilters[type].conditions.length ? [[column.id, type] as const] : []
  })), [columns, columnTypes])
  const validGroupBy = document.groupBy.filter((id) =>
    groupColumns.some((column) => column.id === id),
  )
  const headerControls = DATABASE_HEADER_CONTROLS[viewKind]
  const canCreate = Boolean(onAddRow && headerControls.createRow)
  const saveCreatePageButtonLabel = () => {
    if (!headerControls.createRow || !onCreatePageButtonLabelChange || !createButtonForm.getFieldState('createPageButtonLabel').isDirty) return
    const label = createButtonForm.getValues('createPageButtonLabel')
    createButtonForm.resetField('createPageButtonLabel', { defaultValue: label })
    onCreatePageButtonLabelChange(label)
  }
  const viewOptions = useMemo(
    () =>
      (availableViewKinds.includes(viewKind)
        ? availableViewKinds
        : [viewKind, ...availableViewKinds]
      ).map((view) => ({
        value: view,
        label: labels.viewTypes[view],
        icon: VIEW_KIND_ICON[view],
      })),
    [availableViewKinds, labels.viewTypes, viewKind],
  )

  const changeGroups = (groupBy: string[]) =>
    onChange?.(updateDocument(document, { groupBy }))
  const addFilter = (clause: ViewFilterClause) =>
    onChange?.(updateDocument(document, { clauses: [...document.clauses, clause] }))
  const clearFilters = () => onChange?.(updateDocument(document, { clauses: [] }))
  const removeFilter = (index: number) =>
    onChange?.(
      updateDocument(document, {
        clauses: document.clauses.filter((_filter, filterIndex) => filterIndex !== index),
      }),
    )

  const renderCreateButton = () => (
    <Tooltip content={createButtonName} delayDuration={0}>
      <Button
        type="button"
        variant="filled"
        color="primary"
        aria-label={createButtonName}
        data-create-row
        className={cn(
          createPageButtonLabel ? 'h-10 min-w-0 rounded-full' : 'size-10 shrink-0 rounded-full p-0',
          mobile && 'fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 h-11 max-w-[calc(100vw-2rem)]',
          mobile && !createPageButtonLabel && 'size-11',
        )}
        onClick={onAddRow}
      >
        <Icon aria-hidden="true" icon="lucide:plus" className="size-5 shrink-0" />
        {createPageButtonLabel && <span className="truncate">{createPageButtonLabel}</span>}
      </Button>
    </Tooltip>
  )

  const renderControls = (inDrawer: boolean) => (
    <>
      <SelectInput
        label={inDrawer && viewKind === 'form' ? labels.viewType : undefined}
        aria-label={labels.viewType}
        valueClassName={inDrawer && viewKind === 'form' ? 'text-left' : undefined}
        value={viewKind}
        options={viewOptions}
        disabled={!onViewKindChange}
        onValueChange={(value) => onViewKindChange?.(value as DataViewKind)}
      />
      {headerControls.groupBy ? <PrioritySelect
          options={groupColumns.map((column) => ({ value: column.id, label: column.title }))}
          value={validGroupBy}
          onValueChange={changeGroups}
          disabled={!onChange}
          icon="lucide:group"
          labels={{
            trigger: labels.groupBy,
            search: labels.searchColumns,
            empty: labels.noColumns,
            drag: labels.dragGroup,
            select: labels.selectGroup,
            priority: labels.priority,
            clear: labels.clearGroups,
          }}
        /> : null}
      {headerControls.filters ? (
        <FilterPopover
          columns={columns}
          columnTypes={filterTypes}
          filterCount={document.clauses.length}
          disabled={!onChange}
          onAdd={addFilter}
          onClear={onChange ? clearFilters : undefined}
          labels={{
            trigger: labels.filters,
            where: labels.where,
            column: labels.column,
            condition: labels.condition,
            value: labels.value,
            valueFrom: labels.valueFrom,
            valueTo: labels.valueTo,
            add: labels.addFilter,
            clear: labels.clearFilters,
            true: labels.true,
            false: labels.false,
            conditions: labels.conditions,
          }}
        />
      ) : null}

      {headerControls.filters && selectionAction ? <Button type="button" variant="outlined" className="gap-2" onClick={selectionAction.onSelect}><Icon icon="lucide:file-down" aria-hidden="true" className="size-4" />{selectionAction.label}</Button> : null}
    </>
  )

  const filterChips = headerControls.filterChips ? document.clauses.flatMap((clause, index) => {
    const column = columnsById.get(clause.columnId)
    const columnType = column ? filterTypes[column.id] : undefined
    if (!column || !columnType || columnType === 'flow') return []
    return [
      <FilterChip
        key={`${clause.columnId}:${clause.condition}:${clause.values.join('\u0000')}:${index}`}
        clause={clause}
        column={column}
        columnType={columnType}
        onRemove={onChange ? () => removeFilter(index) : undefined}
        labels={{
          conditions: labels.conditions,
          true: labels.true,
          false: labels.false,
          remove: labels.removeFilter,
        }}
      />
    ]
  }) : []
  const renderFilterRow = () => filterChips.length > 0 && (
    <div data-view-filter-chips className="flex min-w-0 flex-wrap items-center gap-2">{filterChips}</div>
  )

  const drawer = (
    <Drawer
      open={presetsOpen}
      onOpenChange={(open) => {
        if (!open) saveCreatePageButtonLabel()
        setPresetsOpen(open)
      }}
      accessibleTitle={labels.presets}
      showTitle={mobile || viewKind === 'form'}
      closeLabel={labels.closePresets}
      panelClassName={mobile
        ? 'inset-0 w-full border-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
        : viewKind === 'form' ? 'w-[29rem] max-w-[90vw]' : undefined}
      className={viewKind === 'form' ? 'px-5 pt-4 pb-6 sm:px-6' : undefined}
      trigger={<Button
        variant={mobile ? 'outlined' : 'text'}
        color="from-theme"
        aria-label={mobile ? undefined : labels.presets}
        title={mobile ? undefined : labels.presets}
        className={mobile ? 'h-9 shrink-0' : 'size-8 shrink-0 p-0'}
      >
        {mobile && (labels.showMore ?? 'Configurar visualização')}
        <Icon aria-hidden="true" icon="lucide:settings-2" className={mobile ? 'size-4' : 'size-5'} />
      </Button>}
    >
      <div className="grid gap-6">
        <div>
          {viewKind !== 'form' && !mobile && <h2 className="mb-3 text-lg font-semibold">{labels.presets}</h2>}
          <div className={viewKind === 'form' ? 'grid gap-2' : 'flex flex-wrap items-center gap-2'}>{renderControls(true)}</div>
          {mobile && filterChips.length > 0 && <div className="mt-2">{renderFilterRow()}</div>}
          {mobile && syncStatus ? <DatabaseViewSyncStatus status={syncStatus} /> : null}
        </div>
        {headerControls.createRow && onCreatePageButtonLabelChange && (
          <FormProvider {...createButtonForm}>
            <div onBlur={saveCreatePageButtonLabel}>
              <TextInput
                name="createPageButtonLabel"
                label={labels.createPageButtonLabel ?? 'Editar texto do botão de nova página'}
                placeholder={labels.createPageButtonPlaceholder ?? 'Deixe em branco para mostrar só o +'}
                maxLength={80}
                rules={{ setValueAs: (value: string) => value.trim() }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur()
                }}
              />
            </div>
          </FormProvider>
        )}
        {hasDefaultPageTemplate && <div>
          <Chip className="border-divider bg-contrast"
            onRemove={templateWritePending ? undefined : onRemoveDefaultPageTemplate}
            removeLabel={labels.removeDefaultPageTemplate ?? 'Remover modelo padrão'}>
            <span className="truncate"><DatabaseMentionText value={defaultPageTemplateTitle ?? labels.defaultPageTemplate ?? 'Modelo padrão'} /></span>
          </Chip>
        </div>}
        <ViewSettingsForm type={viewKind} settings={settings} onChange={onSettingsChange ?? (() => {})}
          board={board} onBoardChange={onBoardChange}
          columns={columns} calendar={calendar} onCalendarChange={onCalendarChange}
          calendarLabels={{ dateProperty: labels.dateProperty ?? 'Propriedade de data', colorProperty: labels.colorProperty ?? 'Propriedade de cor', defaultColor: labels.defaultColor ?? 'Automática (primeira seleção)', showPropertyLabels: labels.showPropertyLabels ?? 'Mostrar nomes das propriedades' }}
          calendarPropertyIds={calendarPropertyIds} onCalendarPropertyIdsChange={onCalendarPropertyIdsChange}
          gridPropertyIds={gridPropertyIds} onGridPropertyIdsChange={onGridPropertyIdsChange}
          gridShowPropertyLabels={gridShowPropertyLabels} onGridShowPropertyLabelsChange={onGridShowPropertyLabelsChange}
          gridShowPropertyLabelsLabel={labels.showPropertyLabels}
          calendarPropertyLabels={{ trigger: labels.visibleProperties ?? 'Propriedades visíveis', search: labels.searchColumns, empty: labels.noColumns, drag: labels.dragProperty ?? 'Reordenar propriedade', select: labels.selectProperty ?? 'Mostrar propriedade', priority: labels.priority, clear: labels.hideAllProperties ?? 'Ocultar todas' }}
          form={form}
          onFormChange={onFormChange}
          heatmap={heatmap}
          onHeatmapChange={onHeatmapChange}
          formLabels={{
            flow: labels.formFlow ?? 'Fluxo para enviar',
            buttonLabel: labels.formButtonLabel ?? 'Texto do botão',
            buttonIcon: labels.formButtonIcon ?? 'Ícone do botão',
            iconPicker: labels.formIconPicker ?? {
              choose: 'Escolher ícone', search: 'Buscar ícone',
              empty: 'Nenhum ícone encontrado', loading: 'Carregando ícones…',
              loadMore: 'Carregar mais',
            },
          }} />
        {canManageColumnLocks && currentUserId && (onColumnLockChange || onViewViewersChange) ? (
          <AccessSettings
            columns={columns}
            locks={columnLocks}
            editors={columnLockEditors}
            // A FormView já expõe o bloqueio inline em cada campo.
            onLockChange={viewKind === 'form' ? undefined : onColumnLockChange}
            views={views}
            viewers={viewViewers}
            onViewersChange={onViewViewersChange}
            currentUserId={currentUserId}
            tab={accessTab}
            onTabChange={setAccessTab}
            focusRequest={presetsOpen ? accessRequest : undefined}
            labels={{
              tabs: labels.accessTabs ?? 'Acesso',
              lockTab: labels.columnLockTab ?? 'Bloquear edição',
              lockDescription: labels.columnLocksDescription ?? 'Aplica-se a todas as views desta database.',
              lockSearch: labels.columnLockSearch ?? 'Buscar pessoa',
              lockEmpty: labels.columnLockEmpty ?? 'Nenhum editor disponível',
              lockAllowed: labels.columnLockAllowed ?? 'Pode editar',
              locked: labels.columnLocked ?? 'Coluna bloqueada',
              viewersTab: labels.viewersTab ?? 'Quem pode ver?',
              viewersDescription: labels.viewersDescription ?? 'Escolha quem vê cada visualização na listagem. Quem não estiver na lista não verá a aba.',
              viewersSearch: labels.viewersSearch ?? 'Buscar pessoa',
              viewersEmpty: labels.viewersEmpty ?? 'Nenhuma pessoa disponível',
              viewersAllowed: labels.viewersAllowed ?? 'Pode ver',
              restricted: labels.viewRestricted ?? 'Visualização restrita',
            }}
          />
        ) : null}
      </div>
    </Drawer>
  )

  return <div className="grid min-w-0 gap-2 px-4 py-1">
    <div data-view-toolbar-row className={cn('flex min-w-0 items-start justify-between gap-2', (viewKind === 'form' || viewKind === 'dashboard') && 'flex-wrap')}>
      <div data-view-toolbar-controls className={cn('flex min-h-10 min-w-0 flex-wrap items-center gap-2', (viewKind === 'form' || viewKind === 'dashboard') ? 'flex-auto' : 'flex-1')}>
        {mobile && mobileViewSelect ? (
          <div className="flex min-w-0 max-w-full items-center gap-2">
            {mobileViewSelect}
            {drawer}
          </div>
        ) : drawer}
        {onSetDefaultPageTemplate && <Button type="button" variant="outlined"
          disabled={templateWritePending || selectedPageIsDefaultTemplate} onClick={onSetDefaultPageTemplate}>
          {labels.setDefaultPageTemplate ?? 'Definir como padrão'}
        </Button>}
        {!mobile && renderControls(false)}
      </div>
      {viewKind === 'form' ? (
        <div data-view-toolbar-actions className="ml-auto flex min-h-10 min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
          {!mobile && syncStatus && <DatabaseViewSyncStatus status={syncStatus} />}
          <div ref={formHeaderPortalRef} className="min-h-9" data-form-view-header-controls />
          {formHeaderAction}
        </div>
      ) : viewKind === 'dashboard' ? (
        <div data-view-toolbar-actions className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
          {!mobile && syncStatus && <DatabaseViewSyncStatus status={syncStatus} />}
          <div ref={dashboardHeaderPortalRef} className="min-w-0" />
        </div>
      ) : mobile ? (canCreate ? renderCreateButton() : null) : (canCreate || syncStatus) && (
        <div data-view-toolbar-actions className="flex min-h-10 min-w-0 max-w-[48%] shrink-0 items-center gap-2">
          {syncStatus ? <DatabaseViewSyncStatus status={syncStatus} /> : null}
          {canCreate && renderCreateButton()}
        </div>
      )}
    </div>
    {!mobile && renderFilterRow()}
  </div>
}
