import db from '@models/index';
import type { Schema } from '@/db/schemas/index';
import { accessGuard, correlatedPageReadGuard } from '@/repositories/scoped-access-repository';
import { simplifySqlText, simplifyText } from '@/utils/slugify';
import { ULID_RE } from '@/utils/ulid';
import {cellJsonSql, cellTypeSql, cellValueSql} from '@/repositories/page-json-value-sql';

export interface RelationCatalogPage {
  items: Array<{ id: string; title: string | null; displayTitle?: string }>;
  nextCursor: string | null;
}

export class PageRelationError extends Error {
  constructor(public readonly status: 400 | 403 | 404 | 409, message: string) {
    super(message);
  }
}

interface RollupPlan {
  config: Schema.RollupConfig;
  targetDatabaseId: string;
  result: Schema.RollupResult;
  nested?: RollupPlan;
}

const MAX_ROLLUP_DEPTH = 16;
const MAX_NESTED_ROLLUP_LINKS = 50_000;

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function relationConfig(column: { data: unknown }): Schema.RelationConfig | null {
  const value = asObject(column.data).relation;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const config = value as Record<string, unknown>;
  return config.version === 1 && typeof config.targetDatabaseId === 'string' && ULID_RE.test(config.targetDatabaseId)
    ? config as unknown as Schema.RelationConfig
    : null;
}

function rollupConfig(column: { data: unknown }): Schema.RollupConfig | null {
  const value = asObject(column.data).rollup;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const config = value as Record<string, unknown>;
  if (config.version !== 1 || typeof config.relationColumnId !== 'string'
    || !['count', 'sum', 'min', 'max'].includes(String(config.operation))) return null;
  if (config.operation !== 'count' && typeof config.targetColumnId !== 'string') return null;
  return config as unknown as Schema.RollupConfig;
}

function limitOf(value: number | undefined): number {
  return Math.min(50, Math.max(1, Number.isSafeInteger(value) ? value! : 25));
}

/** SQL de domínio de Relação/Resumo permanece concentrado neste repositório. */
export class PageRelationRepository {
  constructor(private readonly execute: typeof db.sqlRaw = db.sqlRaw) {}

  async targetDatabase(columnId: string): Promise<string | null> {
    const [row] = await this.execute<{target: string | null}>({
      text: "SELECT json_extract(data,'$.relation.targetDatabaseId') AS target FROM page_columns WHERE id=? AND type='relation' AND deleted_at IS NULL",
      values: [columnId],
    }, 'query');
    return row?.target ?? null;
  }
  private async touchDatabases(ids: readonly string[]): Promise<Array<{ pageId: string }>> {
    const unique = [...new Set(ids.filter((id) => ULID_RE.test(id)))];
    if (!unique.length) return [];
    await this.execute({
      text: `UPDATE pages SET updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id IN (${unique.map(() => '?').join(',')}) AND deleted_at IS NULL`,
      values: unique,
    }, 'execute');
    const rows = await this.execute<{ id: string }>({
      text: `SELECT id FROM pages WHERE id IN (${unique.map(() => '?').join(',')}) AND deleted_at IS NULL`,
      values: unique,
    }, 'query');
    return rows.map((row) => ({ pageId: row.id }));
  }

  async invalidateDatabasesReferencingPage(targetPageId: string): Promise<Array<{ pageId: string }>> {
    return this.invalidateDatabasesReferencingPages([targetPageId]);
  }

  async invalidateDatabasesReferencingPages(targetPageIds: readonly string[]): Promise<Array<{ pageId: string }>> {
    const targets = targetPageIds.filter((id) => ULID_RE.test(id));
    if (!targets.length) return [];
    const databases = await this.execute<{ page_id: string }>({
      text: `SELECT DISTINCT definition.parent_id AS page_id FROM page_columns_values cell
        JOIN page_columns definition ON definition.id=cell.page_column_id AND definition.type='relation'
        JOIN page_relation_links relation ON relation.source_cell_id=cell.id
        JOIN pages source ON source.id=definition.parent_id AND source.deleted_at IS NULL
        WHERE relation.target_page_id IN (SELECT value FROM json_each(?)) AND definition.deleted_at IS NULL`,
      values: [JSON.stringify(targets)],
    }, 'query');
    return this.touchDatabases(databases.map((entry) => entry.page_id));
  }

