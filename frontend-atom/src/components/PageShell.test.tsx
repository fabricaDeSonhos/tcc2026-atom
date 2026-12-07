import { act, cleanup, fireEvent, render as testingRender, screen, waitFor, within } from '@testing-library/react'
import { StrictMode, type ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { UsePageRealtimeOptions } from '@/hooks/usePageRealtime'
import type { ApiPage } from '@/lib/databaseParser'
import type { AuthUser } from '@/services/AuthService'
import type { ApiPageCollaborator } from '@/services/SharedPagesService'
import { ModalProvider } from '@/contexts/ModalContext'
import { PageShell } from './PageShell'
import { MentionProvider } from '@/hooks/useMention'
import { mentionId, mentionToken, resolveMentionText } from '@/shared/mentions'

const render = (ui: ReactElement) => testingRender(ui, { wrapper: ModalProvider })

const dependencies = vi.hoisted(() => ({
  getPage: vi.fn(),
  listCollaborators: vi.fn(),
  listCollaboratorCandidates: vi.fn(),
  addCollaborator: vi.fn(),
  updateTitle: vi.fn(),
  permissions: { read: ['view', 'members'], write: ['add_members'] } as { read: string[]; write: string[] },
  options: undefined as UsePageRealtimeOptions | undefined,
  user: {
    id: 'user-current',
    name: 'Pessoa Atual',
    email: 'atual@cubs.test',
  } as AuthUser | null,
}))

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }))
vi.mock('@/pages/access/AccessMembersPanel', () => ({ AccessMembersPanel: ({scope,id,onMembersChanged}:{scope:string;id:string;onMembersChanged?:()=>void}) => <div data-testid="members-panel" data-scope={scope} data-id={id}><button onClick={onMembersChanged}>Atualizar colaboradores</button></div> }))
vi.mock('@/hooks/usePageAccess', () => ({ usePageAccess: () => ({data: {permissions: dependencies.permissions}}) }))

vi.mock('@/hooks/usePageRealtime', () => ({
  usePageRealtime: (_pageId: string | undefined, options: UsePageRealtimeOptions) => {
    dependencies.options = options
    return { viewers: 2, joined: true }
  },
}))

vi.mock('@/services/DatabaseService', () => ({
  databaseService: { getPage: dependencies.getPage },
}))
vi.mock('@/services/PageWriteService', () => ({ pageWriteService: { updateTitle: dependencies.updateTitle } }))

vi.mock('@/services/SharedPagesService', () => ({
  sharedPagesService: {
    listCollaborators: dependencies.listCollaborators,
    listCollaboratorCandidates: dependencies.listCollaboratorCandidates,
    addCollaborator: dependencies.addCollaborator,
  },
}))

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: dependencies.user }),
}))

vi.mock('@/lib/i18n', () => ({ DEFAULT_LANGUAGE: { slug: 'pt-br' }, i18n: (key: string) => key }))

const PAGE_ID = '01KXVZ0000PARENT0000000001'

function page(
  title: string | null,
  id = PAGE_ID,
  latestUpdatedAt: string | null = null,
  createdAt = '2026-08-31 16:00:00',
  updatedAt = createdAt,
): ApiPage {
  return {
    id,
    title,
    data: null,
    owner_id: '01KXVZ0000USER00000000001',
    created_at: createdAt,
    updated_at: updatedAt,
    latest_updated_at: latestUpdatedAt,
  }
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((onResolve) => {
    resolve = onResolve
  })
  return { promise, resolve }
}

beforeEach(() => {
  vi.resetAllMocks()
  window.history.replaceState(window.history.state, '', window.location.pathname)
  dependencies.options = undefined
  dependencies.user = {
    id: 'user-current',
    name: 'Pessoa Atual',
    email: 'atual@cubs.test',
  }
  dependencies.getPage.mockResolvedValue(page('Título inicial'))
  dependencies.listCollaborators.mockResolvedValue([])
  dependencies.listCollaboratorCandidates.mockResolvedValue([])
  dependencies.addCollaborator.mockResolvedValue(undefined)
  dependencies.updateTitle.mockImplementation(async (_id: string, title: string | null) => page(title))
  dependencies.permissions = { read: ['view', 'members'], write: ['add_members'] }
})

afterEach(() => cleanup())

