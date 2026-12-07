import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import type { FormVisibilityRule } from '../formVisibility'
import type { FormViewConfig, HeaderCol } from '../types'
import { FormView } from './FormView'

vi.mock('@iconify/react', () => ({
  Icon: ({ icon }: { icon: string }) => <span data-icon={icon} />,
  addCollection: vi.fn(),
  getIcon: vi.fn(() => null),
}))

const FLOW_ID = '01KXVZ00000000000000000001'
const NAME_ID = '01KXVZ00000000000000000002'
const AGE_ID = '01KXVZ00000000000000000003'
const ACTIVE_ID = '01KXVZ00000000000000000004'
const STATUS_ID = '01KXVZ00000000000000000005'
const DATE_ID = '01KXVZ00000000000000000007'
const RELATION_ID = '01KXVZ00000000000000000008'
const ROLLUP_ID = '01KXVZ00000000000000000009'

const columns: HeaderCol[] = [
  { id: 'page_title', key: 'title', title: 'Nome', type: 'text', publicKey: { key: 'nome', aliases: [] } },
  { id: NAME_ID, title: 'E-mail', type: 'text', publicKey: { key: 'email', aliases: [] } },
  { id: AGE_ID, title: 'Idade', type: 'numeric', publicKey: { key: 'idade', aliases: [] } },
  { id: ACTIVE_ID, title: 'Ativo', type: 'checkbox', publicKey: { key: 'ativo', aliases: [] } },
  {
    id: STATUS_ID,
    title: 'Status',
    type: 'select',
    publicKey: { key: 'status', aliases: [] },
    options: [{
      id: '01KXVZ00000000000000000006',
      label: 'Novo',
      publicKey: { key: 'novo', aliases: [] },
    }],
  },
  { id: DATE_ID, title: 'Data', type: 'date', publicKey: { key: 'data', aliases: [] } },
  { id: RELATION_ID, title: 'Relação', type: 'relation', publicKey: { key: 'relacao', aliases: [] }, relation: { version: 1, targetDatabaseId: '01KXVZ00000000000000000010' } },
  { id: ROLLUP_ID, title: 'Resumo', type: 'extract_as', publicKey: { key: 'resumo', aliases: [] }, rollup: { version: 1, relationColumnId: RELATION_ID, operation: 'count' }, rollupResult: { type: 'numeric' } },
  { id: FLOW_ID, title: 'Disparar', type: 'flow' },
]

const config: FormViewConfig = {
  version: 1,
  flowColumnId: FLOW_ID,
  submitButton: { label: 'Enviar inscrição', icon: 'lucide:send' },
}

