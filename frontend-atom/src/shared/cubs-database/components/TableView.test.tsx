import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { DatabasePagination } from '../pagination'
import { TableView } from './TableView'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('scrolls the table viewport with Shift+wheel, horizontal gestures and middle-button drag', () => {
  render(<TableView columns={[{ id: 'name', title: 'Nome', type: 'text' }]} rows={[]} />)
  const viewport = screen.getByRole('table')
  Object.defineProperties(viewport, { clientWidth: { value: 250 }, scrollWidth: { value: 700 },
    setPointerCapture: { value: vi.fn() } })
  fireEvent.wheel(viewport, { deltaY: 100 })
  expect(viewport.scrollLeft).toBe(0)
  fireEvent.wheel(viewport, { deltaY: 100, shiftKey: true })
  expect(viewport.scrollLeft).toBe(100)
  fireEvent.wheel(viewport, { deltaX: 35 })
  expect(viewport.scrollLeft).toBe(135)
  const pointer = (type: string, clientX: number, button = 1) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, button })
    Object.defineProperty(event, 'pointerId', { value: 1 })
    fireEvent(viewport, event)
  }
  pointer('pointerdown', 200)
  pointer('pointermove', 125)
  expect(viewport.scrollLeft).toBe(210)
  pointer('lostpointercapture', 125)
  pointer('pointermove', 75)
  expect(viewport.scrollLeft).toBe(210)
})

