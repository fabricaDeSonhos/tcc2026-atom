/**
 * Tipos públicos da lib.
 *
 * A visualização é orientada a "views" (settings): um Record cuja CHAVE é um
 * ULID e o valor descreve como exibir os mesmos dados (tabela, board, ...).
 * Os tipos de célula espelham os tipos de coluna usados no sistema — a lib
 * define os seus próprios, sem referência direta ao backend.
 */

import type { FormVisibilityRule } from './formVisibility'

/** Tipos de dado que uma coluna pode ter. */
export type ColumnDataType = 'text' | 'numeric' | 'select' | 'multi-select' | 'date' | 'checkbox' | 'flow' | 'relation' | 'extract_as' | 'formula'

export interface FormulaConfig {
  version: 1
  source: string
  revision?: number
  expectedRevision?: number
  resultType?: unknown
}

export interface RelationTarget {
  id: string
  title: string | null
  displayTitle?: string
}

export interface RelationConfig {
  version: 1
  targetDatabaseId: string
  cardinality?: 'one' | 'many'
  inverseColumnId?: string
  inverseName?: string
  inverseCardinality?: 'one' | 'many'
}

export interface RelationInput extends Omit<RelationConfig, 'inverseColumnId'> {
  bidirectional?: boolean
}
export type RollupOperation = 'count' | 'sum' | 'min' | 'max'

export interface RollupConfig {
  version: 1
  relationColumnId: string
  operation: RollupOperation
  targetColumnId?: string
}

export interface RollupResult {
  type: 'numeric'
  format?: NumberFormat
  currency?: CurrencyCode
}

export type FlowNodeType = 'start' | 'email' | 'set_value' | 'switch' | 'callback' | 'create_alert'
export type FlowConditionOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'greater_than'
  | 'less_than'
  | 'is_empty'
  | 'is_not_empty'

interface FlowNodeBase<TType extends FlowNodeType, TConfig> {
  id: string
  type: TType
  config: TConfig
}

export type FlowStartNode = FlowNodeBase<'start', { nextNodeId: string }>
export type FlowEmailNode = FlowNodeBase<
  'email',
  { to: string; subject: string; body: string; nextNodeId: string; attachPagePdf?: boolean; pdfTemplate?: 'page' | 'parent'; pdfIncludePageTitle?: boolean }
>
export type FlowSetValueNode = FlowNodeBase<
  'set_value',
  { columnId: string; value: unknown; nextNodeId: string }
>
export type FlowSwitchNode = FlowNodeBase<
  'switch',
  {
    left: string
    operator: FlowConditionOperator
    right?: unknown
    trueTargetId: string
    falseTargetId: string
  }
>
export type FlowCallbackNode = FlowNodeBase<'callback', { message?: string }>

export type FlowNode =
  | FlowStartNode
  | FlowEmailNode
  | FlowSetValueNode
  | FlowSwitchNode
  | FlowCallbackNode

export interface FlowDefinitionV1 {
  version: 1
  trigger: { type: 'manual' }
  nodes: FlowNode[]
}

export type FlowStartNodeV2 = FlowNodeBase<'start', Record<string, never>>
export type FlowEmailStepV2 = FlowNodeBase<
  'email',
  { to: string; subject: string; body: string; attachPagePdf?: boolean; pdfTemplate?: 'page' | 'parent'; pdfIncludePageTitle?: boolean }
>
export type FlowSetValueStepV2 = FlowNodeBase<
  'set_value',
  { columnId: string; value: unknown }
>
export type FlowSwitchStepV2 = FlowNodeBase<
  'switch',
  {
    columnId: string
    operator: FlowConditionOperator
    value?: unknown
    whenTrue: FlowStepV2[]
    whenFalse: FlowStepV2[]
  }
>
export type FlowAlertStepV2 = FlowNodeBase<
  'create_alert',
  { recipientIds: string[]; title: string; message: string }
>
export type FlowStepV2 = FlowEmailStepV2 | FlowSetValueStepV2 | FlowSwitchStepV2 | FlowAlertStepV2
export type FlowCallbackNodeV2 = FlowNodeBase<'callback', { message?: string }>
export type FlowNodeV2 = FlowStartNodeV2 | FlowStepV2 | FlowCallbackNodeV2

export interface FlowDefinitionV2 {
  version: 2
  trigger: { type: 'manual' }
  nodes: FlowNodeV2[]
}

export type FlowDefinition = FlowDefinitionV1 | FlowDefinitionV2