describe('FormView', () => {
  it('opens with editable model values and only submits after the user sends the form', async () => {
    const onSubmit = vi.fn(async () => undefined)
    render(<FormView columns={columns} config={{ ...config, hiddenFieldIds: [NAME_ID] }}
      initialMode="preview" onSubmit={onSubmit}
      defaultValues={{ page_title: 'Modelo', [NAME_ID]: 'oculto', [AGE_ID]: 0, [ACTIVE_ID]: 'yes', [STATUS_ID]: 'novo' }} />)

    expect(screen.queryByLabelText('E-mail')).toBeNull()
    expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe('Modelo')
    expect((screen.getByLabelText('Idade') as HTMLInputElement).value).toBe('0')
    expect((screen.getByRole('radio', { name: 'Sim' }) as HTMLInputElement).checked).toBe(true)
    expect(onSubmit).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Nova página' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar inscrição' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce())
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ fields: [
      { key: 'nome', value: 'Nova página' }, { key: 'idade', value: 0 },
      { key: 'ativo', value: true }, { key: 'status', value: 'novo' },
    ] }))
  })

  it('cria, edita e exclui condições e exibe a ligação apenas durante a edição', () => {
    const onChange = vi.fn()
    function EditableForm() {
      const [current, setConfig] = useState(config)
      return <FormView columns={columns} config={current} onConfigChange={(next) => { onChange(next); setConfig(next) }} />
    }
    render(<EditableForm />)
    const trigger = within(screen.getByRole('button', { name: 'Condições de visibilidade de Nome' }))
    const otherTrigger = within(screen.getByRole('button', { name: 'Condições de visibilidade de E-mail' }))
    expect(trigger.getByText('0', { exact: true })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Condições de visibilidade de Nome' }))
    const panel = screen.getByRole('dialog', { name: 'Condições de visibilidade: Nome' })
    const editor = within(panel)
    fireEvent.click(editor.getByRole('button', { name: 'Nova condição' }))
    expect(trigger.getByText('0', { exact: true })).toBeTruthy()
    fireEvent.change(editor.getByLabelText('Valor da condição'), { target: { value: 'Alex' } })
    fireEvent.click(editor.getByRole('button', { name: 'E-mail' }))
    expect(panel.querySelector('svg path')).not.toBeNull()
    fireEvent.click(editor.getByRole('button', { name: 'Salvar condição' }))
    const [rule] = onChange.mock.lastCall?.[0].visibilityRules as FormVisibilityRule[]
    expect(trigger.getByText('1', { exact: true })).toBeTruthy()
    expect(otherTrigger.getByText('0', { exact: true })).toBeTruthy()
    expect(rule).toEqual({
      id: expect.stringMatching(/^[0-9A-Z]{26}$/),
      sourceFieldId: 'page_title', type: 'text', values: ['Alex'], targetFieldIds: [NAME_ID],
    })
    expect(editor.getByText('Condição 1')).toBeTruthy()
    expect(editor.queryByLabelText('Valor da condição')).toBeNull()
    expect(panel.querySelector('svg path')).toBeNull()

    fireEvent.click(editor.getByRole('button', { name: 'Editar condição 1' }))
    fireEvent.click(editor.getByRole('button', { name: 'Idade' }))
    fireEvent.click(editor.getByRole('button', { name: 'Salvar condição' }))
    expect(onChange.mock.lastCall?.[0].visibilityRules).toEqual([{ ...rule, targetFieldIds: [NAME_ID, AGE_ID] }])
    fireEvent.click(editor.getByRole('button', { name: 'Editar condição 1' }))
    fireEvent.click(editor.getByRole('button', { name: 'Excluir' }))
    expect(onChange.mock.lastCall?.[0].visibilityRules).toEqual([])
    expect(trigger.getByText('0', { exact: true })).toBeTruthy()
  })

  it('aplica o ULID mais recente, encadeia campos e descarta respostas do ramo oculto na prévia', async () => {
    const onSubmit = vi.fn(async () => undefined)
    const visibilityRules: FormVisibilityRule[] = [
      { id: STATUS_ID, sourceFieldId: 'page_title', type: 'text', values: ['alex'], targetFieldIds: [NAME_ID] },
      { id: ACTIVE_ID, sourceFieldId: 'page_title', type: 'text', values: ['hélder'], targetFieldIds: [DATE_ID] },
      { id: AGE_ID, sourceFieldId: NAME_ID, type: 'text', values: ['mostrar'], targetFieldIds: [AGE_ID] },
    ]
    render(<FormView columns={columns} config={{ ...config, requiredFieldIds: [NAME_ID], visibilityRules }}
      onSubmit={onSubmit} initialMode="preview" />)
    const name = screen.getByLabelText('Nome')
    expect(screen.queryByLabelText('E-mail (obrigatório)')).toBeNull()
    fireEvent.change(name, { target: { value: 'ALEX' } })
    expect(screen.queryByRole('button', { name: 'Data' })).toBeNull()
    fireEvent.change(screen.getByLabelText('E-mail (obrigatório)'), { target: { value: 'mostrar' } })
    fireEvent.change(screen.getByLabelText('Idade'), { target: { value: '31' } })
    fireEvent.change(name, { target: { value: 'Ana' } })
    expect(screen.queryByLabelText('Idade')).toBeNull()
    expect(screen.queryByLabelText('E-mail (obrigatório)')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar inscrição' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ fields: [
      { key: 'nome', value: 'Ana' }, { key: 'ativo', value: false },
    ] })))
  })

  it('impede o envio quando o Flow é bloqueado com o formulário aberto', () => {
    const onSubmit = vi.fn(async () => undefined)
    const view = render(<FormView columns={columns} config={config} onSubmit={onSubmit} initialMode="preview" />)
    expect((screen.getByRole('button', { name: 'Enviar inscrição' }) as HTMLButtonElement).disabled).toBe(false)
    view.rerender(<FormView columns={columns} config={config} onSubmit={onSubmit} initialMode="preview" lockedColumnKeys={new Set([FLOW_ID])} />)
    expect((screen.getByRole('button', { name: 'Enviar inscrição' }) as HTMLButtonElement).disabled).toBe(true)
    expect(onSubmit).not.toHaveBeenCalled()
  })
  it('disables locked title and checkbox fields and omits them from submissions', async () => {
    const onSubmit = vi.fn(async () => undefined)
    render(<FormView columns={columns} config={config} onSubmit={onSubmit} lockedColumnKeys={new Set(['title', ACTIVE_ID])} initialMode="preview" />)
    expect((screen.getByLabelText('Nome') as HTMLInputElement).disabled).toBe(true)
    expect(within(screen.getByRole('group', { name: 'Ativo' })).getByRole('radio', { name: 'Não' }).hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar inscrição' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce())
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ fields: [{ key: 'email', value: 'ana@example.com' }] }))
  })
  it('constrói um campo por coluna não-Flow e alterna para o preview', () => {
    render(<FormView columns={columns} config={config} />)

    expect(screen.getByText('7 campos')).not.toBeNull()
    expect(screen.queryByText('Disparar')).toBeNull()
    expect((screen.getByRole('button', { name: 'Relação' }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.queryByText('Resumo')).toBeNull()
    expect((screen.getByLabelText('Nome') as HTMLInputElement).disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Visualizar formulário' }))
    expect(screen.getByLabelText('Nome')).not.toBeNull()
    expect(screen.getByLabelText('E-mail')).not.toBeNull()
    expect(screen.getByLabelText('Idade').getAttribute('type')).toBe('number')
    expect((within(screen.getByRole('group', { name: 'Ativo' })).getByRole('radio', { name: 'Não' }) as HTMLInputElement).checked).toBe(true)
    expect(screen.getByLabelText('Status')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Data' })).not.toBeNull()
  })

  it('emite um único payload tipado usando as chaves públicas', async () => {
    const onSubmit = vi.fn(async () => undefined)
    render(<FormView columns={columns} config={config} onSubmit={onSubmit} />)
    fireEvent.click(screen.getByRole('button', { name: 'Visualizar formulário' }))
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Ana' } })
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@example.com' } })
    fireEvent.change(screen.getByLabelText('Idade'), { target: { value: '31' } })
    fireEvent.click(within(screen.getByRole('group', { name: 'Ativo' })).getByRole('radio', { name: 'Sim' }))
    fireEvent.click(screen.getByLabelText('Status'))
    fireEvent.click(screen.getAllByRole('option', { name: 'Novo' }).at(-1)!)
    fireEvent.click(screen.getByRole('button', { name: 'Enviar inscrição' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce())
    expect(onSubmit).toHaveBeenCalledWith({
      clientRequestId: expect.any(String),
      fields: [
        { key: 'nome', value: 'Ana' },
        { key: 'email', value: 'ana@example.com' },
        { key: 'idade', value: 31 },
        { key: 'ativo', value: true },
        { key: 'status', value: 'novo' },
      ],
    })
    expect(screen.getByRole('status').textContent).toContain('Resposta enviada com sucesso.')
  })

  it('envia a nota inteira, a opção de rádio e o valor booleano padrão', async () => {
    const onSubmit = vi.fn(async () => undefined)
    render(<FormView columns={columns} config={{ ...config, fieldPresentation: {
      [AGE_ID]: { control: 'rating', min: 0, max: 3, icon: 'lucide:heart' },
      [STATUS_ID]: { control: 'radio' },
    } }} onSubmit={onSubmit} initialMode="preview" />)
    const rating = within(screen.getByRole('group', { name: 'Idade' }))
    expect(rating.getAllByRole('radio')).toHaveLength(4)
    fireEvent.click(rating.getByRole('radio', { name: '0' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('radio', { name: 'Novo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enviar inscrição' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ fields: [
      { key: 'idade', value: 0 }, { key: 'ativo', value: false }, { key: 'status', value: 'novo' },
    ] })))
  })

  it.each([false, true])('permite marcar e desmarcar várias opções (caixas na página: %s)', async (inline) => {
    const onSubmit = vi.fn(async () => undefined)
    const column: HeaderCol = { id: STATUS_ID, type: 'multi-select', title: 'Objetivos',
      publicKey: { key: 'objetivos', aliases: [] }, options: [
        { id: 'a', label: 'Reduzir erros', publicKey: { key: 'erros', aliases: [] } },
        { id: 'b', label: 'Ganhar tempo', color: 'green', publicKey: { key: 'tempo', aliases: [] } },
        { id: 'c', label: 'Dar clareza', color: 'blue', publicKey: { key: 'clareza', aliases: [] } },
      ] }
    render(<FormView columns={[column, columns.at(-1)!]} config={{
      ...config, ...(inline && { fieldPresentation: { [column.id]: { control: 'checkboxes' } } }),
    }} onSubmit={onSubmit} initialMode="preview" />)
    if (!inline) fireEvent.click(screen.getByRole('button', { name: 'Objetivos' }))
    const choice = (name: string) => screen.getByRole('checkbox', { name })
    const group = within(screen.getByRole('group', { name: 'Objetivos' }))
    expect(group.getByText('Ganhar tempo').classList.contains('text-p-green-600')).toBe(true)
    fireEvent.click(choice('Reduzir erros'))
    fireEvent.click(choice('Ganhar tempo'))
    fireEvent.click(choice('Dar clareza'))
    fireEvent.click(choice('Reduzir erros'))
    if (!inline) {
      fireEvent.keyDown(document, { key: 'Escape' })
      const trigger = within(screen.getByRole('button', { name: 'Objetivos' }))
      expect(trigger.getByText('Ganhar tempo', { exact: true }).classList.contains('text-p-green-600')).toBe(true)
      expect(trigger.getByText('Dar clareza', { exact: true }).classList.contains('text-p-blue-600')).toBe(true)
      expect(trigger.queryByText('Reduzir erros')).toBeNull()
    }
    fireEvent.click(screen.getByRole('button', { name: 'Enviar inscrição' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      fields: [{ key: 'objetivos', value: ['tempo', 'clareza'] }],
    })))
  })

  it.each(['one', 'many'] as const)('preenche relações %s e envia os IDs com a chave pública', async (cardinality) => {
    const loadRelationOptions = vi.fn(async () => ({ items: [{ id: 'a', title: 'Pedido A' }, { id: 'b', title: 'Pedido B' }], nextCursor: null }))
    const onSubmit = vi.fn(async () => undefined)
    const relationColumns = columns.map((column) => column.id === RELATION_ID ? {
      ...column, relation: { ...column.relation!, cardinality }, loadRelationOptions,
      relationTargets: { other: { id: 'other', title: 'Outra base' } },
    } : column)
    render(<FormView columns={relationColumns} config={config} onSubmit={onSubmit} initialMode="preview" />)
    fireEvent.click(screen.getByRole('button', { name: 'Relação' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Pedido A' }))
    fireEvent.click(screen.getByRole('button', { name: 'Pedido B' }))
    expect(screen.queryByRole('button', { name: 'Outra base' })).toBeNull()
    expect(loadRelationOptions).toHaveBeenCalledWith({ search: undefined, limit: 50 })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar inscrição' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ fields: [
      { key: 'ativo', value: false }, { key: 'relacao', value: cardinality === 'one' ? ['b'] : ['a', 'b'] },
    ] })))
    expect(screen.queryByText('Resumo')).toBeNull()
  })

  it('permite remover relações e respeita campos ocultos e bloqueados', async () => {
    const loadRelationOptions = vi.fn(async () => ({ items: [{ id: 'a', title: 'Pedido A' }], nextCursor: null }))
    const onSubmit = vi.fn(async () => undefined)
    const relationColumns = columns.map((column) => column.id === RELATION_ID ? { ...column, loadRelationOptions } : column)
    const view = render(<FormView columns={relationColumns} config={config} onSubmit={onSubmit} initialMode="preview" />)
    fireEvent.click(screen.getByRole('button', { name: 'Relação' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Pedido A' }))
    fireEvent.click(screen.getByRole('button', { name: 'Pedido A' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enviar inscrição' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ fields: [{ key: 'ativo', value: false }] })))
    view.rerender(<FormView columns={relationColumns} config={config} lockedColumnKeys={new Set([RELATION_ID])} />)
    expect((screen.getByRole('button', { name: 'Relação' }) as HTMLButtonElement).disabled).toBe(true)
    view.rerender(<FormView columns={relationColumns} config={{ ...config, hiddenFieldIds: [RELATION_ID] }} />)
    expect(screen.queryByRole('button', { name: 'Relação' })).toBeNull()
  })

  it('fica em estado reparável quando o Flow vinculado não existe', () => {
    render(<FormView columns={columns.filter((column) => column.type !== 'flow')} config={config} />)
    expect(screen.getByRole('alert').textContent).toContain('O Flow vinculado não está disponível.')
  })

  it('usa o DatePicker compartilhado e abre o calendário pelo input inteiro', () => {
    render(<FormView columns={columns} config={config} />)
    fireEvent.click(screen.getByRole('button', { name: 'Visualizar formulário' }))
    fireEvent.click(screen.getByRole('button', { name: 'Data' }))

    expect(screen.getByRole('grid', { name: 'Calendário' })).not.toBeNull()
  })

  it('persiste campos ocultos por view e não os renderiza no preenchimento', () => {
    const onConfigChange = vi.fn()
    const rendered = render(
      <FormView columns={columns} config={config} onConfigChange={onConfigChange} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Ocultar do preenchimento: E-mail' }))
    expect(onConfigChange).toHaveBeenCalledWith({
      ...config,
      hiddenFieldIds: [NAME_ID],
    })

    rendered.rerender(
      <FormView
        columns={columns}
        config={{ ...config, hiddenFieldIds: [NAME_ID] }}
        onConfigChange={onConfigChange}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Visualizar formulário' }))
    expect(screen.queryByLabelText('E-mail')).toBeNull()
    expect(screen.getByLabelText('Nome')).not.toBeNull()
  })

  it('remove a obrigatoriedade ao ocultar um campo e omite o controle de campo obrigatório', () => {
    function EditableForm() {
      const [current, setConfig] = useState({ ...config, requiredFieldIds: [NAME_ID] })
      return <FormView columns={columns} config={current} onConfigChange={(next) => setConfig({ ...next, requiredFieldIds: next.requiredFieldIds ?? [] })} />
    }
    render(<EditableForm />)
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar do preenchimento: E-mail' }))
    fireEvent.click(screen.getByRole('button', { name: 'Personalizar E-mail' }))
    expect(screen.queryByRole('switch', { name: 'Preenchimento obrigatório' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Personalizar E-mail' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar no preenchimento: E-mail' }))
    fireEvent.click(screen.getByRole('button', { name: 'Personalizar E-mail' }))
    expect(screen.getByRole('switch', { name: 'Preenchimento obrigatório' }).getAttribute('aria-checked')).toBe('false')
  })

  it('abre o seletor de tipo e isola a prévia do campo dos valores de resposta', async () => {
    const onColumnTypeChange = vi.fn()
    render(<FormView columns={columns} config={config} fieldActions={{ onColumnTypeChange }} />)

    fireEvent.click(screen.getByRole('button', { name: 'Alterar tipo do campo E-mail: Texto' }))
    const types = await screen.findByRole('dialog', { name: 'Alterar tipo do campo' })
    expect(within(types).queryByRole('menuitem', { name: 'flow' })).toBeNull()
    fireEvent.click(within(types).getByRole('menuitem', { name: 'Número' }))
    expect(onColumnTypeChange).toHaveBeenCalledWith(NAME_ID, 'numeric')

    expect(screen.queryByRole('button', { name: /Testar campo/ })).toBeNull()
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'teste@example.com' } })
    expect((screen.getByLabelText('E-mail') as HTMLInputElement).value).toBe('teste@example.com')
    expect((screen.getByLabelText('Idade') as HTMLInputElement).value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Visualizar formulário' }))
    expect((screen.getByLabelText('E-mail') as HTMLInputElement).value).toBe('')
  })

  it('configura texto longo e obrigatório por campo e valida o tamanho no modo de resposta', async () => {
    const onSubmit = vi.fn(async () => undefined)
    function EditableForm() {
      const [current, setConfig] = useState(config)
      return <FormView columns={columns} config={current} onConfigChange={setConfig} onSubmit={onSubmit} />
    }
    render(<EditableForm />)
    fireEvent.click(screen.getByRole('button', { name: 'Personalizar Nome' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Texto longo' }))
    const limit = screen.getByLabelText('Máximo de caracteres')
    fireEvent.change(limit, { target: { value: '8' } })
    fireEvent.blur(limit)
    fireEvent.click(screen.getByRole('switch', { name: 'Preenchimento obrigatório' }))
    fireEvent.click(screen.getByRole('button', { name: 'Personalizar Nome' }))
    expect(screen.getByRole('textbox', { name: 'Nome (obrigatório)' }).tagName).toBe('TEXTAREA')
    expect(screen.queryByText('0/8')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Visualizar formulário' }))
    const answer = screen.getByRole('textbox', { name: 'Nome (obrigatório)' })
    expect(answer.getAttribute('maxlength')).toBe('8')
    expect(answer.classList.contains('resize-y')).toBe(true)
    expect(screen.getByText('0/8')).toBeTruthy()
    const submit = screen.getByRole('button', { name: 'Enviar inscrição' })
    fireEvent.change(answer, { target: { value: '   ' } })
    fireEvent.click(submit)
    await screen.findByText('Preencha o campo Nome.')
    expect(onSubmit).not.toHaveBeenCalled()

    fireEvent.change(answer, { target: { value: 'Ana\nLima' } })
    expect(screen.getByText('8/8')).toBeTruthy()
    fireEvent.click(submit)
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce())
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      fields: expect.arrayContaining([{ key: 'nome', value: 'Ana\nLima' }]),
    }))
  })

  it('personaliza a escala e a seleção múltipla nos respectivos campos', async () => {
    const onConfigChange = vi.fn()
    const multi = { id: 'goals', title: 'Objetivos', type: 'multi-select' } as const
    const current = { ...config, fieldPresentation: {
      [AGE_ID]: { control: 'rating', min: 1, max: 5, icon: 'lucide:heart' }, goals: { control: 'radio' },
    } } satisfies FormViewConfig
    render(<FormView columns={[...columns, multi]} config={current} onConfigChange={onConfigChange}
      fieldActions={{ onColumnConfigChange: vi.fn() }} />)
    const customizeAge = screen.getByRole('button', { name: 'Personalizar Idade' })
    fireEvent.click(customizeAge)
    expect(screen.queryByRole('menuitem', { name: 'Formato' })).toBeNull()
    const max = screen.getByLabelText('Nota máxima')
    fireEvent.change(max, { target: { value: '7' } })
    fireEvent.blur(max)
    expect(onConfigChange).toHaveBeenLastCalledWith({
      ...current, fieldPresentation: { ...current.fieldPresentation, [AGE_ID]: { ...current.fieldPresentation[AGE_ID], max: 7 } },
    })
    fireEvent.click(customizeAge)

    fireEvent.click(screen.getByRole('button', { name: 'Personalizar Objetivos' }))
    const mode = screen.getByRole('combobox', { name: 'Como responder a Objetivos' })
    expect(mode.textContent).toContain('Lista suspensa')
    fireEvent.click(mode)
    expect(screen.queryByRole('option', { name: 'Botões de opção' })).toBeNull()
    fireEvent.click(await screen.findByRole('option', { name: 'Caixas de seleção' }))
    expect(onConfigChange).toHaveBeenLastCalledWith({
      ...current, fieldPresentation: { ...current.fieldPresentation, goals: { control: 'checkboxes' } },
    })
  })

  it('bloqueia a edição da coluna a partir do campo e do botão de envio', () => {
    const onChange = vi.fn()
    render(<FormView columns={columns} config={config} fieldLocks={{ currentUserId: 'owner', onChange,
      labels: { search: 'Buscar pessoa', empty: 'Nenhum editor', allowed: 'Pode editar', locked: 'Campo bloqueado' },
    }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear edição de Nome' }))
    expect(onChange).toHaveBeenLastCalledWith('title', ['owner'])
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear edição de Disparar' }))
    expect(onChange).toHaveBeenLastCalledWith(FLOW_ID, ['owner'])
  })

  it('renderiza o seletor de modo no slot do header', () => {
    const target = document.createElement('div')
    document.body.append(target)
    render(<FormView columns={columns} config={config} headerPortalTarget={target} />)

    expect(within(target).getByRole('button', { name: 'Criar formulário' })).not.toBeNull()
    expect(within(target).getByRole('button', { name: 'Visualizar formulário' })).not.toBeNull()
    target.remove()
  })
})
