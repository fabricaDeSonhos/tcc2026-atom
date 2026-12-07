import db from '@models/index';

export interface ToolbarShortcutKey {
  workspaceId: string;
  pageId: string;
  viewId: string;
}

export interface ToolbarShortcut extends ToolbarShortcutKey {
  templatePageId: string | null;
  revision: string;
  label: string;
  icon: string;
}

interface ToolbarRow {
  workspace_id: string; page_id: string; view_id: string; template_page_id: string | null;
  revision: string; label: string; icon: string;
}

const columns = 's.workspace_id, s.page_id, s.view_id, s.template_page_id, s.revision, s.label, s.icon';

function toShortcut(row: ToolbarRow): ToolbarShortcut {
  return {
    workspaceId: row.workspace_id, pageId: row.page_id, viewId: row.view_id,
    templatePageId: row.template_page_id,
    revision: row.revision, label: row.label, icon: row.icon,
  };
}

export const workspaceToolbarRepository = {
  async list(workspaceId: string): Promise<ToolbarShortcut[]> {
    const rows = await db.sqlRaw<ToolbarRow>({
      text: `SELECT ${columns} FROM workspace_toolbar_shortcuts s
        JOIN pages p ON p.id = s.page_id AND p.deleted_at IS NULL
        WHERE s.workspace_id = ?
        ORDER BY s.created_at, s.page_id, s.view_id`,
      values: [workspaceId],
    }, 'query');
    return rows.map(toShortcut);
  },

  async publish(input: ToolbarShortcut): Promise<ToolbarShortcut> {
    const rows = await db.sqlRaw<ToolbarRow>({
      text: `INSERT INTO workspace_toolbar_shortcuts (workspace_id, page_id, view_id, template_page_id, revision, label, icon)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (workspace_id, page_id, view_id) DO UPDATE SET
          template_page_id = excluded.template_page_id, revision = excluded.revision,
          label = excluded.label, icon = excluded.icon
        RETURNING ${columns.replaceAll('s.', '')}`,
      values: [input.workspaceId, input.pageId, input.viewId, input.templatePageId, input.revision, input.label, input.icon],
    }, 'request');
    return toShortcut(rows[0]!);
  },

  async remove(input: ToolbarShortcutKey): Promise<void> {
    await db.sqlRaw({
      text: 'DELETE FROM workspace_toolbar_shortcuts WHERE workspace_id = ? AND page_id = ? AND view_id = ?',
      values: [input.workspaceId, input.pageId, input.viewId],
    }, 'execute');
  },
};
