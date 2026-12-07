import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { AuthProvider } from '@/contexts/AuthContext'
import { clientLocalStorage } from '@/lib/clientStorage'
import { setTheme } from '@/lib/theme'
import { authService } from '@/services/AuthService'
import { GlobalSettingsContent, type GlobalSettingsFragment } from './GlobalSettingsModal'
import { SignOutConfirmationContent } from './SignOutConfirmationModal'
import { ThemeToggle } from './ThemeToggle'

vi.mock('@/services/AuthService', () => ({
  authService: { restore: vi.fn(), updateProfileName: vi.fn() },
}))

const user = { id: 'user', name: 'Maria Silva', email: 'maria@example.com' }

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  setTheme('light')
  clientLocalStorage.remove('theme')
})

function renderSettings(initialFragment: GlobalSettingsFragment, onSignOut = vi.fn()) {
  vi.mocked(authService.restore).mockResolvedValue(user)
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AuthProvider>
      <ThemeToggle />
      <GlobalSettingsContent initialFragment={initialFragment} onSignOut={onSignOut} />
    </AuthProvider></QueryClientProvider>,
  )
}

describe('GlobalSettingsContent', () => {
  it('abre no fragmento recebido e permite trocar de aba pelo teclado', async () => {
    renderSettings('#settings')

    const settingsPanel = screen.getByRole('tabpanel')
    expect(within(settingsPanel).getByRole('heading', { name: 'Configurações' })).toBeTruthy()

    const profileTab = screen.getByRole('tab', { name: 'Perfil do usuário' })
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Configurações' }), { key: 'Home' })
    expect(document.activeElement).toBe(profileTab)

    const profilePanel = screen.getByRole('tabpanel')
    expect(within(profilePanel).getByRole('heading', { name: 'Perfil do usuário' })).toBeTruthy()
    await within(profilePanel).findByLabelText('Nome de exibição')
  })

  it('mantém o e-mail bloqueado e atualiza as iniciais após salvar o nome', async () => {
    vi.mocked(authService.updateProfileName).mockResolvedValue({ ...user, name: 'Ana Silva' })
    renderSettings('#profile')

    const name = await screen.findByLabelText<HTMLInputElement>('Nome de exibição')
    const email = screen.getByLabelText<HTMLInputElement>('E-mail da conta')
    expect(name.value).toBe(user.name)
    expect(email.value).toBe(user.email)
    expect(email.disabled).toBe(true)
    expect(screen.getByRole('img', { name: user.name }).textContent).toBe('MS')

    fireEvent.change(name, { target: { value: '  Ana   Silva  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))

    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Perfil atualizado.')
    expect(authService.updateProfileName).toHaveBeenCalledWith(user.id, 'Ana Silva')
    expect(name.value).toBe('Ana Silva')
    expect(screen.getByRole('img', { name: 'Ana Silva' }).textContent).toBe('AS')
  })

  it('preserva a edição se o salvamento falhar e encaminha a ação de sair', async () => {
    const onSignOut = vi.fn()
    vi.mocked(authService.updateProfileName).mockRejectedValue(new Error('API indisponível'))
    renderSettings('#profile', onSignOut)

    const name = await screen.findByLabelText<HTMLInputElement>('Nome de exibição')
    fireEvent.change(name, { target: { value: 'Ana Silva' } })
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Salvar perfil' })
    fireEvent.click(save)

    await screen.findByRole('alert')
    expect(name.value).toBe('Ana Silva')
    expect(save.disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }))
    expect(onSignOut).toHaveBeenCalledOnce()
  })

  it('sincroniza o modo escuro com os outros controles e salva a preferência', async () => {
    setTheme('light')
    renderSettings('#settings')
    await screen.findByLabelText('Nome de exibição')

    const theme = screen.getByRole('switch', { name: 'Modo escuro' })
    fireEvent.click(theme)

    expect(theme.getAttribute('aria-checked')).toBe('true')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(clientLocalStorage.get('theme')).toBe('dark')
    expect(screen.getByRole('button', { name: 'Mudar para o tema claro' })).toBeTruthy()
  })
})

describe('SignOutConfirmationModal', () => {
  it('mantém Não à direita como ação padrão e cancela sem executar o logout', () => {
    const onClose = vi.fn()
    const onConfirm = vi.fn()
    render(
      <SignOutConfirmationContent onClose={onClose} onConfirm={onConfirm} />,
    )

    const yes = screen.getByRole('button', { name: 'Sim' })
    const no = screen.getByRole('button', { name: 'Não' })

    expect(yes.nextElementSibling).toBe(no)
    expect(document.activeElement).toBe(no)
    expect(no.className).toContain('bg-p-red-500')

    fireEvent.click(no)
    expect(onClose).toHaveBeenCalledOnce()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('executa o logout somente após a confirmação positiva', () => {
    const onConfirm = vi.fn()
    render(<SignOutConfirmationContent onClose={() => {}} onConfirm={onConfirm} />)

    fireEvent.click(screen.getByRole('button', { name: 'Sim' }))

    expect(onConfirm).toHaveBeenCalledOnce()
  })
})
