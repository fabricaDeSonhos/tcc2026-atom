/**
 * Adaptador entre a API do Cub's e o modelo de dados da lib `cubs-database`.
 *
 * A lib é agnóstica ao backend de propósito (ver `types.ts` dela): fala em
 * `settings` / `headerCols` / `rows`. O backend fala em páginas ligadas por
 * `page_edges` (parent → child), colunas e valores envelopados. A tradução mora
 * AQUI, e só aqui — a lib não conhece a API, e a API não conhece a lib.
 *
 * O modelo é RECURSIVO: não existe tipo especial de página "raiz". Qualquer
 * página pode ser parent de outras, e é isso que uma base É — uma página cujas
 * FILHAS são as linhas. Todas as rotas abaixo aceitam o id de qualquer página:
 *
 *   GET /pages/:id                → `data` guarda as views  → settings
 *   GET /pages/parent/:id/columns → definição das colunas   → headerCols
 *   GET /pages/:id/page           → filhas + valores        → rows
 *
 * Por que as colunas NÃO saem do dataset: o JOIN de `/pages/:id/page` parte dos
 * VALORES (`page_columns_values`), então uma coluna recém-criada — ainda sem
 * nenhum valor preenchido — simplesmente não aparece ali. `/columns` é a fonte
 * da verdade; o dataset entra só com os valores.
 */
import type {
  ColumnDataType,
  ColumnMask,
  ColumnOption,
  CatalogIcon,
  CurrencyCode,
  DataViewKind,
  DataViewSettings,
  DataViewType,
  FlowConditionOperator,
  FlowDefinition,
  FlowDefinitionV2,
  FlowNode,
  FlowStepV2,
  FormViewConfig,
  HeatmapConfig,
  HeaderCol,
  NumberFormat,
  OptionColor,
  PageTitleColumn,
  PublicKeyMetadata,
  RelationConfig,
  RollupConfig,
  RollupResult,
  RowData,
  ViewFiltersV2,
} from 'cubs-database'
import {
  emptyViewFilters,
  parseBoardConfig,
  parseFormFieldPresentation,
  parseFormVisibilityRules,
  getFilterCondition,
  isDataViewKind,
  parsePublicKeyMetadata,
  parseViewFilters,
  reconcilePublicKeys,
} from 'cubs-database'
import { OPTION_COLORS } from 'cubs-components'

// --- Formato cru das respostas da API ---

export type ApiColumnType = ColumnDataType

/** Opção de uma coluna `select`; o valor da célula é o `id` dela, não o texto. */
export interface ApiSelectOption {
  id: string
  value: string
  color?: string
  publicKey?: PublicKeyMetadata
}

export interface ApiPageColumnData {
  formula?: HeaderCol['formula']
  flowButton?: { label: string | null; icon: string }
  options?: ApiSelectOption[]
  format?: 'percentage' | 'currency'
  currency?: string
  mask?: string
  publicKey?: PublicKeyMetadata
  flow?: unknown
  relation?: RelationConfig
  rollup?: RollupConfig
  rollupResult?: RollupResult
}

/** GET /pages/parent/:id/columns */
export interface ApiPageColumn {
  id: string
  name: string | null
  type: ApiColumnType
  data: ApiPageColumnData | null
  parent_id: string | null
}

/** GET /pages/:id (e /workspaces/:id/page_root, que devolve a mesma forma) */
export interface ApiPage {
  id: string
  title: string | null
  data: Record<string, unknown> | null
  owner_id: string
  /** `CURRENT_TIMESTAMP` do rqlite no momento da criação. */
  created_at: string
  /** `CURRENT_TIMESTAMP` do rqlite, serializado pela API. */
  updated_at: string
  /** Calculado em GET /pages/:id; escritas e page_root podem omitir o campo. */
  latest_updated_at?: string | null
}

/**
 * Célula do dataset. `row_data` e `column_data` chegam como STRING JSON — são
 * produto de `json_object()` no SQLite, não passam pelo desserializador do
 * Model — então exigem parse antes de qualquer uso.
 */
export interface ApiDatasetCell {
  row_id: string | null
  /** Envelope `{"value":<T>}` serializado. */
  row_data: string | null
  column_name: string | null
  column_type: ApiColumnType | null
  /** `PageColumnData` serializado (options do select, format do numeric). */
  column_data: string | null
}

/** GET /pages/:id/page — uma entrada por página-filha. */
export interface ApiDatasetRow {
  page_id: string
  page_title: string | null
  /** Indexado pelo id da coluna. Filha sem nenhum valor vem `{}`. */
  page_columns: Record<string, ApiDatasetCell>
}

// --- Constantes do adaptador ---

