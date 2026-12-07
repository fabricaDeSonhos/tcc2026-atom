import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  canGoBack: false,
  pathname: '/pt-br/my-chat',
  pageRoute: undefined as { params: { pageId: string }; loaderData: { pageBrandingWorkspaceId: string | null } } | undefined,
  workspaceId: '01KXVZ00000000000000000001' as string | null,
  mobile: false,
  writable: false,
  collapsed: false,
}))

vi.mock('@tanstack/react-router', () => ({
  Outlet: () => null,
  useMatches: () => mocks.pageRoute,
  useLocation: () => ({ pathname: mocks.pathname }),
  useCanGoBack: () => mocks.canGoBack,
  useNavigate: () => mocks.navigate,
}))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user', name: 'Pessoa' }, signOut: vi.fn() }) }))
vi.mock('@/contexts/WorkspaceContext', () => ({ useWorkspace: () => ({
  workspaceId: mocks.workspaceId,
  workspace: mocks.workspaceId ? {
    id: mocks.workspaceId, name: 'Minha área', isPersonal: true, icon: 'lucide:boxes', pageRootId: 'page-root',
    permissions: { read: ['view'], write: mocks.writable ? ['update'] : [] },
  } : null,
  loading: false,
  failed: false,
}) }))
vi.mock('@/hooks/useClientStorage', () => ({ useLocalStorageState: () => [mocks.collapsed, vi.fn()] }))
vi.mock('@/shared/cubs-components/lib/useMediaQuery', () => ({ useMediaQuery: () => mocks.mobile }))
vi.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() }) }))
vi.mock('@/hooks/useNotifications', () => ({ useNotificationCounts: () => ({ data: { inbox: 2, alerts: 2 } }) }))
vi.mock('@/hooks/useWorkspaceToolbar', () => ({ useWorkspaceToolbar: () => ({ data: undefined }) }))
vi.mock('@/hooks/useChatRealtime', () => ({ useChatRealtime: vi.fn() }))
vi.mock('@/hooks/useModal', () => ({ useModal: () => ({ openModal: vi.fn() }) }))
vi.mock('@/lib/i18n', () => ({ DEFAULT_LANGUAGE: { slug: 'pt-br' }, i18n: (key: string) => key }))
vi.mock('@components/GlobalSettingsModal', () => ({ GlobalSettingsContent: () => null }))
vi.mock('@components/SignOutConfirmationModal', () => ({ SignOutConfirmationContent: () => null }))
vi.mock('@/services/PageSearchService', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/services/PageSearchService')>(),
  searchPages: vi.fn(),
}))
vi.mock('@iconify/react', () => ({ Icon: () => null }))

import { AppLayout } from './AppLayout'
import { searchPages, type PageSearchResult } from '@/services/PageSearchService'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.pathname = '/pt-br/my-chat'
  mocks.pageRoute = undefined
  mocks.workspaceId = '01KXVZ00000000000000000001'
  mocks.canGoBack = false
  mocks.mobile = false
  mocks.writable = false
  mocks.collapsed = false
  vi.mocked(searchPages).mockReset().mockResolvedValue({ items: [], hasMore: false })
})

