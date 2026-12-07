import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { TextInput } from './TextInput'

afterEach(() => cleanup())

describe('TextInput — cor de erro por superfície', () => {
  it('permite sobrescrever mensagem e input depois da paleta padrão', () => {
    render(
      <TextInput
        label="E-mail"
        value="inválido"
        onChange={() => undefined}
        errorMessage="E-mail inválido"
        inputClassName="border-light-500"
        errorClassName="text-p-red-300"
        errorInputClassName="border-p-red-300 focus-visible:ring-p-red-300/30"
      />,
    )

    expect(screen.getByRole('alert').className).toContain('text-p-red-300')
    expect(screen.getByRole('alert').className).not.toContain('dark:text-p-red-400')
    expect(screen.getByRole('textbox').className).toContain('border-p-red-300')
    expect(screen.getByRole('textbox').className).not.toContain('border-light-500')
    expect(screen.getByRole('textbox').className).not.toContain('dark:border-p-red-500')
  })
})

describe('TextInput — campo numérico', () => {
  it('aplica o passo e os limites e realimenta o valor controlado', () => {
    function Counter() {
      const [value, setValue] = useState('0')
      return <TextInput type="number" label="Quantidade" value={value} min={-1} max={0.25} step={0.25}
        onChange={(event) => setValue(event.target.value)} />
    }
    render(<Counter />)
    const input = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Quantidade' })
    const increase = screen.getByRole('button', { name: 'Aumentar valor' })
    const decrease = screen.getByRole('button', { name: 'Diminuir valor' })
    fireEvent.click(increase)
    fireEvent.click(increase)
    expect(input.value).toBe('0.25')
    expect(document.activeElement).toBe(input)
    fireEvent.click(decrease)
    fireEvent.click(decrease)
    expect(input.value).toBe('-0.25')
  })

  it('envia o valor alterado pelo controle no formulário', async () => {
    const onSubmit = vi.fn()
    function CounterForm() {
      const methods = useForm({ defaultValues: { amount: '2' } })
      return <FormProvider {...methods}>
        <form onSubmit={methods.handleSubmit(onSubmit)}>
          <TextInput type="number" name="amount" label="Quantidade" />
          <button type="submit">Enviar</button>
        </form>
      </FormProvider>
    }
    render(<CounterForm />)
    fireEvent.click(screen.getByRole('button', { name: 'Aumentar valor' }))
    expect(onSubmit).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(onSubmit.mock.calls[0]?.[0]).toEqual({ amount: '3' }))
  })
})