/**
 * Id da coluna sintética do título. `pages.title` é campo da própria página, e
 * não uma `page_columns` — mas na tabela ele é a primeira coluna, como qualquer
 * outra. O id é propositalmente NÃO-ULID (tem `_`, e 10 chars): jamais colide
 * com o id de uma coluna real, e dá para reconhecê-lo em `orderedHeaderCols`.
 */
export const TITLE_COLUMN_ID = 'page_title'

/**
 * View usada quando a página ainda não tem nenhuma salva em `data` — o caso de
 * toda página que acabou de virar parent de outra. ULID FIXO (não gerado em
 * runtime) porque ele é a identidade da tab: gerar um novo a cada parse
 * trocaria a view ativa a cada refetch.
 */
export const FALLBACK_VIEW_ID = '01KXVZ0000FALLBACKTABLE001'

const COLUMN_TYPES: readonly ColumnDataType[] = ['text', 'numeric', 'select', 'multi-select', 'date', 'checkbox', 'flow', 'relation', 'extract_as', 'formula']

// --- Helpers de desserialização (tolerantes: dado ruim vira ausência) ---

/** Faz parse de um JSON que pode vir como string, objeto ou lixo. */
function parseJsonObject<T>(raw: unknown): T | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'object') return raw as T
  if (typeof raw !== 'string') return null
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as T) : null
  } catch {
    return null
  }
}

/**
 * Extrai o valor "nu" do envelope `{"value":<T>}`. O envelope é a convenção do
 * backend (`VALUE_CODECS`) para guardar qualquer tipo numa coluna TEXT — do
 * lado de cá ele não interessa a ninguém, some no parse.
 */
function decodeEnvelope(rawData: string | null): unknown {
  const envelope = parseJsonObject<{ value?: unknown }>(rawData)
  return envelope?.value
}

function isColumnType(value: unknown): value is ColumnDataType {
  return COLUMN_TYPES.includes(value as ColumnDataType)
}

const COLUMN_MASKS: readonly ColumnMask[] = ['cpf', 'cep', 'phone-br', 'date', 'email']

function isColumnMask(value: unknown): value is ColumnMask {
  return COLUMN_MASKS.includes(value as ColumnMask)
}

const FLOW_OPERATORS: readonly FlowConditionOperator[] = [
  'equals', 'not_equals', 'contains', 'greater_than', 'less_than', 'is_empty', 'is_not_empty',
]

function flowEmailConfig(config: Record<string, unknown>) {
  if (typeof config.to !== 'string' || typeof config.subject !== 'string' || typeof config.body !== 'string') return null
  return {
    to: config.to, subject: config.subject, body: config.body,
    ...(typeof config.attachPagePdf === 'boolean' && { attachPagePdf: config.attachPagePdf }),
    ...(typeof config.pdfIncludePageTitle === 'boolean' && { pdfIncludePageTitle: config.pdfIncludePageTitle }),
    ...(config.pdfTemplate === 'page' && { pdfTemplate: 'page' as const }),
    ...(config.pdfTemplate === 'parent' && { pdfTemplate: 'parent' as const }),
  }
}

