import sql from '@/db/client-db';
import type { Schema } from '@/db/schemas/index';
import type { DashboardAggregation, DashboardClause, DashboardQuery, DashboardRecord, DashboardResult, DashboardScalar, DashboardVariable, DashboardWidget } from '@/contracts/dashboard';
import { dashboardObject, dashboardPreviewConfig, parseDashboardConfig } from '@/services/pages/views/page-dashboard-config';
import { DAY_MS, dashboardDay, dashboardValue, dashboardVariableAggregates, dashboardWidgetResult, shiftDashboardDay } from '@/services/pages/views/page-dashboard-results';
import { VALUE_CODECS } from '@/services/value-codec';
import { reconcileViewFilters } from '@/services/view-filters-v2';
import { formulaFilterType, formulaFilterValue } from '@/services/formulas/engine/formulaFilter';
import views, { candidateAccess } from './page-view-query-repository.js';
import formulas from './page-formula-repository.js';
import relations from './page-relation-repository.js';
import { compileCalculatedFilters, compileQueryFilters, type QueryColumn } from './page-view-query-filters.js';
import { PageViewQueryError } from './page-view-query-cursor.js';
import { accessGuard, correlatedPageReadGuard } from './scoped-access-repository.js';
import { isUlid } from '@/utils/ulid';

const BATCH_SIZE = 200;
const TITLE = 'page_title';
const REVIEW = 'Revise as propriedades e as condições deste widget.';
const CALCULATION = 'Há valores calculados indisponíveis neste widget.';

function computed(column: QueryColumn) { return column.type === 'formula' || column.type === 'extract_as'; }
function numeric(column: QueryColumn | undefined) {
  return column?.type === 'numeric' || column?.type === 'extract_as' || (column?.type === 'formula'
    && formulaFilterType(dashboardObject(column.data?.formula).resultType) === 'numeric');
}
function scalar(value: unknown): DashboardScalar {
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return Array.isArray(value) && value.every(item => typeof item === 'string') ? value : null;
}

function compileCohort(clauses: DashboardClause[], columns: QueryColumn[], actor: string) {
  const calculated = compileCalculatedFilters(columns, clauses);
  const stored = compileQueryFilters(columns, clauses, actor);
  return { calculated, stored,
    valid: clauses.every(clause => {
      const col = columns.find(column => column.id === clause.columnId);
      if (col && computed(col)) return compileCalculatedFilters(columns, [clause]).length === 1;
      const single = compileQueryFilters(columns, [clause], actor);
      return single.where.text !== 'TRUE' || Boolean(single.joins.text);
    }),
  };
}

function prepareWidget(widget: DashboardWidget, columns: QueryColumn[], actor: string, global: DashboardClause[], variables: readonly DashboardVariable[]) {
  const find = (id?: string) => columns.find(column => column.id === id);
  const comparison = widget.comparison;
  const base = [...global, ...widget.conditions];
  const current = compileCohort([...base, ...(comparison?.kind === 'segments' ? comparison.current : [])], columns, actor);
  const baseline = comparison?.kind === 'segments' ? compileCohort([...base, ...comparison.baseline], columns, actor) : comparison ? current : undefined;
  const groupColumn = widget.kind === 'metric' ? find(widget.groupBy) : undefined;
  const referenced = new Set([...base, ...(comparison?.kind === 'segments' ? [...comparison.current, ...comparison.baseline] : [])].map(clause => clause.columnId));
  let valid = current.valid && (!baseline || baseline.valid);
  if (widget.kind === 'metric') {
    const validMetric = (operation: DashboardAggregation, id?: string) => operation === 'rows' || (operation === 'count'
      ? id === TITLE || Boolean(find(id) && find(id)?.type !== 'flow') : numeric(find(id)));
    if (widget.operation === 'variable') {
      const required = dashboardVariableAggregates(widget.variableId!, variables);
      valid &&= required.every(variable => validMetric(variable.operation, variable.columnId));
      required.forEach(variable => { if (variable.operation !== 'rows' && variable.columnId) referenced.add(variable.columnId); });
    } else if (widget.rowCalculation) {
      const ids = [widget.rowCalculation.leftColumnId, widget.rowCalculation.rightColumnId];
      valid &&= ids.every(id => numeric(find(id)));
      ids.forEach(id => referenced.add(id));
    } else {
      valid &&= validMetric(widget.operation, widget.columnId) && (comparison?.kind !== 'column' || validMetric(widget.operation, comparison.columnId));
      if (widget.columnId && widget.operation !== 'rows') referenced.add(widget.columnId);
    }
    valid &&= widget.display === 'indicator' || groupColumn?.type === (widget.display === 'bar' ? 'select' : 'date');
    if (groupColumn && widget.display !== 'indicator') referenced.add(groupColumn.id);
  } else {
    valid &&= widget.fields.every(id => Boolean(find(id) && find(id)?.type !== 'flow'))
      && (widget.sort.columnId === TITLE || Boolean(find(widget.sort.columnId) && find(widget.sort.columnId)?.type !== 'flow'));
    [...widget.fields, widget.sort.columnId].forEach(id => referenced.add(id));
  }
  if (comparison?.kind === 'column') referenced.add(comparison.columnId);
  if (comparison?.kind === 'period') {
    referenced.add(comparison.columnId);
    valid &&= find(comparison.columnId)?.type === 'date';
  }
  return { widget, current, baseline, valid, groupColumn, referenced, errors: false, rows: [] as DashboardRecord[], referenceRows: [] as DashboardRecord[] };
}

