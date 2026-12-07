import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  delete: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
}))

vi.mock('@/services/ApiService', () => ({ apiService: api }))

import { PageWriteService } from './PageWriteService'

const rowId = '01KXVZ0000ROW000000000001'
const columnId = '01KXVZ0000COLUMN00000001'
const url = `/pages/${rowId}/column/${columnId}/value`

describe('PageWriteService — seleção múltipla', () => {
  beforeEach(() => vi.resetAllMocks())

  it.each([true, false])('waits for a pending creation before saving the next selection (first write succeeds: %s)', async (success) => {
    let settle!: () => void
    api.post.mockImplementationOnce(() => new Promise((resolve, reject) => {
      settle = () => success ? resolve({}) : reject(new Error('Falha ao salvar'))
    })).mockResolvedValue({})
    api.put.mockResolvedValue({})
    const service = new PageWriteService()
    const change = { rowId, columnId }
    const first = service.saveCell({ ...change, value: ['urgent'], previousValue: undefined })
    const next = service.saveCell({ ...change, value: ['review', 'urgent'], previousValue: ['urgent'] })
    expect(api.post).toHaveBeenCalledExactlyOnceWith(url, { value: ['urgent'] })
    expect(api.put).not.toHaveBeenCalled()
    const firstResult = success ? expect(first).resolves.toEqual({}) : expect(first).rejects.toThrow('Falha ao salvar')
    settle()
    await firstResult
    await next
    expect(success ? api.put : api.post).toHaveBeenLastCalledWith(url, { value: ['review', 'urgent'] })
  })
})

describe('PageWriteService — tamanho da Grade', () => {
  it('sends only changed Board preferences', async () => {
    await new PageWriteService().patchView('parent', 'view', { board: { showPropertyLabels: false } })
    expect(api.patch).toHaveBeenCalledWith('/pages/parent/views/view', { board: { showPropertyLabels: false } })
  })
  beforeEach(() => vi.resetAllMocks())
  it('envia só tileSize ao PATCH da visualização', async () => {
    const viewId = 'view-1'
    await new PageWriteService().patchView('parent-1', viewId, { tileSize: 'large' })
    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/pages/parent-1/views/view-1', { tileSize: 'large' })
  })
})

describe('PageWriteService.deleteRows', () => {
  beforeEach(() => vi.resetAllMocks())

  it('usa DELETE autorizado de cada linha, elimina duplicatas e relata falhas parciais', async () => {
    const error = new Error('Acesso não permitido')
    api.delete.mockImplementation((path: string) => path.endsWith('/negada')
      ? Promise.reject(error) : Promise.resolve(undefined))

    await expect(new PageWriteService().deleteRows([rowId, 'negada', rowId, 'outra'])).resolves.toEqual({
      deletedRowIds: [rowId, 'outra'],
      failures: [{ rowId: 'negada', error }],
    })
    expect(api.delete.mock.calls).toEqual([[`/pages/${rowId}`], ['/pages/negada'], ['/pages/outra']])
  })

  it('não excede quatro requisições simultâneas e processa o restante do lote', async () => {
    let active = 0
    let maximum = 0
    const releases: Array<() => void> = []
    api.delete.mockImplementation(() => {
      active++
      maximum = Math.max(maximum, active)
      return new Promise<void>((resolve) => releases.push(() => { active--; resolve() }))
    })
    const ids = Array.from({ length: 10 }, (_, index) => `row-${index}`)
    const request = new PageWriteService().deleteRows(ids)
    expect(api.delete).toHaveBeenCalledTimes(4)
    while (releases.length > 0) {
      releases.shift()!()
      await Promise.resolve()
      await Promise.resolve()
    }

    expect((await request).deletedRowIds).toEqual(ids)
    expect(maximum).toBe(4)
    expect(api.delete).toHaveBeenCalledTimes(10)
  })

  it('não faz requisição para seleção vazia', async () => {
    await expect(new PageWriteService().deleteRows([])).resolves.toEqual({ deletedRowIds: [], failures: [] })
    expect(api.delete).not.toHaveBeenCalled()
  })

  it('envia a seleção global do Grid em uma requisição', async () => {
    const selection = { all: true as const, filters: { version: 2 as const, clauses: [], groupBy: [] }, excludedRowIds: [], expectedCount: 1 }
    api.post.mockResolvedValueOnce({ deletedRowIds: [rowId] })
    await expect(new PageWriteService().deleteAllGridRows('parent', 'view', selection)).resolves.toEqual({ deletedRowIds: [rowId], failures: [] })
    expect(api.post).toHaveBeenCalledExactlyOnceWith('/pages/parent/views/view/rows/trash', selection)
    expect(api.delete).not.toHaveBeenCalled()
  })
})