/** Fronteira tolerante da definição; a API continuará sendo a autoridade. */
export function parseFlowDefinition(raw: unknown): FlowDefinition | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const value = raw as Record<string, unknown>
  const trigger = value.trigger as Record<string, unknown> | undefined
  if (trigger?.type !== 'manual' || !Array.isArray(value.nodes)) return undefined

  if (value.version === 2) {
    const parseStep = (rawStep: unknown): FlowStepV2 | null => {
      if (!rawStep || typeof rawStep !== 'object' || Array.isArray(rawStep)) return null
      const step = rawStep as Record<string, unknown>
      const config = step.config as Record<string, unknown> | undefined
      if (typeof step.id !== 'string' || !config) return null
      if (step.type === 'email') {
        const email = flowEmailConfig(config)
        return email && { id: step.id, type: 'email', config: email }
      }
      if (step.type === 'create_alert'
        && Array.isArray(config.recipientIds)
        && config.recipientIds.every((id): id is string => typeof id === 'string')
        && typeof config.title === 'string'
        && typeof config.message === 'string') {
        return {
          id: step.id, type: 'create_alert',
          config: { recipientIds: config.recipientIds, title: config.title, message: config.message },
        }
      }
      if (step.type === 'set_value' && typeof config.columnId === 'string') {
        return { id: step.id, type: 'set_value', config: { columnId: config.columnId, value: config.value } }
      }
      if (step.type === 'switch'
        && typeof config.columnId === 'string'
        && typeof config.operator === 'string'
        && FLOW_OPERATORS.includes(config.operator as FlowConditionOperator)
        && Array.isArray(config.whenTrue)
        && Array.isArray(config.whenFalse)) {
        const whenTrue = config.whenTrue.map(parseStep)
        const whenFalse = config.whenFalse.map(parseStep)
        if (whenTrue.some((step) => !step) || whenFalse.some((step) => !step)) return null
        const operator = config.operator as FlowConditionOperator
        if (!['is_empty', 'is_not_empty'].includes(operator) && config.value === undefined) return null
        return {
          id: step.id,
          type: 'switch',
          config: {
            columnId: config.columnId,
            operator,
            ...(!['is_empty', 'is_not_empty'].includes(operator) && { value: config.value }),
            whenTrue: whenTrue as FlowStepV2[],
            whenFalse: whenFalse as FlowStepV2[],
          },
        }
      }
      return null
    }
    if (value.nodes.length < 2) return undefined
    const start = value.nodes[0] as Record<string, unknown> | undefined
    const callback = value.nodes.at(-1) as Record<string, unknown> | undefined
    const startConfig = start?.config as Record<string, unknown> | undefined
    const callbackConfig = callback?.config as Record<string, unknown> | undefined
    if (start?.type !== 'start' || typeof start.id !== 'string' || !startConfig
      || callback?.type !== 'callback' || typeof callback.id !== 'string' || !callbackConfig
      || (callbackConfig.message !== undefined && typeof callbackConfig.message !== 'string')) return undefined
    const steps = value.nodes.slice(1, -1).map(parseStep)
    if (steps.some((step) => !step)) return undefined
    return {
      version: 2,
      trigger: { type: 'manual' },
      nodes: [
        { id: start.id, type: 'start', config: {} },
        ...(steps as FlowStepV2[]),
        { id: callback.id, type: 'callback', config: { ...(typeof callbackConfig.message === 'string' && { message: callbackConfig.message }) } },
      ],
    } satisfies FlowDefinitionV2
  }

  if (value.version !== 1) return undefined

  const nodes: FlowNode[] = []
  for (const rawNode of value.nodes) {
    if (!rawNode || typeof rawNode !== 'object' || Array.isArray(rawNode)) return undefined
    const node = rawNode as Record<string, unknown>
    const config = node.config as Record<string, unknown> | undefined
    if (typeof node.id !== 'string' || !config) return undefined
    if (node.type === 'start' && typeof config.nextNodeId === 'string') {
      nodes.push({ id: node.id, type: 'start', config: { nextNodeId: config.nextNodeId } })
    } else if (node.type === 'email' && typeof config.nextNodeId === 'string') {
      const email = flowEmailConfig(config)
      if (!email) return undefined
      nodes.push({ id: node.id, type: 'email', config: { ...email, nextNodeId: config.nextNodeId } })
    } else if (node.type === 'set_value' && typeof config.columnId === 'string' && typeof config.nextNodeId === 'string') {
      nodes.push({ id: node.id, type: 'set_value', config: { columnId: config.columnId, value: config.value, nextNodeId: config.nextNodeId } })
    } else if (node.type === 'switch' && typeof config.left === 'string' && typeof config.operator === 'string' && FLOW_OPERATORS.includes(config.operator as FlowConditionOperator) && typeof config.trueTargetId === 'string' && typeof config.falseTargetId === 'string') {
      nodes.push({ id: node.id, type: 'switch', config: { left: config.left, operator: config.operator as FlowConditionOperator, ...(config.right !== undefined && { right: config.right }), trueTargetId: config.trueTargetId, falseTargetId: config.falseTargetId } })
    } else if (node.type === 'callback' && (config.message === undefined || typeof config.message === 'string')) {
      nodes.push({ id: node.id, type: 'callback', config: { ...(typeof config.message === 'string' && { message: config.message }) } })
    } else return undefined
  }
  return { version: 1, trigger: { type: 'manual' }, nodes }
}

// --- Colunas ---

function isOptionColor(value: unknown): value is OptionColor {
  return OPTION_COLORS.includes(value as OptionColor)
}

/** API → lib: `value` vira `label`; cor fora do vocabulário vira ausência. */
function toColumnOptions(options: ApiSelectOption[]): ColumnOption[] {
  return reconcilePublicKeys(
    options.map((option) => ({
      value: option,
      label: option.value,
      metadata: parsePublicKeyMetadata(option.publicKey),
    })),
    'opcao',
  ).map(({ value: option, publicKey }) => ({
      id: option.id,
      label: option.value,
      publicKey,
      ...(isOptionColor(option.color) && { color: option.color }),
    }))
}

/**
 * Mapa `columnId → options` das colunas `select`, montado a partir das
 * definições canônicas e completado com o `column_data` que vem embutido no
 * dataset (fallback para coluna cujo /columns veio sem options).
 */
