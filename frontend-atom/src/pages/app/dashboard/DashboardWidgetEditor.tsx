import { useState, type ReactNode } from 'react'
import { Icon } from '@iconify/react'
import { Button } from 'cubs-components'
import type { ColumnDataType, HeaderCol } from 'cubs-database'
import { FilterPopover, type FilterPopoverLabels } from '@/shared/cubs-database/components/FilterPopover'
import { formulaFilterType } from '@/shared/cubs-database/formulaFilter'
import { DASHBOARD_AGGREGATIONS, DASHBOARD_ARITHMETIC, type DashboardAggregation, type DashboardClause, type DashboardOperator, type DashboardVariable, type DashboardWidget } from '@/shared/cubs-database/dashboardContract'

export const fieldClass = 'h-10 w-full min-w-0 rounded-lg border border-divider bg-background px-2.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary'
const FILTER_LABELS: FilterPopoverLabels = { trigger: 'Condições', where: 'Onde', column: 'Propriedade', condition: 'Condição', value: 'Valor',
  valueFrom: 'Valor inicial', valueTo: 'Valor final', add: 'Adicionar condição', true: 'Sim', false: 'Não',
  conditions: { equals: 'é igual a', contains: 'contém', greaterThan: 'é maior que', lessThan: 'é menor que', between: 'está entre', isNotEmpty: 'não está vazio' } }
export const OPERATIONS = { rows: 'Contar registros', count: 'Contar valores preenchidos', sum: 'Somar', average: 'Calcular a média', median: 'Calcular a mediana', min: 'Menor valor', max: 'Maior valor' }
export const OPERATORS = { '+': 'Somar (+)', '-': 'Subtrair (−)', '*': 'Multiplicar (×)', '/': 'Dividir (÷)' }
const VIEWS = [
  { id: 'indicator', icon: 'lucide:hash', label: 'Número', hint: 'Um total ou um resumo' },
  { id: 'bar', icon: 'lucide:chart-column', label: 'Barras', hint: 'Comparar categorias' },
  { id: 'line', icon: 'lucide:chart-line', label: 'Linha', hint: 'Ver a evolução por data' },
  { id: 'records', icon: 'lucide:list', label: 'Lista', hint: 'Ver vários registros' },
  { id: 'first', icon: 'lucide:panel-top', label: 'Primeiro da lista', hint: 'Destacar um registro' },
] as const
const PROPERTY_TYPES: [ColumnDataType, string][] = [['text', 'Texto'], ['numeric', 'Número'], ['date', 'Data'], ['select', 'Seleção'],
  ['multi-select', 'Seleção múltipla'], ['checkbox', 'Caixa de seleção'], ['formula', 'Fórmula'], ['relation', 'Relação'], ['extract_as', 'Resumo']]

export function dashboardColumnId(column: HeaderCol) { return column.key === 'title' ? 'page_title' : column.id }
export function filterType(column: HeaderCol) {
  if (column.type === 'extract_as') return 'numeric'
  if (column.type === 'formula') return formulaFilterType(column.formula?.resultType)
  return column.type
}

export function dashboardFieldLabel(columns: HeaderCol[], id: string) {
  return columns.find(column => dashboardColumnId(column) === id)?.title ?? (id === 'page_title' ? 'Título' : 'Propriedade indisponível')
}

