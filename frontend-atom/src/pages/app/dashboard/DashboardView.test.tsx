import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import type { HeaderCol } from 'cubs-database'
import { emptyDashboard, type DashboardConfig } from '@/shared/cubs-database/dashboardContract'
import DashboardView from './DashboardView'

vi.mock('@/hooks/useSocket', () => ({ useSocket: () => ({ socket: null }) }))
vi.mock('@iconify/react', () => ({ Icon: () => null }))

const filters = { version: 2 as const, clauses: [], groupBy: [], passthrough: [], updatedAt: null }
const columns: HeaderCol[] = [
  { id: 'page_title', key: 'title', type: 'text', title: 'Título' },
  { id: '01M7N191TWHKZPC0MF9KTRYC51', type: 'formula', title: 'Disponível', formula: { version: 1, source: '42', resultType: { kind: 'number' } } },
  { id: '01M7N191TWHKZPC0MF9KTRYC52', type: 'extract_as', title: 'Entradas' },
]

describe('Dashboard widget picker', () => {
  it('opens the widget editor and persists a formula metric with a lookup comparison', async () => {
    const onSave = vi.fn<(_: DashboardConfig) => Promise<boolean>>().mockResolvedValue(true)
    const createProperty = vi.fn()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><DashboardView pageId="stock" viewId="dashboard" userId="actor"
      config={emptyDashboard()} filters={filters} columns={columns} onOpen={vi.fn()} onSave={onSave} onCreateProperty={createProperty} /></QueryClientProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Editar Dashboard' }))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar widget' }))
    const editor = within(screen.getByRole('dialog', { name: 'Configurar widget' }))
    fireEvent.change(editor.getByLabelText('Título do widget'), { target: { value: 'Estoque disponível' } })
    fireEvent.change(editor.getByLabelText('Cálculo'), { target: { value: 'median' } })
    fireEvent.change(editor.getByLabelText('Propriedade da métrica'), { target: { value: columns[1]!.id } })
    fireEvent.change(editor.getByLabelText('Comparar com'), { target: { value: 'column' } })
    fireEvent.change(editor.getByLabelText('Propriedade de referência'), { target: { value: columns[2]!.id } })
    fireEvent.change(editor.getByLabelText('Nova propriedade'), { target: { value: 'formula' } })
    fireEvent.click(editor.getByRole('button', { name: 'Criar propriedade' }))
    expect(createProperty).toHaveBeenCalledWith('formula')
    fireEvent.click(editor.getByRole('button', { name: 'Concluir' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar Dashboard' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce())
    const [config] = onSave.mock.calls[0]!
    expect(config.widgets).toEqual([expect.objectContaining({ kind: 'metric', operation: 'median', columnId: columns[1]!.id,
      comparison: { kind: 'column', columnId: columns[2]!.id } })])
    expect(config.layouts.desktop[0]?.i).toBe(config.widgets[0]?.id)
    expect(config.layouts.tablet[0]?.i).toBe(config.widgets[0]?.id)
  })
})
