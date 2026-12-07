import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  post: vi.fn(),
  postAsClient: vi.fn(),
  get: vi.fn(),
  refreshSession: vi.fn(),
}))
const session = vi.hoisted(() => ({ set: vi.fn(), clear: vi.fn() }))

vi.mock('@/services/ApiService', () => ({ apiService: api }))
vi.mock('@/services/sessionStore', () => ({ sessionStore: session }))

import { AuthService } from './AuthService'

const pending = {
  verificationRequired: true as const,
  email: 'alex@acme.example',
  notificationPending: false,
}

beforeEach(() => vi.clearAllMocks())

describe('AuthService workspace registration', () => {
  const service = new AuthService()

  it('normaliza o cadastro comum sem criar sessão antes da validação', async () => {
    api.post.mockResolvedValue(pending)

    await expect(service.signUp({
      name: '  Alex Xavier  ',
      email: '  ALEX@acme.example ',
      password: 'não-deve-ser-enviada',
      returnTo: '/pt-br/organizations/new',
    })).resolves.toEqual(pending)

    expect(api.post).toHaveBeenCalledWith('/auth/register', {
      name: 'Alex Xavier',
      email: 'alex@acme.example',
      returnTo: '/pt-br/organizations/new',
    })
    expect(session.set).not.toHaveBeenCalled()
  })

})
