import { sqlBatch } from '@/db/client-db';
import type { BrandingPreset, BrandingTemplate } from '@/contracts/organization-branding';
import { accessGuard } from '@/repositories/scoped-access-repository';

/** Grava a cor da paleta; a permissão é conferida no próprio UPDATE. */
export async function saveBrandingTemplate(id: string, actor: string, preset: BrandingPreset): Promise<boolean> {
  const guard = accessGuard('organization', id, actor, 'write', 'update');
  const template: BrandingTemplate = { version: 1, preset };
  const [changed] = await sqlBatch([[
    `UPDATE organizations SET template = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND ${guard.text}`,
    JSON.stringify(template), id, ...guard.values,
  ]], 'execute');
  return changed === true;
}