describe('PageWriteService.createRow', () => {
  beforeEach(() => vi.resetAllMocks())

  it('cria somente uma página-filha vazia pela rota da parent', async () => {
    const created = { id: rowId, title: null, data: {} }
    api.post.mockResolvedValueOnce(created)

    await expect(new PageWriteService().createRow('parent-1')).resolves.toBe(created)

    expect(api.post).toHaveBeenCalledWith('/pages/parent-1/page', {})
  })
})

describe('PageWriteService.createColumn', () => {
  beforeEach(() => vi.resetAllMocks())

  it('cria uma coluna text sem materializar values nas páginas', async () => {
    const created = { id: columnId, name: 'Coluna', type: 'text', data: {}, parent_id: 'parent-1' }
    api.post.mockResolvedValueOnce(created)

    await expect(new PageWriteService().createColumn('parent-1', 'Coluna')).resolves.toBe(created)

    expect(api.post).toHaveBeenCalledWith('/pages/parent/parent-1/columns?type=text', {
      name: 'Coluna',
    })
  })

  it('envia o tipo e a configuração obrigatória na criação de Relação', async () => {
    const relation = { version: 1 as const, targetDatabaseId: 'database-2' }
    api.post.mockResolvedValueOnce({ id: columnId })

    await new PageWriteService().createColumn('parent-1', 'Coluna', 'relation', { relation })

    expect(api.post).toHaveBeenCalledWith('/pages/parent/parent-1/columns?type=relation', {
      name: 'Coluna',
      relation,
    })
  })
})

describe('PageWriteService — atualização de coluna', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    api.put.mockResolvedValue(undefined)
  })

  it('altera tipo e configuração pelo mesmo endpoint PUT da coluna', async () => {
    const service = new PageWriteService()
    const columnUrl = `/pages/parent/parent-1/columns/${columnId}`

    await service.changeColumnType('parent-1', columnId, 'numeric')
    await service.saveColumnConfig('parent-1', columnId, {
      format: 'currency',
      currency: 'BRL',
    })

    expect(api.put).toHaveBeenNthCalledWith(1, columnUrl, { type: 'numeric' })
    expect(api.put).toHaveBeenNthCalledWith(2, columnUrl, {
      format: 'currency',
      currency: 'BRL',
    })
    expect(api.post).not.toHaveBeenCalled()
  })
})

describe('PageWriteService — lixeira', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    api.delete.mockResolvedValue(undefined)
  })

  it('usa DELETE semântico para o soft delete de página e coluna', async () => {
    const service = new PageWriteService()

    await service.deleteRow(rowId)
    await service.deleteColumn('parent-1', columnId)

    expect(api.delete).toHaveBeenNthCalledWith(1, `/pages/${rowId}`)
    expect(api.delete).toHaveBeenNthCalledWith(
      2,
      `/pages/parent/parent-1/columns/${columnId}`,
    )
  })
})

describe('PageWriteService.saveCell', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    api.delete.mockResolvedValue(undefined)
    api.post.mockResolvedValue(undefined)
    api.put.mockResolvedValue(undefined)
    api.patch.mockResolvedValue(undefined)
  })

  it('cria apenas quando a célula está ausente (previousValue undefined)', async () => {
    await new PageWriteService().saveCell({ rowId, columnId, value: 'novo', previousValue: undefined })

    expect(api.post).toHaveBeenCalledWith(url, { value: 'novo' })
    expect(api.put).not.toHaveBeenCalled()
  })

  it('salva a coluna sintética diretamente em pages.title', async () => {
    await new PageWriteService().saveCell({
      rowId,
      columnId: 'page_title',
      value: 'Título confirmado',
      previousValue: 'Título anterior',
    })

    expect(api.put).toHaveBeenCalledWith(`/pages/${rowId}`, { title: 'Título confirmado' })
    expect(api.post).not.toHaveBeenCalled()
    expect(api.delete).not.toHaveBeenCalled()
  })

  it('atualiza uma célula existente cujo valor lido é null', async () => {
    await new PageWriteService().saveCell({ rowId, columnId, value: 'novo', previousValue: null })

    expect(api.put).toHaveBeenCalledWith(url, { value: 'novo' })
    expect(api.post).not.toHaveBeenCalled()
  })

  it('remove a célula existente ao limpar seu valor', async () => {
    await new PageWriteService().saveCell({ rowId, columnId, value: null, previousValue: 'anterior' })

    expect(api.delete).toHaveBeenCalledWith(url)
    expect(api.put).not.toHaveBeenCalled()
  })

  it('não chama a API ao limpar uma célula que ainda não existe', async () => {
    await new PageWriteService().saveCell({ rowId, columnId, value: null, previousValue: undefined })

    expect(api.delete).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
    expect(api.put).not.toHaveBeenCalled()
  })
})

