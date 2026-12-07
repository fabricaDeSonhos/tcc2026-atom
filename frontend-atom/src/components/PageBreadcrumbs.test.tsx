import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider, useParams } from '@tanstack/react-router'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { PageBreadcrumbs } from './PageBreadcrumbs'

const { getPage } = vi.hoisted(() => ({ getPage: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user' } }) }))
vi.mock('@/services/DatabaseService', () => ({ databaseService: { getPage } }))

it('exibe os antecessores legíveis em ordem e navega para o pai sem manter a busca da página atual', async () => {
  getPage.mockImplementation(async (id: string) => {
    if (id === 'private') throw Object.assign(new Error('Página indisponível'), { status: 404 })
    return { title: id === 'root' ? 'Raiz' : null }
  })
  const rootRoute = createRootRoute()
  const pageRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/$lang/page/$pageId',
    component: function PageRouteView() {
      return useParams({ strict: false }).pageId === 'child'
        ? <PageBreadcrumbs ancestorIds={['root', 'private', 'parent']} currentTitle="Página atual" />
        : <p>Abriu a página pai</p>
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([pageRoute]),
    history: createMemoryHistory({ initialEntries: ['/pt-br/page/child?chat=thread'] }),
  })
  const queryClient = new QueryClient()
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const view = render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>)

  try {
    const nav = within(await screen.findByRole('navigation', { name: 'Caminho da página' }))
    const parent = await nav.findByRole('link', { name: 'Sem Título' })
    expect(nav.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/pt-br/page/root', '/pt-br/page/parent'])
    expect(nav.getByText('Página atual').getAttribute('aria-current')).toBe('page')
    expect(getPage).toHaveBeenCalledWith('private')

    fireEvent.click(parent)
    await screen.findByText('Abriu a página pai')
    expect(router.state.location.href).toBe('/pt-br/page/parent')
    expect(router.state.location.state.pageShell).toEqual({ pageId: 'parent', title: null })
  } finally {
    view.unmount()
    queryClient.clear()
    scrollTo.mockRestore()
  }
})
