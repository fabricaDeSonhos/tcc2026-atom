import { DASHBOARD_MAX_POINTS, DASHBOARD_RECORD_LIMIT, type DashboardAggregation, type DashboardOperator, type DashboardPoint, type DashboardRecord, type DashboardRecords, type DashboardScalar, type DashboardVariable, type DashboardWidget, type DashboardWidgetResult } from '@/contracts/dashboard';
import { dashboardObject } from './page-dashboard-config.js';

export function aggregateDashboard(operation: DashboardAggregation, values: readonly DashboardScalar[], rows: number): number | null {
  if (operation === 'rows') return rows;
  if (operation === 'count') return values.filter(value => value !== null && value !== '' && (!Array.isArray(value) || value.length > 0)).length;
  const numbers = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (!numbers.length) return null;
  if (operation === 'median') {
    numbers.sort((a, b) => a - b);
    const center = Math.floor(numbers.length / 2);
    return numbers.length % 2 ? numbers[center]! : numbers[center - 1]! / 2 + numbers[center]! / 2;
  }
  if (operation === 'min') return numbers.reduce((a, b) => Math.min(a, b));
  if (operation === 'max') return numbers.reduce((a, b) => Math.max(a, b));
  const result = numbers.reduce((sum, value) => sum + (operation === 'average' ? value / numbers.length : value), 0);
  return Number.isFinite(result) ? result : null;
}

export const DAY_MS = 86_400_000;
export function shiftDashboardDay(day: string, days: number) {
  return new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);
}

export function dashboardDay(value: DashboardScalar, formatter: Intl.DateTimeFormat): string | null {
  if (typeof value !== 'string') return null;
  const instant = Date.parse(value.split('@')[0]!);
  return Number.isFinite(instant) ? formatter.format(instant) : null;
}

export function dashboardValue(row: DashboardRecord, id?: string): DashboardScalar {
  return id === 'page_title' ? row.title : row.values[id ?? ''] ?? null;
}

function calculate(left: DashboardScalar, operator: DashboardOperator, right: DashboardScalar): number | null {
  if (typeof left !== 'number' || typeof right !== 'number' || (operator === '/' && right === 0)) return null;
  const result = operator === '+' ? left + right : operator === '-' ? left - right : operator === '*' ? left * right : left / right;
  return Number.isFinite(result) ? result : null;
}

export function dashboardVariableAggregates(id: string, variables: readonly DashboardVariable[]) {
  const visited = new Set<string>();
  const aggregates: Extract<DashboardVariable, { kind: 'aggregate' }>[] = [];
  function collect(id: string) {
    if (visited.has(id)) return;
    visited.add(id);
    const variable = variables.find(entry => entry.id === id);
    if (variable?.kind === 'aggregate') aggregates.push(variable);
    if (variable?.kind === 'arithmetic') { collect(variable.leftId); collect(variable.rightId); }
  }
  collect(id);
  return aggregates;
}

function aggregateColumn(operation: DashboardAggregation, rows: DashboardRecord[], columnId?: string) {
  return aggregateDashboard(operation, operation === 'rows' ? [] : rows.map(row => dashboardValue(row, columnId)), rows.length);
}

function evaluateVariable(id: string, rows: DashboardRecord[], variables: readonly DashboardVariable[]) {
  const values = new Map<string, number | null>();
  function resolve(id: string): number | null {
    if (values.has(id)) return values.get(id) ?? null;
    const variable = variables.find(entry => entry.id === id);
    if (!variable) return null;
    const result = variable.kind === 'aggregate' ? aggregateColumn(variable.operation, rows, variable.columnId)
      : calculate(resolve(variable.leftId), variable.operator, resolve(variable.rightId));
    values.set(id, result);
    return result;
  }
  return resolve(id);
}

const sortText = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
function compareValues(a: DashboardScalar, b: DashboardScalar, direction: 'asc' | 'desc') {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  const comparison = typeof a === 'number' && typeof b === 'number' ? a - b : sortText.compare(String(a), String(b));
  return direction === 'asc' ? comparison : -comparison;
}

