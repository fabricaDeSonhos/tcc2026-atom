import { sqlBatch } from "@/db/client-db";
import { correlatedPageReadGuard, correlatedWorkspaceReadGuard } from "@/repositories/scoped-access-repository";
import type { SharedPage } from "@/repositories/types/page-access-repository.types";

/** Consultas persistidas que alimentam a política de acesso a páginas. */
export class PageAccessStore {
  public async findReadableWorkspaceId(pageId: string, userId: string): Promise<string | null> {
    const guard = correlatedWorkspaceReadGuard("w.id", userId);
    const [rows] = await sqlBatch<{ id: string }>([[
      `WITH RECURSIVE ancestry(id) AS (
         SELECT ?
         UNION
         SELECT edge.parent_id FROM ancestry
         JOIN page_edges edge ON edge.child_id = ancestry.id
         JOIN pages parent ON parent.id = edge.parent_id AND parent.deleted_at IS NULL
       )
       SELECT w.id FROM ancestry
       JOIN workspace_members root ON root.page_root_id = ancestry.id AND root.deleted_at IS NULL
       JOIN workspaces w ON w.id = root.workspace_id
       WHERE ${guard.text}
       ORDER BY w.id LIMIT 1`,
      pageId, ...guard.values,
    ]], "query");
    return rows?.[0]?.id ?? null;
  }

  public async listDirectSharesForUser(userId: string, workspaceId?: string): Promise<SharedPage[]> {
    const readable = correlatedPageReadGuard("p.id", userId);
    const [rows] = await sqlBatch<SharedPage>([[
      `WITH RECURSIVE shares AS (
         SELECT p.id, p.title, p.owner_id, u.name AS owner_name, u.email AS owner_email
         FROM page_collaborators pc
         JOIN pages p ON p.id = pc.page_id
         JOIN users u ON u.id = p.owner_id
         WHERE pc.user_id = ?
           AND pc.deleted_at IS NULL
           AND p.owner_id <> ?
           AND p.deleted_at IS NULL
           AND ${readable.text}
       )${workspaceId ? `, ancestry(page_id, ancestor_id) AS (
         SELECT id, id FROM shares
         UNION
         SELECT ancestry.page_id, edge.parent_id
         FROM ancestry
         JOIN page_edges edge ON edge.child_id = ancestry.ancestor_id
         JOIN pages parent ON parent.id = edge.parent_id AND parent.deleted_at IS NULL
       )` : ""}
       SELECT shares.* FROM shares
       ${workspaceId ? `WHERE EXISTS (
         SELECT 1 FROM ancestry
         JOIN workspace_members root ON root.page_root_id = ancestry.ancestor_id
         WHERE ancestry.page_id = shares.id
           AND root.workspace_id = ?
           AND root.deleted_at IS NULL
       )` : ""}
       ORDER BY shares.title, shares.id`,
      userId, userId, ...readable.values, ...(workspaceId ? [workspaceId] : []),
    ]], "query");

    return rows ?? [];
  }
}

export default new PageAccessStore();
