import { useQuery } from '@tanstack/react-query'
import { Outlet, useLocation } from '@tanstack/react-router'
import { SettingsShell } from '@/components/SettingsShell'
import { useAuth } from '@/contexts/AuthContext'
import { MentionScopeProvider } from '@/contexts/MentionContext'
import { OrganizationSettingsProvider } from '@/hooks/useOrganizationSettings'
import { workspaceService } from '@/services/WorkspaceService'
import { useOrganizationBranding } from '@/lib/organizationBranding'
import { i18n } from '@/lib/i18n'
import { OrganizationSettingsHeader } from './OrganizationSettingsHeader'
import { OrganizationSettingsSidebar } from './OrganizationSettingsSidebar'

export function OrganizationSettingsLayout({ organizationId }: { organizationId: string }) {
  const { user } = useAuth()
  const section = useLocation({ select: (location) => location.pathname.split('/').at(-1) ?? 'workspaces' })
  const organization = useQuery({ queryKey: ['organization', user?.id, organizationId], queryFn: () => workspaceService.getOrganization(organizationId), enabled: Boolean(user) })
  useOrganizationBranding(organization.data?.brandingTemplate?.preset)
  if (organization.isPending) return <main className="grid min-h-dvh place-items-center bg-background text-foreground" aria-busy="true">{i18n('common.carregando')}</main>
  if (organization.isError || !organization.data) return <main className="grid min-h-dvh place-items-center bg-background text-foreground"><p role="alert">{i18n('organization.settings.load-error')}</p></main>
  const title = i18n(`organization.settings.${['workspaces', 'members', 'variables', 'permissions', 'appearance'].includes(section) ? section : 'workspaces'}`)
  return <OrganizationSettingsProvider value={organization.data}>
    <MentionScopeProvider scope={{ organizationId }}>
      <SettingsShell title={title} sidebar={<OrganizationSettingsSidebar />}>
        <OrganizationSettingsHeader key={organizationId} section={title} />
        <Outlet />
      </SettingsShell>
    </MentionScopeProvider>
  </OrganizationSettingsProvider>
}
