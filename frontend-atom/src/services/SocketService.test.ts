import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sockets = vi.hoisted(() => [] as Array<{ connected: boolean; disconnected: boolean; on: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }>)

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => {
    const socket = {
      connected: false,
      disconnected: false,
      on: vi.fn(),
      connect: vi.fn(() => { socket.disconnected = false }),
      disconnect: vi.fn(() => { socket.disconnected = true }),
    }
    sockets.push(socket)
    return socket
  }),
}))
vi.mock('@/lib/connection', () => ({ connection: { socketUrl: undefined } }))
vi.mock('@/services/ApiService', () => ({ apiService: { refreshSession: vi.fn() } }))
vi.mock('@/services/sessionStore', () => ({ sessionStore: { get: () => 'token' } }))

import { SocketService } from './SocketService'

describe('SocketService — ciclo de vida por consumidores', () => {
  beforeEach(() => { vi.useFakeTimers(); sockets.length = 0 })
  afterEach(() => { vi.useRealTimers() })

  it('mantém a conexão quando um consumidor sai e outro entra logo em seguida (troca de tela / StrictMode)', () => {
    const service = new SocketService()
    const first = service.acquire()
    service.release()
    vi.advanceTimersByTime(500)
    const second = service.acquire()

    expect(second).toBe(first)
    expect(sockets).toHaveLength(1)
    vi.advanceTimersByTime(10_000)
    expect(first.disconnect).not.toHaveBeenCalled()
  })

  it('desconecta depois da carência quando o último consumidor sai de vez', () => {
    const service = new SocketService()
    const socket = service.acquire()
    service.acquire()
    service.release()
    service.release()

    vi.advanceTimersByTime(1_999)
    expect(socket.disconnect).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(socket.disconnect).toHaveBeenCalledTimes(1)
  })

  it('logout derruba na hora e cancela uma desconexão adiada', () => {
    const service = new SocketService()
    const socket = service.acquire()
    service.release()
    service.disconnect()
    expect(socket.disconnect).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(5_000)
    expect(socket.disconnect).toHaveBeenCalledTimes(1)
  })

  it('reconecta o mesmo socket se ele já tinha caído', () => {
    const service = new SocketService()
    const socket = service.acquire()
    service.release()
    vi.advanceTimersByTime(2_000)
    expect(socket.disconnected).toBe(true)

    expect(service.acquire()).toBe(socket)
    expect(socket.connect).toHaveBeenCalledTimes(1)
  })
})