function buildColumnOptions(
  columns: ApiPageColumn[],
  dataset: ApiDatasetRow[],
): Map<string, ColumnOption[]> {
  const optionsByColumn = new Map<string, ColumnOption[]>()

  const register = (columnId: string, options: ApiSelectOption[] | undefined) => {
    if (!options?.length || optionsByColumn.has(columnId)) return
    optionsByColumn.set(columnId, toColumnOptions(options))
  }

  for (const column of columns) {
    if (column.type === 'select' || column.type === 'multi-select') register(column.id, column.data?.options)
  }

  for (const row of dataset) {
    for (const [columnId, cell] of Object.entries(row.page_columns)) {
      if (cell?.column_type !== 'select' && cell?.column_type !== 'multi-select') continue
      register(columnId, parseJsonObject<ApiPageColumnData>(cell.column_data)?.options)
    }
  }

  return optionsByColumn
}

/**
 * Colunas da tabela, com a coluna sintética de TÍTULO na frente — é ela que
 * carrega o `page_title` de cada filha e serve de âncora visual da linha.
 *
 * As colunas `select` levam as `options` junto (id → label/cor): é a lib quem
 * resolve o id guardado na célula na hora de renderizar — o parse NÃO traduz
 * mais o valor. `numeric` leva o `format`, que vira a máscara do editor.
 *
 * `titleLabel` é injetado por quem chama (o texto de tela vem do i18n do app;
 * este módulo não decide idioma). O `dataset` entra só como fallback de
 * options (coluna cujo /columns veio sem elas).
 */
export function parseHeaderCols(
  columns: ApiPageColumn[],
  titleLabel: string,
  dataset: ApiDatasetRow[] = [],
): HeaderCol[] {
  const reconciledColumnScope = reconcilePublicKeys(
    [
      ...columns.map((column) => ({
        value: column.id,
        label: column.name ?? '',
        metadata: parsePublicKeyMetadata(column.data?.publicKey),
      })),
      { value: TITLE_COLUMN_ID, label: titleLabel, metadata: null },
    ],
    'coluna',
  )
  const titlePublicKey = reconciledColumnScope.at(-1)!.publicKey
  const titleColumn: HeaderCol = {
    id: TITLE_COLUMN_ID,
    key: 'title',
    title: titleLabel,
    type: 'text',
    publicKey: titlePublicKey,
  }
  const optionsByColumn = buildColumnOptions(columns, dataset)

  const dataColumns = columns.map((column, index) => {
    const publicKey = reconciledColumnScope[index]!.publicKey
    const options = optionsByColumn.get(column.id)
    const resolvedFormat = column.type === 'extract_as' ? column.data?.rollupResult?.format : column.data?.format
    const format: NumberFormat | undefined =
      resolvedFormat === 'percentage' || resolvedFormat === 'currency'
        ? resolvedFormat
        : undefined
    // currency/mask só entram se estiverem no vocabulário — lixo vira ausência,
    // como o format. São config PRESERVADO: podem vir junto de um tipo que não
    // os usa (a troca de tipo não-destrutiva do backend), e o render decide.
    const resolvedCurrency = column.type === 'extract_as' ? column.data?.rollupResult?.currency : column.data?.currency
    const currency: CurrencyCode | undefined = resolvedCurrency === 'BRL' ? 'BRL' : undefined
    const mask = isColumnMask(column.data?.mask) ? column.data.mask : undefined
    const flow = parseFlowDefinition(column.data?.flow)
    const button = column.data?.flowButton
    const flowButton = button && (button.label === null || typeof button.label === 'string') && typeof button.icon === 'string'
      ? { label: button.label, icon: button.icon } : undefined

    return {
      id: column.id,
      title: column.name ?? '',
      publicKey,
      // O type declarado manda; um valor fora do vocabulário da lib cai na
      // inferência dela (HeaderCol.type ausente), em vez de virar tipo inválido.
      ...(isColumnType(column.type) && { type: column.type }),
      ...(options && { options }),
      ...(format && { format }),
      ...(currency && { currency }),
      ...(mask && { mask }),
      ...(flow && { flow }),
      ...(flowButton && { flowButton }),
      ...(column.data?.formula?.version === 1 && typeof column.data.formula.source === 'string' && { formula: column.data.formula }),
      ...(column.data?.relation?.version === 1 && typeof column.data.relation.targetDatabaseId === 'string' && { relation: column.data.relation }),
      ...(column.data?.rollup?.version === 1 && typeof column.data.rollup.relationColumnId === 'string' && { rollup: column.data.rollup }),
      ...(column.data?.rollupResult?.type === 'numeric' && { rollupResult: column.data.rollupResult }),
    }
  })

  return [titleColumn, ...dataColumns]
}

// --- Linhas ---

