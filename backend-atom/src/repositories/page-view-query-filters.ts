import type { QueryFilterClause } from '@/services/pages/views/page-view-query-contract';
import {simplifySqlText, simplifyText} from '@/utils/slugify';
import {cellDateIntervalSql, cellJsonSql, cellTypeSql, cellValueSql} from '@/repositories/page-json-value-sql';
import {accessGuard, correlatedPageReadGuard} from '@/repositories/scoped-access-repository';
import {formulaFilterType, formulaFilterValue} from '@/services/formulas/engine/formulaFilter';
import {ULID_RE} from '@/utils/ulid';

export interface QueryColumn { id: string; name: string | null; type: string | null; data: Record<string, unknown> | null; parent_id?: string | null }
export interface QuerySqlFragment { text: string; values: unknown[] }
export interface CompiledQueryFilters { joins: QuerySqlFragment; where: QuerySqlFragment }

export function normalizeQueryText(value: string): string {
  return simplifyText(value);
}

function dateOperand(value: string): { start: number; end: number } | null {
  const start = Date.parse(value);
  if (!Number.isFinite(start)) return null;
  return { start, end: start + (/^\d{4}-\d{2}-\d{2}$/.test(value) ? 86_400_000 - 1 : 0) };
}

/** Matches the frontend predicate, including ignored incomplete clauses. */
export function compileQueryFilters(columns: readonly QueryColumn[], clauses: readonly QueryFilterClause[], userId?: string): CompiledQueryFilters {
  const joins: string[] = [], joinValues: unknown[] = [], where: string[] = [], values: unknown[] = [];
  const byId = new Map(columns.map((column) => [column.id, column]));
  for (const clause of clauses) {
    const title = clause.columnId === 'page_title';
    const column = byId.get(clause.columnId);
    const type = title ? 'text' : column?.type;
    const operands = clause.values;
    if (!type || type === 'flow') continue;
    const alias = `filter_${joins.length}`;
    let predicate = '', expected: unknown[] = [];
    const value = cellValueSql(alias);
    const textValue = simplifySqlText(title ? 'candidate.title' : value);
    const kind = title ? "CASE WHEN candidate.title IS NULL THEN 'null' ELSE 'text' END" : cellTypeSql(alias);
    if (type === 'relation' && userId && clause.condition === 'contains' && operands.length && operands.every(id => ULID_RE.test(id))) {
      const targetDatabaseId = (column?.data?.relation as {targetDatabaseId?: unknown} | undefined)?.targetDatabaseId;
      if (typeof targetDatabaseId !== 'string' || !ULID_RE.test(targetDatabaseId)) continue;
      const targetGuard = correlatedPageReadGuard('linked.id', userId);
      const databaseGuard = accessGuard('page', targetDatabaseId, userId, 'read', 'view');
      where.push(`(${databaseGuard.text} AND EXISTS (SELECT 1 FROM page_columns_values relation_cell
        JOIN page_relation_links link ON link.source_cell_id = relation_cell.id
        JOIN pages linked ON linked.id = link.target_page_id AND linked.deleted_at IS NULL
        JOIN page_edges linked_edge ON linked_edge.child_id = linked.id AND linked_edge.parent_id = ?
        WHERE relation_cell.page_id = candidate.id AND relation_cell.page_column_id = ?
          AND linked.id IN (SELECT value FROM json_each(?)) AND ${targetGuard.text}))`);
      values.push(...databaseGuard.values, targetDatabaseId, clause.columnId, JSON.stringify(operands), ...targetGuard.values);
      continue;
    } else if (type === 'text' && clause.condition === 'isNotEmpty' && operands.length === 0) {
      // Whitespace-only text counts as empty, as in the frontend predicate.
      predicate = `${kind} = 'text' AND trim(${title ? 'candidate.title' : value}) <> ''`;
    } else if (type === 'text' && operands.length === 1 && (clause.condition === 'equals' || clause.condition === 'contains' && operands[0]!.length > 0)) {
      predicate = `${kind} = 'text' AND ${clause.condition === 'equals' ? `${textValue} = ?` : `instr(${textValue}, ?) > 0`}`;
      expected = [normalizeQueryText(operands[0]!)];
    } else if (type === 'numeric' && operands.length === 1 && operands[0]!.trim() && Number.isFinite(Number(operands[0])) && ['equals', 'greaterThan', 'lessThan'].includes(clause.condition)) {
      predicate = `${kind} IN ('integer','real') AND ${value} ${clause.condition === 'equals' ? '=' : clause.condition === 'greaterThan' ? '>' : '<'} ?`;
      expected = [Number(operands[0])];
    } else if (type === 'select' && clause.condition === 'equals' && operands.length > 0 && operands.every((value) => value.trim().length > 0)) {
      predicate = `${kind} = 'text' AND ${value} IN (${operands.map(() => '?').join(',')})`;
      expected = [...operands];
    } else if (type === 'multi-select' && clause.condition === 'contains' && operands.length > 0
      && operands.every((operand) => operand.trim())) {
      predicate = `${kind} = 'array' AND EXISTS (SELECT 1 FROM json_each(${cellJsonSql(alias)}, '$.value') option
        WHERE option.value IN (${operands.map(() => '?').join(',')}))`;
      expected = [...operands];
    } else if (type === 'checkbox' && clause.condition === 'equals' && operands.length === 1 && ['true', 'false'].includes(operands[0]!)) {
      predicate = operands[0] === 'true' ? `${kind} = 'true'`
        : `(${kind} = 'false' OR ${kind} IS NULL OR ${kind} = 'null')`;
    } else if (type === 'date' && (clause.condition === 'equals' && operands.length === 1 || clause.condition === 'between' && operands.length === 2)) {
      const dates = operands.map(dateOperand);
      if (dates.some((date) => date === null)) continue;
      const intervals = dates as { start: number; end: number }[];
      const interval = cellDateIntervalSql(alias);
      predicate = `${interval.start} <= ? AND ${interval.end} >= ?`;
      expected = [Math.max(...intervals.map((date) => date.end)), Math.min(...intervals.map((date) => date.start))];
    }
    if (!predicate) continue;
    if (!title) {
      joins.push(`LEFT JOIN page_columns_values ${alias} ON ${alias}.page_id = candidate.id AND ${alias}.page_column_id = ?`);
      joinValues.push(clause.columnId);
    }
    where.push(`(${predicate})`);
    values.push(...expected);
  }
  return { joins: { text: joins.join('\n'), values: joinValues }, where: { text: where.length ? where.join(' AND ') : '1', values } };
}

