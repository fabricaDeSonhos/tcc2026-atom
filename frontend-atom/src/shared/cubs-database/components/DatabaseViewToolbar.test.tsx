import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { DataViewKind, ViewFiltersV2 } from '../types'
import { emptyViewFilters } from '../viewFilters'
import {
  DatabaseViewToolbar,
  type DatabaseViewToolbarLabels,
} from './DatabaseViewToolbar'

const labels: DatabaseViewToolbarLabels = {
  newPage: 'Criar',
  viewType: 'Tipo de visualização',
  viewTypes: {
    table: 'Tabela',
    grid: 'Grade',
    board: 'Quadros',
    calendar: 'Calendário',
    timeline: 'Cronograma',
    graph: 'Grafos',
    form: 'Formulário',
    heatmap: 'Mapa de calor',
    dashboard: 'Dashboard',
  },
  presets: 'Predefinições',
  closePresets: 'Fechar predefinições',
  groupBy: 'Agrupar por',
  filters: 'Filtros',
  searchColumns: 'Buscar coluna',
  noColumns: 'Nenhuma coluna',
  dragGroup: 'Alterar prioridade',
  selectGroup: 'Selecionar coluna',
  priority: 'Prioridade',
  clearGroups: 'Limpar agrupamento',
  where: 'Onde',
  column: 'Coluna',
  condition: 'Condição',
  value: 'Valor',
  valueFrom: 'Data inicial',
  valueTo: 'Data final',
  addFilter: 'Adicionar filtro',
  removeFilter: 'Remover filtro',
  clearFilters: 'Limpar filtros',
  true: 'Sim',
  false: 'Não',
  conditions: {
    equals: 'Igual a',
    contains: 'Contém',
    greaterThan: 'Maior que',
    lessThan: 'Menor que',
    between: 'Entre',
    isNotEmpty: 'Não vazio',
  },
}

describe('selection action beside filters', () => {
  afterEach(cleanup)
  it('uses the same position beside filters for a single selection or a batch and hides when cleared', () => {
    const onSelect = vi.fn()
    const props = { viewKind: 'table' as const, columns: [], rows: [], filters: emptyViewFilters(), labels }
    const view = render(<DatabaseViewToolbar {...props} />)
    expect(screen.queryByRole('button', { name: /Gerar PDF/ })).toBeNull()
    view.rerender(<DatabaseViewToolbar {...props} selectionAction={{ label: 'Gerar PDF da página selecionada', onSelect }} />)
    const single = screen.getByRole('button', { name: 'Gerar PDF da página selecionada' })
    expect(single.previousElementSibling?.textContent).toContain('Filtros')
    fireEvent.click(single)
    expect(onSelect).toHaveBeenCalledOnce()
    view.rerender(<DatabaseViewToolbar {...props} selectionAction={{ label: 'Gerar PDF em Lote', onSelect }} />)
    const batch = screen.getByRole('button', { name: 'Gerar PDF em Lote' })
    expect(batch).toBe(single)
    expect(batch.previousElementSibling?.textContent).toContain('Filtros')
    fireEvent.click(batch)
    expect(onSelect).toHaveBeenCalledTimes(2)
    view.rerender(<DatabaseViewToolbar {...props} />)
    expect(screen.queryByRole('button', { name: /Gerar PDF/ })).toBeNull()
  })
})

it('groups the form modes and shortcut on the right, after the view controls', () => {
  const view = render(<DatabaseViewToolbar viewKind="form" columns={[]} rows={[]} filters={emptyViewFilters()}
    labels={labels} onViewKindChange={vi.fn()} formHeaderAction={<button type="button">Barra de ferramentas</button>} />)
  const shortcut = screen.getByRole('button', { name: 'Barra de ferramentas' })
  const actions = view.container.querySelector('[data-view-toolbar-actions]')!
  const controls = view.container.querySelector('[data-view-toolbar-controls]')!
  expect(controls.contains(screen.getByRole('combobox', { name: 'Tipo de visualização' }))).toBe(true)
  expect(controls.nextElementSibling).toBe(actions)
  expect(actions.firstElementChild?.hasAttribute('data-form-view-header-controls')).toBe(true)
  expect(actions.lastElementChild).toBe(shortcut)
  view.unmount()
})

