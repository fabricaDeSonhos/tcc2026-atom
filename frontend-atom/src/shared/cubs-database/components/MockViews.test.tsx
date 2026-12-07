import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CubsDatabase } from '../CubsDatabase'
import { emptyViewFilters } from '../viewFilters'
import { GraphCanvas, GraphView } from './GraphView'

vi.mock('@iconify/react', () => ({
  Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const rows = [
  { id: 'child-1', cells: { page_title: { value: 'Página A' }, status: { value: 'Ativa' } } },
  { id: 'child-2', cells: { page_title: { value: 'Página B' } } },
]

describe('Grid mock', () => {
  it('persiste tamanho por view e adota alterações do snapshot sem preferência local stale', async () => {
    const onGridConfigChange = vi.fn()
    const settings = {
      grid: { view: 'grid' as const, name: 'Grade', urlKey: { key: 'grade', aliases: [] }, filters: emptyViewFilters(), orderedHeaderCols: [], tileSize: 'large' as const },
      other: { view: 'grid' as const, name: 'Outra grade', urlKey: { key: 'outra', aliases: [] }, filters: emptyViewFilters(), orderedHeaderCols: [], tileSize: 'small' as const },
    }
    const props = { settings, headerCols: [{ id: 'page_title', key: 'title' as const, title: 'Nome', type: 'text' as const }], rows, onGridConfigChange }
    const { rerender } = render(<CubsDatabase {...props} />)
    expect(document.querySelector('[data-grid-container]')?.className).toContain('minmax(320px,1fr)')
    fireEvent.click(screen.getByRole('button', { name: 'Configurações da view' }))
    const drawer = screen.getByRole('dialog', { name: 'Configurações da view' })
    fireEvent.click(within(drawer).getByRole('combobox', { name: 'Tamanho dos cards' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Médio' }))
    expect(onGridConfigChange).toHaveBeenCalledExactlyOnceWith('grid', { tileSize: 'medium' })
    fireEvent.keyDown(drawer, { key: 'Escape' })
    rerender(<CubsDatabase {...props} settings={{ ...settings, grid: { ...settings.grid, tileSize: 'medium' } }} />)
    expect(document.querySelector('[data-grid-container]')?.className).toContain('minmax(240px,1fr)')
    fireEvent.click(screen.getByText('Outra grade'))
    expect(document.querySelector('[data-grid-container]')?.className).toContain('minmax(180px,1fr)')
    fireEvent.click(screen.getByRole('button', { name: 'Grade' }))
    expect(document.querySelector('[data-grid-container]')?.className).toContain('minmax(240px,1fr)')
    rerender(<CubsDatabase {...props} settings={{ ...settings, grid: { ...settings.grid, tileSize: 'small' } }} />)
    expect(document.querySelector('[data-grid-container]')?.className).toContain('minmax(180px,1fr)')
  })

  it('mostra tiles separados no fundo do sistema e abre a página', () => {
    const onOpenRow = vi.fn()
    render(<CubsDatabase
      settings={{ grid: { view: 'grid', name: 'Grade', urlKey: { key: 'grade', aliases: [] }, filters: emptyViewFilters(), orderedHeaderCols: [] } }}
      headerCols={[{ id: 'page_title', key: 'title', title: 'Nome', type: 'text' }, { id: 'status', title: 'Status', type: 'text' }]}
      rows={rows}
      onOpenRow={onOpenRow}
    />)

    const container = document.querySelector('[data-grid-container]')
    expect(container).not.toBeNull()
    expect(container?.className).not.toContain('bg-contrast')
    expect(screen.getByText('Página A')).not.toBeNull()
    expect(screen.getByText('Ativa')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Página A' }))
    expect(onOpenRow).toHaveBeenCalledWith(rows[0])
  })

  it('monta a opção de tamanho da Grid na drawer e altera o container', async () => {
    render(<CubsDatabase
      settings={{ grid: { view: 'grid', name: 'Grade', urlKey: { key: 'grade', aliases: [] }, filters: emptyViewFilters(), orderedHeaderCols: [] } }}
      headerCols={[{ id: 'page_title', key: 'title', title: 'Nome', type: 'text' }]}
      rows={rows}
    />)
    fireEvent.click(screen.getByRole('button', { name: 'Configurações da view' }))
    const drawer = screen.getByRole('dialog', { name: 'Configurações da view' })
    fireEvent.click(within(drawer).getByRole('combobox', { name: 'Tamanho dos cards' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Pequeno' }))
    expect(document.querySelector('[data-grid-container]')?.className).toContain('minmax(180px,1fr)')
  })

  it('seleciona e persiste as propriedades visíveis da Grid', async () => {
    const onGridConfigChange = vi.fn()
    const settings = { grid: { view: 'grid' as const, name: 'Grade', urlKey: { key: 'grade', aliases: [] }, filters: emptyViewFilters(), orderedHeaderCols: [], gridPropertyIds: ['status'] } }
    const columns = [
      { id: 'page_title', key: 'title' as const, title: 'Nome', type: 'text' as const },
      { id: 'status', title: 'Status', type: 'text' as const },
      { id: 'owner', title: 'Responsável', type: 'text' as const },
    ]
    const gridRows = [{ id: 'child-1', cells: { page_title: { value: 'Página A' }, status: { value: 'Ativa' }, owner: { value: 'Marina' } } }]
    const props = { settings, headerCols: columns, rows: gridRows, onGridConfigChange }
    const { rerender } = render(<CubsDatabase {...props} />)

    expect(screen.getByText('Ativa')).not.toBeNull()
    expect(screen.queryByText('Marina')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Configurações da view' }))
    const drawer = screen.getByRole('dialog', { name: 'Configurações da view' })
    const owner = within(drawer).getByRole('checkbox', { name: 'Mostrar propriedade: Responsável' })
    fireEvent.click(owner)
    fireEvent.blur(owner, { relatedTarget: within(drawer).getByRole('button', { name: 'Fechar configurações da view' }) })

    expect(onGridConfigChange).toHaveBeenCalledExactlyOnceWith('grid', { gridPropertyIds: ['status', 'owner'] })
    rerender(<CubsDatabase {...props} settings={{ grid: { ...settings.grid, gridPropertyIds: ['owner'] } }} />)
    expect(screen.queryByText('Ativa')).toBeNull()
    expect(screen.getByText('Marina')).not.toBeNull()
  })

  it('alterna os nomes das propriedades dos cards na configuração da Grid', () => {
    const onGridConfigChange = vi.fn()
    const grid = { view: 'grid' as const, name: 'Grade', urlKey: { key: 'grade', aliases: [] }, filters: emptyViewFilters(), orderedHeaderCols: [] }
    const headerCols = [
      { id: 'page_title', key: 'title' as const, title: 'Nome', type: 'text' as const },
      { id: 'status', title: 'Status', type: 'text' as const },
    ]
    const props = { headerCols, rows, onGridConfigChange }
    const { rerender } = render(<CubsDatabase {...props} settings={{ grid }} />)
    const propertyName = () => screen.getByText('Status', { selector: 'dt' })
    expect(propertyName().classList.contains('sr-only')).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Configurações da view' }))
    const toggle = screen.getByRole('checkbox', { name: 'Mostrar nomes das propriedades' })
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(toggle)
    expect(onGridConfigChange).toHaveBeenCalledExactlyOnceWith('grid', { gridShowPropertyLabels: false })

    rerender(<CubsDatabase {...props} settings={{ grid: { ...grid, gridShowPropertyLabels: false } }} />)
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(toggle)
    expect(onGridConfigChange).toHaveBeenLastCalledWith('grid', { gridShowPropertyLabels: true })
    fireEvent.click(screen.getByRole('button', { name: 'Fechar configurações da view' }))
    expect(propertyName().classList.contains('sr-only')).toBe(true)
    expect(screen.getByText('Ativa').closest('dd')?.classList.contains('w-full')).toBe(true)
    expect(screen.getByRole('heading', { name: 'Página A' })).toBeTruthy()
  })
})

describe('Graph mock', () => {
  it('reativa e mantém o RAF ao arrastar depois de a simulação parar', () => {
    const frames = new Map<number, FrameRequestCallback>()
    let nextFrameId = 0
    let frameTime = 0
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      nextFrameId += 1
      frames.set(nextFrameId, callback)
      return nextFrameId
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((frameId) => {
      frames.delete(frameId)
    })

    const runNextFrame = () => {
      const entry = frames.entries().next().value
      if (!entry) return false
      const [frameId, callback] = entry
      frames.delete(frameId)
      frameTime += 16
      act(() => callback(frameTime))
      return true
    }
    const runUntilIdle = () => {
      let frameCount = 0
      while (frames.size > 0 && frameCount < 1_000) {
        runNextFrame()
        frameCount += 1
      }
      expect(frames.size).toBe(0)
    }

    const onFocus = vi.fn()
    render(<GraphCanvas
      points={[
        { id: 'root', title: 'Raiz', x: -42.9375, y: 0, vx: 0, vy: 0, radius: 20, depth: 0 },
        { id: 'child', title: 'Filha', x: 128.8125, y: 0, vx: 0, vy: 0, radius: 20, parentId: 'root', depth: 1 },
      ]}
      focusedId="root"
      loadingIds={new Set()}
      onFocus={onFocus}
    />)
    runUntilIdle()

    const canvas = screen.getByRole('application', { name: 'Grafo de páginas' })
    const rootNode = screen.getByRole('button', { name: 'Raiz' })
    const childNode = screen.getByRole('button', { name: 'Filha' })
    const childPosition = childNode.closest<HTMLElement>('[data-graph-node]')!
    const childBeforeDrag = childPosition.style.left

    fireEvent(rootNode, new MouseEvent('pointerdown', { bubbles: true, clientX: 500, clientY: 400 }))
    expect(frames.size).toBe(1)
    expect(rootNode.className).toContain('cursor-grabbing')

    fireEvent(canvas, new MouseEvent('pointermove', { bubbles: true, clientX: 660, clientY: 470 }))
    for (let index = 0; index < 8; index += 1) {
      expect(frames.size).toBe(1)
      runNextFrame()
    }
    expect(childPosition.style.left).not.toBe(childBeforeDrag)

    fireEvent(canvas, new MouseEvent('pointerup', { bubbles: true, clientX: 660, clientY: 470 }))
    expect(onFocus).not.toHaveBeenCalled()
    const childAtRelease = childPosition.style.left
    expect(frames.size).toBe(1)
    runUntilIdle()
    expect(frames.size).toBe(0)
    expect(childPosition.style.left).not.toBe(childAtRelease)
    expect(rootNode.className).toContain('cursor-grab')
  })

  it('foca um nó no pointerup sem movimento mesmo com captura no canvas', () => {
    const onFocus = vi.fn()
    render(<GraphCanvas
      points={[
        { id: 'root', title: 'Raiz', x: 0, y: 0, vx: 0, vy: 0, radius: 20, depth: 0 },
        { id: 'child', title: 'Filha', x: 180, y: 0, vx: 0, vy: 0, radius: 20, parentId: 'root', depth: 1 },
      ]}
      focusedId="root"
      loadingIds={new Set()}
      onFocus={onFocus}
    />)

    const canvas = screen.getByRole('application', { name: 'Grafo de páginas' })
    const childNode = screen.getByRole('button', { name: 'Filha' })
    fireEvent(childNode, new MouseEvent('pointerdown', { bubbles: true, clientX: 500, clientY: 400 }))
    fireEvent(canvas, new MouseEvent('pointerup', { bubbles: true, clientX: 500, clientY: 400 }))

    expect(onFocus).toHaveBeenCalledTimes(1)
    expect(onFocus).toHaveBeenCalledWith(expect.objectContaining({ id: 'child' }))
  })

  it('usa o ícone de órbita no nó principal', () => {
    render(<GraphView rootId="root" rootTitle="Raiz" rows={rows} loadSubItems={false} />)

    const rootNode = screen.getByRole('button', { name: 'Raiz' })
    expect(rootNode.querySelector('[data-icon="lucide:circle-dot-dashed"]')).not.toBeNull()
  })

  it('ativa o carregamento pela configuração da view', async () => {
    const onLoadChildren = vi.fn().mockResolvedValue([])
    render(<CubsDatabase
      pageId="root"
      settings={{ graph: { view: 'graph', name: 'Grafo', urlKey: { key: 'grafo', aliases: [] }, filters: emptyViewFilters(), orderedHeaderCols: [] } }}
      headerCols={[{ id: 'page_title', key: 'title', title: 'Nome', type: 'text' }]}
      rows={rows}
      onLoadGraphChildren={onLoadChildren}
    />)
    expect(onLoadChildren).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Configurações da view' }))
    const drawer = screen.getByRole('dialog', { name: 'Configurações da view' })
    fireEvent.click(within(drawer).getByRole('switch', { name: 'Carregar subitens' }))
    await waitFor(() => expect(onLoadChildren).toHaveBeenCalledTimes(2))
  })

  it('só busca subitens ao focar uma página', async () => {
    const onLoadChildren = vi.fn().mockResolvedValue([{ id: 'grandchild', cells: { page_title: { value: 'Neta' } } }])
    render(<GraphView rootId="root" rootTitle="Raiz" rows={rows} loadSubItems={false} onLoadChildren={onLoadChildren} />)
    expect(onLoadChildren).not.toHaveBeenCalled()
    expect(screen.queryByText('Neta')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Página A' }))
    expect(onLoadChildren).toHaveBeenCalledWith('child-1')
    await waitFor(() => expect(screen.getByText('Neta')).not.toBeNull())
    expect(screen.getByRole('button', { name: 'Página A' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('busca subitens diretos ao ativar a configuração', async () => {
    const onLoadChildren = vi.fn().mockResolvedValue([])
    const { rerender } = render(<GraphView rootId="root" rootTitle="Raiz" rows={rows} loadSubItems={false} onLoadChildren={onLoadChildren} />)
    expect(onLoadChildren).not.toHaveBeenCalled()
    rerender(<GraphView rootId="root" rootTitle="Raiz" rows={rows} loadSubItems onLoadChildren={onLoadChildren} />)
    await waitFor(() => expect(onLoadChildren).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('application', { name: 'Grafo de páginas' }).className).toContain('bg-background')
  })
})