describe('TableView — menu da coluna', () => {
  const column = { id: 'column-1', title: 'Nome', type: 'text' as const }

  it('abre o ContextMenu com clique simples no próprio column-header', () => {
    render(
      <TableView
        columns={[column]}
        rows={[]}
        onColumnRename={() => undefined}
        labels={{ renameColumn: 'Renomear coluna' }}
      />,
    )

    fireEvent.click(screen.getByRole('columnheader'))

    expect(screen.getByRole('textbox', { name: 'Renomear coluna' })).not.toBeNull()
  })

  it('abre o ContextMenu com clique simples no drag-handle', () => {
    render(
      <TableView
        columns={[column]}
        rows={[]}
        onColumnOrderChange={() => undefined}
        onColumnRename={() => undefined}
        labels={{ dragColumn: 'Arrastar coluna', renameColumn: 'Renomear coluna' }}
      />,
    )

    const dragHandle = screen.getByRole('button', { name: 'Arrastar coluna' })
    const tableContent = screen.getByRole('table').firstElementChild as HTMLElement
    const dragHandleSlot = dragHandle.parentElement as HTMLElement
    const dragHandleTrack = dragHandleSlot.parentElement as HTMLElement
    const dragHandleLayer = dragHandleTrack.parentElement as HTMLElement

    expect(dragHandle.className).toContain('px-2')
    expect(dragHandle.className).toContain('py-1')
    expect(dragHandle.className).toContain('left-1/2')
    expect(dragHandle.className).toContain('-translate-x-1/2')
    expect(dragHandleLayer.className).toContain('overflow-x-clip')
    expect(dragHandleLayer.className).toContain('overflow-y-visible')
    expect(tableContent.className).not.toContain('pt-3')

    fireEvent.click(dragHandle)

    expect(screen.getByRole('textbox', { name: 'Renomear coluna' })).not.toBeNull()
  })

  it('ancora o handle no centro estático da coluna durante resize externo e scroll', () => {
    const { rerender } = render(
      <TableView
        columns={[column]}
        rows={[]}
        columnWidths={{ [column.id]: 240 }}
        onColumnOrderChange={() => undefined}
        labels={{ dragColumn: 'Arrastar coluna' }}
      />,
    )

    const table = screen.getByRole('table')
    const dragHandle = screen.getByRole('button', { name: 'Arrastar coluna' })
    const dragHandleSlot = dragHandle.parentElement as HTMLElement
    const dragHandleTrack = dragHandleSlot.parentElement as HTMLElement

    expect(dragHandleSlot.style.width).toBe('240px')
    expect(dragHandleTrack.style.transform).toBe('translateX(-0px)')

    rerender(
      <TableView
        columns={[column]}
        rows={[]}
        columnWidths={{ [column.id]: 360 }}
        onColumnOrderChange={() => undefined}
        labels={{ dragColumn: 'Arrastar coluna' }}
      />,
    )

    expect(dragHandleSlot.style.width).toBe('360px')
    fireEvent.scroll(table, { target: { scrollLeft: 40 } })
    expect(dragHandleTrack.style.transform).toBe('translateX(-40px)')
  })

  it('preserva o menu no primeiro pointerdown externo para o blur confirmar o rename', () => {
    const onRename = vi.fn()
    render(
      <TableView
        columns={[column]}
        rows={[]}
        onColumnOrderChange={() => undefined}
        onColumnRename={onRename}
        labels={{ dragColumn: 'Arrastar coluna', renameColumn: 'Renomear coluna' }}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Arrastar coluna' }))
    const input = screen.getByRole('textbox', { name: 'Renomear coluna' })
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'Nome atualizado' } })

    // `pointerdown` acontece antes do blur no browser. O menu precisa existir
    // até o blur rodar; caso contrário o input é desmontado e o commit some.
    fireEvent.pointerDown(document.body)
    expect(document.body.contains(input)).toBe(true)

    fireEvent.blur(input)

    expect(onRename).toHaveBeenCalledWith('column-1', 'Nome atualizado')
    expect(screen.queryByRole('textbox', { name: 'Renomear coluna' })).toBeNull()
  })

  it('não deixa uma ação interna disparar o blur do título antes do click', () => {
    const onRename = vi.fn()
    const onColumnTypeChange = vi.fn()
    render(
      <TableView
        columns={[column]}
        rows={[]}
        onColumnRename={onRename}
        onColumnTypeChange={onColumnTypeChange}
        labels={{
          renameColumn: 'Renomear coluna',
          changeType: 'Mudar tipo',
          columnTypeSections: { base: 'Base', automation: 'Automação', advanced: 'Avançado' },
        }}
      />,
    )

    fireEvent.click(screen.getByRole('columnheader'))
    const input = screen.getByRole('textbox', { name: 'Renomear coluna' })
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'Em edição' } })
    const action = screen.getByRole('menuitem', { name: 'Mudar tipo' })
    const pointerDown = new MouseEvent('pointerdown', { bubbles: true, cancelable: true })

    expect(action.dispatchEvent(pointerDown)).toBe(false)
    expect(pointerDown.defaultPrevented).toBe(true)
    expect(screen.getByRole('textbox', { name: 'Renomear coluna' })).not.toBeNull()

    fireEvent.click(action)
    expect(screen.getByText('Base')).not.toBeNull()
    expect(screen.getByText('Automação')).not.toBeNull()
    expect(screen.getByText('Avançado')).not.toBeNull()
    const numeric = screen.getByRole('menuitem', { name: 'numeric' })
    fireEvent.pointerDown(numeric)
    fireEvent.click(numeric)

    expect(onRename).toHaveBeenCalledWith('column-1', 'Em edição')
    expect(onColumnTypeChange).toHaveBeenCalledWith('column-1', 'numeric')
    expect(screen.queryByRole('textbox', { name: 'Renomear coluna' })).toBeNull()
  })

  it('confirma o título sem fechar quando o foco entra num campo de submenu', () => {
    const onRename = vi.fn()
    render(
      <TableView
        columns={[{ ...column, type: 'select', options: [{ id: 'one', label: 'Um' }] }]}
        rows={[]}
        onColumnRename={onRename}
        onColumnOptionsChange={() => undefined}
        labels={{
          renameColumn: 'Renomear coluna',
          optionsMenu: 'Opções',
          optionNamePlaceholder: 'Nome da opção',
        }}
      />,
    )

    fireEvent.click(screen.getByRole('columnheader'))
    const titleInput = screen.getByRole('textbox', { name: 'Renomear coluna' })
    fireEvent.focus(titleInput)
    fireEvent.change(titleInput, { target: { value: 'Status atualizado' } })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Opções' }))
    const optionInput = screen.getByRole('textbox', { name: 'Nome da opção' })

    fireEvent.blur(titleInput, { relatedTarget: optionInput })

    expect(onRename).toHaveBeenCalledWith('column-1', 'Status atualizado')
    expect(screen.getByRole('textbox', { name: 'Renomear coluna' })).not.toBeNull()
    expect(optionInput).not.toBeNull()
  })

  it('bloqueia somente uma tentativa de fechamento enquanto o blur está pendente', () => {
    render(
      <TableView
        columns={[column]}
        rows={[]}
        onColumnOrderChange={() => undefined}
        onColumnRename={() => undefined}
        labels={{ dragColumn: 'Arrastar coluna', renameColumn: 'Renomear coluna' }}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Arrastar coluna' }))
    const input = screen.getByRole('textbox', { name: 'Renomear coluna' })
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'Em edição' } })

    fireEvent.pointerDown(document.body)
    expect(document.body.contains(input)).toBe(true)

    // Se por algum motivo o alvo não provocar blur, um segundo clique fora
    // ainda fecha o painel: a prioridade é consumida uma única vez.
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('textbox', { name: 'Renomear coluna' })).toBeNull()
  })

  it('mantém nome e máscara, mas não oferece troca de tipo para a coluna title', () => {
    render(
      <TableView
        columns={[{ ...column, id: 'page_title', key: 'title' }]}
        rows={[]}
        onColumnRename={() => undefined}
        onColumnTypeChange={() => undefined}
        onColumnConfigChange={() => undefined}
        labels={{
          renameColumn: 'Renomear coluna',
          changeType: 'Mudar tipo',
          maskMenu: 'Máscara',
        }}
      />,
    )

    fireEvent.contextMenu(screen.getByRole('columnheader'))

    expect(screen.getByRole('textbox', { name: 'Renomear coluna' })).not.toBeNull()
    expect(screen.getByText('Máscara')).not.toBeNull()
    expect(screen.queryByText('Mudar tipo')).toBeNull()
  })

  it('confirma Mover para lixeira da coluna somente pelo triangle-alert inline', () => {
    const onColumnDelete = vi.fn()
    render(
      <TableView
        columns={[column]}
        rows={[]}
        onColumnOrderChange={() => undefined}
        onColumnDelete={onColumnDelete}
        labels={{
          dragColumn: 'Arrastar coluna',
          moveToTrash: 'Mover para lixeira',
          confirmMoveToTrash: 'Confirmar coluna na lixeira',
        }}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Arrastar coluna' }))
    expect(screen.getByRole('separator')).not.toBeNull()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Mover para lixeira' }))
    expect(onColumnDelete).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Confirmar coluna na lixeira' }))
    expect(onColumnDelete).toHaveBeenCalledWith('column-1')
  })

  it('não oferece lixeira para a coluna sintética de título', () => {
    render(
      <TableView
        columns={[{ ...column, id: 'page_title', key: 'title' }]}
        rows={[]}
        onColumnDelete={() => undefined}
      />,
    )

    fireEvent.contextMenu(screen.getByRole('columnheader'))
    expect(screen.queryByText('Mover para lixeira')).toBeNull()
  })
})

