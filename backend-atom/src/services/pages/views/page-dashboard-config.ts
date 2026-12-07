import { DASHBOARD_AGGREGATIONS, DASHBOARD_ARITHMETIC, DASHBOARD_COLUMNS, DASHBOARD_MAX_VARIABLES, DASHBOARD_MAX_WIDGETS,
  type DashboardClause, type DashboardConfig, type DashboardVariable, type DashboardWidget } from '@/contracts/dashboard';
import { isUlid } from '@/utils/ulid';
import { ViewFiltersValidationError } from '@/services/view-filters-v2';
import { QUERY_FILTER_CONDITIONS } from '@/services/pages/views/page-view-query-contract';

export function dashboardObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

const column = (value: unknown) => value === 'page_title' || isUlid(value);
const isOperation = (value: unknown) => DASHBOARD_AGGREGATIONS.some(operation => operation === value);
const isArithmetic = (value: unknown) => DASHBOARD_ARITHMETIC.some(operation => operation === value);
const within = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
const day = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && value === new Date(value).toISOString().slice(0, 10);
const conditions = (value: unknown): value is DashboardClause[] => Array.isArray(value) && value.length <= 20 && value.every(raw => {
  const clause = dashboardObject(raw);
  return column(clause.columnId) && (QUERY_FILTER_CONDITIONS as readonly string[]).includes(String(clause.condition))
    && Array.isArray(clause.values) && (clause.condition === 'isNotEmpty' ? clause.values.length === 0 : clause.values.length > 0) && clause.values.length <= 50
    && clause.values.every(value => typeof value === 'string' && value.length <= 500 && !value.includes('\0'));
});

function isWidget(raw: unknown, variables: ReadonlySet<string>): raw is DashboardWidget {
  const widget = dashboardObject(raw);
  if (!isUlid(widget.id) || typeof widget.title !== 'string' || !widget.title.trim() || widget.title.length > 120 || !conditions(widget.conditions)) return false;
  if (widget.comparison !== undefined) {
    const comparison = dashboardObject(widget.comparison);
    if (comparison.kind === 'segments') { if (!conditions(comparison.current) || !conditions(comparison.baseline)) return false; }
    else if (comparison.kind === 'column') {
      if (widget.kind !== 'metric' || widget.operation === 'rows' || widget.operation === 'variable' || widget.rowCalculation || !isUlid(comparison.columnId)) return false;
    }
    else if (comparison.kind === 'period') {
      if (!isUlid(comparison.columnId) || !day(comparison.from) || !day(comparison.to) || comparison.to < comparison.from
        || Date.parse(comparison.to) - Date.parse(comparison.from) > 366 * 86_400_000) return false;
    } else return false;
  }
  if (widget.kind === 'metric') {
    if (!['indicator', 'bar', 'line'].includes(String(widget.display)) || (widget.display !== 'indicator' && !isUlid(widget.groupBy))) return false;
    if (widget.operation === 'variable') return isUlid(widget.variableId) && variables.has(widget.variableId) && widget.rowCalculation === undefined;
    if (!isOperation(widget.operation)) return false;
    if (widget.rowCalculation !== undefined) {
      const calc = dashboardObject(widget.rowCalculation);
      return widget.operation !== 'rows' && widget.operation !== 'count' && isUlid(calc.leftColumnId) && isUlid(calc.rightColumnId) && isArithmetic(calc.operator);
    }
    return widget.operation === 'rows' || column(widget.columnId);
  }
  const sort = dashboardObject(widget.sort);
  return (widget.kind === 'records' || widget.kind === 'first') && Array.isArray(widget.fields) && widget.fields.length <= 6
    && widget.fields.every(isUlid) && new Set(widget.fields).size === widget.fields.length
    && column(sort.columnId) && (sort.direction === 'asc' || sort.direction === 'desc');
}

function parseVariables(raw: unknown): DashboardVariable[] {
  const invalid = () => new ViewFiltersValidationError('Revise as variáveis do Dashboard. Use nomes únicos e evite referências circulares.');
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > DASHBOARD_MAX_VARIABLES) throw invalid();
  const variables = new Map<string, DashboardVariable>();
  const names = new Set<string>();
  for (const entry of raw) {
    const variable = dashboardObject(entry);
    const name = typeof variable.name === 'string' ? variable.name.trim().toLocaleLowerCase('pt-BR') : '';
    if (!isUlid(variable.id) || variables.has(variable.id) || !name || name.length > 80 || names.has(name)) throw invalid();
    if (variable.kind === 'aggregate') {
      if (!isOperation(variable.operation) || (variable.operation !== 'rows' && !column(variable.columnId))) throw invalid();
    } else if (variable.kind !== 'arithmetic' || !isUlid(variable.leftId) || !isUlid(variable.rightId) || !isArithmetic(variable.operator)) throw invalid();
    variables.set(variable.id, entry as DashboardVariable);
    names.add(name);
  }
  const resolved = new Set<string>();
  const resolving = new Set<string>();
  function visit(id: string) {
    if (resolved.has(id)) return;
    const variable = variables.get(id);
    if (!variable || resolving.has(id)) throw invalid();
    resolving.add(id);
    if (variable.kind === 'arithmetic') { visit(variable.leftId); visit(variable.rightId); }
    resolving.delete(id);
    resolved.add(id);
  }
  variables.forEach(variable => visit(variable.id));
  return [...variables.values()];
}

export function parseDashboardConfig(raw: unknown): DashboardConfig {
  const config = dashboardObject(raw);
  const layouts = dashboardObject(config.layouts);
  const invalid = () => new ViewFiltersValidationError('Configuração do Dashboard inválida');
  const variables = new Set(parseVariables(config.variables).map(variable => variable.id));
  if (config.version !== 1 || !within(config.revision, 0, Number.MAX_SAFE_INTEGER - 1) || typeof config.timeZone !== 'string'
    || config.timeZone.length > 80 || !Array.isArray(config.widgets) || config.widgets.length > DASHBOARD_MAX_WIDGETS || !config.widgets.every(widget => isWidget(widget, variables))) throw invalid();
  const widgets = config.widgets as DashboardWidget[];
  try { new Intl.DateTimeFormat('pt-BR', { timeZone: config.timeZone }); } catch { throw invalid(); }
  const ids = new Set(widgets.map(widget => widget.id));
  if (ids.size !== widgets.length) throw invalid();
  for (const [breakpoint, cols] of Object.entries(DASHBOARD_COLUMNS)) {
    const positions = layouts[breakpoint];
    if (!Array.isArray(positions) || positions.length !== ids.size || new Set(positions.map(raw => dashboardObject(raw).i)).size !== ids.size) throw invalid();
    for (const raw of positions) {
      const { i, x, y, w, h } = dashboardObject(raw);
      if (typeof i !== 'string' || !ids.has(i) || !within(x, 0, cols - 1) || !within(y, 0, 500) || !within(w, 1, cols - x) || !within(h, 2, 24)) throw invalid();
    }
  }
  return raw as DashboardConfig;
}

export function dashboardPreviewConfig(config: DashboardConfig, preview: NonNullable<import('@/contracts/dashboard').DashboardQuery['preview']>): DashboardConfig {
  const widgets = [preview.widget];
  const position = { i: dashboardObject(preview.widget).id, x: 0, y: 0, w: 3, h: 3 };
  return parseDashboardConfig({ ...config, variables: preview.variables, widgets, layouts: { desktop: [position], tablet: [position] } });
}
