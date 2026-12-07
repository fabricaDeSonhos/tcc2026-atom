import { sqlBatch } from '@/db/client-db';

/** Nome exibido em presença e cursores; `null` quando o usuário não existe. */
export async function userProfile(id: string): Promise<{ name: string | null } | null> {
  const [rows] = await sqlBatch<{ name: string | null }>([['SELECT name FROM users WHERE id = ? LIMIT 1', id]], 'query');
  return rows?.[0] ?? null;
}

/** A linha precisa ser filha direta e não excluída da base. */
export async function isLiveChildRow(parentId: string, rowId: string): Promise<boolean> {
  const [rows] = await sqlBatch<{ child_id: string }>([[
    `SELECT e.child_id FROM page_edges e JOIN pages child ON child.id = e.child_id AND child.deleted_at IS NULL
     WHERE e.parent_id = ? AND e.child_id = ? LIMIT 1`, parentId, rowId,
  ]], 'query');
  return Boolean(rows?.length);
}
