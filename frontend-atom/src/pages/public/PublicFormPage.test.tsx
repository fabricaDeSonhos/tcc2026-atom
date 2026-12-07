import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PublicFormPage } from './PublicFormPage'
const service = vi.hoisted(() => ({ definition: vi.fn(), relationOptions: vi.fn(), submit: vi.fn(async () => ({ callback: null })) }))
vi.mock('@iconify/react', () => ({ Icon: ({ icon }: { icon: string }) => <span data-icon={icon} /> }))
vi.mock('@/services/FormService', () => ({ formService: service }))
vi.mock('@/hooks/useFragmentCapability', () => ({ useFragmentCapability: () => ({ value: 'local-test', revision: 0 }) }))
afterEach(() => { cleanup(); vi.clearAllMocks() })
describe('public form column locks', () => {
  it('mostra um único ramo para a combinação exata de opções e ignora respostas ocultas ao enviar', async () => {
    service.definition.mockResolvedValue({
      version: 1, publicationId: 'pub', title: 'Base', name: 'Form', submitButton: { label: 'Enviar', icon: null },
      fields: [
        { key: 'areas', label: 'Áreas', type: 'multi-select', presentation: { control: 'checkboxes' },
          options: [{ key: 'compras', label: 'Compras' }, { key: 'suporte', label: 'Suporte' }] },
        { key: 'pedido', label: 'Pedido', type: 'text', required: true },
        { key: 'detalhes', label: 'Detalhes', type: 'text' },
      ],
      visibilityRules: [
        { id: '1', sourceFieldId: 'areas', type: 'multi-select', values: ['compras'], targetFieldIds: ['pedido'] },
        { id: '2', sourceFieldId: 'areas', type: 'multi-select', values: ['suporte', 'compras'], targetFieldIds: ['detalhes'] },
      ],
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><PublicFormPage publicationId="pub" /></QueryClientProvider>)
    const compras = await screen.findByRole('checkbox', { name: 'Compras' })
    expect(screen.queryByLabelText('Pedido (obrigatório)')).toBeNull()
    fireEvent.click(compras)
    fireEvent.change(screen.getByLabelText('Pedido (obrigatório)'), { target: { value: '123' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Suporte' }))
    expect(screen.queryByLabelText('Pedido (obrigatório)')).toBeNull()
    expect(screen.getByLabelText('Detalhes')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(service.submit).toHaveBeenCalledWith('pub', 'local-test', expect.any(String), [
      { key: 'areas', value: ['compras', 'suporte'] },
    ]))
  })

  it('exibe moeda e porcentagem no formulário e envia os valores numéricos', async () => {
    service.definition.mockResolvedValue({ version: 1, publicationId: 'pub', title: 'Base', name: 'Form', submitButton: { label: 'Enviar', icon: null }, fields: [
      { key: 'price', label: 'Preço', type: 'numeric', format: 'currency' },
      { key: 'discount', label: 'Desconto', type: 'numeric', format: 'percentage' },
    ] })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><PublicFormPage publicationId="pub" /></QueryClientProvider>)
    const price = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Preço' })
    const discount = screen.getByRole<HTMLInputElement>('textbox', { name: 'Desconto' })
    fireEvent.change(price, { target: { value: '2500' } })
    fireEvent.change(discount, { target: { value: '42' } })
    expect(price.value.replace(/\s/g, ' ')).toBe('R$ 25,00')
    expect(discount.value).toBe('42%')
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(service.submit).toHaveBeenCalledWith('pub', 'local-test', expect.any(String), [
      { key: 'price', value: 2500 }, { key: 'discount', value: 42 },
    ]))
  })

  it('busca opções pela capability e envia a relação selecionada', async () => {
    service.submit.mockClear()
    service.definition.mockResolvedValue({ version: 1, publicationId: 'pub', title: 'Base', name: 'Form', submitButton: { label: 'Enviar', icon: null }, fields: [
      { key: 'pedido', label: 'Pedido', type: 'relation', relation: { version: 1, targetDatabaseId: 'destino', cardinality: 'one' } },
    ] })
    service.relationOptions.mockResolvedValue({ items: [{ id: 'a', title: 'Pedido A' }], nextCursor: null })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><PublicFormPage publicationId="pub" /></QueryClientProvider>)
    fireEvent.click(await screen.findByRole('button', { name: 'Pedido' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Pedido A' }))
    expect(service.relationOptions).toHaveBeenCalledWith('pub', 'local-test', 'pedido', { search: undefined, limit: 50 })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(service.submit).toHaveBeenCalledWith('pub', 'local-test', expect.any(String), [{ key: 'pedido', value: ['a'] }]))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Resposta enviada com sucesso.'))
  })
  it('does not serialize disabled checkbox defaults or locked title fields', async () => {
    service.definition.mockResolvedValue({ version: 1, publicationId: 'pub', title: 'Base', name: 'Form', submitButton: { label: 'Enviar', icon: null }, fields: [
      { key: 'title', label: 'Nome', type: 'text', readOnly: true, required: true },
      { key: 'active', label: 'Ativo', type: 'checkbox', readOnly: true },
      { key: 'email', label: 'E-mail', type: 'text' },
    ] })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><PublicFormPage publicationId="pub" /></QueryClientProvider>)
    await screen.findByLabelText('E-mail')
    expect((screen.getByLabelText('Nome (obrigatório)') as HTMLInputElement).disabled).toBe(true)
    expect(within(screen.getByRole('group', { name: 'Ativo' })).getByRole('radio', { name: 'Não' }).hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(service.submit).toHaveBeenCalledWith('pub', 'local-test', expect.any(String), [{ key: 'email', value: 'ana@example.com' }]))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Resposta enviada com sucesso.'))
  })
})