  async invalidateDatabasesReferencingDatabase(targetDatabaseId: string): Promise<Array<{ pageId: string }>> {
    if (!ULID_RE.test(targetDatabaseId)) return [];
    const databases = await this.execute<{ page_id: string }>({
      text: `SELECT DISTINCT source_column.parent_id AS page_id FROM page_columns_values cell
        JOIN page_columns source_column ON source_column.id=cell.page_column_id AND source_column.type='relation' AND source_column.deleted_at IS NULL
        JOIN page_relation_links relation ON relation.source_cell_id=cell.id
        JOIN page_edges target_edge ON target_edge.child_id=relation.target_page_id AND target_edge.parent_id=?
        JOIN pages source ON source.id=source_column.parent_id AND source.deleted_at IS NULL`,
      values: [targetDatabaseId],
    }, 'query');
    return this.touchDatabases(databases.map((entry) => entry.page_id));
  }

  async validateRelationConfig(sourceDatabaseId: string, config: Schema.RelationConfig, userId: string, {requireChildren = true} = {}): Promise<void> {
    if (!ULID_RE.test(sourceDatabaseId) || !ULID_RE.test(config.targetDatabaseId)) {
      throw new PageRelationError(400, 'Configuração de Relação inválida');
    }
    const targetGuard = accessGuard('page', config.targetDatabaseId, userId, 'read', 'view');
    const rows = await this.execute<{ valid: number }>({
      text: `WITH RECURSIVE source_anc(id) AS (
          SELECT ? UNION SELECT edge.parent_id FROM page_edges edge JOIN source_anc child ON child.id=edge.child_id
        ), target_anc(id) AS (
          SELECT ? UNION SELECT edge.parent_id FROM page_edges edge JOIN target_anc child ON child.id=edge.child_id
        )
        SELECT 1 AS valid FROM workspace_members source_member
        JOIN source_anc ON source_anc.id=source_member.page_root_id
        JOIN workspace_members target_member ON target_member.workspace_id=source_member.workspace_id
        JOIN target_anc ON target_anc.id=target_member.page_root_id
        WHERE source_member.deleted_at IS NULL AND target_member.deleted_at IS NULL
          AND (NOT ? OR EXISTS (SELECT 1 FROM page_edges child_edge JOIN pages child ON child.id=child_edge.child_id
            WHERE child_edge.parent_id=? AND child.deleted_at IS NULL))
          AND ${targetGuard.text} LIMIT 1`,
      values: [sourceDatabaseId, config.targetDatabaseId, requireChildren ? 1 : 0, config.targetDatabaseId, ...targetGuard.values],
    }, 'query');
    if (!rows[0]) throw new PageRelationError(403, 'A Relação deve apontar para uma página com filhos legível do mesmo workspace');
  }

  async validateRollupConfig(parentId: string, config: Schema.RollupConfig, userId: string, columnId?: string): Promise<Schema.RollupResult> {
    return (await this.planRollup(parentId, config, userId, new Set(columnId ? [columnId] : []))).result;
  }