describe('PageWriteService — views atômicas', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    api.put.mockResolvedValue(undefined)
    api.patch.mockResolvedValue(undefined)
  })

  it('envia somente tipo, nome e apresentação da coluna title ao criar view', async () => {
    const pageId = '01KXVZ0000PAGE00000000001'
    await new PageWriteService().createView(pageId, 'board', 'Quadros', {
      key: 'title',
      column_name: 'Gestor',
      publicKey: { key: 'gestor', aliases: [] },
    })

    expect(api.post).toHaveBeenCalledWith(`/pages/${pageId}/views`, {
      type: 'board',
      name: 'Quadros',
      title: { key: 'title', column_name: 'Gestor' },
    })
  })

  it('omite type para a view padrão table', async () => {
    const pageId = '01KXVZ0000PAGE00000000001'
    await new PageWriteService().createView(pageId, 'table', 'Tabela')
    expect(api.post).toHaveBeenCalledWith(`/pages/${pageId}/views`, { name: 'Tabela' })
  })

  it('envia a configuração coesa ao criar e editar uma view form', async () => {
    const pageId = '01KXVZ0000PAGE00000000001'
    const viewId = '01KXVZ0000VIEW00000000001'
    const form = {
      version: 1 as const,
      flowColumnId: columnId,
      submitButton: { label: 'Enviar inscrição', icon: 'lucide:send' as const },
    }
    const service = new PageWriteService()

    await service.createView(pageId, 'form', 'Inscrição', undefined, form)
    await service.patchView(pageId, viewId, { form })

    expect(api.post).toHaveBeenCalledWith(`/pages/${pageId}/views`, {
      type: 'form',
      name: 'Inscrição',
      form,
    })
    expect(api.patch).toHaveBeenCalledWith(`/pages/${pageId}/views/${viewId}`, { form })
  })

  it('usa as rotas semânticas para duplicar e excluir uma view', async () => {
    const pageId = '01KXVZ0000PAGE00000000001'
    const viewId = '01KXVZ0000VIEW00000000001'
    const service = new PageWriteService()
    await service.duplicateView(pageId, viewId)
    await service.deleteView(pageId, viewId)
    expect(api.post).toHaveBeenCalledWith(`/pages/${pageId}/views/${viewId}/duplicate`, {})
    expect(api.delete).toHaveBeenCalledWith(`/pages/${pageId}/views/${viewId}`)
  })

  it('não envia filtros, urlKey nem publicKey pelo PATCH de apresentação', async () => {
    const pageId = '01KXVZ0000PAGE00000000001'
    const viewId = '01KXVZ0000VIEW00000000001'
    await new PageWriteService().patchView(pageId, viewId, {
      filters: {
        version: 2,
        updatedAt: null,
        clauses: [],
        groupBy: [],
        passthrough: [],
      },
      urlKey: { key: 'tabela', aliases: [] },
      title: {
        key: 'title',
        column_name: 'Gestor',
        publicKey: { key: 'gestor', aliases: ['consultor'] },
      },
      columnWidths: { [columnId]: 320 },
      gridPropertyIds: [columnId],
      gridShowPropertyLabels: false,
      dateColumnId: '01KXVZ0000COL000000000002',
      colorColumnId: null,
      calendarPropertyIds: [columnId],
      calendarShowPropertyLabels: false,
      createPageButtonLabel: '',
    })

    expect(api.patch).toHaveBeenCalledWith(`/pages/${pageId}/views/${viewId}`, {
      title: { key: 'title', column_name: 'Gestor' },
      columnWidths: { [columnId]: 320 },
      gridPropertyIds: [columnId],
      gridShowPropertyLabels: false,
      dateColumnId: '01KXVZ0000COL000000000002',
      colorColumnId: null,
      calendarPropertyIds: [columnId],
      calendarShowPropertyLabels: false,
      createPageButtonLabel: '',
    })
  })

  it('remove updatedAt do documento enviado ao endpoint de filtros', async () => {
    const pageId = '01KXVZ0000PAGE00000000001'
    const viewId = '01KXVZ0000VIEW00000000001'
    await new PageWriteService().saveViewFilters(pageId, viewId, {
      version: 2,
      updatedAt: '2026-09-01T17:00:00.000Z',
      clauses: [{ columnId, condition: 'contains', values: ['Ana'] }],
      groupBy: [columnId],
      passthrough: [['future', 'kept']],
    })

    expect(api.put).toHaveBeenCalledWith(`/pages/${pageId}/views/${viewId}/filters`, {
      version: 2,
      clauses: [{ columnId, condition: 'contains', values: ['Ana'] }],
      groupBy: [columnId],
      passthrough: [['future', 'kept']],
    })
  })
})
