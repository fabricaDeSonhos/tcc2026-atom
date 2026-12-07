import db from '@models/index';
import { accessGuard } from '@/repositories/scoped-access-repository';

export class OrganizationVariableStore {
  constructor(private readonly execute: typeof db.sqlWriteThenRead = db.sqlWriteThenRead) {}
  async set(id: string, actor: string, key: string, value: string | null): Promise<boolean> {
    const guard = accessGuard('organization', id, actor, 'write', 'update');
    const rows = await this.execute<{ id: string }>({
      text: `UPDATE organizations SET data = json_patch(COALESCE(data, '{}'), json_object(?, ?)),
        updated_at = CURRENT_TIMESTAMP WHERE id = ? AND ${guard.text}`,
      values: [key, value, id, ...guard.values],
    }, {
      text: 'SELECT id FROM organizations WHERE id = ? AND changes() > 0',
      values: [id],
    });
    return rows.length === 1;
  }
}
export default new OrganizationVariableStore();
