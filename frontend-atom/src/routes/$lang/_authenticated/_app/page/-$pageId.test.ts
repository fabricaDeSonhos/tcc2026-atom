import { beforeEach, describe, expect, it, vi } from 'vitest'

const dependencies = vi.hoisted(() => ({
  currentWorkspaceSession: {
    get: vi.fn(),
    set: vi.fn(),
  },
  getBreadcrumb: vi.fn(),
  getWorkspaceContext: vi.fn(),
  listMine: vi.fn(),
}))

vi.mock('@/lib/currentWorkspaceSession', () => ({
  currentWorkspaceSession: dependencies.currentWorkspaceSession,
}))

vi.mock('@/services/DatabaseService', () => ({
  databaseService: {
    getBreadcrumb: dependencies.getBreadcrumb,
    getWorkspaceContext: dependencies.getWorkspaceContext,
  },
}))

vi.mock('@/services/WorkspaceService', () => ({
  workspaceService: {
    listMine: dependencies.listMine,
  },
}))

import { Route } from './$pageId'

type RouteOptions = {
  beforeLoad: (input: {
    location: { search: Record<string, unknown> }
    params: { lang: string; pageId: string }
  }) => unknown
  loader: (input: { params: { lang: string; pageId: string }; preload?: boolean }) => Promise<unknown>
}

// A resolução da workspace mora no loader (preload incluso); a sessão ativa só
// é gravada pelo componente da rota depois de montar (useEffect em PageRoute).
const { beforeLoad, loader } = (Route as unknown as { options: RouteOptions }).options

const workspace = (id: string, pageRootId: string) => ({
  id,
  pageRootId,
})

beforeEach(() => {
  vi.clearAllMocks()
  dependencies.currentWorkspaceSession.get.mockReturnValue('workspace-a')
  dependencies.listMine.mockResolvedValue([
    workspace('workspace-a', 'root-a'),
    workspace('workspace-b', 'root-b'),
  ])
  dependencies.getBreadcrumb.mockResolvedValue([
    { id: 'page-b', parent_id: 'root-b', depth: 0 },
  ])
})

describe('rota de página — contexto da workspace', () => {
  it('preserva a workspace ativa enquanto antecipa outra página', async () => {
    await loader({ params: { lang: 'pt-br', pageId: 'page-b' }, preload: true })

    expect(dependencies.getBreadcrumb).toHaveBeenCalledWith('page-b')
    expect(dependencies.currentWorkspaceSession.set).not.toHaveBeenCalled()
  })

  it('revalida a página mesmo quando a aba já tinha outra workspace', async () => {
    await expect(loader({ params: { lang: 'pt-br', pageId: 'page-b' } }))
      .resolves.toEqual({ ancestorIds: ['root-b'], pageBrandingWorkspaceId: 'workspace-b' })

    expect(dependencies.listMine).toHaveBeenCalledTimes(1)
    expect(dependencies.getBreadcrumb).toHaveBeenCalledWith('page-b')
    expect(dependencies.getWorkspaceContext).not.toHaveBeenCalled()
  })

  it('resolve a workspace de uma página compartilhada cuja raiz pertence a outro membro', async () => {
    dependencies.getBreadcrumb.mockResolvedValueOnce([{ id: 'mural', parent_id: 'other-member-root', depth: 0 }])
    dependencies.getWorkspaceContext.mockResolvedValueOnce({ workspaceId: 'workspace-b' })
    await expect(loader({ params: { lang: 'pt-br', pageId: 'mural' } }))
      .resolves.toEqual({ ancestorIds: ['other-member-root'], pageBrandingWorkspaceId: 'workspace-b' })
    expect(dependencies.getWorkspaceContext).toHaveBeenCalledWith('mural')
  })

  it('reaproveita a cadeia da raiz até o pai imediato para montar os breadcrumbs', async () => {
    dependencies.getBreadcrumb.mockResolvedValueOnce([
      { id: 'parent-b', parent_id: 'root-b', depth: 1 },
      { id: 'page-b', parent_id: 'parent-b', depth: 0 },
    ])

    await expect(loader({ params: { lang: 'pt-br', pageId: 'page-b' } }))
      .resolves.toEqual({ ancestorIds: ['root-b', 'parent-b'], pageBrandingWorkspaceId: 'workspace-b' })
    expect(dependencies.getBreadcrumb).toHaveBeenCalledTimes(1)
  })

  it('remove o parâmetro legado ?workspace com redirect canônico', () => {
    let thrown: unknown
    try {
      beforeLoad({ location: { search: { workspace: 'workspace-a', view: 'tabela' } }, params: { lang: 'pt-br', pageId: 'page-b' } })
    } catch (error) { thrown = error }
    expect(thrown).toMatchObject({ options: { to: '/$lang/page/$pageId', search: { view: 'tabela' }, replace: true } })
    expect(dependencies.listMine).not.toHaveBeenCalled()
  })
})
