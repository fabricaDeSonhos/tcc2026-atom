import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { CellEditorProps, HeaderCol } from '../../types'
import { CheckboxCellEditor } from './CheckboxCellEditor'
import { DateCellEditor } from './DateCellEditor'
import { NumericCellEditor } from './NumericCellEditor'
import { SelectCellEditor } from './SelectCellEditor'
import { TextCellEditor } from './TextCellEditor'

afterEach(cleanup)

const ROW = '01KXVZ0000ROW000000000001'
const col = (type: NonNullable<HeaderCol['type']>, title: string, extra: Partial<HeaderCol> = {}): HeaderCol =>
  ({ id: `01KXVZ0000COLUMN${type.toUpperCase().padEnd(10, '0').slice(0, 10)}`, title, type, ...extra })

const cases: Array<[string, (props: Pick<CellEditorProps, 'appearance'>) => React.ReactElement, string]> = [
  ['text', (p) => <TextCellEditor {...p} multiline={p.appearance === 'text'} column={col('text', 'Notas')} rowId={ROW} value="Levar o roteiro" onCommit={vi.fn()} />, 'textbox'],
  ['numeric', (p) => <NumericCellEditor {...p} column={col('numeric', 'Pontos')} rowId={ROW} value={8} onCommit={vi.fn()} />, 'textbox'],
  ['date', (p) => <DateCellEditor {...p} column={col('date', 'Data')} rowId={ROW} value="2026-12-08T00:00:00.000Z" onCommit={vi.fn()} />, 'button'],
  ['select', (p) => <SelectCellEditor {...p} column={col('select', 'Status', { options: [{ id: '01KXVZ0000OPTION00000001', label: 'A fazer', color: 'blue' }] })}
    rowId={ROW} value="01KXVZ0000OPTION00000001" onCommit={vi.fn()} />, 'button'],
]
const nameOf = (type: string) => ({ text: 'Notas', numeric: 'Pontos', date: 'Data', select: 'Status' })[type]!

describe('appearance dos editores de célula', () => {
  it.each(cases)('%s: "cell" mantém o padding da célula da tabela', (type, renderEditor, role) => {
    render(renderEditor({}))
    const field = screen.getByRole(role, { name: nameOf(type) })
    expect(field.className).toMatch(/\bpx-2\.5\b|\bmin-h-8\b|\bh-8\b|\bpy-1\.5\b/)
  })

  it.each(cases)('%s: "text" ocupa o box do valor em leitura (uma linha, sem moldura nem padding)', (type, renderEditor, role) => {
    render(renderEditor({ appearance: 'text' }))
    const classes = screen.getByRole(role, { name: nameOf(type) }).className.split(/\s+/)
    expect(classes).toEqual(expect.arrayContaining(['min-h-6', 'px-0', 'border-0']))
    expect(classes).not.toEqual(expect.arrayContaining(['px-2.5']))
    expect(classes).not.toEqual(expect.arrayContaining(['h-8']))
    expect(classes).not.toEqual(expect.arrayContaining(['min-h-8']))
  })

  it('checkbox "text" repete o desenho da leitura (marcador + Sim/Não) e continua clicável', () => {
    const onCommit = vi.fn()
    render(<CheckboxCellEditor appearance="text" column={col('checkbox', 'Pronto')} rowId={ROW} value onCommit={onCommit} />)
    expect(screen.getByText('Sim')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pronto' }))
    expect(onCommit).toHaveBeenCalledWith(false)
  })

  it('checkbox "cell" continua só com o marcador centralizado', () => {
    render(<CheckboxCellEditor column={col('checkbox', 'Pronto')} rowId={ROW} value onCommit={vi.fn()} />)
    expect(screen.queryByText('Sim')).toBeNull()
  })
})
