import { useEffect, useState } from 'react'
import { IconPicker, Switch, type IconPickerLabels } from 'cubs-components'
import { SelectInput, TextInput } from 'cubs-components/forms'

import { DEFAULT_FORM_RATING, DEFAULT_LONG_TEXT_LIMIT, MAX_LONG_TEXT_LIMIT, formInputFieldFromColumn, parseFormFieldPresentation } from '../formView'
import type { FormFieldPresentation, HeaderCol } from '../types'

const iconPickerLabels: IconPickerLabels = {
  choose: 'Escolher ícone', search: 'Buscar ícone', empty: 'Nenhum ícone encontrado',
  loading: 'Carregando ícones…', loadMore: 'Carregar mais',
}

function RatingSettings({ value, onChange }: {
  value: Extract<FormFieldPresentation, { control: 'rating' }>
  onChange: (value: FormFieldPresentation) => void
}) {
  const [min, setMin] = useState(String(value.min))
  const [max, setMax] = useState(String(value.max))
  useEffect(() => { setMin(String(value.min)); setMax(String(value.max)) }, [value.min, value.max])
  const range = min.trim() && max.trim()
    ? parseFormFieldPresentation({ ...value, min: Number(min), max: Number(max) }) : undefined
  const commit = () => {
    if (range?.control === 'rating' && (range.min !== value.min || range.max !== value.max)) onChange(range)
  }
  return <>
    <div className="grid grid-cols-2 gap-2" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) commit()
    }}>
      <TextInput type="number" label="Nota mínima" value={min} onChange={(event) => setMin(event.target.value)} />
      <TextInput type="number" label="Nota máxima" value={max} onChange={(event) => setMax(event.target.value)} />
      {!range && <p role="alert" className="col-span-2 text-xs text-p-red">Use números inteiros e até 20 opções por escala.</p>}
    </div>
    <IconPicker label="Ícone da avaliação" labels={iconPickerLabels} value={value.icon}
      onValueChange={(icon) => onChange({ ...(range?.control === 'rating' ? range : value), icon })} />
  </>
}

function LongTextLimit({ value, onChange }: { value: number; onChange: (limit: number) => void }) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const limit = Number(draft)
  const valid = Number.isInteger(limit) && limit >= 1 && limit <= MAX_LONG_TEXT_LIMIT
  return <TextInput type="number" label="Máximo de caracteres" value={draft}
    min={1} max={MAX_LONG_TEXT_LIMIT} step={1}
    errorMessage={valid ? undefined : 'Use um número inteiro de 1 a 10.000.'}
    onChange={(event) => setDraft(event.target.value)}
    onBlur={() => { if (valid && limit !== value) onChange(limit) }}
    onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }} />
}

export function FormFieldPresentationSettings({ column, presentation, required, onRequiredChange, onChange }: {
  column: HeaderCol
  presentation?: FormFieldPresentation
  required?: boolean
  onRequiredChange?: (required: boolean) => void
  onChange?: (value?: FormFieldPresentation) => void
}) {
  const numeric = column.type === 'numeric'
  const multiple = column.type === 'multi-select'
  const value = formInputFieldFromColumn(column, presentation).presentation
  const longText = value?.control === 'textarea'
  return <div className="grid gap-3">
    {(column.type ?? 'text') === 'text' && onChange && <>
      <Switch label="Texto longo" checked={longText} onCheckedChange={(enabled) => onChange(enabled
        ? { control: 'textarea', maxLength: DEFAULT_LONG_TEXT_LIMIT } : undefined)} />
      {longText && <LongTextLimit value={value.maxLength} onChange={(maxLength) => onChange({ control: 'textarea', maxLength })} />}
    </>}
    {onChange && (numeric || multiple || column.type === 'select') && <SelectInput label="Como responder" aria-label={`Como responder a ${column.title}`}
      value={value?.control ?? 'default'}
      options={[
        { value: 'default', label: numeric ? 'Digitar um número' : 'Lista suspensa' },
        numeric ? { value: 'rating', label: 'Avaliação visual' }
          : multiple ? { value: 'checkboxes', label: 'Caixas de seleção' } : { value: 'radio', label: 'Botões de opção' },
      ]}
      onValueChange={(control) => onChange(control === 'rating' ? DEFAULT_FORM_RATING
        : control === 'radio' || control === 'checkboxes' ? { control } : undefined)} />}
    {value?.control === 'rating' && onChange && <RatingSettings value={value} onChange={onChange} />}
    {onRequiredChange && <Switch label="Preenchimento obrigatório" checked={required} onCheckedChange={onRequiredChange} />}
  </div>
}
