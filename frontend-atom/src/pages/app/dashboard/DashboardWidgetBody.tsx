import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button } from 'cubs-components'
import { formatNumericValue, type HeaderCol } from 'cubs-database'
import { DASHBOARD_RECORD_LIMIT, type DashboardRecord, type DashboardRecords, type DashboardScalar, type DashboardVariable, type DashboardWidget, type DashboardWidgetResult } from '@/shared/cubs-database/dashboardContract'
import { formatFormulaCurrency } from '@/shared/cubs-database/formatFormulaCurrency'
import { dashboardColumnId, dashboardFieldLabel } from './DashboardWidgetEditor'

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' })
const date = new Intl.DateTimeFormat('pt-BR')
const PRIMARY = 'var(--primary)'
const REFERENCE = 'var(--dashboard-reference)'

function displayValue(value: DashboardScalar, column?: HeaderCol): string {
  if (value == null || value === '') return '—'
  if (typeof value === 'number') return column?.format === 'currency' ? formatFormulaCurrency(value, column.currency)
    : column?.format ? formatNumericValue(value, column.format) : number.format(value)
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não'
  if (column?.type === 'select' || column?.type === 'multi-select') {
    const ids = Array.isArray(value) ? value : [value]
    return ids.map(id => column.options?.find(option => option.id === id)?.label ?? '—').join(', ') || '—'
  }
  if (column?.type === 'date' && typeof value === 'string') return value.split('@').map(instant => Number.isFinite(Date.parse(instant)) ? date.format(new Date(instant)) : instant).join(' – ')
  return Array.isArray(value) ? value.join(', ') || '—' : value
}

