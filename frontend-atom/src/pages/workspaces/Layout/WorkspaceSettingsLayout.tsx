import { useQuery } from '@tanstack/react-query'
import { Navigate, Outlet, useLocation } from '@tanstack/react-router'
import { SettingsShell } from '@/components/SettingsShell'
import { Typography } from '@/components/Typography'
import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { useOrganizationBranding } from '@/lib/organizationBranding'
import { i18n } from '@/lib/i18n'
import { defineWorkspaceAbility, type WorkspaceSubject } from '@/lib/workspaceAbility'
import { workspaceQueryKey } from '@/lib/workspaceQueryKeys'
import { workspaceService } from '@/services/WorkspaceService'
import { WorkspaceSettingsProvider } from '@/contexts/WorkspaceSettingsContext'
import { WorkspaceSettingsHeader } from './WorkspaceSettingsHeader'
import { WorkspaceSettingsSidebar } from './WorkspaceSettingsSidebar'

const sectionLabels: Record<string, string> = { general: 'general', members: 'members', permissions: 'permissions', variables: 'variables' }
const subjects: WorkspaceSubject[] = ['WorkspaceSettings', 'WorkspaceMembers', 'WorkspacePermissions']

export function WorkspaceSettingsLayout({ workspaceId }: { workspaceId: string }) {
  const { slug: lang } = useLanguage()
  const { user } = useAuth()
  const section = useLocation({ select: (location) => sectionLabels[location.pathname.split('/').at(-1) ?? ''] ?? 'general' })
  const workspace = useQuery({
    queryKey: workspaceQueryKey(user?.id ?? 'anonymous', workspaceId),
    queryFn: () => workspaceService.getWorkspace(workspaceId), enabled: Boolean(workspaceId && user),
  })
  useOrganizationBranding(workspace.data?.organizationBrandingTemplate?.preset)
  if (workspace.isPending) return <FullScreenMessage message={i18n('pages.workspaces.settings.loading')} />
  if (workspace.isError || !workspace.data) return <FullScreenMessage message={i18n('pages.workspaces.settings.load-error')} error />
  const ability = defineWorkspaceAbility(workspace.data)
  if (!subjects.some((subject) => ability.can('manage', subject))) return <Navigate to="/$lang/access-denied" params={{ lang }} replace />

  return (
    <WorkspaceSettingsProvider workspace={workspace.data}>
      <SettingsShell title={i18n('pages.workspaces.settings.' + section)} sidebar={<WorkspaceSettingsSidebar />}>
        <WorkspaceSettingsHeader
          key={workspaceId}
          section={i18n('pages.workspaces.settings.' + section)}
        />
        <Outlet />
      </SettingsShell>
    </WorkspaceSettingsProvider>
  )
}

function FullScreenMessage({ message, error = false }: { message: string; error?: boolean }) {
  return <main className="flex min-h-dvh items-center justify-center bg-background p-5 text-foreground"><Typography variant="body" as="p" role={error ? 'alert' : undefined} className={error ? 'text-p-red' : undefined}>{message}</Typography></main>
}