describe('AppLayout sidebar', () => {
  it('abre a visão geral pelo menu da conta sem exigir workspace ativa', () => {
    mocks.workspaceId = null
    render(<AppLayout />)
    fireEvent.click(screen.getByRole('button', { name: 'pages.app.account-menu.open' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'common.navigation.workspace-overview' }))
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: '/$lang/workspaces',
      params: { lang: 'pt-br' },
      search: { choose: true, tab: 'workspaces' },
    })
  })

  it('usa rotas absolutas e replace em cliques repetidos', () => {
    const view = render(<AppLayout />)
    fireEvent.click(screen.getByRole('button', { name: 'common.navigation.agenda' }))
    mocks.pathname = '/pt-br/schedule'
    view.rerender(<AppLayout />)
    fireEvent.click(screen.getByRole('button', { name: 'common.navigation.chat' }))
    mocks.pathname = '/pt-br/my-chat'
    view.rerender(<AppLayout />)
    fireEvent.click(screen.getByRole('button', { name: 'common.navigation.agenda' }))
    expect(mocks.navigate.mock.calls.map(([options]) => options.to)).toEqual([
      '/$lang/schedule',
      '/$lang/my-chat',
      '/$lang/schedule',
    ])
    expect(mocks.navigate.mock.calls.every(([options]) => options.replace === true)).toBe(true)
    expect(mocks.navigate.mock.calls.every(([options]) => options.params.lang === 'pt-br')).toBe(true)
    expect(mocks.navigate.mock.calls.every(([options]) =>
      Object.keys(options.search).length === 0,
    )).toBe(true)
  })

  it('desabilita a navegação quando a rota não identifica uma workspace', () => {
    mocks.workspaceId = null
    render(<AppLayout />)
    expect((screen.getByRole('button', { name: 'common.navigation.agenda' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('mantém a busca no centro e desabilita voltar quando não existe histórico', () => {
    render(<AppLayout />)

    const search = screen.getByRole('search')
    const searchSlot = search.parentElement
    const header = search.closest('header')
    const backButton = screen.getByRole('button', { name: 'common.navigation.back' })

    expect(header?.className).toContain('grid-cols-[minmax(0,1fr)_minmax(12rem,20rem)_minmax(0,1fr)]')
    expect(searchSlot?.className).toContain('relative w-full justify-self-center')
    expect(backButton.parentElement?.className).toContain('right-full')
    expect(backButton.className).toContain('text-foreground/60')
    expect(backButton.className).toContain('disabled:text-foreground/25')
    expect((backButton as HTMLButtonElement).disabled).toBe(true)
  })

  it('busca na workspace pessoal e abre a view selecionada pelo teclado', async () => {
    vi.mocked(searchPages).mockResolvedValue({ items: [
      { kind: 'page', id: 'page-a', pageId: 'page-a', title: 'Pedidos', contextTitle: null, viewKind: null, viewKey: null },
      { kind: 'view', id: 'view-a', pageId: 'page-b', title: 'Pedidos por mês', contextTitle: 'Vendas', viewKind: 'table', viewKey: 'pedidos_por_mes' },
    ], hasMore: false })
    render(<AppLayout />)
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const input = screen.getByRole('combobox', { name: 'common.busca.rotulo' })
    expect(document.activeElement).toBe(input)
    fireEvent.change(input, { target: { value: 'Pedidos' } })
    await screen.findByRole('option', { name: /Pedidos por mês Vendas/ })
    expect(searchPages).toHaveBeenCalledWith(expect.objectContaining({ scope: 'workspace', scopeId: mocks.workspaceId, q: 'Pedidos' }), expect.any(AbortSignal))
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/$lang/page/$pageId', params: { lang: 'pt-br', pageId: 'page-b' }, search: { view: 'pedidos_por_mes' }, state: { openDatabaseView: true } })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('inicia na página compartilhada e cancela a consulta quando o escopo muda', async () => {
    mocks.pageRoute = { params: { pageId: 'shared-page' }, loaderData: { pageBrandingWorkspaceId: null } }
    let resolvePrevious: (response: PageSearchResult) => void = () => {}
    vi.mocked(searchPages).mockReturnValueOnce(new Promise(resolve => { resolvePrevious = resolve }))
    render(<AppLayout />)
    const trigger = screen.getByRole('button', { name: 'common.busca.rotulo' })
    fireEvent.click(trigger)
    await waitFor(() => expect(searchPages).toHaveBeenCalledWith(expect.objectContaining({ scope: 'page', scopeId: 'shared-page' }), expect.any(AbortSignal)))
    const signal = vi.mocked(searchPages).mock.calls[0]![1]
    fireEvent.change(screen.getByRole('combobox', { name: 'common.busca.escopo' }), { target: { value: 'workspace' } })
    await waitFor(() => expect(searchPages).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'workspace', scopeId: mocks.workspaceId }), expect.any(AbortSignal)))
    expect(signal.aborted).toBe(true)
    resolvePrevious({ items: [{ kind: 'page', id: 'stale', pageId: 'stale', title: 'Resultado antigo', contextTitle: null, viewKind: null, viewKey: null }], hasMore: false })
    expect(screen.queryByText('Resultado antigo')).toBeNull()
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'common.busca.rotulo' }), { key: 'Escape' })
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('mantém o menu mobile completamente fechado e sem topbar até abrir a drawer', () => {
    mocks.mobile = true
    render(<AppLayout />)

    expect(screen.queryByRole('banner')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: 'common.navigation.agenda' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'common.expandir-menu' }))
    const drawer = screen.getByRole('dialog')
    expect(within(drawer).getByRole('button', { name: 'common.navigation.agenda' })).toBeTruthy()
    expect(within(drawer).getByRole('button', { name: 'common.workspace.abrir-detalhes' })).toBeTruthy()
  })

  it('abre a busca mobile pelo topo com a navegação fechada', () => {
    mocks.mobile = true
    render(<AppLayout />)
    fireEvent.click(screen.getByRole('button', { name: 'common.busca.rotulo' }))
    expect(within(screen.getByRole('dialog')).getByRole('combobox', { name: 'common.busca.rotulo' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'common.navigation.agenda' })).toBeNull()
  })

  it('fecha a drawer depois de navegar e ao escolher a página atual', () => {
    mocks.mobile = true
    render(<AppLayout />)

    fireEvent.click(screen.getByRole('button', { name: 'common.expandir-menu' }))
    fireEvent.click(screen.getByRole('button', { name: 'common.navigation.agenda' }))
    expect(mocks.navigate).toHaveBeenCalledWith(expect.objectContaining({ to: '/$lang/schedule' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'common.expandir-menu' }))
    fireEvent.click(screen.getByRole('button', { name: 'common.navigation.chat' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(mocks.navigate).toHaveBeenCalledTimes(1)
  })

  it.each([false, true])('reutiliza a navegação de workspace e fecha a drawer (edição: %s)', (writable) => {
    mocks.mobile = true
    mocks.writable = writable
    render(<AppLayout />)
    fireEvent.click(screen.getByRole('button', { name: 'common.expandir-menu' }))
    fireEvent.click(screen.getByRole('button', { name: 'common.workspace.abrir-detalhes' }))

    expect(mocks.navigate).toHaveBeenCalledWith(expect.objectContaining({
      to: writable ? '/$lang/workspaces/$workspaceId/settings/general' : '/$lang/page/$pageId',
    }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('fecha com Escape e devolve o foco ao botão de abrir', async () => {
    mocks.mobile = true
    render(<AppLayout />)
    const trigger = screen.getByRole('button', { name: 'common.expandir-menu' })
    trigger.focus()
    fireEvent.click(trigger)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('fecha em mudanças externas de rota e preserva o estado desktop ao redimensionar', () => {
    mocks.mobile = true
    mocks.collapsed = true
    const view = render(<AppLayout />)
    fireEvent.click(screen.getByRole('button', { name: 'common.expandir-menu' }))
    mocks.pathname = '/pt-br/schedule'
    view.rerender(<AppLayout />)
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'common.expandir-menu' }))
    mocks.mobile = false
    view.rerender(<AppLayout />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('banner')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'common.navigation.agenda' }).closest('aside')?.className).toContain('w-14')

    mocks.mobile = true
    view.rerender(<AppLayout />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('volta pelo histórico real do navegador quando existe uma entrada anterior', () => {
    mocks.canGoBack = true
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    render(<AppLayout />)

    const backButton = screen.getByRole('button', { name: 'common.navigation.back' })
    expect((backButton as HTMLButtonElement).disabled).toBe(false)

    fireEvent.click(backButton)
    expect(back).toHaveBeenCalledTimes(1)
  })
})