  private async planRollup(parentId: string, config: Schema.RollupConfig, userId: string, visited: Set<string>): Promise<RollupPlan> {
    if (visited.size > MAX_ROLLUP_DEPTH) throw new PageRelationError(400, 'O Resumo excedeu o limite de propriedades encadeadas');
    const [relation] = await this.execute<{ id: string; data: string }>({
      text: `SELECT id,data FROM page_columns WHERE id=? AND parent_id=? AND type='relation' AND deleted_at IS NULL`,
      values: [config.relationColumnId, parentId],
    }, 'query');
    if (!relation) throw new PageRelationError(400, 'A coluna de Relação do Resumo é inválida');
    const parsed = asObject(relation.data ? JSON.parse(relation.data) : null);
    const target = relationConfig({ data: parsed });
    if (!target) throw new PageRelationError(400, 'A coluna de Relação está sem configuração');
    await this.validateRelationConfig(parentId, target, userId);
    const plan = { config, targetDatabaseId: target.targetDatabaseId };
    if (config.operation === 'count') return { ...plan, result: { type: 'numeric' } };
    const targetColumnId = config.targetColumnId!;
    if (visited.has(targetColumnId)) throw new PageRelationError(400, 'O Resumo não pode depender de si mesmo');
    const [numeric] = await this.execute<{ type: string; data: string | null }>({
      text: `SELECT type,data FROM page_columns WHERE id=? AND parent_id=? AND type IN ('numeric','extract_as') AND deleted_at IS NULL`,
      values: [targetColumnId, plan.targetDatabaseId],
    }, 'query');
    if (!numeric) throw new PageRelationError(400, 'A propriedade do Resumo deve ser numérica');
    const data = asObject(numeric.data ? JSON.parse(numeric.data) : null);
    if (numeric.type === 'extract_as') {
      const nestedConfig = rollupConfig({ data });
      if (!nestedConfig) throw new PageRelationError(400, 'A propriedade de origem está sem configuração de Resumo');
      visited.add(targetColumnId);
      const nested = await this.planRollup(plan.targetDatabaseId, nestedConfig, userId, visited);
      return { ...plan, nested, result: nested.result };
    }
    const format = data.format === 'percentage' || data.format === 'currency' ? data.format : undefined;
    return {
      ...plan,
      result: { type: 'numeric', ...(format && { format }), ...(format === 'currency' && data.currency === 'BRL' && { currency: 'BRL' }) },
    };
  }

  async assertRelationCanChange(columnId: string, nextTargetDatabaseId: string): Promise<void> {
    const [row] = await this.execute<{ current_target: string | null; has_values: number; has_rollups: number }>({
      text: `SELECT json_extract(data,'$.relation.targetDatabaseId') AS current_target,
        EXISTS(SELECT 1 FROM page_columns_values WHERE page_column_id=page_columns.id) AS has_values,
        EXISTS(SELECT 1 FROM page_columns dependent WHERE dependent.parent_id=page_columns.parent_id
          AND dependent.type='extract_as' AND dependent.deleted_at IS NULL
          AND json_extract(dependent.data,'$.rollup.relationColumnId')=page_columns.id) AS has_rollups
        FROM page_columns WHERE id=? AND deleted_at IS NULL`,
      values: [columnId],
    }, 'query');
    if (row && row.current_target && row.current_target !== nextTargetDatabaseId && (row.has_values || row.has_rollups)) {
      throw new PageRelationError(409, 'A database da Relação não pode ser trocada enquanto houver valores ou Resumos dependentes');
    }
  }

  async assertNoDependentRollups(columnId: string): Promise<void> {
    const [row] = await this.execute<{ dependent: number }>({
      text: `SELECT EXISTS(SELECT 1 FROM page_columns relation JOIN page_columns dependent ON dependent.parent_id=relation.parent_id
        WHERE relation.id=? AND dependent.type='extract_as' AND dependent.deleted_at IS NULL
          AND json_extract(dependent.data,'$.rollup.relationColumnId')=relation.id) AS dependent`,
      values: [columnId],
    }, 'query');
    if (row?.dependent) throw new PageRelationError(409, 'A Relação possui Resumos dependentes');
  }

