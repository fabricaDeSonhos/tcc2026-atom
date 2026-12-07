import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Icon } from '@iconify/react'
import { useState } from 'react'
import { Button, ColorGrid } from 'cubs-components'
import { OrganizationLogo } from '@/components/OrganizationLogo'
import { useAuth } from '@/contexts/AuthContext'
import { useOrganizationSettings } from '@/hooks/useOrganizationSettings'
import { BRANDING_PRESETS, DEFAULT_BRANDING_PRESET, type BrandingPreset } from '@/lib/organizationBranding'
import { i18n } from '@/lib/i18n'
import { workspacesQueryKey } from '@/lib/workspaceQueryKeys'
import { can } from '@/services/AccessService'
import { workspaceService, type ApiOrganization, type ApiWorkspace } from '@/services/WorkspaceService'

const tr = (key: string) => i18n('organization.appearance.' + key)

export function OrganizationAppearancePage() {
  const organization = useOrganizationSettings()
  if (!can(organization, 'write', 'update')) return <p role="alert">{tr('forbidden')}</p>
  return <AppearanceForm key={organization.id} organization={organization} />
}

function AppearanceForm({ organization }: { organization: ApiOrganization }) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const savedPreset = organization.brandingTemplate?.preset ?? DEFAULT_BRANDING_PRESET
  const [draftPreset, setDraftPreset] = useState<BrandingPreset>()
  const preset = draftPreset ?? savedPreset
  const dirty = preset !== savedPreset

  const save = useMutation({
    mutationFn: () => workspaceService.updateOrganizationAppearance(organization.id, { preset }),
    onSuccess: (updated) => {
      if (user) {
        queryClient.setQueryData(['organization', user.id, updated.id], updated)
        queryClient.setQueryData<ApiOrganization[]>(['organizations', user.id], orgs =>
          orgs?.map(org => org.id === updated.id ? updated : org))
        const applyTemplate = (workspace: ApiWorkspace) => workspace.organizationId === updated.id
          ? { ...workspace, organizationBrandingTemplate: updated.brandingTemplate ?? null } : workspace
        queryClient.setQueryData<ApiWorkspace[]>(workspacesQueryKey(user.id), list => list?.map(applyTemplate))
        queryClient.setQueriesData<ApiWorkspace>({ queryKey: ['workspace', user.id] },
          workspace => workspace && applyTemplate(workspace))
      }
      setDraftPreset(undefined)
    },
  })

  return <form className="grid gap-7" onSubmit={event => { event.preventDefault(); if (dirty && !save.isPending) save.mutate() }}>
    <ColorGrid label={tr('palette')} disabled={save.isPending} value={preset}
      options={BRANDING_PRESETS.map(option => ({
        value: option,
        label: tr(option),
        color: option === 'p-monochrome' ? 'var(--p-monochrome)' : `var(--color-${option}-500)`,
        checkColor: option === 'p-monochrome' ? 'var(--on-p-monochrome)' : undefined,
      }))}
      onValueChange={(option) => { setDraftPreset(option); save.reset() }} />
    <section aria-label={tr('preview')}>
      <h2 className="mb-3 text-base font-semibold">{tr('preview')}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {(['light', 'dark'] as const).map(mode => <div key={mode} data-brand-preview={mode} data-brand-preset={preset}
          className="overflow-hidden rounded-xl border border-divider bg-background text-foreground">
          <div className="flex items-center justify-between gap-3 border-b border-divider bg-contrast p-3">
            <div className="flex min-w-0 items-center gap-2">
              <OrganizationLogo />
              <span className="truncate text-sm font-semibold">{organization.name}</span>
            </div>
            <span className="shrink-0 text-xs">{tr(mode)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 p-3">
            <span className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-on-primary">{tr('primary')}</span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-3 py-1.5 text-sm text-primary-ink">
              <Icon icon="lucide:check" aria-hidden="true" />{tr('selected')}
            </span>
          </div>
        </div>)}
      </div>
    </section>
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={!dirty || save.isPending}>{tr(save.isPending ? 'saving' : 'save')}</Button>
      {dirty && <Button variant="text" color="from-theme" disabled={save.isPending} onClick={() => {
        setDraftPreset(undefined)
        save.reset()
      }}>{tr('discard')}</Button>}
      {save.isError && <p role="alert" className="text-sm text-p-red">{tr('save-error')}</p>}
      {save.isSuccess && <p role="status" className="text-sm text-p-green">{tr('saved')}</p>}
    </div>
  </form>
}