export type FlowMacroGroup = 'people' | 'page' | 'workspace' | 'columns'

export interface FlowMacroOption {
  token: string
  label: string
  group: FlowMacroGroup
  canReceiveAlert?: boolean
  valueType?: 'text' | 'number' | 'boolean' | 'date' | 'email' | 'unknown'
  preview?: string | null
}

export interface FlowMacroScope {
  people: FlowMacroOption[]
  page: FlowMacroOption[]
  workspace: FlowMacroOption[]
  columns: FlowMacroOption[]
}

export interface FlowMacroSection {
  id: string
  label: string
  options: FlowMacroOption[]
}

/** Permite ao host recompor e reordenar o catálogo sem acoplar o editor à API. */
export type FlowMacroSectionsBuilder = (scope: FlowMacroScope) => FlowMacroSection[]

export interface FlowExecutionResult {
  executionId: string
  status: 'succeeded' | 'failed'
  startedAt: string
  finishedAt: string
  executedNodeIds: string[]
  callback: string | null
  effects: { emailsQueued: number; valuesUpdated: number; alertsCreated?: number; alertRecipientsSkipped?: number }
  updatedValues?: { columnId: string; value: unknown }[]
  error?: string
}

export interface FlowDialogTarget {
  column: HeaderCol
  row?: RowData
  mode: 'configure' | 'execute'
}

/**
 * Cores aceitas para uma option de coluna `select`. Vem do pacote
 * `cubs-components` (`OptionColor`) — fonte única do vocabulário de cor, que o
 * `ColorPicker` e o backend também usam. Cor desconhecida cai no chip neutro.
 * Importado E re-exportado: os tipos abaixo usam `OptionColor` local, e quem
 * consome a lib continua importando `OptionColor` de `cubs-database`.
 */
import type { CurrencyCode, DatePickerLabels, OptionColor } from 'cubs-components'
export type { OptionColor }

/** Identidade legível usada somente nas fronteiras públicas (URL). */
export interface PublicKeyMetadata {
  key: string
  /** Keys antigas continuam resolvendo links já compartilhados. */
  aliases: string[]
}

/**
 * Uma option de coluna `select`. A célula guarda o `id` da option — NUNCA o
 * texto: renomear a option não invalida os valores já gravados. Quem renderiza
 * resolve `id → label/cor` pelas `options` da coluna; id órfão vira célula
 * vazia (melhor que um id cru na tela).
 */
export interface ColumnOption {
  id: string
  label: string
  color?: OptionColor
  publicKey?: PublicKeyMetadata
}

/** Formato de exibição de uma coluna `numeric` — decide a máscara do editor. */
export type NumberFormat = 'percentage' | 'currency'

/**
 * Moeda de uma coluna `numeric` com `format = currency` — vem do pacote
 * (`CurrencyCode`), a mesma que o `applyMask` e o backend entendem. Ausente
 * com `format = currency` = a moeda padrão (BRL).
 */
export type { CurrencyCode }

/** Rótulos dos editores de célula injetados pelo app host. */
export interface CellEditorLabels {
  dragOption?: string
  optionsMenu?: string
  selectOption?: string
  addOption?: string
  deleteOption?: string
  optionColor?: string
  optionNamePlaceholder?: string
  datePicker?: DatePickerLabels
}

/**
 * Máscara de uma coluna `text` — o subconjunto de PATTERN das máscaras do
 * pacote (sem percentage/currency, que são de numeric). Vira a `mask` do
 * `TextField` no editor.
 */
export type ColumnMask = 'cpf' | 'cep' | 'phone-br' | 'date' | 'email'

/**
 * Patch de config da coluna (numeric/text) emitido pelo menu. `null` LIMPA a
 * chave (ex.: "nenhuma máscara"); ausente preserva. É o contrato do
 * `onColumnConfigChange` — o app manda ao backend, que mescla (ver mergeData).
 */
export interface ColumnConfigPatch {
  formula?: FormulaConfig
  flowButton?: FlowButtonConfig
  format?: NumberFormat | null
  currency?: CurrencyCode | null
  mask?: ColumnMask | null
  relation?: RelationInput
  rollup?: RollupConfig
}

export interface FlowButtonConfig {
  label: string | null
  icon: string
}

export interface BoardViewConfig {
  selectColumnId?: string
  optionOrder?: string[]
  collapsedOptionIds?: string[]
  propertyIds?: string[]
  showPropertyLabels?: boolean
}