export interface CalculatedFilter {
  column: QueryColumn;
  matches: (value: unknown) => boolean;
}

export function compileCalculatedFilters(columns: readonly QueryColumn[], clauses: readonly QueryFilterClause[]): CalculatedFilter[] {
  const byId = new Map(columns.map(column => [column.id, column]));
  return clauses.flatMap(({columnId, condition, values}) => {
    const column = byId.get(columnId);
    if (!column) return [];
    const type = column.type === 'extract_as' ? 'numeric' : column.type === 'formula'
      ? formulaFilterType((column.data?.formula as {resultType?: unknown} | undefined)?.resultType) : undefined;
    if (condition === 'isNotEmpty') {
      if (type !== 'text' || values.length !== 0) return [];
      return [{ column, matches: value => { const text = formulaFilterValue(value); return typeof text === 'string' && text.trim().length > 0; } }];
    }
    if (values.length !== 1) return [];
    const operand = values[0]!;
    let compare: (value: unknown) => boolean;
    if (type === 'numeric' && operand.trim() && Number.isFinite(Number(operand))) {
      const expected = Number(operand);
      switch (condition) {
        case 'equals': compare = value => value === expected; break;
        case 'greaterThan': compare = value => typeof value === 'number' && value > expected; break;
        case 'lessThan': compare = value => typeof value === 'number' && value < expected; break;
        default: return [];
      }
    } else if (type === 'text' && (condition === 'equals' || (condition === 'contains' && operand))) {
      const expected = normalizeQueryText(operand);
      compare = condition === 'equals'
        ? value => typeof value === 'string' && normalizeQueryText(value) === expected
        : value => typeof value === 'string' && normalizeQueryText(value).includes(expected);
    } else if (type === 'checkbox' && condition === 'equals' && ['true', 'false'].includes(operand)) {
      compare = value => value === (operand === 'true');
    } else return [];
    return [{ column, matches: value => compare(formulaFilterValue(value)) }];
  });
}