export function Choice({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return <label className="grid min-w-0 gap-1.5 text-xs font-medium text-foreground/75">{label}
    <select className={fieldClass} value={value} onChange={event => onChange(event.target.value)}>{children}</select>
  </label>
}

export function ColumnChoice({ label, value, columns, onChange }: { label: string; value?: string; columns: HeaderCol[]; onChange: (value: string) => void }) {
  const available = columns.some(column => dashboardColumnId(column) === value)
  return <Choice label={label} value={available ? value! : ''} onChange={onChange}>
    <option value="">Selecione uma propriedade</option>
    {columns.map(column => <option value={dashboardColumnId(column)} key={column.id}>{column.title}</option>)}
  </Choice>
}

export function OperatorChoice({ value, onChange }: { value: DashboardOperator; onChange: (value: DashboardOperator) => void }) {
  return <Choice label="Operação" value={value} onChange={value => onChange(value as DashboardOperator)}>
    {DASHBOARD_ARITHMETIC.map(operator => <option key={operator} value={operator}>{OPERATORS[operator]}</option>)}
  </Choice>
}

function Conditions({ legend, clauses, columns, onChange }: { legend: string; clauses: DashboardClause[]; columns: HeaderCol[]; onChange: (clauses: DashboardClause[]) => void }) {
  const compatible = columns.map(column => ({ ...column, id: dashboardColumnId(column), type: filterType(column) })).filter(column => column.type && column.type !== 'flow');
  const types = Object.fromEntries(compatible.map(column => [column.id, column.type!]))
  return <fieldset className="grid min-w-0 gap-2">
    <legend className="mb-1 text-xs font-medium text-foreground/75">{legend}</legend>
    {clauses.map((clause, index) => {
      const column = compatible.find(column => column.id === clause.columnId)
      const labels = clause.values.map(value => column?.options?.find(option => option.id === value)?.label ?? value)
      return <div key={index} className="flex items-center justify-between gap-2 rounded-md bg-active/50 px-2.5 py-1.5 text-xs">
        <span className="min-w-0 break-words">{column?.title ?? 'Propriedade indisponível'} {FILTER_LABELS.conditions[clause.condition]} {labels.join(', ')}</span>
        <button type="button" aria-label={`Remover condição ${index + 1} de ${legend}`} className="shrink-0 rounded px-2 py-1 hover:bg-active"
          onClick={() => onChange(clauses.filter((_, position) => index !== position))}>×</button>
      </div>
    })}
    {compatible.length > 0 && clauses.length < 20 && <FilterPopover columns={compatible} columnTypes={types} filterCount={0}
      labels={{ ...FILTER_LABELS, trigger: `Adicionar condição · ${legend}` }} onAdd={clause => onChange([...clauses, clause])} />}
  </fieldset>
}

export function DashboardWidgetEditor({ widget, columns, variables, onChange, onCreateProperty, onVariables }: { widget: DashboardWidget; columns: HeaderCol[];
  variables: DashboardVariable[]; onVariables: () => void; onChange: (widget: DashboardWidget) => void; onCreateProperty?: (type: ColumnDataType) => void }) {
  const [propertyType, setPropertyType] = useState<ColumnDataType>('numeric')
  const fields = columns.filter(column => column.type !== 'flow')
  const numbers = fields.filter(column => filterType(column) === 'numeric')
  const dates = fields.filter(column => column.type === 'date')
  const comparison = widget.comparison
  const groupingColumns = widget.kind === 'metric' && widget.display === 'line' ? dates : fields.filter(column => column.type === 'select')
  const setComparison = (next: DashboardWidget['comparison']) => {
    const { comparison: _previous, ...base } = widget
    onChange({ ...base, ...(next && { comparison: next }) })
  }

  function selectView(value: typeof VIEWS[number]['id']) {
    if (value === 'records' || value === 'first') {
      const base = { id: widget.id, title: widget.title, conditions: widget.conditions, ...(comparison && comparison.kind !== 'column' && { comparison }) }
      onChange(widget.kind === 'metric' ? { ...base, kind: value, fields: [], sort: { columnId: 'page_title', direction: 'asc' } } : { ...widget, kind: value })
    } else if (widget.kind !== 'metric') {
      onChange({ id: widget.id, title: widget.title, conditions: widget.conditions, comparison, kind: 'metric', display: value, operation: 'rows' })
    } else if (widget.display !== value) {
      onChange({ ...widget, display: value, groupBy: value === 'line' && dates.length === 1 ? dates[0].id : value === 'bar' && fields.filter(column => column.type === 'select').length === 1
        ? fields.find(column => column.type === 'select')?.id : undefined })
    }
  }

  return <div className="grid min-w-0 gap-5">
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-semibold">O que mostrar?</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {VIEWS.map(view => {
          const active = (widget.kind === 'metric' ? widget.display : widget.kind) === view.id
          return <button key={view.id} type="button" aria-pressed={active} aria-label={view.label} onClick={() => selectView(view.id)}
            className={`grid content-start gap-1 rounded-lg border p-2.5 text-left focus-visible:outline-2 focus-visible:outline-primary ${active ? 'border-primary bg-active' : 'border-divider hover:bg-active/50'}`}>
            <span className="flex items-center gap-1.5 text-sm font-medium"><Icon icon={view.icon} className="shrink-0 text-primary-ink" />{view.label}</span>
            <span className="text-xs text-foreground/70">{view.hint}</span>
          </button>
        })}
      </div>
    </fieldset>

    <label className="grid gap-1.5 text-xs font-medium text-foreground/75">Título do widget
      <input className={fieldClass} value={widget.title} maxLength={120} onChange={event => onChange({ ...widget, title: event.target.value })} />
    </label>

    {widget.kind === 'metric' ? <fieldset className="grid min-w-0 gap-3 rounded-lg border border-divider p-3">
      <legend className="px-1 text-sm font-semibold">Dados do widget</legend>
      {widget.display !== 'indicator' && <>
        <ColumnChoice label={widget.display === 'line' ? 'Qual data usar no eixo horizontal?' : 'O que cada barra representa?'} value={widget.groupBy} columns={groupingColumns}
          onChange={groupBy => onChange({ ...widget, groupBy })} />
        {groupingColumns.length === 0 && <p className="text-xs text-foreground/70">{widget.display === 'line'
          ? 'Crie e preencha uma propriedade de data para montar a linha.' : 'Crie e preencha uma propriedade do tipo Seleção para definir as categorias.'}</p>}
      </>}
      <Choice label="Como calcular?" value={widget.rowCalculation ? 'row' : widget.operation === 'variable' || widget.operation === 'rows' ? widget.operation : 'property'} onChange={value => {
        const { comparison, rowCalculation: _row, variableId: _variable, columnId: _column, ...base } = widget
        onChange({ ...base, operation: value === 'variable' || value === 'rows' ? value : 'sum',
          ...(value === 'row' && { rowCalculation: { leftColumnId: '', operator: '*' as const, rightColumnId: '' } }),
          ...(value === 'variable' && variables.length === 1 && { variableId: variables[0].id }),
          ...(comparison && (comparison.kind !== 'column' || value === 'property') && { comparison }) })
      }}>
        <option value="rows">Contar registros</option><option value="property">Resumir uma propriedade</option>
        <option value="row">Calcular em cada registro</option><option value="variable">Usar uma variável do Dashboard</option>
      </Choice>
      {widget.operation === 'variable' ? <>
        <Choice label="Variável" value={widget.variableId ?? ''} onChange={variableId => onChange({ ...widget, variableId })}>
          <option value="">Selecione uma variável</option>{variables.map(variable => <option key={variable.id} value={variable.id}>{variable.name}</option>)}
        </Choice>
        <button type="button" className="justify-self-start text-sm text-primary-ink underline" onClick={onVariables}>{variables.length ? 'Gerenciar variáveis' : 'Criar uma variável'}</button>
      </> : widget.operation !== 'rows' && <>
        {widget.rowCalculation ? <>
          <div className="grid gap-2 sm:grid-cols-3">
            <ColumnChoice label="Primeira propriedade" columns={numbers} value={widget.rowCalculation.leftColumnId}
              onChange={leftColumnId => onChange({ ...widget, rowCalculation: { ...widget.rowCalculation!, leftColumnId } })} />
            <OperatorChoice value={widget.rowCalculation.operator} onChange={operator => onChange({ ...widget, rowCalculation: { ...widget.rowCalculation!, operator } })} />
            <ColumnChoice label="Segunda propriedade" columns={numbers} value={widget.rowCalculation.rightColumnId}
              onChange={rightColumnId => onChange({ ...widget, rowCalculation: { ...widget.rowCalculation!, rightColumnId } })} />
          </div>
          <p className="text-xs text-foreground/70">Exemplo em estoque: multiplique a quantidade pelo preço unitário de cada produto e some os resultados.</p>
        </> : <ColumnChoice label="Propriedade" value={widget.columnId} columns={widget.operation === 'count' ? fields : numbers}
          onChange={columnId => onChange({ ...widget, columnId })} />}
        <Choice label={widget.rowCalculation ? 'Como juntar os resultados?' : 'Resumo'} value={widget.operation} onChange={value => onChange({ ...widget, operation: value as DashboardAggregation,
          ...(value !== 'count' && widget.operation === 'count' && !numbers.some(column => dashboardColumnId(column) === widget.columnId) && { columnId: undefined }),
          ...(value !== 'count' && widget.operation === 'count' && comparison?.kind === 'column' && !numbers.some(column => dashboardColumnId(column) === comparison.columnId) && { comparison: undefined }) })}>
          {DASHBOARD_AGGREGATIONS.filter(operation => operation !== 'rows' && (!widget.rowCalculation || operation !== 'count'))
            .map(operation => <option key={operation} value={operation}>{OPERATIONS[operation]}</option>)}
        </Choice>
      </>}
    </fieldset> : <fieldset className="grid min-w-0 gap-3 rounded-lg border border-divider p-3 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">Conteúdo da lista</legend>
        <ColumnChoice label="Ordenar por" value={widget.sort.columnId} columns={fields} onChange={columnId => onChange({ ...widget, sort: { ...widget.sort, columnId } })} />
        <Choice label="Ordem" value={widget.sort.direction} onChange={direction => onChange({ ...widget, sort: { ...widget.sort, direction: direction === 'desc' ? 'desc' : 'asc' } })}>
          <option value="asc">Crescente</option><option value="desc">Decrescente</option>
        </Choice>
        <fieldset className="min-w-0 sm:col-span-2"><legend className="mb-2 text-xs font-medium text-foreground/75">Mostrar junto com o título</legend>
          <div className="flex flex-wrap gap-2">{fields.filter(column => column.key !== 'title').map(column => <label key={column.id} className="flex items-center gap-1.5 rounded-md border border-divider px-2 py-1 text-xs">
            <input type="checkbox" className="accent-primary" checked={widget.fields.includes(column.id)} disabled={widget.fields.length >= 6 && !widget.fields.includes(column.id)}
              onChange={event => onChange({ ...widget, fields: event.target.checked ? [...widget.fields, column.id] : widget.fields.filter(id => id !== column.id) })} />
            {column.title}
          </label>)}</div>
        </fieldset>
      </fieldset>}

    <details className="rounded-lg border border-divider px-3 py-2">
      <summary className="cursor-pointer py-1 text-sm font-medium">Filtros e comparação{(widget.conditions.length > 0 || comparison) ? ' · em uso' : ''}</summary>
      <div className="mt-3 grid gap-3">
    <Conditions legend="Incluir somente os registros que atendem às condições" clauses={widget.conditions} columns={columns} onChange={conditions => onChange({ ...widget, conditions })} />
    <Choice label="Comparar com" value={comparison?.kind ?? ''} onChange={value => setComparison(value === 'segments' ? { kind: 'segments', current: [], baseline: [] }
      : value === 'column' ? { kind: 'column', columnId: '' } : value === 'period' ? { kind: 'period', columnId: widget.kind === 'metric' && widget.display === 'line' ? widget.groupBy ?? '' : '', from: '', to: '' } : undefined)}>
      <option value="">Sem comparativo</option><option value="segments">Dois grupos de registros</option><option value="period">Período anterior</option>
      {widget.kind === 'metric' && widget.operation !== 'rows' && widget.operation !== 'variable' && !widget.rowCalculation && <option value="column">Outra propriedade</option>}
    </Choice>
        {comparison?.kind === 'segments' && <div className="grid gap-3 sm:grid-cols-2">
          <Conditions legend="Grupo A" columns={columns} clauses={comparison.current} onChange={current => setComparison({ ...comparison, current })} />
          <Conditions legend="Grupo B" columns={columns} clauses={comparison.baseline} onChange={baseline => setComparison({ ...comparison, baseline })} />
        </div>}
        {comparison?.kind === 'column' && <ColumnChoice label="Propriedade de referência" columns={widget.kind === 'metric' && widget.operation === 'count' ? fields : numbers}
          value={comparison.columnId} onChange={columnId => setComparison({ ...comparison, columnId })} />}
        {comparison?.kind === 'period' && <div className="grid gap-3 sm:grid-cols-3">
          <ColumnChoice label="Data do comparativo" columns={dates} value={comparison.columnId} onChange={columnId => setComparison({ ...comparison, columnId })} />
          {(['from', 'to'] as const).map(key => <label key={key} className="grid gap-1.5 text-xs font-medium text-foreground/75">{key === 'from' ? 'Data inicial' : 'Data final'}
            <input type="date" className={fieldClass} value={comparison[key]} onChange={event => setComparison({ ...comparison, [key]: event.target.value })} />
          </label>)}
        </div>}
      </div>
    </details>

    {onCreateProperty && <details className="rounded-lg border border-divider px-3 py-2">
      <summary className="cursor-pointer py-1 text-sm font-medium">Criar propriedade</summary>
      <div className="mt-3 flex flex-wrap items-end gap-2">
      <Choice label="Nova propriedade" value={propertyType} onChange={value => setPropertyType(value as ColumnDataType)}>
        {PROPERTY_TYPES.map(([type, label]) => <option key={type} value={type}>{label}</option>)}
      </Choice>
      <Button type="button" variant="outlined" color="from-theme" onClick={() => onCreateProperty(propertyType)}>Criar propriedade</Button>
      </div>
    </details>}
  </div>
}
