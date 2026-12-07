import db from '@models/index';
import { accessGuard } from '@/repositories/scoped-access-repository';
import { isActivePageView } from '@/services/pages/views/page-view-parsers';
import type {
  ColumnLockEditorRow,
  ColumnLocksDocument,
} from '@/repositories/types/column-lock-repository.types';

function object(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

/** Lê `pages.data` só quando o UPDATE guardado imediatamente anterior alterou a linha. */
function savedData(pageId: NonEmptyString): SqlStatement {
  return { text: 'SELECT data FROM pages WHERE id = ? AND changes() > 0', values: [pageId] };
}

export function parseColumnLocks(data: unknown): ColumnLocksDocument {
  const root = object(data);
  const raw = object(root?.columnLocks);
  if (!raw) return {};
  const locks: ColumnLocksDocument = {};
  for (const [key, value] of Object.entries(raw)) {
    const entry = object(value);
    if (!entry || !Array.isArray(entry.userIds)) continue;
    const userIds = entry.userIds.filter((id): id is string => typeof id === 'string');
    locks[key] = { userIds: [...new Set(userIds)] };
  }
  return locks;
}

export class ColumnLockStore {
  public async list(parentId: NonEmptyString): Promise<ColumnLocksDocument | null> {
    const rows = await db.sqlRaw<{ data: unknown }>({
      text: `SELECT data FROM pages WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      values: [parentId],
    }, 'query');
    return rows[0] ? parseColumnLocks(rows[0].data) : null;
  }

  public async columnBelongs(parentId: NonEmptyString, columnId: NonEmptyString): Promise<boolean> {
    const rows = await db.sqlRaw<{ found: number }>({
      text: `SELECT 1 AS found FROM page_columns
        WHERE id = ? AND parent_id = ? AND deleted_at IS NULL LIMIT 1`,
      values: [columnId, parentId],
    }, 'query');
    return rows.length === 1;
  }

  public async columnParentId(columnId: NonEmptyString): Promise<string | null> {
    const rows = await db.sqlRaw<{ parent_id: string }>({
      text: `SELECT parent_id FROM page_columns
        WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      values: [columnId],
    }, 'query');
    return rows[0]?.parent_id ?? null;
  }

  public async rowParentId(rowId: NonEmptyString): Promise<string | null> {
    const rows = await db.sqlRaw<{ parent_id: string }>({
      text: `SELECT parent_id FROM page_edges WHERE child_id = ? LIMIT 1`,
      values: [rowId],
    }, 'query');
    return rows[0]?.parent_id ?? null;
  }

  public async canMutate(
    parentId: NonEmptyString,
    columnKey: string,
    userId: NonEmptyString,
  ): Promise<boolean> {
    const locks = await this.list(parentId);
    if (locks === null) return false;
    const lock = locks[columnKey];
    return !lock || lock.userIds.includes(userId);
  }

  public async save(
    parentId: NonEmptyString,
    columnKey: string,
    userIds: readonly NonEmptyString[],
    actorId: NonEmptyString,
  ): Promise<ColumnLocksDocument | null> {
    const path = `$.columnLocks."${columnKey}"`;
    const guard = accessGuard('page', parentId, actorId, 'write', 'lock_columns');
    const statement = userIds.length === 0
      ? {
          text: `UPDATE pages
            SET data = json_remove(COALESCE(data, '{}'), ?), updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND deleted_at IS NULL AND ${guard.text}`,
          values: [path, parentId, ...guard.values],
        }
      : {
          text: `UPDATE pages
            SET data = json_set(COALESCE(data, '{}'), ?, json(?)), updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND deleted_at IS NULL AND ${guard.text}`,
          values: [path, JSON.stringify({ userIds }), parentId, ...guard.values],
        };
    const rows = await db.sqlWriteThenRead<{ data: unknown }>(statement, savedData(parentId));
    return rows[0] ? parseColumnLocks(rows[0].data) : null;
  }

  /** Active view snapshot ids; restricted-visibility writes only target live views. */
  public async activeViewIds(parentId: NonEmptyString): Promise<Set<string> | null> {
    const rows = await db.sqlRaw<{ data: unknown }>({
      text: `SELECT data FROM pages WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      values: [parentId],
    }, 'query');
    if (!rows[0]) return null;
    return new Set(Object.entries(object(rows[0].data) ?? {})
      .filter(([, value]) => isActivePageView(value))
      .map(([viewId]) => viewId));
  }

  /**
   * Restringe quem LISTA a view. Não é controle de acesso aos dados: quem
   * tem acesso à página continua podendo consultar as linhas por outra view.
   */
  public async saveViewViewers(
    parentId: NonEmptyString,
    viewId: NonEmptyString,
    userIds: readonly NonEmptyString[],
    actorId: NonEmptyString,
  ): Promise<Record<string, unknown> | null> {
    const viewPath = `$."${viewId}"`;
    const path = `$."${viewId}".viewers`;
    const guard = accessGuard('page', parentId, actorId, 'write', 'lock_columns');
    const statement = userIds.length === 0
      ? {
          text: `UPDATE pages
            SET data = json_remove(COALESCE(data, '{}'), ?), updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND deleted_at IS NULL AND json_type(COALESCE(data, '{}'), ?) IS NOT NULL
              AND ${guard.text}`,
          values: [path, parentId, viewPath, ...guard.values],
        }
      : {
          text: `UPDATE pages
            SET data = json_set(COALESCE(data, '{}'), ?, json(?)), updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND deleted_at IS NULL AND json_type(COALESCE(data, '{}'), ?) IS NOT NULL
              AND ${guard.text}`,
          values: [path, JSON.stringify({ userIds }), parentId, viewPath, ...guard.values],
        };
    const rows = await db.sqlWriteThenRead<{ data: unknown }>(statement, savedData(parentId));
    return rows[0] ? object(rows[0].data) ?? {} : null;
  }

  public listEligibleEditors(parentId: NonEmptyString): Promise<ColumnLockEditorRow[]> {
    return this.listEligibleUsers(parentId, 'write', 'update');
  }

  /** Pessoas que conseguem abrir a database e, portanto, podem listar views. */
  public listEligibleViewers(parentId: NonEmptyString): Promise<ColumnLockEditorRow[]> {
    return this.listEligibleUsers(parentId, 'read', 'view');
  }

  private async listEligibleUsers(
    parentId: NonEmptyString,
    kind: 'read' | 'write',
    action: string,
  ): Promise<ColumnLockEditorRow[]> {
    const candidates = await db.sqlRaw<ColumnLockEditorRow>({
      text: `WITH RECURSIVE branch(id) AS (
        SELECT id FROM pages WHERE id = ? AND deleted_at IS NULL
        UNION
        SELECT edge.parent_id FROM page_edges edge
        JOIN branch child ON child.id = edge.child_id
        JOIN pages parent ON parent.id = edge.parent_id AND parent.deleted_at IS NULL
      ), selected_workspaces(id, organization_id) AS (
        SELECT DISTINCT workspace.id, workspace.organization_id
        FROM workspaces workspace
        JOIN workspace_members root ON root.workspace_id = workspace.id AND root.deleted_at IS NULL
        JOIN branch ON branch.id = root.page_root_id
      ), candidate_ids(id) AS (
        SELECT owner_id FROM pages WHERE id IN (SELECT id FROM branch)
        UNION SELECT collaborator.user_id FROM page_collaborators collaborator
          WHERE collaborator.page_id IN (SELECT id FROM branch) AND collaborator.deleted_at IS NULL
        UNION SELECT workspace.created_by_user_id FROM workspaces workspace
          WHERE workspace.id IN (SELECT id FROM selected_workspaces)
        UNION SELECT member.user_id FROM workspace_members member
          WHERE member.workspace_id IN (SELECT id FROM selected_workspaces) AND member.deleted_at IS NULL
        UNION SELECT organization.owner_id FROM organizations organization
          WHERE organization.id IN (SELECT organization_id FROM selected_workspaces)
        UNION SELECT member.user_id FROM organization_members member
          WHERE member.organization_id IN (SELECT organization_id FROM selected_workspaces)
            AND member.deleted_at IS NULL
      )
      SELECT user.id, user.name, user.email FROM users user
      JOIN candidate_ids candidate ON candidate.id = user.id
      ORDER BY COALESCE(user.name, user.email), user.id`,
      values: [parentId],
    }, 'query');
    if (!candidates.length) return [];

    const values: unknown[] = [];
    const statements = candidates.map((candidate) => {
      const update = accessGuard('page', parentId, candidate.id, kind, action);
      // A allowlist restringe quem já pode editar; ela não concede acesso.
      // Exigir `edit_subpages` aqui tornava inelegível quem pode editar/travar
      // a própria database, embora `canManage` e as rotas de schema aceitem
      // corretamente `update + lock_columns`. Células continuam protegidas
      // pela permissão da página-linha e pelo middleware de lock.
      values.push(candidate.id, ...update.values);
      return `SELECT ? AS id WHERE ${update.text}`;
    });
    const allowed = await db.sqlRaw<{ id: string }>({
      text: statements.join(' UNION ALL '),
      values,
    }, 'query');
    const ids = new Set(allowed.map((row) => row.id));
    return candidates.filter((candidate) => ids.has(candidate.id));
  }
}

export default new ColumnLockStore();