  async prepareRelationTargets(column: Schema.PageColumn, sourcePageId: string, requested: string[], userId: string): Promise<string[]> {
    const config = relationConfig(column);
    if (!config || !column.parent_id) throw new PageRelationError(400, 'A coluna de Relação está sem configuração');
    await this.validateRelationConfig(column.parent_id, config, userId);
    const unique = [...new Set(requested)];
    if (unique.length !== requested.length || unique.length > 250 || unique.some((id) => !ULID_RE.test(id))) {
      throw new PageRelationError(400, 'Relação inválida: informe até 250 páginas sem duplicatas');
    }
    const guard = correlatedPageReadGuard('target.id', userId);
    const visibleRequested = unique.length ? await this.execute<{ id: string }>({
      text: `SELECT target.id FROM pages target JOIN page_edges edge ON edge.child_id=target.id AND edge.parent_id=?
        WHERE target.id IN (${unique.map(() => '?').join(',')}) AND target.deleted_at IS NULL AND ${guard.text}`,
      values: [config.targetDatabaseId, ...unique, ...guard.values],
    }, 'query') : [];
    if (visibleRequested.length !== unique.length) {
      throw new PageRelationError(400, 'Uma ou mais páginas não pertencem à database de destino ou não estão acessíveis');
    }

    const existingGuard = correlatedPageReadGuard('target.id', userId);
    const existing = await this.execute<{ target_page_id: string; visible: number }>({
      text: `SELECT relation.value AS target_page_id,
        CASE WHEN target.id IS NOT NULL AND target.deleted_at IS NULL AND ${existingGuard.text} THEN 1 ELSE 0 END AS visible
        FROM page_columns_values cell JOIN json_each(${cellJsonSql('cell')}, '$.value') relation ON relation.type='text'
        LEFT JOIN pages target ON target.id=relation.value
        WHERE cell.page_id=? AND cell.page_column_id=? ORDER BY CAST(relation.key AS INTEGER)`,
      values: [...existingGuard.values, sourcePageId, column.id],
    }, 'query');
    const hidden = existing.filter((entry) => entry.visible !== 1).map((entry) => entry.target_page_id);
    const merged = [...hidden, ...unique.filter((id) => !hidden.includes(id))];
    if (merged.length > 250) throw new PageRelationError(409, 'A Relação atingiu o limite de 250 páginas');
    if (config.cardinality === 'one' && merged.length > 1) throw new PageRelationError(409, 'Esta relação aceita somente uma página. Remova o vínculo anterior primeiro.');
    return merged;
  }

  async listDatabases(workspaceId: string, userId: string, search?: string, cursor?: string, limit?: number): Promise<RelationCatalogPage> {
    if (!ULID_RE.test(workspaceId) || (cursor !== undefined && !ULID_RE.test(cursor))) throw new PageRelationError(400, 'Paginação inválida');
    const size = limitOf(limit), guard = correlatedPageReadGuard('candidate.id', userId), normalized = simplifyText(search?.trim() ?? '');
    const title = simplifySqlText("COALESCE(candidate.title,'')");
    const rows = await this.execute<{ id: string; title: string | null }>({
      text: `WITH RECURSIVE roots(id) AS (
          SELECT member.page_root_id FROM workspace_members member
          WHERE member.workspace_id=? AND member.deleted_at IS NULL
            AND EXISTS(SELECT 1 FROM workspace_members actor
              WHERE actor.workspace_id=member.workspace_id AND actor.user_id=? AND actor.deleted_at IS NULL)
        ), branch(id) AS (
          SELECT id FROM roots UNION SELECT edge.child_id FROM page_edges edge JOIN branch parent ON parent.id=edge.parent_id
        )
        SELECT candidate.id,candidate.title FROM branch JOIN pages candidate ON candidate.id=branch.id
        WHERE candidate.deleted_at IS NULL AND candidate.id>? AND ${guard.text}
          AND EXISTS (SELECT 1 FROM page_edges child_edge JOIN pages child ON child.id=child_edge.child_id
            WHERE child_edge.parent_id=candidate.id AND child.deleted_at IS NULL)
          AND (?='' OR instr(${title},?)>0)
        ORDER BY candidate.id LIMIT ?`,
      values: [workspaceId, userId, cursor ?? '', ...guard.values, normalized, normalized, size + 1],
    }, 'query');
    const items = rows.slice(0, size);
    return { items, nextCursor: rows.length > size ? items.at(-1)?.id ?? null : null };
  }

