import db from '@models/index';
import type { PageSearchInput, PageSearchItem, PageSearchResult } from '@/contracts/page-search';
import { accessGuard, correlatedPageReadGuard } from '@/repositories/scoped-access-repository';
import { PAGE_VIEW_KINDS } from '@/services/pages/views/page-view-parsers';
import { simplifySqlText, simplifyText } from '@/utils/slugify';

const RESULT_LIMIT = 24;
/** Mesma simplificação do JS (minúsculas, sem acentos) aplicada no SQLite. */
const normalize = (value: string) => simplifySqlText(`trim(COALESCE(${value}, ''))`);
const viewKinds = PAGE_VIEW_KINDS.map(kind => `'${kind}'`).join(', ');
const ulidKey = `length(entry.key) = 26 AND upper(entry.key) GLOB '${'[0-9A-HJKMNP-TV-Z]'.repeat(26)}'`;
const activeView = `${ulidKey} AND entry.type = 'object'
  AND json_extract(entry.value, '$.view') IN (${viewKinds})
  AND json_extract(entry.value, '$.deletedAt') IS NULL`;
const entries = (data: string) => `json_each(CASE WHEN json_valid(${data}) THEN ${data} ELSE '{}' END) entry`;

export class PageSearchStore {
  constructor(private readonly execute: typeof db.sqlRaw = db.sqlRaw) {}

  async search(actor: string, input: PageSearchInput): Promise<PageSearchResult> {
    const scope = accessGuard(input.scope, input.scopeId, actor, 'read', 'view');
    const page = correlatedPageReadGuard('match.page_id', actor);
    const parent = correlatedPageReadGuard('parent.id', actor);
    const roots = input.scope === 'workspace'
      ? { text: `SELECT root.page_root_id AS id FROM workspace_members root
          WHERE root.workspace_id = ? AND root.deleted_at IS NULL AND ${scope.text}`, values: [input.scopeId, ...scope.values] }
      : { text: `SELECT ? AS id WHERE ${scope.text} AND NOT EXISTS (
            WITH RECURSIVE ancestors(id) AS (
              SELECT ?
              UNION SELECT edge.parent_id FROM ancestors JOIN page_edges edge ON edge.child_id = ancestors.id
            ) SELECT 1 FROM ancestors JOIN pages ancestor ON ancestor.id = ancestors.id WHERE ancestor.deleted_at IS NOT NULL
          )`, values: [input.scopeId, ...scope.values, input.scopeId] };

    const items = await this.execute<PageSearchItem>({
      text: `WITH RECURSIVE params AS (
        SELECT ? AS query, ? AS current_id, ? AS kind
      ), roots AS (
        SELECT root_page.id FROM (${roots.text}) found
        JOIN pages root_page ON root_page.id = found.id AND root_page.deleted_at IS NULL
      ), tree(id) AS (
        SELECT id FROM roots
        UNION
        SELECT child.id FROM tree JOIN page_edges edge ON edge.parent_id = tree.id
          JOIN pages child ON child.id = edge.child_id AND child.deleted_at IS NULL
      ), candidates AS (
        SELECT candidate.id, candidate.title, candidate.data, edge.parent_id, params.query, params.current_id, params.kind,
          CASE WHEN candidate.id = params.current_id THEN 0 WHEN edge.parent_id = params.current_id THEN 1 ELSE 2 END AS proximity
        FROM tree JOIN pages candidate ON candidate.id = tree.id
        LEFT JOIN page_edges edge ON edge.child_id = candidate.id
        CROSS JOIN params
        WHERE params.query <> '' OR candidate.id = params.current_id
      ), labelled AS (
        SELECT NULL AS view_kind, NULL AS view_key,
          candidate.id, candidate.id AS page_id, candidate.title, candidate.parent_id,
          ${normalize('candidate.title')} AS normalized, candidate.query, candidate.proximity, candidate.kind
        FROM candidates candidate
        WHERE candidate.kind IS NOT 'view'
        UNION ALL
        SELECT json_extract(entry.value, '$.view'), json_extract(entry.value, '$.urlKey.key'),
          entry.key, candidate.id, json_extract(entry.value, '$.name'), candidate.id,
          ${normalize("json_extract(entry.value, '$.name')")}, candidate.query, candidate.proximity, candidate.kind
        FROM candidates candidate, ${entries('candidate.data')}
        WHERE (candidate.kind IS NULL OR candidate.kind = 'view') AND ${activeView}
      ), readable AS (
        SELECT match.* FROM labelled match
        WHERE (match.query = '' OR instr(match.normalized, match.query) > 0) AND ${page.text}
      ), classified AS (
        SELECT CASE WHEN readable.view_kind IS NOT NULL THEN 'view' WHEN parent.id IS NOT NULL AND (
          EXISTS (SELECT 1 FROM page_columns col WHERE col.parent_id = parent.id AND col.deleted_at IS NULL)
          OR EXISTS (SELECT 1 FROM ${entries('parent.data')} WHERE ${activeView})
        ) THEN 'record' ELSE 'page' END AS result_kind, readable.*, parent.title AS context_title
        FROM readable LEFT JOIN pages parent ON parent.id = readable.parent_id AND parent.deleted_at IS NULL AND ${parent.text}
      ) SELECT result_kind AS kind, id, page_id AS "pageId", title, context_title AS "contextTitle",
          view_kind AS "viewKind", view_key AS "viewKey"
        FROM classified WHERE classified.kind IS NULL OR classified.kind = result_kind
        ORDER BY CASE WHEN normalized = query THEN 0 WHEN substr(normalized, 1, length(query)) = query THEN 1 ELSE 2 END,
          proximity, normalized, result_kind, page_id, id LIMIT ?`,
      values: [simplifyText(input.query.trim()), input.currentPageId ?? null, input.kind ?? null,
        ...roots.values, ...page.values, ...parent.values, RESULT_LIMIT + 1],
    }, 'query');
    const rows = Array.isArray(items) ? items : [];
    return { items: rows.slice(0, RESULT_LIMIT), hasMore: rows.length > RESULT_LIMIT };
  }
}

export default new PageSearchStore();