function Probe() {
  const [filters, setFilters] = useState<ViewFiltersV2>({
    ...emptyViewFilters('2026-08-30T12:00:00.000Z'),
    passthrough: [['order', 'updated_at']],
  })
  return (
    <>
      <output data-testid="filters">{JSON.stringify(filters)}</output>
      <DatabaseViewToolbar
        viewKind="table"
        columns={[
          { id: 'name', title: 'Nome', type: 'text' },
          { id: 'area', title: 'Área', type: 'text' },
        ]}
        rows={[]}
        filters={filters}
        labels={labels}
        onChange={setFilters}
      />
    </>
  )
}

function DateProbe() {
  const [filters, setFilters] = useState<ViewFiltersV2>(emptyViewFilters())
  return (
    <>
      <output data-testid="filters">{JSON.stringify(filters)}</output>
      <DatabaseViewToolbar
        viewKind="table"
        columns={[{ id: 'created', title: 'Criação', type: 'date' }]}
        rows={[]}
        filters={filters}
        labels={labels}
        onChange={setFilters}
      />
    </>
  )
}

function ClearProbe() {
  const [filters, setFilters] = useState<ViewFiltersV2>({
    ...emptyViewFilters('2026-08-30T12:00:00.000Z'),
    clauses: [{ columnId: 'name', condition: 'contains', values: ['Ana'] }],
    groupBy: ['area'],
    passthrough: [['order', 'updated_at']],
  })
  return (
    <>
      <output data-testid="filters">{JSON.stringify(filters)}</output>
      <DatabaseViewToolbar
        viewKind="table"
        columns={[
          { id: 'name', title: 'Nome', type: 'text' },
          { id: 'area', title: 'Área', type: 'text' },
        ]}
        rows={[]}
        filters={filters}
        labels={labels}
        onChange={setFilters}
      />
    </>
  )
}

function ViewKindProbe() {
  const [viewKind, setViewKind] = useState<DataViewKind>('table')
  return (
    <>
      <output data-testid="view-kind">{viewKind}</output>
      <DatabaseViewToolbar
        viewKind={viewKind}
        columns={[]}
        rows={[]}
        filters={emptyViewFilters()}
        labels={labels}
        onViewKindChange={setViewKind}
      />
    </>
  )
}

afterEach(() => cleanup())

function readDocument(): ViewFiltersV2 {
  return JSON.parse(
    screen.getByTestId('filters').textContent ?? '{}',
  ) as ViewFiltersV2
}