  async listOptions(databaseId: string, userId: string, search?: string, cursor?: string, limit?: number,
    resolveTitles?: (titles: (string | null)[]) => Promise<(string | null)[]>): Promise<RelationCatalogPage> {
    if (!ULID_RE.test(databaseId) || (cursor !== undefined && !ULID_RE.test(cursor))) throw new PageRelationError(400, 'Paginação inválida');
    const databaseGuard = accessGuard('page', databaseId, userId, 'read', 'view');
    const rowGuard = correlatedPageReadGuard('candidate.id', userId), size = limitOf(limit), normalized = simplifyText(search?.trim() ?? '');
    const title = simplifySqlText("COALESCE(candidate.title,'')");
    const searchTitles = Boolean(resolveTitles && normalized);
    const batchSize = searchTitles ? 50 : size;
    const items: RelationCatalogPage['items'] = [];
    let after = cursor ?? '';
    // A typed search can also match the display value of a formula mention.
    // Bound the work per request and let the cursor continue the scan.
    for (let batch = 0; batch < (searchTitles ? 2 : 1); batch++) {
      const rows = await this.execute<{ id: string; title: string | null }>({
        text: `SELECT candidate.id,candidate.title FROM pages candidate JOIN page_edges edge ON edge.child_id=candidate.id
          WHERE edge.parent_id=? AND candidate.deleted_at IS NULL AND candidate.id>? AND ${databaseGuard.text} AND ${rowGuard.text}
            AND (?='' OR instr(${title},?)>0${searchTitles ? " OR instr(candidate.title,'@{')>0" : ''})
          ORDER BY candidate.id LIMIT ?`,
        values: [databaseId, after, ...databaseGuard.values, ...rowGuard.values, normalized, normalized, batchSize + 1],
      }, 'query');
      const candidates = rows.slice(0, batchSize);
      const labels = resolveTitles ? await resolveTitles(candidates.map(row => row.title)) : [];
      for (const [index, row] of candidates.entries()) {
        after = row.id;
        const label = labels[index];
        if (searchTitles && !simplifyText(label ?? row.title ?? '').includes(normalized)) continue;
        items.push(label != null && label !== row.title ? {...row, displayTitle: label} : row);
        if (items.length === size) return {items, nextCursor: index + 1 < rows.length ? after : null};
      }
      if (rows.length <= batchSize) return {items, nextCursor: null};
    }
    return {items, nextCursor: after};
  }

  async resolveVisibleTargets(ids: readonly string[], userId: string): Promise<Record<string, { id: string; title: string | null }>> {
    const result: Record<string, { id: string; title: string | null }> = {};
    const unique = [...new Set(ids.filter((id) => ULID_RE.test(id)))];
    for (let offset = 0; offset < unique.length; offset += 300) {
      const chunk = unique.slice(offset, offset + 300), guard = correlatedPageReadGuard('target.id', userId);
      const rows = await this.execute<{ id: string; title: string | null }>({
        text: `SELECT target.id,target.title FROM pages target WHERE target.id IN (${chunk.map(() => '?').join(',')})
          AND target.deleted_at IS NULL AND ${guard.text}`,
        values: [...chunk, ...guard.values],
      }, 'query');
      rows.forEach((row) => { result[row.id] = row; });
    }
    return result;
  }

  async resolveRollupValues(column: { id: string; parent_id: string | null; data: unknown }, sourcePageIds: readonly string[], userId: string,
    { emptySumAsNull = false } = {},
  ): Promise<Record<string, number | null>> {
    const config = rollupConfig(column);
    if (!config || !column.parent_id || sourcePageIds.length === 0) return {};
    try {
      const plan = await this.planRollup(column.parent_id, config, userId, new Set([column.id]));
      const values: Record<string, number | null> = {};
      const batchSize = plan.nested ? 50 : sourcePageIds.length;
      for (let offset = 0; offset < sourcePageIds.length; offset += batchSize) {
        const batch = sourcePageIds.slice(offset, offset + batchSize);
        Object.assign(values, await this.evaluateRollup(plan, batch, userId, { links: MAX_NESTED_ROLLUP_LINKS }));
      }
      // Keep the displayed SUM identity while letting formulas detect absence.
      if (config.operation === 'sum' && !emptySumAsNull) {
        for (const id of sourcePageIds) values[id] ??= 0;
      }
      return values;
    } catch (error) {
      if (error instanceof PageRelationError) return {};
      throw error;
    }
  }

