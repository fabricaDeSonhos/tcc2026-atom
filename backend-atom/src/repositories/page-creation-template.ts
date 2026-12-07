import { rqlite } from '@/db/client-db';
import { accessGuard } from '@/repositories/scoped-access-repository';

export function pageTemplateReadGuard(parentId: string, templateId: string, userId: string): SqlStatement {
  const parent = accessGuard('page', parentId, userId, 'read', 'subpages');
  const template = accessGuard('page', templateId, userId, 'read', 'view');
  return {
    text: `EXISTS (SELECT 1 FROM page_edges WHERE parent_id = ? AND child_id = ?)
      AND ${parent.text} AND ${template.text}`,
    values: [parentId, templateId, ...parent.values, ...template.values],
  };
}

export async function canReadPageTemplate(parentId: string, templateId: string, userId: string): Promise<boolean> {
  const guard = pageTemplateReadGuard(parentId, templateId, userId);
  const [rows] = await rqlite<{ allowed: number }>([[`SELECT ${guard.text} AS allowed`, ...guard.values]], 'query');
  return rows?.[0]?.allowed === 1;
}