export interface BoardMoveInput {
  rowId: string
  selectColumnId: string
  optionId: string | null
  orderedRows?: string[]
  beforeId?: string
  afterId?: string
  boundary?: 'start' | 'end'
  previousOptionId?: string | null
}

export interface BoardCreateInput {
  selectColumnId: string
  optionId: string | null
}

/**
 * Apresentação, POR VIEW, da coluna mestra que aponta para `pages.title`.
 *
 * `key` identifica o campo canônico da página; `column_name` é só o rótulo
 * daquela view e pode mudar sem renomear nem reescrever `page.title`. O tipo
 * não entra aqui porque `title` é sempre texto. A máscara continua sendo
 * apresentação e, por isso, também pode variar entre views.
 */
export interface PageTitleColumn {
  key: 'title'
  column_name: string
  mask?: ColumnMask
  publicKey?: PublicKeyMetadata
}

/**
 * Uma edição de célula confirmada, no formato que o transporte de escrita vai
 * carregar — hoje o callback `onCellChange`, amanhã o evento `cell-updated` do
 * realtime (o `pageId`/room entra do lado do app, que sabe qual página está
 * aberta). `previousValue` viaja junto para log/otimismo/undo — a lib não
 * decide o que fazer com ele.
 */
export interface CellChange {
  rowId: string
  columnId: string
  value: unknown
  previousValue: unknown
}

/**
 * Uma atualização externa chegou enquanto esta célula estava sendo editada.
 * O editor já descartou o rascunho e adotou `value`; o app host usa o evento
 * apenas para destacar a célula e avisar a pessoa que estava digitando.
 */
export interface CellEditConflict {
  rowId: string
  columnId: string
  columnTitle: string
  /** Valor autoritativo que interrompeu a edição local. */
  value: unknown
  /** Mesmo valor já formatado como a célula o apresenta (select = label). */
  displayValue: string
}

/**
 * Contrato de um editor de célula (as entradas do `CELL_EDITORS`, o cellMap em
 * `components/cells`). Para criar um editor novo: implemente estas props,
 * memoize (`React.memo`) e registre no map — `TableCell` despacha pelo TIPO da
 * coluna, sem conhecer editor nenhum por nome.
 *
 * `onCommit` deve ser chamado SÓ quando o valor realmente mudou — é o contrato
 * que mantém o transporte (callback hoje, socket amanhã) livre de eco.
 */
export interface CellEditorProps {
  column: HeaderCol
  rowId: string
  onEditingChange?: (editing: boolean) => void
  /** Valor atual da célula (cru; select = id da option). `undefined` = vazia. */
  value: unknown
  /** Confirma um novo valor. `null` = limpar a célula. */
  onCommit: (value: unknown) => void
  /**
   * O valor externo mudou com este editor ativo. O editor deve fechar sem
   * commitar o rascunho; o callback permite ao host desenhar o impasse.
   */
  onExternalConflict?: () => void
  /** Só o select usa: CRUD e reordenação das options da coluna (array COMPLETO). */
  onOptionsChange?: (options: ColumnOption[]) => void
  /**
   * A célula está em falha/impasse. O editor marca o campo como inválido
   * (`aria-invalid`); a moldura visual fica no container da célula.
   */
  hasError?: boolean
  /** Rótulos de a11y injetados pelo app host (i18n mora lá, nunca aqui). */
  labels?: CellEditorLabels
  /**
   * `cell` (padrão) preenche a célula da tabela; `text` ocupa o mesmo box do
   * valor em leitura (cards do Kanban). Ver `cells/appearance.ts`.
   */
  appearance?: 'cell' | 'text'
}

/** Modos de visualização disponíveis. */
export type DataViewKind =
  | 'table'
  | 'grid'
  | 'board'
  | 'calendar'
  | 'timeline'
  | 'graph'
  | 'form'
  | 'heatmap'
  | 'dashboard'

export type CatalogIcon = `${'cuida' | 'lucide'}:${string}`

export type FormFieldPresentation =
  | { control: 'radio' | 'checkboxes' }
  | { control: 'textarea'; maxLength: number }
  | { control: 'rating'; min: number; max: number; icon: CatalogIcon }

export interface FormViewConfig {
  version: 1
  flowColumnId: string
  /** IDs das colunas ocultas somente no preenchimento desta view. */
  hiddenFieldIds?: string[]
  requiredFieldIds?: string[]
  fieldPresentation?: Record<string, FormFieldPresentation>
  visibilityRules?: FormVisibilityRule[]
  submitButton: {
    label: string
    icon: CatalogIcon | null
  }
}