/**
 * Linhas da tabela: uma por página-filha. O `page_title` vira a célula da
 * coluna sintética; as demais saem de `page_columns`, com o envelope desfeito.
 *
 * Os valores passam CRUS — inclusive o `select`, que guarda o ULID da option:
 * a tradução id → label/cor virou responsabilidade de render da lib, que tem
 * as `options` na coluna (ver `parseHeaderCols`). É o que permite EDITAR a
 * célula: o editor precisa do id para saber qual option está ativa, e o commit
 * grava id, não texto. `date` é mantido na string ISO como veio (inclusive o
 * range `início@fim`) — formatar data é apresentação, e é a lib quem decide.
 *
 * Célula ausente é DIFERENTE de célula vazia (a lib desenha um espaço em vez de
 * um valor enganoso — um checkbox desmarcado, por exemplo), então só entra no
 * mapa a chave que realmente tem valor.
 */
export function parseRows(dataset: ApiDatasetRow[]): RowData[] {
  return dataset.map((row) => {
    const cells: RowData['cells'] = {}

    if (row.page_title !== null && row.page_title !== undefined) {
      cells[TITLE_COLUMN_ID] = { value: row.page_title }
    }

    for (const [columnId, cell] of Object.entries(row.page_columns)) {
      if (!cell) continue

      const value = decodeEnvelope(cell.row_data)
      if (value !== undefined) cells[columnId] = { value }
    }

    return { id: row.page_id, cells }
  })
}

// --- Views (settings) ---

function isViewKind(value: unknown): value is DataViewKind {
  return isDataViewKind(value)
}

/** Só entram larguras numéricas finitas — a lib clampa a faixa depois. */
function parseColumnWidths(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const widths = Object.entries(raw as Record<string, unknown>).filter(
    (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]),
  )
  return widths.length > 0 ? Object.fromEntries(widths) : undefined
}

/** Lista de ids (strings) vinda de um campo livre; lixo é filtrado. */
function parseIdList(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []
}

/**
 * Config por view da coluna mestra. `key: title` é deliberadamente explícito:
 * o nome exibido pode mudar, mas a coluna continua apontando para `pages.title`.
 */
function parsePageTitleColumn(raw: unknown): PageTitleColumn | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const candidate = raw as Record<string, unknown>
  if (candidate.key !== 'title' || typeof candidate.column_name !== 'string') return undefined

  const mask = isColumnMask(candidate.mask) ? candidate.mask : undefined
  return {
    key: 'title',
    column_name: candidate.column_name,
    publicKey:
      parsePublicKeyMetadata(candidate.publicKey) ??
      reconcilePublicKeys(
        [{ value: null, label: candidate.column_name }],
        'coluna',
      )[0]!.publicKey,
    ...(mask && { mask }),
  }
}

const FORM_ICON_PATTERN = /^(?:cuida|lucide):[a-z0-9][a-z0-9-]*$/i

function parseFormViewConfig(raw: unknown): FormViewConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const candidate = raw as Record<string, unknown>
  const submitButton = candidate.submitButton
  if (
    candidate.version !== 1 ||
    typeof candidate.flowColumnId !== 'string' ||
    !submitButton ||
    typeof submitButton !== 'object'
  ) {
    return undefined
  }
  const button = submitButton as Record<string, unknown>
  const label = typeof button.label === 'string' ? button.label.trim() : ''
  const icon = button.icon
  const hiddenFieldIds = Array.isArray(candidate.hiddenFieldIds)
    ? [...new Set(candidate.hiddenFieldIds.filter((id): id is string => typeof id === 'string'))]
    : undefined
  const requiredFieldIds = Array.isArray(candidate.requiredFieldIds)
    ? [...new Set(candidate.requiredFieldIds.filter((id): id is string => typeof id === 'string'))]
    : undefined
  const visibilityRules = parseFormVisibilityRules(candidate.visibilityRules)
  const fieldPresentation = Object.fromEntries(Object.entries(
    candidate.fieldPresentation && typeof candidate.fieldPresentation === 'object' ? candidate.fieldPresentation : {},
  ).flatMap(([id, rawSetting]) => {
    const setting = parseFormFieldPresentation(rawSetting)
    return setting ? [[id, setting]] : []
  }))
  if (
    !label ||
    (icon !== null && (typeof icon !== 'string' || !FORM_ICON_PATTERN.test(icon)))
  ) {
    return undefined
  }
  return {
    version: 1,
    flowColumnId: candidate.flowColumnId,
    ...(hiddenFieldIds && { hiddenFieldIds }),
    ...(requiredFieldIds && { requiredFieldIds }),
    ...(Object.keys(fieldPresentation).length && { fieldPresentation }),
    ...(visibilityRules?.length && { visibilityRules }),
    submitButton: { label, icon: icon as CatalogIcon | null },
  }
}