describe('TableView — criação de coluna por seção', () => {
  it('lista Base, Automação e Avançado nessa ordem e entrega o tipo selecionado', () => {
    const onAddColumn = vi.fn()
    render(
      <TableView
        columns={[]}
        rows={[]}
        onAddColumn={onAddColumn}
        labels={{
          addColumn: 'Adicionar coluna',
          columnTypeSections: { base: 'Base', automation: 'Automação', advanced: 'Avançado' },
          columnTypes: {
            text: 'Texto', numeric: 'Número', select: 'Seleção', date: 'Data', checkbox: 'Checkbox',
            flow: 'Flow', relation: 'Relação', extract_as: 'Resumo',
          },
        }}
      />,
    )

    const addColumnButton = screen.getByRole('button', { name: 'Adicionar coluna' })
    const guidedControls = addColumnButton.closest('[data-guided-add-controls]')
    expect(addColumnButton.parentElement).toBe(guidedControls)

    fireEvent.click(addColumnButton)
    const headings = ['Base', 'Automação', 'Avançado'].map((label) => screen.getByText(label))
    expect(headings.map((heading) => heading.textContent)).toEqual(['Base', 'Automação', 'Avançado'])
    expect(headings[0].compareDocumentPosition(headings[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(headings[1].compareDocumentPosition(headings[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Flow' }))
    expect(onAddColumn).toHaveBeenCalledWith('flow')
  })
})

describe('TableView — dropdown das páginas', () => {
  const columns = [{ id: 'name', title: 'Nome', type: 'text' as const }]
  const rows = [
    { id: 'row-1', cells: { name: { value: 'Ana' } } },
    { id: 'row-2', cells: { name: { value: 'Bia' } } },
  ]

  it('restaura Abrir direto e usa a alça como trigger para selecionar e mover', async () => {
    const onOpenRow = vi.fn()
    const onRowOrderChange = vi.fn()
    const onSelectionChange = vi.fn()
    render(
      <TableView
        columns={columns}
        rows={rows}
        onOpenRow={onOpenRow}
        onRowOrderChange={onRowOrderChange}
        onSelectionChange={onSelectionChange}
        labels={{ rowActions: 'Ações da página' }}
      />,
    )

    fireEvent.click(screen.getAllByRole('button', { name: 'Abrir' })[0])
    expect(onOpenRow).toHaveBeenCalledOnce()

    fireEvent.click(screen.getAllByRole('button', { name: 'Ações da página' })[0])
    expect(screen.queryByRole('menuitem', { name: 'Abrir' })).toBeNull()
    expect(
      screen.getByRole('menuitem', { name: 'Mover para cima' }).hasAttribute('disabled'),
    ).toBe(true)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Selecionar' }))
    await waitFor(() => expect(onSelectionChange).toHaveBeenLastCalledWith(['row-1']))

    fireEvent.click(screen.getAllByRole('button', { name: 'Ações da página' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Mover para baixo' }))
    expect(onRowOrderChange).toHaveBeenCalledWith(['row-2', 'row-1'])
  })

  it('envia uma única âncora ao mover uma linha paginada entre duas vizinhas', () => {
    const onRowMove = vi.fn()
    const pagedRows = [...rows, { id: 'row-3', cells: { name: { value: 'Caio' } } }]
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(320)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(320)
    const pagination: DatabasePagination = {
      projection: { version: 1, kind: 'table', pageId: 'root', viewId: 'view', queryKey: 'query', orderRevision: 1, total: 3, windows: [] },
      streams: { root: { scope: { type: 'root' }, rows: pagedRows, total: 3, hasNextPage: false,
        hasPreviousPage: false, isFetching: false, beforeHeight: 0, afterHeight: 0 } },
      loadNext: vi.fn(), loadPrevious: vi.fn(), ensureScope: vi.fn(), setScope: vi.fn(), loading: false,
    }
    render(
      <TableView
        columns={columns}
        rows={pagedRows}
        pagination={pagination}
        onRowMove={onRowMove}
        labels={{ rowActions: 'Ações da página' }}
      />,
    )

    fireEvent.click(screen.getAllByRole('button', { name: 'Ações da página' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Mover para baixo' }))

    expect(onRowMove).toHaveBeenCalledExactlyOnceWith({ rowId: 'row-1', beforeId: 'row-3' })
  })

  it('renderiza DragOverlay da linha ativa e não abre o menu no click pós-drag', async () => {
    render(
      <TableView
        columns={[...columns, { id: 'total', title: 'Total', type: 'formula' }]}
        rows={rows.map((row) => ({ ...row, cells: { ...row.cells, total: { value: { kind: 'formatted-number', format: 'currency', currency: 'BRL', value: 70_000 } } } }))}
        onRowOrderChange={() => undefined}
        labels={{ rowActions: 'Ações da página' }}
      />,
    )

    const handle = screen.getAllByRole('button', { name: 'Ações da página' })[0]
    const sourceRow = handle.closest<HTMLElement>('[role="row"]')!
    vi.spyOn(sourceRow, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 32, 292, 34))
    const pointerDown = new MouseEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      button: 0,
      buttons: 1,
      clientX: 10,
      clientY: 10,
    })
    Object.defineProperties(pointerDown, {
      isPrimary: { value: true },
      pointerId: { value: 1 },
    })
    fireEvent(handle, pointerDown)
    fireEvent(
      document,
      new MouseEvent('pointermove', {
        bubbles: true,
        cancelable: true,
        buttons: 1,
        clientX: 10,
        clientY: 20,
      }),
    )

    await waitFor(() => expect(document.querySelector('[data-row-drag-overlay]')).not.toBeNull())
    const overlay = document.querySelector('[data-row-drag-overlay]')!
    expect(overlay.textContent).toMatch(/R\$\s*700,00/)
    expect(overlay.textContent).not.toContain('formatted-number')
    expect(overlay.querySelector('button, input')).toBeNull()
    expect(sourceRow.querySelector('[data-drag-placeholder]')).not.toBeNull()
    expect(sourceRow.style.width).toBe('292px')
    expect(sourceRow.style.height).toBe('34px')
    fireEvent(
      document,
      new MouseEvent('pointerup', {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 10,
        clientY: 20,
      }),
    )

    // O click nativo acontece imediatamente depois do pointerup. Dispará-lo
    // antes de esperar o React retirar o overlay evita que uma suíte sob carga
    // ultrapasse artificialmente os 50 ms do listener capture do PointerSensor.
    fireEvent.click(handle)
    await waitFor(() => expect(document.querySelector('[data-row-drag-overlay]')).toBeNull())
    expect(sourceRow.querySelector('[data-drag-placeholder]')).toBeNull()
    expect(sourceRow.style.width).toBe('')
    expect(sourceRow.style.height).toBe('')
    expect(screen.queryByRole('menu')).toBeNull()

    // O PointerSensor conserva por 50 ms o listener capture que engole o
    // click nativo pós-drop. Espere a limpeza para não contaminar o teste
    // seguinte com um listener global ainda ativo. Desmonte primeiro para que
    // loaders assíncronos de ícone não sobrevivam ao ambiente do arquivo.
    cleanup()
    await new Promise((resolve) => setTimeout(resolve, 60))
  })

  it('só exclui após o segundo clique no ícone triangle-alert', () => {
    const onDeleteRow = vi.fn()
    render(
      <TableView
        columns={columns}
        rows={[rows[0]]}
        onDeleteRow={onDeleteRow}
        labels={{
          rowActions: 'Ações da página',
          confirmMoveToTrash: 'Confirmar página na lixeira',
        }}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Ações da página' }))
    expect(screen.getByRole('separator')).not.toBeNull()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Mover para lixeira' }))
    expect(onDeleteRow).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Confirmar página na lixeira' }))
    expect(onDeleteRow).toHaveBeenCalledWith('row-1')
  })
})

describe('TableView — lixeira da seleção no header', () => {
  const columns = [{ id: 'name', title: 'Nome', type: 'text' as const }]
  const rows = [
    { id: 'row-1', cells: { name: { value: 'Ana' } } },
    { id: 'row-2', cells: { name: { value: 'Bia' } } },
    { id: 'row-3', cells: { name: { value: 'Caio' } } },
  ]
  const trigger = 'Mover selecionadas para lixeira (2)'

  it('limpa a seleção paginada fora da janela e após confirmação da exclusão', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(320)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(320)
    const page = (visible: typeof rows, deletedRowIds?: string[]): DatabasePagination => ({
      projection: { version: 1, kind: 'table', pageId: 'root', viewId: 'view', queryKey: 'query', orderRevision: 1, total: 3, windows: [] },
      streams: { root: { scope: { type: 'root' }, rows: visible, total: 3, hasNextPage: false,
        hasPreviousPage: false, isFetching: false, beforeHeight: 0, afterHeight: 0 } },
      loadNext: vi.fn(), loadPrevious: vi.fn(), ensureScope: vi.fn(), setScope: vi.fn(), loading: false, deletedRowIds,
    })
    const onSelectionChange = vi.fn()
    const props = { columns, onSelectionChange, onDeleteRows: vi.fn() }
    const { rerender } = render(<TableView {...props} rows={[rows[0]]} pagination={page([rows[0]])} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar linha' }))
    rerender(<TableView {...props} rows={[rows[1]]} pagination={page([rows[1]])} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Limpar seleção' }))
    expect(onSelectionChange).toHaveBeenLastCalledWith([])
    expect(screen.queryByRole('checkbox', { name: 'Limpar seleção' })).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar linha' }))
    rerender(<TableView {...props} rows={[rows[2]]} pagination={page([rows[2]], ['row-2'])} />)
    expect(onSelectionChange).toHaveBeenLastCalledWith([])
    expect(screen.queryByRole('button', { name: /Mover selecionadas/ })).toBeNull()
  })

  it('só oferece a ação com seleção e handler autorizado', () => {
    const { rerender } = render(<TableView columns={columns} rows={rows} onDeleteRows={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Mover selecionadas/ })).toBeNull()
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Selecionar linha' })[0])
    expect(screen.getByRole('button', { name: /Mover selecionadas/ })).not.toBeNull()
    rerender(<TableView columns={columns} rows={rows} />)
    expect(screen.queryByRole('button', { name: /Mover selecionadas/ })).toBeNull()
  })

  it('um clique pede confirmação ao host e exclui exatamente as selecionadas, incluindo todas via header', async () => {
    const onDeleteRows = vi.fn()
    const onConfirmRowsTrash = vi.fn(async () => true)
    render(<TableView columns={columns} rows={rows} onDeleteRows={onDeleteRows} onConfirmRowsTrash={onConfirmRowsTrash} />)
    const checkboxes = screen.getAllByRole('checkbox', { name: 'Selecionar linha' })
    fireEvent.click(checkboxes[0])
    fireEvent.click(checkboxes[2])
    fireEvent.click(screen.getByRole('button', { name: trigger }))
    expect(screen.queryByRole('menu')).toBeNull()
    expect(onConfirmRowsTrash).toHaveBeenCalledExactlyOnceWith(2)
    await waitFor(() => expect(onDeleteRows).toHaveBeenCalledExactlyOnceWith(['row-1', 'row-3']))

    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todas' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mover selecionadas para lixeira (3)' }))
    expect(onConfirmRowsTrash).toHaveBeenLastCalledWith(3)
    await waitFor(() => expect(onDeleteRows).toHaveBeenLastCalledWith(['row-1', 'row-2', 'row-3']))
  })

  it('responder "Não" não exclui; durante o envio a ação fica bloqueada', async () => {
    const onDeleteRows = vi.fn()
    const onConfirmRowsTrash = vi.fn(async () => false)
    const props = { columns, rows, onDeleteRows, onConfirmRowsTrash }
    const { rerender } = render(<TableView {...props} />)
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Selecionar linha' })[0])
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Selecionar linha' })[1])
    fireEvent.click(screen.getByRole('button', { name: trigger }))
    await waitFor(() => expect(screen.getByRole('button', { name: trigger }).hasAttribute('disabled')).toBe(false))
    expect(onDeleteRows).not.toHaveBeenCalled()
    rerender(<TableView {...props} deletingRows />)
    expect(screen.getByRole('button', { name: trigger }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: trigger }))
    expect(onConfirmRowsTrash).toHaveBeenCalledTimes(1)
  })

  it('sem confirmação injetada pelo host, pergunta pelo window.confirm', async () => {
    const onDeleteRows = vi.fn()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<TableView columns={columns} rows={rows} onDeleteRows={onDeleteRows} />)
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Selecionar linha' })[0])
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Selecionar linha' })[1])
    fireEvent.click(screen.getByRole('button', { name: trigger }))
    expect(confirm).toHaveBeenCalledExactlyOnceWith('Deseja mover para lixeira os 2 itens selecionados?')
    await waitFor(() => expect(onDeleteRows).toHaveBeenCalledExactlyOnceWith(['row-1', 'row-2']))
    confirm.mockRestore()
  })

  it('preserva selecionadas as linhas que não foram removidas pela API', async () => {
    const onDeleteRows = vi.fn()
    const onSelectionChange = vi.fn()
    const { rerender } = render(<TableView columns={columns} rows={rows} onDeleteRows={onDeleteRows} onSelectionChange={onSelectionChange} />)
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Selecionar linha' })[0])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todas' }))
    rerender(<TableView columns={columns} rows={[rows[1]]} onDeleteRows={onDeleteRows} onSelectionChange={onSelectionChange} />)
    await waitFor(() => expect(onSelectionChange).toHaveBeenLastCalledWith(['row-2']))
    expect(screen.getByRole('checkbox', { name: 'Selecionar linha' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('button', { name: 'Mover selecionadas para lixeira (1)' })).not.toBeNull()
  })
})

describe('TableView — agrupamento e seleção visível', () => {
  const columns = [
    { id: 'name', title: 'Nome', type: 'text' as const },
    { id: 'area', title: 'Área', type: 'text' as const },
  ]

  it('mantém a célula de controles fixa em linhas agrupadas e não ativa sortable', () => {
    render(
      <TableView
        columns={columns}
        rows={[
          { id: '1', cells: { name: { value: 'Ana' }, area: { value: 'Admin' } } },
        ]}
        groupBy={['area']}
        onRowOrderChange={() => undefined}
      />,
    )

    const row = screen.getAllByRole('row')[1]
    const controlCell = row.querySelector('[role="cell"]') as HTMLElement
    const drag = screen.getByRole('button', { name: 'Ações da página' })
    expect(row.className).toContain('h-9')
    expect(controlCell.style.paddingLeft).toBe('')
    expect(controlCell.className).toContain('w-28')
    expect(controlCell.className).toContain('min-w-28')
    expect(controlCell.className).toContain('max-w-28')
    expect(drag.hasAttribute('aria-describedby')).toBe(false)
  })

  it('remove da seleção ids que um filtro tirou da lista visível', async () => {
    const onSelectionChange = vi.fn()
    const rows = [
      { id: '1', cells: { name: { value: 'Ana' }, area: { value: 'Admin' } } },
      { id: '2', cells: { name: { value: 'Bia' }, area: { value: 'Tech' } } },
    ]
    const { rerender } = render(
      <TableView
        columns={columns}
        rows={rows}
        onSelectionChange={onSelectionChange}
      />,
    )
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Selecionar linha' })[0])
    await waitFor(() => expect(onSelectionChange).toHaveBeenLastCalledWith(['1']))

    rerender(
      <TableView
        columns={columns}
        rows={[rows[1]]}
        onSelectionChange={onSelectionChange}
      />,
    )
    await waitFor(() => expect(onSelectionChange).toHaveBeenLastCalledWith([]))
  })

  it('usa a ordem visual achatada dos grupos na seleção com Shift', async () => {
    const onSelectionChange = vi.fn()
    render(
      <TableView
        columns={columns}
        rows={[
          { id: '1', cells: { name: { value: 'Ana' }, area: { value: 'A' } } },
          { id: '2', cells: { name: { value: 'Bia' }, area: { value: 'B' } } },
          { id: '3', cells: { name: { value: 'Caio' }, area: { value: 'A' } } },
        ]}
        groupBy={['area']}
        onSelectionChange={onSelectionChange}
      />,
    )

    const checkboxes = screen.getAllByRole('checkbox', { name: 'Selecionar linha' })
    fireEvent.click(checkboxes[0])
    fireEvent.click(checkboxes[1], { shiftKey: true })

    await waitFor(() => expect(onSelectionChange).toHaveBeenLastCalledWith(['1', '3']))
  })
})

describe('TableView — zebra', () => {
  it('usa contrast nas linhas visuais ímpares, começando pela primeira', () => {
    render(
      <TableView
        columns={[{ id: 'column-1', title: 'Nome', type: 'text' }]}
        rows={[
          { id: 'row-1', cells: { 'column-1': { value: 'Primeira' } } },
          { id: 'row-2', cells: { 'column-1': { value: 'Segunda' } } },
        ]}
      />,
    )

    const [, firstRow, secondRow] = screen.getAllByRole('row')

    expect(firstRow.className).toContain('bg-contrast')
    expect(secondRow.className).toContain('bg-background')
  })
})

describe('TableView — resize suave', () => {
  it('coalesce previews por frame e persiste a última largura no pointerup', () => {
    const onColumnWidthPreview = vi.fn()
    const onColumnWidthChange = vi.fn()
    const frames: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback)
      return frames.length
    })
    const cancelFrame = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined)

    render(
      <TableView
        columns={[{ id: 'column-1', title: 'Nome', type: 'text' }]}
        rows={[]}
        onColumnWidthPreview={onColumnWidthPreview}
        onColumnWidthChange={onColumnWidthChange}
        labels={{ resizeColumn: 'Redimensionar coluna' }}
      />,
    )

    const handle = screen.getByRole('separator', { name: 'Redimensionar coluna' })
    Object.defineProperties(handle, {
      setPointerCapture: { value: vi.fn() },
      releasePointerCapture: { value: vi.fn() },
    })

    fireEvent(handle, new MouseEvent('pointerdown', { bubbles: true, clientX: 100 }))
    fireEvent(handle, new MouseEvent('pointermove', { bubbles: true, clientX: 140 }))
    fireEvent(handle, new MouseEvent('pointermove', { bubbles: true, clientX: 180 }))

    expect(onColumnWidthPreview).not.toHaveBeenCalled()
    expect(frames).toHaveLength(1)
    frames[0](0)
    expect(onColumnWidthPreview).toHaveBeenLastCalledWith('column-1', 256)

    fireEvent(handle, new MouseEvent('pointermove', { bubbles: true, clientX: 200 }))
    fireEvent(handle, new MouseEvent('pointerup', { bubbles: true, clientX: 200 }))

    expect(cancelFrame).toHaveBeenCalledWith(2)
    expect(onColumnWidthPreview).toHaveBeenLastCalledWith('column-1', 276)
    expect(onColumnWidthChange).toHaveBeenCalledWith({ 'column-1': 276 })
  })
})

