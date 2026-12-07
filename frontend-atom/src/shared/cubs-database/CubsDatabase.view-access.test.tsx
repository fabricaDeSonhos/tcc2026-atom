import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CubsDatabase } from './CubsDatabase'
import type { DataViewSettings, DataViewType } from './types'
import { emptyViewFilters } from './viewFilters'
import { isViewVisibleTo, mainViewOrder, mergeVisibleViewOrder, visibleViewSettings } from './viewVisibility'

const ACTOR = 'user-actor'
const OTHER = 'user-other'

const view = (name: string, order: number, extra: Partial<DataViewType> = {}): DataViewType => ({
  view: 'table', name, order, urlKey: { key: name.toLowerCase(), aliases: [] },
  orderedHeaderCols: [], filters: emptyViewFilters(), ...extra,
})

const settings: DataViewSettings = {
  first: view('Primeira', 0),
  secret: view('Secreta', 1, { viewers: { userIds: [OTHER] } }),
  third: view('Terceira', 2),
}

const people = [
  { id: ACTOR, name: 'Ana', email: 'ana@example.test' },
  { id: OTHER, name: 'Bruno', email: 'bruno@example.test' },
]

afterEach(() => cleanup())

function openTabMenu(name: string) {
  fireEvent.contextMenu(screen.getByRole('button', { name }))
  return screen.getByRole('menu')
}

describe('viewVisibility', () => {
  it('lista para todos sem allowlist e só para os permitidos com allowlist', () => {
    expect(isViewVisibleTo(settings.first!, undefined)).toBe(true)
    expect(isViewVisibleTo(settings.secret!, OTHER)).toBe(true)
    expect(isViewVisibleTo(settings.secret!, ACTOR)).toBe(false)
    expect(isViewVisibleTo(settings.secret!, undefined)).toBe(false)
    expect(Object.keys(visibleViewSettings(settings, ACTOR))).toEqual(['first', 'third'])
    expect(visibleViewSettings(settings, OTHER)).toBe(settings)
  })

  it('reordena as visíveis sem mover as ocultas e promove a principal ao topo', () => {
    expect(mergeVisibleViewOrder(settings, ['third', 'first'])).toEqual(['third', 'secret', 'first'])
    expect(mainViewOrder(settings, 'third')).toEqual(['third', 'first', 'secret'])
  })
})

describe('CubsDatabase — Quem pode ver? e visualização principal', () => {
  it('oculta das tabs a view em que a pessoa não está na allowlist', () => {
    render(<CubsDatabase settings={settings} headerCols={[]} rows={[]} currentUserId={ACTOR} />)
    expect(screen.getByRole('button', { name: 'Primeira' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Secreta' })).toBeNull()
  })

  it('ignora um activeViewId oculto e cai na primeira view listada', () => {
    render(<CubsDatabase settings={settings} activeViewId="secret" headerCols={[]} rows={[]} currentUserId={ACTOR} />)
    expect(screen.getByRole('button', { name: 'Primeira' }).getAttribute('data-state')).toBe('active')
  })

  it('agrupa principal + quem pode ver com divider antes das ações do host', () => {
    const onViewOrderChange = vi.fn()
    render(<CubsDatabase settings={settings} headerCols={[]} rows={[]} currentUserId={ACTOR}
      canManageColumnLocks viewViewers={people} onViewViewersChange={vi.fn()} onViewOrderChange={onViewOrderChange}
      viewMenuItems={() => [{ id: 'rename', label: 'Renomear view', onSelect: vi.fn() }]} />)

    const menu = openTabMenu('Terceira')
    const items = within(menu).getAllByRole('menuitem').map((item) => item.textContent)
    expect(items).toEqual(['Visualização principal', 'Quem pode ver?', 'Renomear view'])
    expect(within(menu).getAllByRole('separator')).toHaveLength(1)

    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Visualização principal' }))
    expect(onViewOrderChange).toHaveBeenCalledExactlyOnceWith(['third', 'first', 'secret'])
  })

  it('não oferece "Quem pode ver?" para quem não gerencia o acesso', () => {
    render(<CubsDatabase settings={settings} headerCols={[]} rows={[]} currentUserId={ACTOR}
      onViewViewersChange={vi.fn()} onViewOrderChange={vi.fn()} />)
    const menu = openTabMenu('Primeira')
    expect(within(menu).queryByRole('menuitem', { name: 'Quem pode ver?' })).toBeNull()
    expect(within(menu).getByRole('menuitem', { name: 'Visualização principal' })).toBeTruthy()
  })

  it('"Quem pode ver?" abre a drawer na aba de views com a view focada', async () => {
    const onViewViewersChange = vi.fn()
    render(<CubsDatabase settings={settings} headerCols={[]} rows={[]} currentUserId={ACTOR}
      canManageColumnLocks viewViewers={people} onViewViewersChange={onViewViewersChange}
      onColumnLockChange={vi.fn()} />)

    fireEvent.click(within(openTabMenu('Terceira')).getByRole('menuitem', { name: 'Quem pode ver?' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('tab', { name: 'Quem pode ver?' }).getAttribute('aria-selected')).toBe('true')
    // Quem gerencia vê também a view oculta para poder liberá-la.
    expect(within(dialog).getByRole('switch', { name: 'Secreta' }).getAttribute('aria-checked')).toBe('true')
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)))
    expect(document.activeElement).toBe(within(dialog).getByRole('switch', { name: 'Terceira' }))

    fireEvent.click(within(dialog).getByRole('switch', { name: 'Terceira' }))
    expect(onViewViewersChange).toHaveBeenCalledExactlyOnceWith('third', [ACTOR])

    fireEvent.click(within(dialog).getByRole('tab', { name: 'Bloquear edição' }))
    expect(within(dialog).queryByRole('switch', { name: 'Terceira' })).toBeNull()
  })

  it('"Bloquear edição" no menu da coluna abre a drawer focada na coluna', async () => {
    const onColumnLockChange = vi.fn()
    render(<CubsDatabase settings={{ first: view('Primeira', 0) }} rows={[]} currentUserId={ACTOR}
      headerCols={[{ id: 'status', title: 'Status', type: 'text' }]}
      canManageColumnLocks columnLockEditors={people} onColumnLockChange={onColumnLockChange}
      onViewViewersChange={vi.fn()} />)

    fireEvent.contextMenu(screen.getByRole('columnheader'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Bloquear edição' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('tab', { name: 'Bloquear edição' }).getAttribute('aria-selected')).toBe('true')
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)))
    const status = within(dialog).getByRole('switch', { name: 'Status' })
    expect(document.activeElement).toBe(status)
    fireEvent.click(status)
    expect(onColumnLockChange).toHaveBeenCalledExactlyOnceWith('status', [ACTOR])
  })
})