export interface HeatmapConfig {
  version: 2
  dateColumnId: string
  checkboxColumnIds: string[]
  period:
    | { mode: 'months'; monthCount: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 }
    | { mode: 'year' }
}

export interface FormFieldAnswer {
  /** Chave pública da coluna; ids internos nunca atravessam a rota pública. */
  key: string
  value: unknown
}

export interface FormSubmissionInput {
  /** Estável entre retries do mesmo clique; o backend rejeita reutilização divergente. */
  clientRequestId: string
  fields: FormFieldAnswer[]
}

export type FilterCondition =
  | 'equals'
  | 'contains'
  | 'greaterThan'
  | 'lessThan'
  | 'between'
  /** Texto com conteúdo (espaços não contam). Não leva valores. */
  | 'isNotEmpty'

export interface ViewFilterClause {
  /** Identidade canônica persistida. A URL nunca expõe este valor. */
  columnId: string
  condition: FilterCondition
  /** Select persiste ids canônicos de options; demais tipos mantêm valor cru. */
  values: string[]
}

/** Par desconhecido preservado sem perder repetições ou ordem. */
export type ViewFiltersPassthrough = [key: string, value: string]

/** Documento atômico de filtros e agrupamentos persistido na view. */
export interface ViewFiltersV2 {
  version: 2
  /** Carimbo autoritativo do servidor; `null` enquanto legado/não confirmado. */
  updatedAt: string | null
  clauses: ViewFilterClause[]
  /** IDs canônicos de coluna na ordem de prioridade. */
  groupBy: string[]
  passthrough: ViewFiltersPassthrough[]
}

/** Uma view salva: como exibir os dados. */
export interface DataViewType {
  view: DataViewKind
  dashboard?: import('./dashboardContract').DashboardConfig
  /** Posição persistida da tab; ausente em snapshots legados. */
  order?: number
  /** Nome exibido na tab da topbar. */
  name: string
  /**
   * "Quem pode ver?": allowlist de quem LISTA a view nas tabs. Ausente = todos.
   * É apresentação, não bloqueio: a view só some da listagem de quem não está.
   */
  viewers?: { userIds: string[] }
  /** Texto do botão de criar página. Ausente ou vazio exibe somente o ícone. */
  createPageButtonLabel?: string
  defaultPageTemplateId?: string | null
  /** Key legível da view usada por `?view=`; a identidade persistida segue ULID. */
  urlKey: PublicKeyMetadata
  /** Documento canônico e atômico de filtros + agrupamentos. */
  filters: ViewFiltersV2
  /**
   * Prévia da coluna mestra `pages.title` nesta view. O valor de cada linha
   * continua em `page.title`; somente nome de coluna e máscara moram aqui.
   */
  title?: PageTitleColumn
  /**
   * Ordem de exibição como lista de IDs de coluna. Reordenar = produzir um
   * NOVO array (slice/spread), nunca mexer em índices na mão. Vazio = usa a
   * ordem natural de `headerCols`.
   */
  orderedHeaderCols: string[]
  /**
   * Ordem das LINHAS (ids de página) na view — mesmo contrato do
   * `orderedHeaderCols`: array NOVO a cada reordenação, id desconhecido é
   * ignorado, linha fora da lista vai para o fim (`reorderByIds`). Opcional e
   * POR VIEW de propósito: a ordem é apresentação, como a largura de coluna.
   */
  orderedRows?: string[]
  /** Server-owned indexed order. Migrated views no longer send the complete row ID list. */
  rowOrder?: { version: 2; revision: number }
  /**
   * Largura das colunas EM PIXELS, indexada pelo ID da coluna. Mora na VIEW e
   * não na coluna de propósito: largura é apresentação, então a mesma coluna
   * pode ser larga numa view e estreita em outra — e é aqui que o resize de
   * coluna vai persistir. Coluna ausente = `DEFAULT_COLUMN_WIDTH`; valores
   * fora da faixa são clampados por `resolveColumnWidth`.
   */
  columnWidths?: Record<string, number>
  /** Tamanho dos cards da Grade; ausente = médio. Persistido por visualização. */
  tileSize?: 'small' | 'medium' | 'large'
  /** Propriedades exibidas nos cards da Grade, já na ordem escolhida. Ausente = todas. */
  gridPropertyIds?: string[]
  gridShowPropertyLabels?: boolean
  /** Coluna `date` usada por Calendar e Timeline. Ausente = primeira disponível. */
  dateColumnId?: string
  /** Coluna `select` usada como cor. `null` força o roxo padrão. */
  colorColumnId?: string | null
  /** Colunas exibidas nos cards Calendar, já na ordem escolhida. Ausente = todas. */
  calendarPropertyIds?: string[]
  /** Exibe `[nome da coluna]:` antes dos valores nos cards e detalhes. Ausente = true. */
  calendarShowPropertyLabels?: boolean
  board?: BoardViewConfig
  /** Configuração autoritativa da projeção Form; ausente em snapshots legados. */
  form?: FormViewConfig
  /** Configuração do Mapa de calor; a métrica diária é concluídas / total. */
  heatmap?: HeatmapConfig
}

