import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ mobile: false, pathname: '/pt-br/organizations/org/members' }))

vi.mock('@tanstack/react-router', () => ({
  useLocation: (options?: { select?: (location: { pathname: string }) => unknown }) => {
    const location = { pathname: mocks.pathname }
    return options?.select ? options.select(location) : location
  },
}))
vi.mock('@/shared/cubs-components/lib/useMediaQuery', () => ({ useMediaQuery: () => mocks.mobile }))
vi.mock('@/lib/i18n', () => ({ i18n: (key: string) => key }))
vi.mock('@iconify/react', () => ({ Icon: () => null }))

import { SettingsShell } from './SettingsShell'

const view = () => <SettingsShell title="Membros" sidebar={<nav aria-label="Seções"><a href="#m">Membros</a></nav>}><h1>Conteúdo</h1></SettingsShell>

beforeEach(() => {
  window.localStorage.clear()
  mocks.mobile = false
  mocks.pathname = '/pt-br/organizations/org/members'
})

describe('SettingsShell', () => {
  it('recolhe e expande a barra lateral no desktop, lembrando a escolha', () => {
    const { unmount } = render(view())
    expect(screen.getByRole('navigation', { name: 'Seções' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'common.recolher-menu' }))
    expect(screen.queryByRole('navigation', { name: 'Seções' })).toBeNull()
    expect(screen.getByRole('button', { name: 'common.expandir-menu' }).getAttribute('aria-expanded')).toBe('false')
    unmount()

    render(view())
    expect(screen.queryByRole('navigation', { name: 'Seções' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'common.expandir-menu' }))
    expect(screen.getByRole('navigation', { name: 'Seções' })).toBeTruthy()
  })

  it('no celular abre o menu numa gaveta e a fecha ao trocar de seção', () => {
    mocks.mobile = true
    const { rerender } = render(view())
    expect(screen.queryByRole('navigation', { name: 'Seções' })).toBeNull()
    expect(screen.getByText('Membros')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Conteúdo' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'common.expandir-menu' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByRole('navigation', { name: 'Seções' })).toBeTruthy()

    mocks.pathname = '/pt-br/organizations/org/permissions'
    rerender(view())
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