describe('DatabaseViewToolbar', () => {
  it('reúne os controles na drawer móvel e mantém uma única ação flutuante de criação', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
    try {
      const create = vi.fn()
      render(<DatabaseViewToolbar viewKind="grid" columns={[]} rows={[]} filters={emptyViewFilters()}
        labels={labels} onAddRow={create} createPageButtonLabel="Novo produto" />)
      expect(screen.queryByRole('button', { name: 'Filtros' })).toBeNull()
      const button = screen.getByRole('button', { name: 'Novo produto' })
      expect(button.classList.contains('fixed')).toBe(true)
      fireEvent.click(button)
      expect(create).toHaveBeenCalledOnce()
      fireEvent.click(screen.getByRole('button', { name: 'Configurar visualização' }))
      const drawer = screen.getByRole('dialog', { name: 'Predefinições' })
      expect(within(drawer).getByRole('button', { name: 'Filtros' })).toBeTruthy()
      expect(within(drawer).queryByRole('button', { name: 'Novo produto' })).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('troca o tipo atual por seleção única com icon-label', async () => {
    render(<ViewKindProbe />)

    fireEvent.click(
      screen.getByRole('combobox', { name: 'Tipo de visualização' }),
    )
    const grade = await screen.findByRole('option', { name: 'Grade' })
    fireEvent.click(grade)

    expect(screen.getByTestId('view-kind').textContent).toBe('grid')
    expect(
      screen.getByRole('combobox', { name: 'Tipo de visualização' })
        .textContent,
    ).toContain('Grade')
  })

  it.each<DataViewKind>(['board', 'calendar', 'timeline', 'graph', 'form', 'heatmap'])(
    'oculta Agrupar por na visualização %s',
    (viewKind) => {
      render(
        <DatabaseViewToolbar
          viewKind={viewKind}
          columns={[{ id: 'area', title: 'Área', type: 'text' }]}
          rows={[]}
          filters={emptyViewFilters()}
          labels={labels}
          onChange={vi.fn()}
        />,
      )

      expect(screen.queryByRole('button', { name: 'Agrupar por' })).toBeNull()
    },
  )

  it.each<DataViewKind>(['table', 'grid'])('mantém Agrupar por na visualização %s', (viewKind) => {
    render(
      <DatabaseViewToolbar
        viewKind={viewKind}
        columns={[{ id: 'area', title: 'Área', type: 'text' }]}
        rows={[]}
        filters={emptyViewFilters()}
        labels={labels}
        onChange={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Agrupar por' })).not.toBeNull()
  })

  it('não oferece conversão para Form sem coluna Flow disponível', async () => {
    render(
      <DatabaseViewToolbar
        viewKind="table"
        columns={[]}
        rows={[]}
        filters={emptyViewFilters()}
        labels={labels}
        availableViewKinds={['table', 'grid', 'board', 'calendar', 'timeline', 'graph']}
        onViewKindChange={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('combobox', { name: 'Tipo de visualização' }))
    await screen.findByRole('option', { name: 'Tabela' })
    expect(screen.queryByRole('option', { name: 'Formulário' })).toBeNull()
  })

  it('abre as predefinições numa drawer de metade da página', () => {
    render(<ViewKindProbe />)

    fireEvent.click(screen.getByRole('button', { name: 'Predefinições' }))
    const drawer = screen.getByRole('dialog', { name: 'Predefinições' })
    expect(drawer.className).toContain('w-1/2')
    expect(within(drawer).getByRole('combobox', { name: 'Tipo de visualização' })).not.toBeNull()
    expect(within(drawer).getByRole('button', { name: 'Agrupar por' })).not.toBeNull()
    expect(within(drawer).getByRole('button', { name: 'Filtros' })).not.toBeNull()

    fireEvent.click(
      screen.getByRole('button', { name: 'Fechar predefinições' }),
    )
    expect(screen.queryByRole('dialog', { name: 'Predefinições' })).toBeNull()
  })

  it('salva o texto do botão de criar página e volta ao ícone ao limpar o campo', () => {
    const onAddRow = vi.fn()
    const onSave = vi.fn()
    function Probe() {
      const [label, setLabel] = useState('')
      return <DatabaseViewToolbar viewKind="table" columns={[]} rows={[]} filters={emptyViewFilters()}
        labels={labels} onAddRow={onAddRow} createPageButtonLabel={label}
        onCreatePageButtonLabelChange={(value) => { onSave(value); setLabel(value) }} />
    }

    render(<Probe />)
    expect(screen.getByRole('button', { name: 'Criar' }).textContent).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Predefinições' }))
    const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Editar texto do botão de nova página' })
    fireEvent.change(input, { target: { value: '  Nova tarefa  ' } })
    fireEvent.blur(input)
    fireEvent.click(screen.getByRole('button', { name: 'Fechar predefinições' }))
    expect(onSave).toHaveBeenCalledExactlyOnceWith('Nova tarefa')

    const createButton = screen.getByRole('button', { name: 'Nova tarefa' })
    expect(createButton.textContent).toBe('Nova tarefa')
    fireEvent.click(createButton)
    expect(onAddRow).toHaveBeenCalledOnce()

    fireEvent.click(screen.getByRole('button', { name: 'Predefinições' }))
    const reopened = screen.getByRole<HTMLInputElement>('textbox', { name: 'Editar texto do botão de nova página' })
    expect(reopened.value).toBe('Nova tarefa')
    fireEvent.change(reopened, { target: { value: '   ' } })
    fireEvent.keyDown(reopened, { key: 'Escape' })
    expect(onSave.mock.calls).toEqual([['Nova tarefa'], ['']])
    expect(screen.getByRole('button', { name: 'Criar' }).textContent).toBe('')
  })

  it('edita visibilidade e ordem das propriedades do Calendar com um único save ao fechar', async () => {
    const onCalendarPropertyIdsChange = vi.fn()
    const onCalendarChange = vi.fn()
    render(<DatabaseViewToolbar
      viewKind="calendar"
      columns={[
        { id: 'title', key: 'title', title: 'Nome', type: 'text' },
        { id: 'date', title: 'Data', type: 'date' },
        { id: 'status', title: 'Status', type: 'select' },
        { id: 'owner', title: 'Responsável', type: 'text' },
      ]}
      rows={[]}
      filters={emptyViewFilters()}
      labels={labels}
      calendar={{ dateColumnId: 'date', calendarShowPropertyLabels: true }}
      onCalendarChange={onCalendarChange}
      calendarPropertyIds={['status']}
      onCalendarPropertyIdsChange={onCalendarPropertyIdsChange}
    />)

    fireEvent.click(screen.getByRole('button', { name: 'Predefinições' }))
    const drawer = screen.getByRole('dialog', { name: 'Predefinições' })
    expect(within(drawer).getByRole('region', { name: 'Propriedades visíveis' })).not.toBeNull()
    const showLabels = within(drawer).getByRole('checkbox', { name: 'Mostrar nomes das propriedades' })
    expect(showLabels.getAttribute('data-state')).toBe('checked')
    fireEvent.click(showLabels)
    expect(onCalendarChange).toHaveBeenCalledWith({ calendarShowPropertyLabels: false })
    expect(within(drawer).queryByRole('checkbox', { name: 'Mostrar propriedade: Nome' })).toBeNull()
    expect(within(drawer).queryByRole('checkbox', { name: 'Mostrar propriedade: Data' })).toBeNull()
    const owner = within(drawer).getByRole('checkbox', { name: 'Mostrar propriedade: Responsável' })
    fireEvent.click(owner)
    expect(onCalendarPropertyIdsChange).not.toHaveBeenCalled()

    fireEvent.blur(owner, { relatedTarget: within(drawer).getByRole('button', { name: 'Fechar predefinições' }) })
    expect(onCalendarPropertyIdsChange).toHaveBeenCalledOnce()
    expect(onCalendarPropertyIdsChange).toHaveBeenCalledWith(['status', 'owner'])
  })

  it('limpa somente os filtros e preserva agrupamento e metadados', () => {
    render(<ClearProbe />)
    fireEvent.click(screen.getByRole('button', { name: /^Filtros/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))

    expect(readDocument()).toEqual({
      version: 2,
      updatedAt: '2026-08-30T12:00:00.000Z',
      clauses: [],
      groupBy: ['area'],
      passthrough: [['order', 'updated_at']],
    })
  })

  it('limpa somente o agrupamento e preserva filtros e metadados', () => {
    render(<ClearProbe />)
    fireEvent.click(screen.getByRole('button', { name: 'Agrupar por' }))
    fireEvent.click(screen.getByRole('button', { name: 'Limpar agrupamento' }))

    expect(readDocument()).toEqual({
      version: 2,
      updatedAt: '2026-08-30T12:00:00.000Z',
      clauses: [{ columnId: 'name', condition: 'contains', values: ['Ana'] }],
      groupBy: [],
      passthrough: [['order', 'updated_at']],
    })
  })

  it('salva grupo no documento sem criar chip e preserva passthrough', () => {
    render(<Probe />)
    fireEvent.click(screen.getByRole('button', { name: 'Agrupar por' }))
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Selecionar coluna: Área' }),
    )

    const document = readDocument()
    expect(document.groupBy).toEqual(['area'])
    expect(document.passthrough).toEqual([['order', 'updated_at']])
    expect(document.updatedAt).toBe('2026-08-30T12:00:00.000Z')
    expect(screen.queryByText(/@Área/)).toBeNull()
  })

  it('monta “Onde coluna condição valor” e usa um FilterChip removível', () => {
    render(<Probe />)
    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Valor' }), {
      target: { value: 'Ana' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar filtro' }))

    expect(screen.getByText('@Nome')).not.toBeNull()
    expect(screen.getByText('Contém')).not.toBeNull()
    expect(screen.getByText('Ana')).not.toBeNull()
    expect(readDocument().clauses).toEqual([
      { columnId: 'name', condition: 'contains', values: ['Ana'] },
    ])

    fireEvent.click(
      screen.getByRole('button', { name: 'Remover filtro: Nome' }),
    )
    expect(readDocument().clauses).toEqual([])
    expect(readDocument().passthrough).toEqual([['order', 'updated_at']])
  })

  it('offers numeric conditions for a saved formula and page selection for a relation', async () => {
    const onChange = vi.fn()
    render(<DatabaseViewToolbar viewKind="table" rows={[]} filters={emptyViewFilters()} labels={labels} onChange={onChange}
      columns={[
        {id:'total',title:'Total',type:'formula',formula:{version:1,source:'1',resultType:{kind:'number'}}},
        {id:'stock',title:'Estoque',type:'relation',relation:{version:1,targetDatabaseId:'stock-db',cardinality:'one'},
          loadRelationOptions:async () => ({items:[{id:'item-a',title:'Item A'},{id:'item-b',title:'Item B'}],nextCursor:null})},
      ]} />)
    fireEvent.click(screen.getByRole('button',{name:'Filtros'}))
    fireEvent.click(screen.getByRole('combobox',{name:'Condição'}))
    fireEvent.click(screen.getByRole('option',{name:'Maior que'}))
    fireEvent.change(screen.getByRole('spinbutton',{name:'Valor'}),{target:{value:'0'}})
    fireEvent.click(screen.getByRole('button',{name:'Adicionar filtro'}))
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({clauses:[{columnId:'total',condition:'greaterThan',values:['0']}]}))

    fireEvent.click(screen.getByRole('button',{name:'Filtros'}))
    fireEvent.click(screen.getByRole('combobox',{name:'Coluna'}))
    fireEvent.click(screen.getByRole('option',{name:'Estoque'}))
    fireEvent.click(await screen.findByRole('button',{name:'Item A'}))
    fireEvent.click(screen.getByRole('button',{name:'Item B'}))
    fireEvent.click(screen.getByRole('button',{name:'Adicionar filtro'}))
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({clauses:[{columnId:'stock',condition:'contains',values:['item-a','item-b']}]}))
  })

  it('oferece Entre somente pelo registry de date e salva os dois valores', () => {
    render(<DateProbe />)
    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }))
    fireEvent.click(screen.getByRole('combobox', { name: 'Condição' }))
    fireEvent.click(screen.getByRole('option', { name: 'Entre' }))

    fireEvent.change(screen.getByLabelText('Data inicial'), {
      target: { value: '2026-08-01T08:30' },
    })
    fireEvent.change(screen.getByLabelText('Data final'), {
      target: { value: '2026-08-31T18:45' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar filtro' }))

    expect(readDocument().clauses).toEqual([
      {
        columnId: 'created',
        condition: 'between',
        values: [
          new Date('2026-08-01T08:30').toISOString(),
          new Date('2026-08-31T18:45').toISOString(),
        ],
      },
    ])
  })

  it('mostra o estado realtime opcional e encaminha a ação do host', () => {
    const onAction = vi.fn()
    render(
      <DatabaseViewToolbar
        viewKind="table"
        columns={[]}
        rows={[]}
        filters={emptyViewFilters()}
        labels={labels}
        syncStatus={{
          state: 'pending',
          label: 'Filtros alterados há 2 minutos',
          actionLabel: 'Atualizar',
          onAction,
        }}
      />,
    )

    expect(screen.getByRole('status').textContent).toContain(
      'Filtros alterados há 2 minutos',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }))
    expect(onAction).toHaveBeenCalledOnce()
  })

  it('mantém a criação no fim da barra e os chips em uma linha separada', async () => {
    const onAddRow = vi.fn()
    render(
      <DatabaseViewToolbar
        viewKind="table"
        columns={[{ id: 'area', title: 'Área', type: 'text' }, { id: 'owner', title: 'Responsável', type: 'text' }]}
        rows={[]}
        filters={{ ...emptyViewFilters(), clauses: [
          { columnId: 'area', condition: 'equals', values: ['Operações'] },
          { columnId: 'owner', condition: 'equals', values: ['Ana Souza'] },
        ] }}
        labels={labels}
        onAddRow={onAddRow}
        syncStatus={{ state: 'confirmed', label: 'Atualizado há 1 minuto' }}
      />,
    )

    const button = screen.getByRole('button', { name: 'Criar' })
    const status = screen.getByRole('status')
    expect(button.className).toContain('size-10')
    expect(button.className).toContain('rounded-full')
    const row = button.closest('[data-view-toolbar-row]')!
    const controls = row.querySelector('[data-view-toolbar-controls]')!
    const actions = row.querySelector('[data-view-toolbar-actions]')!
    const chips = row.nextElementSibling as HTMLElement
    expect(controls.contains(screen.getByRole('button', { name: /Filtros/ }))).toBe(true)
    expect(status.nextElementSibling).toBe(button)
    expect(actions.lastElementChild).toBe(button)
    expect(chips.hasAttribute('data-view-filter-chips')).toBe(true)
    expect(within(chips).getByText('@Área')).toBeTruthy()
    expect(within(chips).getByText('@Responsável')).toBeTruthy()

    fireEvent.focus(button)
    expect((await screen.findByRole('tooltip')).textContent).toContain('Criar')
    fireEvent.click(button)
    expect(onAddRow).toHaveBeenCalledOnce()
  })
})