export interface CalendarPinInput {
  pageId: string
  dateColumnId: string
  colorColumnId?: string | null
}

export type ColumnLockMap = Record<string, { userIds: string[] }>

export interface ColumnLockEditor {
  id: string
  name: string | null
  email: string
}

/** Conjunto de views: chave = ULID da view. */
export type DataViewSettings = Record<string, DataViewType>

/**
 * Dados de uma linha: as células são indexadas pelo ID da coluna. Nem toda
 * página tem valor para toda coluna, então a célula pode estar AUSENTE — o
 * acesso `cells[id]` é `CellData | undefined` e quem renderiza trata o vazio.
 */
export interface RowData {
  id: string
  cells: Record<string, CellData | undefined>
}

/** Célula sempre no formato `{ value }`; o TIPO vem da coluna, não da célula. */
export interface CellData {
  value: unknown
}

/** Definição de coluna. A ordem do array já é a ordem de display (esq→dir). */
export interface HeaderCol {
  id: string
  /**
   * Campo canônico da entidade quando a coluna é uma projeção mestra, e não
   * uma `page_columns`. Hoje existe `key: 'title'`, ligada a `pages.title`.
   * Ausente significa coluna EAV normal, identificada pelo próprio `id`.
   */
  key?: 'title'
  title: string
  /** Key legível da coluna para o codec da URL. */
  publicKey?: PublicKeyMetadata
  /**
   * Ausente = INFERIDO dos valores da coluna (`inferColumnType`). A lib não
   * assume nada sobre por que o type falta — se a base tem colunas sem type
   * declarado, isso é regra de negócio de quem monta os dados, e a tabela só
   * precisa saber como desenhar a célula.
   */
  type?: ColumnDataType
  /**
   * Options de uma coluna `select`, na ordem de exibição. É a fonte que resolve
   * o `id` guardado na célula para label/cor — sem elas, a célula select não
   * tem como exibir nada além de vazio.
   */
  options?: ColumnOption[]
  /** Formato de uma coluna `numeric` — vira a máscara do editor da célula. */
  format?: NumberFormat
  /** Moeda de uma coluna `numeric` com `format = currency` (default BRL). */
  currency?: CurrencyCode
  /** Máscara de uma coluna `text` — vira a `mask` do editor. */
  mask?: ColumnMask
  /** Definição autoritativa da coluna Flow; a célula guarda apenas a última execução. */
  flow?: FlowDefinition
  flowButton?: FlowButtonConfig
  relation?: RelationConfig
  rollup?: RollupConfig
  rollupResult?: RollupResult
  /** Títulos autorizados de todas as relações da projeção, somente para exibir chips; não são opções do seletor. */
  relationTargets?: Record<string, RelationTarget>
  formula?: FormulaConfig
  /** Busca paginada restrita à database de destino desta relação; injetada pelo host. */
  loadRelationOptions?: (input: { search?: string; cursor?: string; limit?: number }) => Promise<{ items: RelationTarget[]; nextCursor: string | null }>
  /**
   * Config PRESERVADO de outros tipos. A troca de tipo é não-destrutiva
   * (backend), então uma coluna pode carregar `options`/`format`/`mask` de um
   * tipo anterior mesmo não sendo o tipo atual. O render usa só o que o tipo
   * ATUAL pede; o restante continua guardado para uma futura troca de tipo.
   */
}

/*
 * `ContextMenuItem` saiu daqui: o componente ContextMenu virou primitiva
 * compartilhada em `cubs-components`, e o tipo foi junto. O `index.ts`
 * re-exporta para quem consome esta lib.
 */
