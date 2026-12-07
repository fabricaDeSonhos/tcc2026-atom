import { apiService } from './ApiService'
import type { WorkspaceIcon } from './WorkspaceService'

export interface ToolbarFormKey {
  workspaceId: string
  pageId: string
  viewId: string
}

export interface ToolbarFormSettings {
  templatePageId: string
  label: string
  icon: WorkspaceIcon
}

export interface ToolbarFormShortcut extends ToolbarFormKey, Omit<ToolbarFormSettings, 'templatePageId'> {
  templatePageId: string | null
  revision: string
}

export interface WorkspaceToolbar {
  canManage: boolean
  shortcuts: ToolbarFormShortcut[]
}

const toolbarPath = (workspaceId: string) => '/workspaces/' + workspaceId + '/toolbar'
const shortcutPath = ({ workspaceId, pageId, viewId }: ToolbarFormKey) =>
  toolbarPath(workspaceId) + '/forms/' + pageId + '/' + viewId

export const workspaceToolbarService = {
  list(workspaceId: string): Promise<WorkspaceToolbar> {
    return apiService.get(toolbarPath(workspaceId))
  },
  publish(key: ToolbarFormKey, settings: ToolbarFormSettings): Promise<ToolbarFormShortcut> {
    return apiService.put(shortcutPath(key), settings)
  },
  remove(key: ToolbarFormKey): Promise<void> {
    return apiService.delete(shortcutPath(key))
  },
}