function parseHeatmapConfig(raw: unknown): HeatmapConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const value = raw as Record<string, unknown>
  const period = value.period
  const checkboxColumnIds = value.version === 1 ? [value.checkboxColumnId] : value.checkboxColumnIds
  if ((value.version !== 1 && value.version !== 2) || typeof value.dateColumnId !== 'string'
    || !Array.isArray(checkboxColumnIds) || !checkboxColumnIds.length
    || !checkboxColumnIds.every((id): id is string => typeof id === 'string' && id.length > 0)
    || new Set(checkboxColumnIds).size !== checkboxColumnIds.length
    || !period || typeof period !== 'object' || Array.isArray(period)) return undefined
  const parsedPeriod = period as Record<string, unknown>
  if (parsedPeriod.mode === 'year') {
    return { version: 2, dateColumnId: value.dateColumnId, checkboxColumnIds, period: { mode: 'year' } }
  }
  const count = parsedPeriod.monthCount
  if (parsedPeriod.mode !== 'months' || typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 12) return undefined
  return { version: 2, dateColumnId: value.dateColumnId, checkboxColumnIds,
    period: { mode: 'months', monthCount: count as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 } }
}

/** Allowlist vazia ou malformada equivale a "todos veem". */
function parseViewViewers(raw: unknown): DataViewType['viewers'] {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { userIds?: unknown }).userIds)) return undefined
  const userIds = [...new Set((raw as { userIds: unknown[] }).userIds.filter((id): id is string => typeof id === 'string'))]
  return userIds.length ? { userIds } : undefined
}

/** Uma entrada de `page.data` só vira view se tiver o formato esperado. */
function parseView(raw: unknown): DataViewType | null {
  if (!raw || typeof raw !== 'object') return null
  const candidate = raw as Record<string, unknown>
  if (candidate.deletedAt != null) return null
  if (!isViewKind(candidate.view)) return null
  const savedName = typeof candidate.name === 'string' ? candidate.name : ''
  const name = candidate.view === 'dashboard' ? savedName.replace(/^pages\.app\.cubs-database\.views\.dashboard(?= \d+$|$)/, 'Dashboard') : savedName

  const columnWidths = parseColumnWidths(candidate.columnWidths)
  const orderedRows = parseIdList(candidate.orderedRows)
  const gridPropertyIds = parseIdList(candidate.gridPropertyIds)
  const calendarPropertyIds = parseIdList(candidate.calendarPropertyIds)
  const title = parsePageTitleColumn(candidate.title)
  const filters = parseViewFilters(candidate.filters as string | ViewFiltersV2 | null | undefined)
  const form = parseFormViewConfig(candidate.form)
  const heatmap = parseHeatmapConfig(candidate.heatmap)
  const dashboard = candidate.dashboard && typeof candidate.dashboard === 'object'
    && (candidate.dashboard as DataViewType['dashboard'])?.version === 1
    ? candidate.dashboard as NonNullable<DataViewType['dashboard']> : undefined
  const rankConfig = candidate.rowOrder as { version?: unknown; revision?: unknown } | null | undefined
  const rowOrder: DataViewType['rowOrder'] = rankConfig?.version === 2 && typeof rankConfig.revision === 'number' && Number.isSafeInteger(rankConfig.revision) && rankConfig.revision >= 0 ? { version: 2, revision: rankConfig.revision } : undefined

  return {
    view: candidate.view,
    ...(typeof candidate.order === 'number' && Number.isInteger(candidate.order) && candidate.order >= 0
      ? { order: candidate.order }
      : {}),
    name,
    ...(parseViewViewers(candidate.viewers) && { viewers: parseViewViewers(candidate.viewers) }),
    ...(typeof candidate.createPageButtonLabel === 'string' && { createPageButtonLabel: candidate.createPageButtonLabel.trim() }),
    ...((candidate.defaultPageTemplateId === null ||
      (typeof candidate.defaultPageTemplateId === 'string' && /^[0-9A-HJKMNP-TV-Z]{26}$/i.test(candidate.defaultPageTemplateId))) &&
      { defaultPageTemplateId: candidate.defaultPageTemplateId }),
    urlKey:
      parsePublicKeyMetadata(candidate.urlKey) ??
      reconcilePublicKeys(
        [{ value: null, label: savedName }],
        'view',
      )[0]!.publicKey,
    filters,
    ...(title && { title }),
    orderedHeaderCols: parseIdList(candidate.orderedHeaderCols),
    // Ausente e vazio são a MESMA coisa na leitura (ordem natural), então o
    // campo só entra quando tem conteúdo — snapshot enxuto.
    ...(orderedRows.length > 0 && { orderedRows }),
    ...(rowOrder && { rowOrder }),
    ...(columnWidths && { columnWidths }),
    ...(typeof candidate.tileSize === 'string' && ['small', 'medium', 'large'].includes(candidate.tileSize) && {
      tileSize: candidate.tileSize as NonNullable<DataViewType['tileSize']>,
    }),
    ...(Array.isArray(candidate.gridPropertyIds) && { gridPropertyIds }),
    ...(typeof candidate.gridShowPropertyLabels === 'boolean' && { gridShowPropertyLabels: candidate.gridShowPropertyLabels }),
    ...(typeof candidate.dateColumnId === 'string' && { dateColumnId: candidate.dateColumnId }),
    ...((typeof candidate.colorColumnId === 'string' || candidate.colorColumnId === null) && { colorColumnId: candidate.colorColumnId }),
    ...(Array.isArray(candidate.calendarPropertyIds) && { calendarPropertyIds }),
    ...(typeof candidate.calendarShowPropertyLabels === 'boolean' && { calendarShowPropertyLabels: candidate.calendarShowPropertyLabels }),
    ...(form && { form }),
    ...(heatmap && { heatmap }),
    ...(dashboard && { dashboard }),
    ...(parseBoardConfig(candidate.board) && { board: parseBoardConfig(candidate.board) }),
  }
}