function matchesPeriod(widget: DashboardWidget, row: DashboardRecord, formatter: Intl.DateTimeFormat, baseline: boolean) {
  const comparison = widget.comparison;
  if (comparison?.kind !== 'period') return true;
  const day = dashboardDay(dashboardValue(row, comparison.columnId), formatter);
  if (!day) return false;
  if (!baseline) return day >= comparison.from && day <= comparison.to;
  const days = (Date.parse(comparison.to) - Date.parse(comparison.from)) / DAY_MS + 1;
  return day >= shiftDashboardDay(comparison.from, -days) && day < comparison.from;
}

type Execute = <T>(statement: SqlStatement) => Promise<T[]>;
const executeSql: Execute = async <T>(statement: SqlStatement) => {
  const rows = await sql<T>(statement, 'query');
  if (!Array.isArray(rows)) throw new Error('Consulta do Dashboard retornou um resultado inválido');
  return rows;
};

export class PageDashboardStore {
  constructor(private readonly execute = executeSql, private readonly viewStore = views,
    private readonly formulaStore = formulas, private readonly relationStore = relations) {}

  async query(pageId: string, viewId: string, actor: string, request: DashboardQuery): Promise<DashboardResult> {
    const { page, columns } = await this.viewStore.metadata(pageId, actor);
    const view = dashboardObject(page.data[viewId]);
    if (view.view !== 'dashboard' || view.deletedAt != null) throw new PageViewQueryError(404, 'Dashboard não encontrado');
    const saved = parseDashboardConfig(view.dashboard);
    if (request.preview) {
      const guard = accessGuard('page', pageId, actor, 'write', 'update');
      const [permission] = await this.execute<{ allowed: boolean }>({ text: `SELECT ${guard.text} AS allowed`, values: guard.values });
      if (!permission?.allowed) throw new PageViewQueryError(403, 'Sem permissão para editar o Dashboard');
    }
    const config = request.preview ? dashboardPreviewConfig(saved, request.preview) : saved;
    const state: DashboardResult = { revision: config.revision, widgets: {}, dependencies: [] };
    const filters = reconcileViewFilters(view.filters, [{ id: TITLE, type: 'text' }, ...columns.map(col => ({ id: col.id,
      type: col.type as Schema.ColumnType, ...(Array.isArray(col.data?.options) && { options: col.data.options as Schema.SelectOption[] }),
      ...(col.type === 'formula' && { resultType: dashboardObject(col.data?.formula).resultType }),
    }))]);
    const plans = config.widgets.map(widget => prepareWidget(widget, columns, actor, filters.clauses, config.variables ?? []));
    plans.filter(plan => !plan.valid).forEach(plan => { state.widgets[plan.widget.id] = { kind: 'unavailable', message: REVIEW }; });
    const active = plans.filter(plan => plan.valid);
    if (!active.length) return state;
    const usable = new Set(active.flatMap(plan => [...plan.referenced]));
    const selected = columns.filter(column => usable.has(column.id));
    const cohorts = [...new Set(active.flatMap(plan => plan.baseline ? [plan.current, plan.baseline] : [plan.current]))];
    const flagSql = cohorts.map(({ stored }) => `EXISTS (SELECT 1 FROM pages candidate ${stored.joins.text} WHERE candidate.id = source.id AND ${stored.where.text})`);
    const flagValues = cohorts.flatMap(({ stored }) => [...stored.joins.values, ...stored.where.values]);
    const guard = candidateAccess(pageId, actor);
    const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone: config.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    let after = '';
    for (;;) {
      const batch = await this.execute<{ id: string; title: string | null; flags: string }>({
        text: `WITH matched AS MATERIALIZED (
          SELECT source.id, source.title, jsonb_build_array(${flagSql.join(', ')})::text AS flags
          FROM page_edges edge JOIN pages source ON source.id = edge.child_id
          JOIN pages candidate ON candidate.id = source.id
          WHERE edge.parent_id = ? AND source.id > ? AND source.deleted_at IS NULL AND ${guard.text}
          ORDER BY source.id LIMIT ?
        ) SELECT * FROM matched ORDER BY id`,
        values: [...flagValues, pageId, after, ...guard.values, BATCH_SIZE],
      });
      if (!batch.length) break;
      const matched = batch.map(row => ({ ...row, allows: JSON.parse(row.flags) as boolean[] })).filter(row => row.allows.some(Boolean));
      const rows = new Map<string, DashboardRecord>(matched.map(row => [row.id, { id: row.id, title: row.title, values: {} }]));
      const failed = await this.values(pageId, actor, selected, rows);
      for (const row of matched) {
        const record = rows.get(row.id)!;
        for (const plan of active) {
          const matches = (cohort: typeof plan.current, baseline: boolean) => {
            if (!row.allows[cohorts.indexOf(cohort)] || !matchesPeriod(plan.widget, record, formatter, baseline)) return false;
            if ([...plan.referenced].some(id => failed.get(row.id)?.has(id))) { plan.errors = true; return false; }
            return cohort.calculated.every(filter => filter.matches(dashboardValue(record, filter.column.id)));
          };
          if (matches(plan.current, false)) plan.rows.push(record);
          if (plan.baseline && matches(plan.baseline, true)) plan.referenceRows.push(record);
        }
      }
      if (batch.length < BATCH_SIZE) break;
      after = batch.at(-1)!.id;
    }
    for (const plan of active) state.widgets[plan.widget.id] = plan.errors ? { kind: 'unavailable', message: CALCULATION }
      : dashboardWidgetResult(plan.widget, plan.rows, plan.baseline ? plan.referenceRows : undefined, formatter, plan.groupColumn?.data?.options, request.pages?.[plan.widget.id], config.variables);

    const destinations = [...new Set(columns.filter(col => col.type === 'relation')
      .map(col => dashboardObject(col.data?.relation).targetDatabaseId).filter(isUlid))];
    if (destinations.length) {
      const readable = correlatedPageReadGuard('target.id', actor);
      state.dependencies = (await this.execute<{ id: string }>({ text: `SELECT target.id FROM pages target
        WHERE target.id IN (SELECT jsonb_array_elements_text(?::jsonb)) AND ${readable.text}`,
      values: [JSON.stringify(destinations), ...readable.values] })).map(row => row.id);
    }
    await this.viewStore.requirePageAccess(pageId, actor);
    return state;
  }

