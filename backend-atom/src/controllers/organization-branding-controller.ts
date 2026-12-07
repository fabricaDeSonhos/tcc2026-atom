import { isBrandingPreset } from '@/contracts/organization-branding';
import { saveBrandingTemplate } from '@/repositories/organization-branding-repository';
import organizations from '@/repositories/organization-repository';
import type { OrganizationMutationResult } from '@/controllers/types/organization-controller.types';
import type { OrganizationSummary } from '@/repositories/types/organization-repository.types';

export async function updateOrganizationBranding(
  id: string, actor: string, body: unknown,
): Promise<OrganizationMutationResult<OrganizationSummary>> {
  const input = body as { preset?: unknown } | null;
  if (!input || !isBrandingPreset(input.preset) || Object.keys(input).some(key => key !== 'preset')) {
    return { ok: false, reason: 'validation', message: 'Selecione uma cor da paleta.' };
  }
  try {
    if (!await saveBrandingTemplate(id, actor, input.preset)) {
      return { ok: false, reason: 'forbidden', message: 'Você não pode editar a aparência desta organização.' };
    }
    const organization = await organizations.getForUser(id, actor);
    return organization ? { ok: true, data: organization }
      : { ok: false, reason: 'not_found', message: 'Organização não encontrada.' };
  } catch (error) {
    console.error('Falha ao salvar aparência da organização', error);
    return { ok: false, reason: 'server_error', message: 'Não foi possível salvar a aparência.' };
  }
}