describe('PageShell — page-updated', () => {
  it('opens PDF generation from the avatar menu and closes settings before handing off', async () => {
    dependencies.permissions = { read: ['view'], write: [] }
    const onSelect = vi.fn()
    render(<PageShell pageId={PAGE_ID} pdfAction={{ label: 'Gerar PDF', onSelect }} />)
    await screen.findByText('Título inicial')
    expect(screen.queryByRole('button', { name: 'Gerar PDF' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'pages.app.page-settings.open-collaborators' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByTestId('members-panel')).toBeNull()
    expect(within(dialog).queryByRole('button', { name: 'Gerar PDF em Lote' })).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gerar PDF' }))
    expect(onSelect).toHaveBeenCalledOnce()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(window.location.hash).toBe('')
  })
  it('mostra após reload a última edição calculada das páginas filhas', async () => {
    dependencies.getPage.mockResolvedValueOnce(page('Título inicial', PAGE_ID, '2026-08-31 17:58:00'))
    render(<PageShell pageId={PAGE_ID} />)
    expect((await screen.findByText('pages.app.pagina.updated-at')).closest('time')?.getAttribute('datetime'))
      .toBe('2026-08-31 17:58:00')
  })

  it('mostra a criação até a primeira edição e então acompanha database-updated', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(new Date('2026-08-31T18:00:00.000Z').getTime())
    render(<PageShell pageId={PAGE_ID} content={{ files: 'conteúdo' }} />)

    await screen.findByText('Título inicial')
    expect(screen.queryByText('pages.app.pagina.updated-at')).toBeNull()
    expect(screen.getByText('pages.app.pagina.created-at').closest('time')?.getAttribute('datetime'))
      .toBe('2026-08-31 16:00:00')

    act(() => {
      dependencies.options?.onDatabaseUpdated?.({
        pageId: PAGE_ID,
        updatedAt: '2026-08-31T17:58:00.000Z',
        originUserId: 'user-1',
      })
    })
    const initialTime = screen.getByText('pages.app.pagina.updated-at').closest('time')
    expect(initialTime?.getAttribute('datetime')).toBe('2026-08-31T17:58:00.000Z')
    expect(screen.queryByText('pages.app.pagina.created-at')).toBeNull()

    act(() => {
      dependencies.options?.onPageUpdated?.({
        pageId: PAGE_ID,
        title: 'Título remoto',
        updatedAt: '2026-08-31T17:58:00.000Z',
        originUserId: 'user-1',
      })
    })
    expect(screen.getByText('pages.app.pagina.updated-at').closest('time')?.getAttribute('datetime')).toBe('2026-08-31T17:58:00.000Z')
  })

  it('atualiza o chrome com guarda própria e aceita empate de timestamp', async () => {
    render(<PageShell pageId={PAGE_ID} content={{ files: 'conteúdo' }} />)
    await screen.findByText('Título inicial')

    act(() => {
      dependencies.options?.onPageUpdated?.({
        pageId: PAGE_ID,
        title: 'Título remoto',
        updatedAt: '2026-08-30T12:00:00.123Z',
        originUserId: 'user-1',
      })
    })
    expect(screen.getByText('Título remoto')).toBeTruthy()

    act(() => {
      dependencies.options?.onPageUpdated?.({
        pageId: '01KXVZ0000PARENT0000000002',
        title: 'Outra página',
        updatedAt: '2026-08-30T13:00:00.000Z',
        originUserId: 'user-2',
      })
    })
    expect(screen.queryByText('Outra página')).toBeNull()

    act(() => {
      dependencies.options?.onPageUpdated?.({
        pageId: PAGE_ID,
        title: 'Evento atrasado',
        updatedAt: '2026-08-30T11:59:59.999Z',
        originUserId: 'user-2',
      })
      dependencies.options?.onPageUpdated?.({
        pageId: PAGE_ID,
        title: 'Segundo no mesmo milissegundo',
        updatedAt: '2026-08-30T12:00:00.123Z',
        originUserId: 'user-3',
      })
    })

    expect(screen.queryByText('Evento atrasado')).toBeNull()
    expect(screen.getByText('Segundo no mesmo milissegundo')).toBeTruthy()
  })

  it('troca Criado por Atualizado ao receber a edição do título em realtime', async () => {
    render(<PageShell pageId={PAGE_ID} content={{ files: 'conteúdo' }} />)
    await screen.findByText('pages.app.pagina.created-at')

    act(() => {
      dependencies.options?.onPageUpdated?.({
        pageId: PAGE_ID,
        title: 'Título em realtime',
        updatedAt: '2026-08-31T17:58:00.000Z',
        originUserId: 'user-1',
      })
    })

    expect(screen.getByText('Título em realtime')).toBeTruthy()
    expect(screen.queryByText('pages.app.pagina.created-at')).toBeNull()
    expect(screen.getByText('pages.app.pagina.updated-at').closest('time')?.getAttribute('datetime'))
      .toBe('2026-08-31T17:58:00.000Z')
  })

  it('não deixa um fetch iniciado antes apagar um page-updated mais novo', async () => {
    const request = deferred<ApiPage>()
    dependencies.getPage.mockReturnValueOnce(request.promise)
    render(<PageShell pageId={PAGE_ID} />)

    act(() => {
      dependencies.options?.onPageUpdated?.({
        pageId: PAGE_ID,
        title: 'Autoritativo do socket',
        updatedAt: '2026-08-30T12:00:00.000Z',
        originUserId: 'user-1',
      })
    })
    expect(screen.getByText('Autoritativo do socket')).toBeTruthy()

    await act(async () => request.resolve(page('Snapshot stale')))
    await waitFor(() => expect(screen.queryByText('Snapshot stale')).toBeNull())
    expect(screen.getByText('Autoritativo do socket')).toBeTruthy()
  })
})

describe('PageShell — carregamento inicial', () => {
  it('mostra o título transportado imediatamente e segura o conteúdo no skeleton', async () => {
    const request = deferred<ApiPage>()
    dependencies.getPage.mockReturnValueOnce(request.promise)

    const { rerender } = render(
      <PageShell
        pageId={PAGE_ID}
        initialTitle="Título transportado"
        contentLoading
        content={{ files: 'conteúdo autoritativo' }}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Título transportado' })).toBeTruthy()
    expect(document.querySelector('[data-page-title-skeleton]')).toBeNull()
    expect(document.querySelector('[data-page-content-skeleton]')).toBeTruthy()
    expect(screen.queryByText('conteúdo autoritativo')).toBeNull()

    rerender(
      <PageShell
        pageId={PAGE_ID}
        initialTitle="Título transportado"
        contentLoading={false}
        content={{ files: 'conteúdo autoritativo' }}
      />,
    )
    expect(screen.getByText('conteúdo autoritativo')).toBeTruthy()

    await act(async () => request.resolve(page('Título resgatado')))
    expect(await screen.findByRole('heading', { name: 'Título resgatado' })).toBeTruthy()
  })

  it('usa skeleton de largura total no título e no conteúdo quando não recebeu title', () => {
    dependencies.getPage.mockReturnValueOnce(new Promise<ApiPage>(() => undefined))
    dependencies.listCollaborators.mockReturnValueOnce(
      new Promise<ApiPageCollaborator[]>(() => undefined),
    )

    render(
      <PageShell
        pageId={PAGE_ID}
        contentLoading
        content={{ files: 'conteúdo prematuro' }}
      />,
    )

    const titleSkeleton = document.querySelector('[data-page-title-skeleton]')
    expect(titleSkeleton).toBeTruthy()
    expect(titleSkeleton?.className).toContain('relative')
    expect(titleSkeleton?.className).toContain('w-full')
    expect(titleSkeleton?.className).toContain('py-1')
    expect(document.querySelector('[data-page-content-skeleton]')).toBeTruthy()
    expect(screen.queryByText('pages.app.pagina.sem-titulo')).toBeNull()
    expect(screen.queryByText('conteúdo prematuro')).toBeNull()
  })

  it('remove o título provisório quando a API confirma title ausente', async () => {
    const request = deferred<ApiPage>()
    dependencies.getPage.mockReturnValueOnce(request.promise)

    render(<PageShell pageId={PAGE_ID} initialTitle="Título provisório" />)
    expect(screen.getByRole('heading', { name: 'Título provisório' })).toBeTruthy()

    await act(async () => request.resolve(page(null)))
    await waitFor(() => expect(screen.queryByText('Título provisório')).toBeNull())
    expect(document.querySelector('[data-page-title-skeleton]')).toBeNull()
    expect(screen.queryByText('Título provisório')).toBeNull()
    expect(screen.getByText('pages.app.pagina.sem-titulo')).toBeTruthy()
  })
})

describe('PageShell — edição do título', () => {
  it('renderiza @hoje no título provisório e resolve menções coladas antes de salvar', async () => {
    dependencies.permissions = { read: ['view'], write: ['update'] }
    const initialTitle = 'Entrada @{2026-11-15T17:00:00.000Z}'
    const request = deferred<ApiPage>()
    dependencies.getPage.mockReturnValueOnce(request.promise)
    const id = mentionId('workspace', '01M00000000000000000000001', 'data.estoque')
    const token = mentionToken(id)
    const register = vi.fn()
    const tree = (values: Record<string, string>) => <MentionProvider value={{
      mentions: {}, addMentionsGroup: vi.fn(), register, loading: false, scope: {pageId: PAGE_ID},
      options: [], values, resolve: text => resolveMentionText(text, values, 'Indisponível'),
    }}><PageShell pageId={PAGE_ID} initialTitle={initialTitle} /></MentionProvider>
    const {rerender} = render(tree({}))
    expect(screen.getByText('Entrada 15/11/2026 às 14:00')).toBeTruthy()
    await act(async () => { request.resolve(page(initialTitle)) })

    const input = await screen.findByRole('combobox', {name: 'pages.app.pagina.title-label'}) as HTMLTextAreaElement
    fireEvent.change(input, {target: {value: `${input.value} ${token}`}})
    expect(register).toHaveBeenCalledWith(['2026-11-15T17:00:00.000Z', id])
    expect(dependencies.updateTitle).not.toHaveBeenCalled()
    rerender(tree({[id]: 'Estoque central'}))
    expect(input.value).toBe('Entrada 15/11/2026 às 14:00 Estoque central')
    fireEvent.blur(input)
    await waitFor(() => expect(dependencies.updateTitle).toHaveBeenCalledWith(PAGE_ID, `${initialTitle} ${token}`))
  })

  it('selects the current page Lote property as a stable mention inside the multiline title', async () => {
    dependencies.permissions = { read: ['view'], write: ['update'] }
    const id = `pages:${PAGE_ID}:columns.01M00000000000000000000015`, token = `@{${id}}`
    const currentTitle = `pages:${PAGE_ID}:title`
    render(<MentionProvider value={{ mentions: {}, addMentionsGroup: vi.fn(), register: vi.fn(), loading: false, scope: { pageId: PAGE_ID },
      options: [{ id, label: 'Lote', value: '#0001', section: 'Página' }, { id: currentTitle, label: 'Título atual', value: 'Título inicial', section: 'Página' }],
      values: { [id]: '#0001' }, resolve: (text) => text.replaceAll(token, '#0001') }}><PageShell pageId={PAGE_ID} /></MentionProvider>)
    const input = await screen.findByLabelText('pages.app.pagina.title-label')
    expect(input.tagName).toBe('TEXTAREA')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'Lote @' } })
    expect(screen.queryByRole('option', { name: 'Título atual Título inicial' })).toBeNull()
    fireEvent.click(await screen.findByRole('option', { name: 'Lote #0001' }))
    await waitFor(() => expect((input as HTMLTextAreaElement).value).toBe('Lote #0001'))
    fireEvent.blur(input)
    await waitFor(() => expect(dependencies.updateTitle).toHaveBeenCalledWith(PAGE_ID, `Lote ${token}`))
  })
  it('uses a multiline title with automatic height and word wrapping, without ellipsis', async () => {
    dependencies.permissions = { read: ['view'], write: ['update'] }
    render(<PageShell pageId={PAGE_ID} />)
    const input = await screen.findByLabelText('pages.app.pagina.title-label')
    expect(input.tagName).toBe('TEXTAREA')
    expect(input.className).toContain('break-words')
    expect(input.className).not.toContain('truncate')
    const text = `Um título muito longo ${'palavra'.repeat(30)}\nSegunda linha`
    fireEvent.change(input, { target: { value: text } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(dependencies.updateTitle).not.toHaveBeenCalled()
    fireEvent.blur(input)
    await waitFor(() => expect(dependencies.updateTitle).toHaveBeenCalledWith(PAGE_ID, text))
    expect((input as HTMLTextAreaElement).value).toBe(text)
  })
  it('usa Sem Título como placeholder quando o título editável está vazio', async () => {
    dependencies.permissions = { read: ['view'], write: ['update'] }
    dependencies.getPage.mockResolvedValueOnce(page(null))
    render(<PageShell pageId={PAGE_ID} />)

    const input = await screen.findByLabelText('pages.app.pagina.title-label') as HTMLInputElement
    expect(input.value).toBe('')
    expect(input.placeholder).toBe('pages.app.pagina.sem-titulo')
  })

  it('salva no blur e converte vazio em null', async () => {
    dependencies.permissions = { read: ['view'], write: ['update'] }
    render(<PageShell pageId={PAGE_ID} />)
    const input = await screen.findByLabelText('pages.app.pagina.title-label')
    fireEvent.change(input, { target: { value: '   ' } })
    fireEvent.blur(input)
    await waitFor(() => expect(dependencies.updateTitle).toHaveBeenCalledWith(PAGE_ID, null))
  })

  it('cancela com Escape sem persistir', async () => {
    dependencies.permissions = { read: ['view'], write: ['update'] }
    render(<PageShell pageId={PAGE_ID} />)
    const input = await screen.findByLabelText('pages.app.pagina.title-label')
    fireEvent.change(input, { target: { value: 'Rascunho' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    expect((input as HTMLInputElement).value).toBe('Título inicial')
    expect(dependencies.updateTitle).not.toHaveBeenCalled()
  })

  it('salva com Ctrl+Enter e restaura o título confirmado se a escrita falhar', async () => {
    dependencies.permissions = { read: ['view'], write: ['update'] }
    dependencies.updateTitle.mockRejectedValueOnce(new Error('indisponível'))
    render(<PageShell pageId={PAGE_ID} />)
    const input = await screen.findByLabelText('pages.app.pagina.title-label') as HTMLInputElement
    input.focus()
    fireEvent.change(input, { target: { value: 'Título novo' } })
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true })
    await waitFor(() => expect(dependencies.updateTitle).toHaveBeenCalledWith(PAGE_ID, 'Título novo'))
    await waitFor(() => expect(input.value).toBe('Título inicial'))
    expect(screen.getByRole('alert').textContent).toBe('pages.app.pagina.title-save-error')
  })

  it('ignora a resposta de uma gravação que terminou depois da troca de página', async () => {
    dependencies.permissions = { read: ['view'], write: ['update'] }
    const request = deferred<ApiPage>()
    dependencies.updateTitle.mockReturnValueOnce(request.promise)
    dependencies.getPage.mockImplementation(async (id: string) => page(id === PAGE_ID ? 'Título inicial' : 'Outra página', id))
    const { rerender } = render(<PageShell pageId={PAGE_ID} />)
    const oldInput = await screen.findByLabelText('pages.app.pagina.title-label') as HTMLInputElement
    fireEvent.change(oldInput, { target: { value: 'Título antigo salvo tarde' } })
    fireEvent.blur(oldInput)
    await waitFor(() => expect(dependencies.updateTitle).toHaveBeenCalledTimes(1))

    rerender(<PageShell pageId="01KXVZ0000PARENT0000000002" />)
    await waitFor(() => expect((screen.getByLabelText('pages.app.pagina.title-label') as HTMLInputElement).value).toBe('Outra página'))
    await act(async () => request.resolve(page('Título antigo salvo tarde')))
    expect((screen.getByLabelText('pages.app.pagina.title-label') as HTMLInputElement).value).toBe('Outra página')
  })

  it('mantém o relógio recebido enquanto um fetch anterior termina', async () => {
    const request = deferred<ApiPage>()
    dependencies.getPage.mockReturnValueOnce(request.promise)
    render(<PageShell pageId={PAGE_ID} />)
    act(() => dependencies.options?.onDatabaseUpdated?.({
      pageId: PAGE_ID,
      updatedAt: '2026-08-31 17:58:00',
      originUserId: 'user-2',
    }))
    await act(async () => request.resolve(page('Título inicial')))
    expect(screen.getByText('pages.app.pagina.updated-at').closest('time')?.getAttribute('datetime')).toBe('2026-08-31 17:58:00')
  })
})

describe('PageShell — visualizações de conteúdo', () => {
  it('mantém a base ativa e troca somente o conteúdo abaixo do shell', async () => {
    render(
      <PageShell
        pageId={PAGE_ID}
        content={{
          files: 'base atual',
          document: <div>editor de blocos atual</div>,
        }}
      />,
    )
    await screen.findByText('Título inicial')

    expect(screen.getByText('base atual')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'pages.app.pagina.views.files' }).getAttribute('aria-selected')).toBe('true')

    fireEvent.click(screen.getByRole('tab', { name: 'pages.app.pagina.views.document.label' }))
    expect(screen.queryByText('base atual')).toBeNull()
    expect(screen.getByText('editor de blocos atual')).toBeTruthy()
    expect(screen.getByRole('tabpanel').id).toBe('page-content-document')

    expect(screen.queryByRole('tab', { name: 'pages.app.pagina.views.workflow.label' })).toBeNull()
    expect(screen.getAllByRole('tab')).toHaveLength(2)

    fireEvent.click(screen.getByRole('tab', { name: 'pages.app.pagina.views.files' }))
    expect(screen.getByText('base atual')).toBeTruthy()
  })
})

