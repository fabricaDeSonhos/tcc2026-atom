import { ulid } from 'ulid';
import collaborators from '@/repositories/page-collaborator-repository';
import { canReadPageTemplate } from '@/repositories/page-creation-template';
import access from '@/repositories/scoped-access-repository';
import { workspaceToolbarRepository, type ToolbarShortcut, type ToolbarShortcutKey } from '@/repositories/workspace-toolbar-repository';
import { FormError } from '@/services/forms/form-service';
import { PageViewContextService } from '@/services/pages/views/page-view-context-service';
import { isJsonRecord, isUlid } from '@/services/pages/views/page-view-parsers';
import { isWorkspaceIcon } from '@/services/workspace-icon';

function validateKey(key: ToolbarShortcutKey) {
  if (![key.workspaceId, key.pageId, key.viewId].every(isUlid)) {
    throw new FormError('validation', 'Atalho inválido');
  }
}

class WorkspaceToolbarService {
  private readonly views = new PageViewContextService();

  public async list(workspaceId: string, userId: string) {
    const [entries, canManage] = await Promise.all([
      workspaceToolbarRepository.list(workspaceId),
      access.can('workspace', workspaceId, userId, 'write', 'update'),
    ]);
    const shortcuts = await Promise.all(entries.map(async (shortcut) => {
      const { pageId, viewId, templatePageId } = shortcut;
      if (!await access.can('page', pageId, userId, 'read', 'view')) return null;
      const snapshot = await this.views.reloadSnapshot(pageId);
      if (snapshot?.active(viewId)?.view !== 'form') return null;
      const canReadTemplate = templatePageId && await canReadPageTemplate(pageId, templatePageId, userId);
      return { ...shortcut, templatePageId: canReadTemplate ? templatePageId : null };
    }));
    return { shortcuts: shortcuts.filter(item => item !== null), canManage };
  }

  public async publish(key: ToolbarShortcutKey, userId: NonEmptyString, input: unknown) {
    validateKey(key);
    const body = isJsonRecord(input) ? input : {};
    const label = typeof body.label === 'string' ? body.label.trim() : '';
    const { icon, templatePageId } = body;
    if (!label || label.length > 80 || !isWorkspaceIcon(icon) || !isUlid(templatePageId)) {
      throw new FormError('validation', 'Informe o texto, um ícone e a página modelo');
    }

    const { workspaceId, pageId, viewId } = key;
    const [actualWorkspaceId, snapshot, templateReadable] = await Promise.all([
      collaborators.resolveWorkspaceId(pageId as NonEmptyString),
      this.views.reloadSnapshot(pageId),
      canReadPageTemplate(pageId, templatePageId, userId),
    ]);
    if (actualWorkspaceId !== workspaceId) throw new FormError('not_found', 'Página fora desta workspace');
    if (!templateReadable) throw new FormError('forbidden', 'Modelo indisponível nesta base');
    if (snapshot?.active(viewId)?.view !== 'form') throw new FormError('not_found', 'Formulário não encontrado');

    const shortcut: ToolbarShortcut = { ...key, templatePageId, label, icon, revision: ulid() };
    return workspaceToolbarRepository.publish(shortcut);
  }

  public async remove(key: ToolbarShortcutKey) {
    validateKey(key);
    await workspaceToolbarRepository.remove(key);
  }
}

export default new WorkspaceToolbarService();