function Records({ result, fields, columns, single, onOpen, onPage }: { result: DashboardRecords; fields: string[]; columns: HeaderCol[];
  single: boolean; onOpen: (row: DashboardRecord) => void; onPage: (page: number) => void }) {
  if (!result.rows.length) return <p className="py-2 text-sm text-foreground/60">Nenhum registro corresponde às condições.</p>
  const count = Math.ceil(result.total / DASHBOARD_RECORD_LIMIT)
  return <div className="relative min-w-0">
    <ul className="divide-y divide-divider">
      {result.rows.map(row => <li key={row.id} className="min-w-0 py-2.5 first:pt-0">
        <button type="button" className="block w-full break-words text-left text-sm font-medium text-primary-ink hover:underline" onClick={() => onOpen(row)}>{row.title || 'Sem título'}</button>
        {fields.length > 0 && <dl className="mt-1.5 grid min-w-0 gap-1 text-xs">
          {fields.map(id => <div key={id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
            <dt className="break-words text-foreground/65">{dashboardFieldLabel(columns, id)}</dt>
            <dd className="min-w-0 break-words text-right font-medium text-foreground">{displayValue(row.values[id] ?? null, columns.find(column => column.id === id))}</dd>
          </div>)}
        </dl>}
      </li>)}
    </ul>
    {!single && count > 1 && <nav aria-label="Paginação dos registros" className="sticky bottom-0 flex flex-wrap items-center justify-between gap-1 border-t border-divider bg-background py-1 text-xs text-foreground/65">
      <Button className="px-2 py-1 text-xs" variant="text" color="from-theme" disabled={result.page === 0} onClick={() => onPage(result.page - 1)}>Anterior</Button>
      <span>{result.page + 1} / {count}</span>
      <Button className="px-2 py-1 text-xs" variant="text" color="from-theme" disabled={result.page + 1 >= count} onClick={() => onPage(result.page + 1)}>Próxima</Button>
    </nav>}
  </div>
}

export function DashboardWidgetBody({ widget, columns, variables, result, loading, onOpen, onPage }: { widget: DashboardWidget; columns: HeaderCol[]; variables: DashboardVariable[];
  result?: DashboardWidgetResult; loading: boolean; onOpen: (row: DashboardRecord) => void; onPage: (side: 'current' | 'baseline', page: number) => void }) {
  if (!result) return <p className="text-sm text-foreground/60">{loading ? 'Calculando…' : 'Os resultados serão atualizados ao salvar.'}</p>
  if (result.kind === 'unavailable') return <p role="status" className="text-sm text-foreground/70">{result.message}</p>
  const comparison = widget.comparison
  const currentLabel = comparison?.kind === 'segments' ? 'Grupo A' : comparison?.kind === 'period' ? `${comparison.from} a ${comparison.to}`
    : comparison?.kind === 'column' && widget.kind === 'metric' && widget.columnId ? dashboardFieldLabel(columns, widget.columnId) : 'Atual'
  const baselineLabel = comparison?.kind === 'segments' ? 'Grupo B' : comparison?.kind === 'period' ? 'Período anterior'
    : comparison?.kind === 'column' ? dashboardFieldLabel(columns, comparison.columnId) : 'Referência'
  if (result.kind === 'records' && widget.kind !== 'metric') {
    return <div className="grid gap-3">
      {result.baseline && <p className="text-xs font-medium text-foreground/65">{currentLabel}</p>}
      <Records result={result.current} fields={widget.fields} columns={columns} single={widget.kind === 'first'} onOpen={onOpen} onPage={page => onPage('current', page)} />
      {result.baseline && <div className="border-t border-divider pt-2">
        <p className="mb-2 text-xs font-medium text-foreground/65">{baselineLabel}</p>
        <Records result={result.baseline} fields={widget.fields} columns={columns} single={widget.kind === 'first'} onOpen={onOpen} onPage={page => onPage('baseline', page)} />
      </div>}
    </div>
  }
  if (result.kind !== 'metric' || widget.kind !== 'metric') return null
  const hasComparison = result.baseline !== undefined
  const count = widget.operation === 'rows' || widget.operation === 'count'
  const selected = (id?: string) => count ? undefined : columns.find(column => dashboardColumnId(column) === id)
  const variable = widget.operation === 'variable' ? variables.find(item => item.id === widget.variableId) : undefined
  const calculation = widget.rowCalculation
  const operands = calculation ? [selected(calculation.leftColumnId), selected(calculation.rightColumnId)] : []
  const monetary = operands.filter(column => column?.format === 'currency')
  const selectedColumn = variable?.kind === 'aggregate' && variable.operation !== 'count' ? selected(variable.columnId)
    : calculation ? (calculation.operator === '*' && monetary.length === 1 ? monetary[0] : undefined) : selected(widget.columnId)
  const referenceColumn = comparison?.kind === 'column' ? selected(comparison.columnId) : selectedColumn
  const format = (value: number | null, column?: HeaderCol) => value === null ? 'Sem dados' : displayValue(value, column)
  const difference = result.value === null || result.baseline == null ? null : result.value - result.baseline
  if (widget.display === 'indicator') return <div className="grid gap-2">
    {hasComparison && <p className="text-xs text-foreground/65">{currentLabel}</p>}
    <p className="break-words text-3xl leading-none font-semibold tracking-tight tabular-nums">{format(result.value, selectedColumn)}</p>
    {hasComparison && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-foreground/70">
      <span>{baselineLabel} <strong>{format(result.baseline ?? null, referenceColumn)}</strong></span>
      {difference !== null && <span className="rounded bg-active px-1.5 py-0.5 font-medium tabular-nums">
        {difference > 0 ? '+' : ''}{format(difference, selectedColumn)}
        {result.baseline && ` (${percent.format(difference / Math.abs(result.baseline))})` || ''}
      </span>}
    </div>}
  </div>
  if (!result.points.length || result.points.every(point => point.value === null && point.baseline == null)) return <p className="text-sm text-foreground/60">Sem dados</p>
  const Chart = widget.display === 'bar' ? BarChart : LineChart
  return <div className="flex h-full min-h-36 flex-col gap-2">
    {hasComparison && <div className="flex flex-wrap gap-3 text-xs text-foreground/75">
      <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 bg-primary" />{currentLabel}</span>
      <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dashed border-(--dashboard-reference)" />{baselineLabel}</span>
    </div>}
    <div className="min-h-28 flex-1">
      <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 280, height: 150 }}>
        <Chart data={result.points} margin={{ top: 6, right: 4, bottom: 2, left: 0 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--divider)" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--foreground)' }} minTickGap={14} />
          <YAxis width={52} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--foreground)' }} tickFormatter={value => format(value, selectedColumn)} />
          <Tooltip contentStyle={{ background: 'var(--background)', border: '1px solid var(--divider)', borderRadius: 8, color: 'var(--foreground)' }}
            formatter={(value, name) => [typeof value === 'number' ? format(value, name === baselineLabel ? referenceColumn : selectedColumn) : String(value), name]}
            labelFormatter={(label, payload) => { const previous = payload?.[0]?.payload?.baselineLabel; return previous ? `${label} / ${previous}` : label }} />
          {widget.display === 'bar' ? <>
            <Bar dataKey="value" name={currentLabel} fill={PRIMARY} radius={[3, 3, 0, 0]} maxBarSize={38} isAnimationActive={false} />
            {hasComparison && <Bar dataKey="baseline" name={baselineLabel} fill={REFERENCE} stroke={REFERENCE} strokeDasharray="3 2" fillOpacity={0.55} radius={[3, 3, 0, 0]} maxBarSize={38} isAnimationActive={false} />}
          </> : <>
            <Line dataKey="value" name={currentLabel} stroke={PRIMARY} strokeWidth={2} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
            {hasComparison && <Line dataKey="baseline" name={baselineLabel} stroke={REFERENCE} strokeWidth={2} strokeDasharray="5 3" dot={{ r: 3 }} connectNulls isAnimationActive={false} />}
          </>}
        </Chart>
      </ResponsiveContainer>
    </div>
    <p className="text-xs text-foreground/65">{currentLabel} {format(result.value, selectedColumn)}{hasComparison && ` · ${baselineLabel} ${format(result.baseline ?? null, referenceColumn)}`}
      {result.truncated && ' · Até 50 pontos exibidos'}</p>
  </div>
}