  private async values(pageId: string, actor: string, columns: QueryColumn[], rows: Map<string, DashboardRecord>) {
    const failed = new Map<string, Set<string>>();
    if (!rows.size) return failed;
    const ids = [...rows.keys()];
    const stored = columns.filter(col => !computed(col) && col.type !== 'flow');
    const formulaColumns = columns.filter(col => col.type === 'formula');
    const rollups = columns.filter(col => col.type === 'extract_as');
    const [cells, evaluated, summaries] = await Promise.all([
      stored.length ? this.execute<{ page_id: string; page_column_id: string; data: string }>({
        text: `SELECT page_id, page_column_id, data FROM page_columns_values
          WHERE page_id IN (SELECT jsonb_array_elements_text(?::jsonb)) AND page_column_id IN (SELECT jsonb_array_elements_text(?::jsonb))`,
        values: [JSON.stringify(ids), JSON.stringify(stored.map(col => col.id))],
      }) : [],
      this.formulaStore.evaluateColumns(pageId, formulaColumns.map(col => ({ id: col.id,
        source: String(dashboardObject(col.data?.formula).source ?? ''),
      })), ids, actor),
      Promise.all(rollups.map(async col => {
        const values: Record<string, number | null> = col.data?.rollupResult
          ? await this.relationStore.resolveRollupValues({ ...col, parent_id: pageId }, ids, actor) : {};
        return [col.id, values] as const;
      })),
    ]);
    const byId = new Map(stored.map(col => [col.id, col]));
    const links: { row: DashboardRecord; column: string; ids: string[] }[] = [];
    for (const cell of cells) {
      const col = byId.get(cell.page_column_id);
      const row = rows.get(cell.page_id);
      if (!col?.type || !row) continue;
      try {
        const value = scalar(VALUE_CODECS[col.type as Schema.ColumnType]?.decode(cell.data));
        if (col.type === 'relation' && Array.isArray(value)) links.push({ row, column: col.id, ids: value });
        else row.values[col.id] = value;
      } catch { row.values[col.id] = null; }
    }
    if (links.length) {
      const visible = await this.relationStore.resolveVisibleTargets(links.flatMap(link => link.ids), actor);
      for (const link of links) link.row.values[link.column] = link.ids.flatMap(id => visible[id] ? [visible[id].title ?? 'Sem título'] : []);
    }
    for (const [id, row] of rows) {
      const errors = new Set<string>();
      for (const col of formulaColumns) {
        const result = evaluated[col.id]?.[id];
        if (!result?.ok) errors.add(col.id);
        else row.values[col.id] = scalar(formulaFilterValue(result.value));
      }
      for (const [columnId, values] of summaries) {
        if (!(id in values)) errors.add(columnId);
        else row.values[columnId] = values[id] ?? null;
      }
      if (errors.size) failed.set(id, errors);
    }
    return failed;
  }
}

export default new PageDashboardStore();
