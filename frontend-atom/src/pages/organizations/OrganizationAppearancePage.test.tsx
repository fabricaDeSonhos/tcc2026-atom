import { QueryClient, QueryClientProvider, skipToken, useQuery } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { OrganizationSettingsProvider } from '@/hooks/useOrganizationSettings'
import { useOrganizationBranding } from '@/lib/organizationBranding'
import type { ApiOrganization } from '@/services/WorkspaceService'
import { OrganizationAppearancePage } from './OrganizationAppearancePage'

const updateAppearance = vi.hoisted(() => vi.fn())
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user' } }) }))
vi.mock('@/services/WorkspaceService', () => ({ workspaceService: { updateOrganizationAppearance: updateAppearance } }))

afterEach(() => { cleanup(); updateAppearance.mockReset() })

it('previews and saves the monochrome palette independently from grey', async () => {
  const organization: ApiOrganization = {
    id: 'organization', name: 'Organização de teste', data: {}, role: null, workspaceCount: 0,
    brandingTemplate: { version: 1, preset: 'p-grey' },
    permissions: { read: ['view'], write: ['update'] },
  }
  const queryKey = ['organization', 'user', organization.id]
  const client = new QueryClient()
  client.setQueryData(queryKey, organization)
  updateAppearance.mockResolvedValue({ ...organization, brandingTemplate: { version: 1, preset: 'p-monochrome' } })

  function Settings() {
    const { data = organization } = useQuery<ApiOrganization>({ queryKey, queryFn: skipToken })
    useOrganizationBranding(data.brandingTemplate?.preset)
    return <OrganizationSettingsProvider value={data}><OrganizationAppearancePage /></OrganizationSettingsProvider>
  }

  const view = render(<QueryClientProvider client={client}><Settings /></QueryClientProvider>)
  const palette = within(screen.getByRole('group', { name: 'Paleta de cores' }))
  const grey = palette.getByRole<HTMLInputElement>('radio', { name: 'Cinza' })
  const monochrome = palette.getByRole<HTMLInputElement>('radio', { name: 'Preto e branco' })
  expect(grey.checked).toBe(true)
  fireEvent.click(monochrome)
  expect(monochrome.checked).toBe(true)
  expect(grey.checked).toBe(false)
  for (const mode of ['light', 'dark']) {
    expect(view.container.querySelector(`[data-brand-preview="${mode}"]`)?.getAttribute('data-brand-preset')).toBe('p-monochrome')
  }
  expect(document.documentElement.dataset.brandPreset).toBe('p-grey')
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
  await waitFor(() => expect(document.documentElement.dataset.brandPreset).toBe('p-monochrome'))
  expect(updateAppearance).toHaveBeenCalledExactlyOnceWith(organization.id, { preset: 'p-monochrome' })
})