function records(widget: Extract<DashboardWidget, { kind: 'records' | 'first' }>, rows: DashboardRecord[], page: number): DashboardRecords {
  const { columnId, direction } = widget.sort;
  const sorted = [...rows].sort((a, b) => compareValues(dashboardValue(a, columnId), dashboardValue(b, columnId), direction) || a.id.localeCompare(b.id));
  const index = widget.kind === 'first' ? 0 : Math.min(page, Math.max(0, Math.ceil(rows.length / DASHBOARD_RECORD_LIMIT) - 1));
  const offset = index * DASHBOARD_RECORD_LIMIT;
  return { total: rows.length, page: index, rows: sorted.slice(offset, offset + (widget.kind === 'first' ? 1 : DASHBOARD_RECORD_LIMIT)).map(row => ({
    id: row.id, title: row.title, values: Object.fromEntries(widget.fields.map(id => [id, dashboardValue(row, id)])),
  })) };
}

export function dashboardWidgetResult(widget: DashboardWidget, current: DashboardRecord[], baseline: DashboardRecord[] | undefined,
  formatter: Intl.DateTimeFormat, options: unknown, pages: { current?: number; baseline?: number } = {}, variables: readonly DashboardVariable[] = []): DashboardWidgetResult {
  if (widget.kind !== 'metric') return { kind: 'records', current: records(widget, current, pages.current ?? 0),
    ...(baseline && { baseline: records(widget, baseline, pages.baseline ?? 0) }) };

  const comparison = widget.comparison;
  const baselineColumn = comparison?.kind === 'column' ? comparison.columnId : widget.columnId;
  const metric = (rows: DashboardRecord[], columnId?: string) => {
    if (widget.operation === 'variable') return evaluateVariable(widget.variableId!, rows, variables);
    const calculation = widget.rowCalculation;
    if (!calculation) return aggregateColumn(widget.operation, rows, columnId);
    return aggregateDashboard(widget.operation, rows.map(row => calculate(dashboardValue(row, calculation.leftColumnId), calculation.operator,
      dashboardValue(row, calculation.rightColumnId))), rows.length);
  };
  const result = { kind: 'metric' as const, value: metric(current, widget.columnId),
    ...(baseline && { baseline: metric(baseline, baselineColumn) }), points: [] as DashboardPoint[] };
  if (widget.display === 'indicator') return result;

  const labels = new Map((Array.isArray(options) ? options : []).map(dashboardObject).map(option => [String(option.id), String(option.value)]));
  const dayShift = comparison?.kind === 'period' && widget.groupBy === comparison.columnId
    ? (Date.parse(comparison.to) - Date.parse(comparison.from)) / DAY_MS + 1 : 0;
  function group(rows: DashboardRecord[], shift: number) {
    const groups = new Map<string, DashboardRecord[]>();
    for (const row of rows) {
      const value = dashboardValue(row, widget.kind === 'metric' ? widget.groupBy : undefined);
      const day = widget.kind === 'metric' && widget.display === 'line' ? dashboardDay(value, formatter) : null;
      const key = day ? shiftDashboardDay(day, shift) : widget.kind === 'metric' && widget.display === 'bar' ? String(value ?? '') : null;
      if (key === null) continue;
      const bucket = groups.get(key);
      if (bucket) bucket.push(row);
      else groups.set(key, [row]);
    }
    return groups;
  }
  const groups = group(current, 0), reference = group(baseline ?? [], dayShift);
  const keys = [...new Set([...groups.keys(), ...reference.keys()])].sort((a, b) => widget.display === 'line'
    ? a.localeCompare(b) : sortText.compare(labels.get(a) ?? a, labels.get(b) ?? b));
  const dateLabel = (day: string) => day.split('-').reverse().join('/');
  result.points = (widget.display === 'line' ? keys.slice(-DASHBOARD_MAX_POINTS) : keys.slice(0, DASHBOARD_MAX_POINTS)).map(key => ({
    label: widget.display === 'line' ? dateLabel(key) : labels.get(key) ?? (key || 'Sem valor'),
    value: metric(groups.get(key) ?? [], widget.columnId),
    ...(baseline && { baseline: metric(reference.get(key) ?? [], baselineColumn) }),
    ...(baseline && dayShift > 0 && { baselineLabel: dateLabel(shiftDashboardDay(key, -dayShift)) }),
  }));
  return { ...result, ...(keys.length > DASHBOARD_MAX_POINTS && { truncated: true }) };
}