describe('TableView — adição guiada', () => {
  it('desabilita a adição de coluna durante HTTP e mantém a adição de linha disponível', () => {
    const onAddColumn = vi.fn()
    const onAddRow = vi.fn()
    const props = { columns: [{ id: 'column-1', title: 'Nome', type: 'text' as const }], rows: [], onAddColumn, onAddRow }
    const { rerender } = render(<TableView {...props} addingColumn />)
    const button = screen.getByRole('button', { name: 'Adicionar coluna' })
    expect(button).toHaveProperty('disabled', true)
    expect(button.getAttribute('aria-busy')).toBe('true')
    fireEvent.click(button)
    expect(onAddColumn).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar linha' }))
    expect(onAddRow).toHaveBeenCalledOnce()
    rerender(<TableView {...props} addingColumn={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar coluna' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'text' }))
    expect(onAddColumn).toHaveBeenCalledWith('text')
  })

  it('expõe os dois eixos como botões e encaminha os cliques', () => {
    const onAddRow = vi.fn()
    const onAddColumn = vi.fn()

    render(
      <TableView
        columns={[{ id: 'column-1', title: 'Nome', type: 'text' }]}
        rows={[]}
        onAddRow={onAddRow}
        onAddColumn={onAddColumn}
        labels={{ addRow: 'Nova linha', addColumn: 'Nova coluna' }}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Nova linha' }))
    fireEvent.click(screen.getByRole('button', { name: 'Nova coluna' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'text' }))

    expect(onAddRow).toHaveBeenCalledOnce()
    expect(onAddColumn).toHaveBeenCalledWith('text')
    expect(
      screen.getByRole('table').contains(screen.getByRole('button', { name: 'Nova linha' })),
    ).toBe(false)
    expect(
      screen.getByRole('table').contains(screen.getByRole('button', { name: 'Nova coluna' })),
    ).toBe(false)

    const guidedControls = screen
      .getByRole('button', { name: 'Nova linha' })
      .closest<HTMLElement>('[data-guided-add-controls]')
    if (!guidedControls) throw new Error('Moldura dos controles guiados não renderizada')
    expect(guidedControls.className).toContain('gap-2')
    expect(screen.getByRole('table').className).toContain('rounded-xl')
    expect(screen.getByRole('button', { name: 'Nova linha' }).className).toContain('rounded-xl')
    expect(screen.getByRole('button', { name: 'Nova coluna' }).className).toContain('rounded-xl')
  })

  it('faz o indicador acompanhar e limitar o ponteiro no eixo do trilho', () => {
    render(
      <TableView
        columns={[{ id: 'column-1', title: 'Nome', type: 'text' }]}
        rows={[]}
        onAddRow={() => undefined}
        onAddColumn={() => undefined}
        labels={{ addRow: 'Nova linha', addColumn: 'Nova coluna' }}
      />,
    )

    const rowControl = screen.getByRole('button', { name: 'Nova linha' })
    const columnControl = screen.getByRole('button', { name: 'Nova coluna' })
    const rowIndicator = rowControl.querySelector<HTMLElement>('[data-guided-add-indicator]')
    const columnIndicator = columnControl.querySelector<HTMLElement>('[data-guided-add-indicator]')

    expect(rowControl.className).toContain('dark:hover:bg-contrast')
    expect(columnControl.className).toContain('dark:hover:bg-contrast')
    expect(rowIndicator?.style.left).toBe('14px')
    expect(columnIndicator?.style.top).toBe('14px')

    vi.spyOn(rowControl, 'getBoundingClientRect').mockReturnValue({
      left: 10,
      top: 20,
      width: 200,
      height: 36,
      right: 210,
      bottom: 56,
      x: 10,
      y: 20,
      toJSON: () => ({}),
    })
    vi.spyOn(columnControl, 'getBoundingClientRect').mockReturnValue({
      left: 210,
      top: 20,
      width: 36,
      height: 160,
      right: 246,
      bottom: 180,
      x: 210,
      y: 20,
      toJSON: () => ({}),
    })

    fireEvent(rowControl, new MouseEvent('pointermove', { bubbles: true, clientX: 90, clientY: 38 }))
    fireEvent(
      columnControl,
      new MouseEvent('pointermove', { bubbles: true, clientX: 228, clientY: 999 }),
    )

    expect(rowIndicator?.style.left).toBe('80px')
    expect(columnIndicator?.style.top).toBe('146px')

    fireEvent.pointerLeave(rowControl)
    fireEvent.pointerLeave(columnControl)
    expect(rowIndicator?.style.left).toBe('14px')
    expect(columnIndicator?.style.top).toBe('14px')
  })
})

describe('TableView — virtual scroller', () => {
  it('sincroniza o scroll flutuante e some quando a barra real chega à viewport', () => {
    let tableBottom = 900
    const frames: FrameRequestCallback[] = []

    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(500)
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback)
      return frames.length
    })
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.hasAttribute('data-table-scroll-viewport') ? 300 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.hasAttribute('data-table-scroll-viewport') || this.classList.contains('w-max')
        ? 700
        : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains('w-max') ? 700 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.hasAttribute('data-table-scroll-viewport')) {
        return {
          left: 80,
          top: 100,
          width: 300,
          height: tableBottom - 100,
          right: 380,
          bottom: tableBottom,
          x: 80,
          y: 100,
          toJSON: () => ({}),
        }
      }
      return {
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        right: 0,
        bottom: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }
    })

    render(
      <TableView
        columns={[
          { id: 'column-1', title: 'Nome', type: 'text' },
          { id: 'column-2', title: 'Descrição', type: 'text' },
        ]}
        rows={[]}
      />,
    )

    const table = screen.getByRole('table') as HTMLDivElement
    const virtualScroller = document.querySelector<HTMLDivElement>('[data-virtual-scroller]')
    expect(virtualScroller).not.toBeNull()
    expect(virtualScroller?.style.left).toBe('80px')
    expect(virtualScroller?.style.width).toBe('300px')

    if (!virtualScroller) throw new Error('Virtual scroller não renderizado')
    fireEvent.scroll(virtualScroller, { target: { scrollLeft: 120 } })
    expect(table.scrollLeft).toBe(120)

    fireEvent.scroll(table, { target: { scrollLeft: 48 } })
    expect(virtualScroller.scrollLeft).toBe(48)

    tableBottom = 480
    fireEvent(window, new Event('resize'))
    act(() => frames.shift()?.(0))

    expect(document.querySelector('[data-virtual-scroller]')).toBeNull()
  })
})