describe('PageShell — colaboradores e deep-link', () => {
  it('compõe usuário atual primeiro, deduplica vínculos e abre #collaborators', async () => {
    const collaborator: ApiPageCollaborator = {
      id: 'user-other',
      name: 'Outra Pessoa',
      email: 'outra@cubs.test',
    }
    dependencies.listCollaborators.mockResolvedValue([
      dependencies.user!,
      collaborator,
      collaborator,
    ])
    render(<PageShell pageId={PAGE_ID} />)

    const trigger = await screen.findByRole('button', {
      name: 'pages.app.page-settings.open-collaborators',
    })
    await waitFor(() => expect(trigger.dataset.participants).toBe('2'))
    expect(screen.getAllByRole('img')[0].getAttribute('aria-label')).toBe('Pessoa Atual')

    fireEvent.click(trigger)
    expect(window.location.hash).toBe('#collaborators')
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByTestId('members-panel').dataset).toMatchObject({scope:'page',id:PAGE_ID})
    dependencies.listCollaborators.mockResolvedValue([])
    fireEvent.click(within(dialog).getByRole('button', {name:'Atualizar colaboradores'}))
    await waitFor(() => expect(trigger.dataset.participants).toBe('1'))
  })

  it('reflete a seção na URL sem empilhar passos no histórico do navegador', async () => {
    render(<PageShell pageId={PAGE_ID} />)
    const trigger = await screen.findByRole('button', { name: 'pages.app.page-settings.open-collaborators' })
    const historyLength = window.history.length

    fireEvent.click(trigger)
    const dialog = await screen.findByRole('dialog')
    expect(window.location.hash).toBe('#collaborators')
    fireEvent.click(within(dialog).getByRole('tab', { name: 'pages.app.page-settings.general' }))
    expect(window.location.hash).toBe('#general')
    fireEvent.click(within(dialog).getByRole('tab', { name: 'pages.app.page-settings.collaborators' }))
    expect(window.location.hash).toBe('#collaborators')
    fireEvent.click(within(dialog).getByRole('button', { name: 'common.fechar' }))

    expect(window.location.hash).toBe('')
    // Voltar deve sair da página, não percorrer #collaborators/#general.
    expect(window.history.length).toBe(historyLength)
  })

  it('carrega #collaborators diretamente e ao fechar remove somente seu fragmento', async () => {
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}#collaborators`,
    )
    render(<StrictMode><PageShell pageId={PAGE_ID} /></StrictMode>)

    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: 'common.fechar' }))
    expect(window.location.hash).toBe('')
  })

  it('reage a hashchange sem apagar fragmento que pertence a outra interface', async () => {
    render(<PageShell pageId={PAGE_ID} />)
    act(() => {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}#collaborators`,
      )
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await screen.findByRole('dialog')

    act(() => {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}#profile`,
      )
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).toBeNull(),
    )
    expect(window.location.hash).toBe('#profile')
  })

  it('descarta a resposta de colaboradores da página anterior', async () => {
    const first = deferred<ApiPageCollaborator[]>()
    const newer: ApiPageCollaborator = {
      id: 'user-new',
      name: 'Pessoa Nova',
      email: 'nova@cubs.test',
    }
    const stale: ApiPageCollaborator = {
      id: 'user-old',
      name: 'Pessoa Antiga',
      email: 'antiga@cubs.test',
    }
    dependencies.listCollaborators
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValueOnce([newer])
    dependencies.getPage
      .mockResolvedValueOnce(page('Página antiga'))
      .mockResolvedValueOnce(page('Página nova', 'page-2'))

    const { rerender } = render(<PageShell pageId={PAGE_ID} />)
    rerender(<PageShell pageId="page-2" />)
    await screen.findByRole('img', { name: 'Pessoa Nova' })

    await act(async () => first.resolve([stale]))
    expect(screen.queryByRole('img', { name: 'Pessoa Antiga' })).toBeNull()
    expect(screen.getByRole('img', { name: 'Pessoa Nova' })).toBeTruthy()
  })
})
vi.mock('@/components/PageFavoriteButton', () => ({ PageFavoriteButton: () => null }))