  private async evaluateRollup(plan: RollupPlan, sourcePageIds: readonly string[], userId: string, remaining: { links: number }): Promise<Record<string, number | null>> {
    const { config, targetDatabaseId, nested } = plan;
    const { operation } = config;
    const initialValue = operation === 'count' ? 0 : null;
    const resolved: Record<string, number | null> = Object.fromEntries(sourcePageIds.map(id => [id, initialValue]));
    const guard = correlatedPageReadGuard('target.id', userId);
    const joins = `FROM page_columns_values cell
      JOIN page_relation_links relation ON relation.source_cell_id=cell.id
      JOIN pages target ON target.id=relation.target_page_id AND target.deleted_at IS NULL
      JOIN page_edges edge ON edge.child_id=target.id AND edge.parent_id=?`;
    const where = `WHERE cell.page_column_id=? AND cell.page_id IN (SELECT value FROM json_each(?)) AND ${guard.text}`;
    const whereValues = [config.relationColumnId, JSON.stringify(sourcePageIds), ...guard.values];
    if (nested) {
      const links = await this.execute<{ source_page_id: string; target_page_id: string }>({
        text: `SELECT cell.page_id AS source_page_id, target.id AS target_page_id ${joins} ${where} LIMIT ?`,
        values: [targetDatabaseId, ...whereValues, remaining.links + 1],
      }, 'query');
      remaining.links -= links.length;
      if (remaining.links < 0) throw new PageRelationError(400, 'O Resumo excedeu o limite de vínculos encadeados');
      if (!links.length) return resolved;
      const targets = [...new Set(links.map(link => link.target_page_id))];
      const values = await this.evaluateRollup(nested, targets, userId, remaining);
      for (const link of links) {
        const value = values[link.target_page_id];
        if (value == null) continue;
        const current = resolved[link.source_page_id];
        if (operation === 'sum') resolved[link.source_page_id] = (current ?? 0) + value;
        else if (current == null || (operation === 'min' ? value < current : value > current)) resolved[link.source_page_id] = value;
      }
      return resolved;
    }

    const aggregate = operation === 'count'
      ? 'COUNT(target.id)'
      : `${operation.toUpperCase()}(CASE WHEN ${cellTypeSql('value')} IN ('integer','real') THEN ${cellValueSql('value')} END)`;
    const rows = await this.execute<{ source_page_id: string; result: number | null }>({
      text: `SELECT cell.page_id AS source_page_id,${aggregate} AS result ${joins}
        ${operation === 'count' ? '' : 'LEFT JOIN page_columns_values value ON value.page_id=target.id AND value.page_column_id=?'}
        ${where} GROUP BY cell.page_id`,
      values: [targetDatabaseId, ...(operation === 'count' ? [] : [config.targetColumnId]), ...whereValues],
    }, 'query');
    rows.forEach(row => { resolved[row.source_page_id] = row.result ?? initialValue; });
    return resolved;
  }

  async resolveColumnMetadata<T extends { id: string; type: string | null; data: unknown; parent_id?: string | null }>(columns: T[], userId: string): Promise<T[]> {
    return Promise.all(columns.map(async (column) => {
      if (column.type === 'relation') {
        const config = relationConfig(column);
        if (!config?.inverseColumnId) return column;
        const guard = accessGuard('page', config.targetDatabaseId, userId, 'read', 'view');
        const [inverse] = await this.execute<{name: string | null; cardinality: 'one' | 'many' | null}>({
          text: `SELECT name,json_extract(data,'$.relation.cardinality') AS cardinality FROM page_columns
            WHERE id=? AND type='relation' AND deleted_at IS NULL AND ${guard.text}`, values: [config.inverseColumnId, ...guard.values],
        }, 'query');
        return inverse ? {...column, data: {...asObject(column.data), relation: {...config, inverseName: inverse.name ?? '', inverseCardinality: inverse.cardinality ?? 'many'}}} : column;
      }
      if (column.type !== 'extract_as' || !column.parent_id) return column;
      const config = rollupConfig(column);
      if (!config) return column;
      try {
        const rollupResult = await this.validateRollupConfig(column.parent_id, config, userId, column.id);
        return { ...column, data: { ...asObject(column.data), rollupResult } } as T;
      } catch {
        const data = { ...asObject(column.data) };
        delete data.rollupResult;
        return { ...column, data } as T;
      }
    }));
  }
}

export default new PageRelationRepository();