/**
 * Views salvas em `pages.data` — o Record `{ [ulid]: view }` que a lib consome
 * como tabs. `data` é um campo livre da página, então entradas que não têm cara
 * de view são DESCARTADAS em silêncio: elas podem ser qualquer outra coisa que
 * o app venha a guardar ali, e não devem virar uma tab quebrada.
 */
export function parseViewSettings(
  data: Record<string, unknown> | null | undefined,
  titleLabel?: string,
): DataViewSettings {
  if (!data) return {}

  const parsedEntries: [string, DataViewType][] = []
  for (const [viewId, raw] of Object.entries(data)) {
    const view = parseView(raw)
    if (view) {
      parsedEntries.push([viewId,
        view.title || titleLabel === undefined
          ? view
          : {
              ...view,
              // Snapshot legado: materializa em memória a identidade
              // canônica. A próxima personalização a persistirá junto.
              title: {
                key: 'title',
                column_name: titleLabel,
                publicKey: reconcilePublicKeys(
                  [{ value: null, label: titleLabel }],
                  'coluna',
                )[0]!.publicKey,
              },
            }
      ])
    }
  }

  parsedEntries.sort((left, right) =>
    (left[1].order ?? Number.MAX_SAFE_INTEGER) - (right[1].order ?? Number.MAX_SAFE_INTEGER),
  )

  const keys = reconcilePublicKeys(
    parsedEntries.map(([viewId, view]) => ({
      value: [viewId, view] as const,
      label: view.name,
      metadata: view.urlKey,
    })),
    'view',
  )
  return Object.fromEntries(
    keys.map(({ value: [viewId, view], publicKey }) => [
      viewId,
      { ...view, urlKey: publicKey },
    ]),
  )
}

/** View mínima para uma base que ainda não tem nenhuma salva. */
export function createFallbackViewSettings(
  headerCols: HeaderCol[],
  name: string,
): DataViewSettings {
  const titleColumn = headerCols.find((column) => column.key === 'title')
  return {
    [FALLBACK_VIEW_ID]: {
      view: 'table',
      order: 0,
      name,
      urlKey: reconcilePublicKeys([{ value: null, label: name }], 'view')[0]!.publicKey,
      filters: emptyViewFilters(),
      ...(titleColumn && {
        title: {
          key: 'title',
          column_name: titleColumn.title,
          publicKey:
            titleColumn.publicKey ??
            reconcilePublicKeys([{ value: null, label: titleColumn.title }], 'coluna')[0]!
              .publicKey,
          ...(titleColumn.mask && { mask: titleColumn.mask }),
        },
      }),
      orderedHeaderCols: headerCols.map((column) => column.id),
    },
  }
}

// --- Composição ---

export interface ParsedDatabase {
  pageTitle?: string | null
  settings: DataViewSettings
  headerCols: HeaderCol[]
  rows: RowData[]
  /** Snapshot legado/inconsistente que requer o reconcile idempotente da API. */
  needsFilterKeyReconcile?: boolean
}

export interface ParseDatabaseInput {
  page: ApiPage
  columns: ApiPageColumn[]
  dataset: ApiDatasetRow[]
  /** Rótulo da coluna sintética de título (vem do i18n do app). */
  titleLabel: string
  /** Nome da tab quando a base ainda não tem view salva (vem do i18n). */
  fallbackViewName: string
}

function publicKeyScopeNeedsReconcile<T>(
  values: readonly { value: T; label: string; metadata: PublicKeyMetadata | null }[],
  fallback: 'coluna' | 'opcao' | 'view',
): boolean {
  return reconcilePublicKeys(values, fallback).some((entry) => entry.repaired)
}

function rawViewEntries(data: Record<string, unknown> | null | undefined) {
  return Object.entries(data ?? {}).filter((entry): entry is [string, Record<string, unknown>] => {
    const value = entry[1]
    return Boolean(value && typeof value === 'object' && !Array.isArray(value) && (value as Record<string, unknown>).deletedAt == null && isViewKind((value as Record<string, unknown>).view))
  })
}

