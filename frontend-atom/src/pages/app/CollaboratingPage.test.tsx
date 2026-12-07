import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'

import { CollaboratingPage } from './CollaboratingPage'
import type { ApiSharedPage } from '@/services/SharedPagesService'

const mocks = vi.hoisted(() => ({
  workspaceId: null as string | null,
  listShared: vi.fn(),
  listSharedInWorkspace: vi.fn(),
}))

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'reader' } }) }))
vi.mock('@/contexts/WorkspaceContext', () => ({ useWorkspace: () => ({ workspaceId: mocks.workspaceId }) }))
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ slug: 'pt-br' }) }))
vi.mock('@/services/SharedPagesService', () => ({ sharedPagesService: mocks }))
vi.mock('@tanstack/react-router', () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }))

it('mantém os cartões no escopo da workspace ativa quando uma resposta antiga chega depois da troca', async () => {
  let resolveA!: (pages: ApiSharedPage[]) => void
  let resolveB!: (pages: ApiSharedPage[]) => void
  mocks.listSharedInWorkspace.mockImplementation((id: string) => new Promise<ApiSharedPage[]>((resolve) => {
    if (id === 'a') resolveA = resolve
    else resolveB = resolve
  }))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const page = (id: string, title: string): ApiSharedPage => ({
    id, title, owner_id: 'owner', owner_name: 'Ana', owner_email: 'ana@example.test',
  })
  const renderPage = () => <QueryClientProvider client={client}><CollaboratingPage /></QueryClientProvider>
  const view = render(renderPage())
  expect(screen.getByText('Visão geral das workspaces')).toBeTruthy()
  expect(mocks.listSharedInWorkspace).not.toHaveBeenCalled()

  mocks.workspaceId = 'a'
  view.rerender(renderPage())
  await waitFor(() => expect(mocks.listSharedInWorkspace).toHaveBeenCalledWith('a'))

  mocks.workspaceId = 'b'
  view.rerender(renderPage())
  await waitFor(() => expect(mocks.listSharedInWorkspace).toHaveBeenCalledWith('b'))
  expect(screen.getByRole('status')).toBeTruthy()
  await act(async () => resolveB([page('b-1', 'Página de B')]))
  await screen.findByText('Página de B')

  await act(async () => resolveA([page('a-1', 'Página de A')]))
  expect(screen.queryByText('Página de A')).toBeNull()
  expect(screen.getByText('Página de B')).toBeTruthy()
  expect(mocks.listShared).not.toHaveBeenCalled()
})