/**
 * Detecta o upgrade necessário sem bloquear a primeira pintura. O reconcile
 * do servidor continua sendo a autoridade e é idempotente; esta função só
 * decide se deve agendá-lo uma vez depois do load.
 */
export function needsFilterKeyReconcile(
  page: ApiPage,
  columns: ApiPageColumn[],
): boolean {
  const views = rawViewEntries(page.data)
  if (
    publicKeyScopeNeedsReconcile(
      views.map(([id, view]) => ({
        value: id,
        label: typeof view.name === 'string' ? view.name : '',
        metadata: parsePublicKeyMetadata(view.urlKey),
      })),
      'view',
    )
  ) {
    return true
  }

  const realColumnCandidates = columns.map((column) => ({
    value: column.id,
    label: column.name ?? '',
    metadata: parsePublicKeyMetadata(column.data?.publicKey),
  }))
  if (publicKeyScopeNeedsReconcile(realColumnCandidates, 'coluna')) return true

  for (const column of columns) {
    const options = column.data?.options ?? []
    if (
      publicKeyScopeNeedsReconcile(
        options.map((option) => ({
          value: option.id,
          label: option.value,
          metadata: parsePublicKeyMetadata(option.publicKey),
        })),
        'opcao',
      )
    ) {
      return true
    }
  }

  const definitions = new Map<string, { type: ColumnDataType; options?: Set<string> }>([
    [TITLE_COLUMN_ID, { type: 'text' }],
    ...columns.map((column) => [
      column.id,
      {
        type: column.type,
        ...((column.type === 'select' || column.type === 'multi-select') && {
          options: new Set((column.data?.options ?? []).map((option) => option.id)),
        }),
      },
    ] as const),
  ])

  for (const [, view] of views) {
    const title = view.title
    if (!title || typeof title !== 'object' || Array.isArray(title)) return true
    const rawTitle = title as Record<string, unknown>
    if (
      rawTitle.key !== 'title' ||
      typeof rawTitle.column_name !== 'string' ||
      !parsePublicKeyMetadata(rawTitle.publicKey)
    ) {
      return true
    }
    const titleScope = [
      ...realColumnCandidates,
      {
        value: TITLE_COLUMN_ID,
        label: rawTitle.column_name,
        metadata: parsePublicKeyMetadata(rawTitle.publicKey),
      },
    ]
    if (publicKeyScopeNeedsReconcile(titleScope, 'coluna')) return true

    if (!view.filters || typeof view.filters !== 'object' || Array.isArray(view.filters)) {
      return true
    }
    const filters = parseViewFilters(view.filters as ViewFiltersV2)
    const rawFilters = view.filters as Record<string, unknown>
    if (
      rawFilters.version !== 2 ||
      !('updatedAt' in rawFilters) ||
      !Array.isArray(rawFilters.clauses) ||
      !Array.isArray(rawFilters.groupBy) ||
      !Array.isArray(rawFilters.passthrough)
    ) {
      return true
    }
    // O parser é deliberadamente tolerante e poda cláusulas malformadas.
    // Se isso aconteceu, o snapshot cru ainda precisa ser reparado pela API.
    if (filters.clauses.length !== rawFilters.clauses.length) return true
    if (filters.groupBy.some((columnId) => !definitions.has(columnId))) return true
    for (const clause of filters.clauses) {
      const definition = definitions.get(clause.columnId)
      if (!definition) return true
      const condition = getFilterCondition(definition.type, clause.condition)
      if (!condition || !condition.accepts(clause.values)) return true
      if (
        (definition.type === 'select' || definition.type === 'multi-select') &&
        clause.values.some((optionId) => !definition.options?.has(optionId))
      ) {
        return true
      }
    }
  }

  return false
}

/**
 * Junta as três respostas no modelo que `<CubsDatabase />` recebe. É o ponto de
 * entrada normal do adaptador — as funções acima ficam expostas para uso
 * isolado (e para teste), mas o fluxo do app passa por aqui.
 */
export function parseDatabase({
  page,
  columns,
  dataset,
  titleLabel,
  fallbackViewName,
}: ParseDatabaseInput): ParsedDatabase {
  const headerCols = parseHeaderCols(columns, titleLabel, dataset)
  const settings = parseViewSettings(page.data, titleLabel)

  return {
    pageTitle: page.title,
    headerCols,
    rows: parseRows(dataset),
    settings:
      Object.keys(settings).length > 0
        ? settings
        : createFallbackViewSettings(headerCols, fallbackViewName),
    ...(needsFilterKeyReconcile(page, columns) && { needsFilterKeyReconcile: true }),
  }
}
