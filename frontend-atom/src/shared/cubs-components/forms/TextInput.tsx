import { Icon } from '@iconify/react'
import { useId, useRef, type ComponentProps, type ReactNode } from 'react'
import { useFormContext, type RegisterOptions } from 'react-hook-form'

import { applyMask, type MaskName } from '../lib/masks'
import { PALETTE } from '../lib/palette'
import { cn } from '../lib/utils'
import { INPUT_CLASSES, INPUT_HEIGHTS, type InputSize } from './inputStyles'

/**
 * Superfície onde o campo está pousado — decide o par fundo/borda.
 *
 * `contrast` usa `divider-contrast` e NÃO `divider` de propósito: sobre
 * `bg-contrast` os dois tokens de superfície/divisor se aproximam e a borda
 * sumiria nos dois temas. É o par que a sidebar já usa para superfície elevada.
 *
 * `plain` é o campo SEM cara de campo: borda transparente (o layout não pula),
 * sem fundo e sem anel de focus — para inputs embutidos onde o chrome de
 * formulário atrapalha (a célula editável da tabela). O caller é quem dá o
 * affordance de edição (hover da célula, cursor).
 */
type TextInputSurface = 'background' | 'contrast' | 'plain'

const SURFACES: Record<TextInputSurface, string> = {
  background: 'border-divider bg-background',
  contrast: 'border-divider-contrast bg-contrast',
  plain: 'border-transparent bg-transparent focus-visible:border-transparent focus-visible:ring-0',
}

interface TextInputBaseProps extends Omit<ComponentProps<'input'>, 'name' | 'size'> {
  /** Rótulo visível. Sem ele, passe `aria-label` — o campo precisa de nome. */
  label?: string
  /** Máscara aplicada enquanto digita (./lib/masks). */
  mask?: MaskName
  /** Altura do campo. Padrão: `md`. */
  size?: InputSize
  /** Par fundo/borda conforme a superfície de trás. Padrão: `background`. */
  surface?: TextInputSurface
  /** Conteúdo fixo à esquerda dentro do campo (ícone). Não recebe clique. */
  startAdornment?: ReactNode
  /** Conteúdo fixo à direita dentro do campo (botão limpar, unidade...). */
  endAdornment?: ReactNode
  /** Classe do `<input>`; a `className` vai no container. */
  inputClassName?: string
  /** Sobrescreve a cor da mensagem de erro para a superfície do caller. */
  errorClassName?: string
  /** Classes aplicadas ao input somente enquanto houver erro. */
  errorInputClassName?: string
}

interface TextInputViewProps extends TextInputBaseProps {
  /** Mensagem de erro a exibir (modo state); no modo form vem do RHF. */
  errorMessage?: string
}

/** Input visual, sempre controlado pelos props que recebe. */
function TextInputView({
  label,
  mask,
  errorMessage,
  size = 'md',
  surface = 'background',
  startAdornment,
  endAdornment,
  className,
  inputClassName,
  errorClassName,
  errorInputClassName,
  onChange,
  ...props
}: TextInputViewProps) {
  const fieldRef = useRef<HTMLSpanElement>(null)
  const generatedId = useId()
  const isNumber = props.type === 'number'
  const hasStepper = isNumber && props.step !== 'any'
  const separateLabel = hasStepper && Boolean(label)
  const inputId = props.id ?? (separateLabel ? generatedId : undefined)
  const stepValue = (direction: 'up' | 'down') => {
    const input = fieldRef.current?.querySelector<HTMLInputElement>(':scope > input')
    if (!input || input.disabled || input.readOnly) return
    input.focus()
    const previous = input.value
    if (direction === 'up') input.stepUp()
    else input.stepDown()
    if (input.value !== previous) input.dispatchEvent(new Event('input', { bubbles: true }))
  }

  const field = (
    <span ref={fieldRef} className="relative flex items-center">
      {startAdornment && (
        <span className="pointer-events-none absolute left-2.5 flex shrink-0 items-center">
          {startAdornment}
        </span>
      )}
      <input
        {...props}
        id={inputId}
        onChange={(event) => {
          // A máscara re-formata o valor ANTES de o handler (state ou RHF) ler.
          if (mask) {
            event.target.value = applyMask(mask, event.target.value)
          }
          onChange?.(event)
        }}
        // `errorMessage` (modo form/state) força inválido; na ausência dele,
        // respeita um `aria-invalid` explícito das props (ex.: a célula da
        // tabela marca erro sem uma mensagem inline).
        aria-invalid={errorMessage ? true : props['aria-invalid']}
        className={cn(
          INPUT_CLASSES,
          // O ring base vem ANTES da superfície de propósito: é o que permite
          // ao `plain` anulá-lo com `ring-0` (o tailwind-merge fica com o
          // ÚLTIMO conflito — se o ring-2 viesse depois, engoliria o ring-0 e
          // a "edição discreta" ganharia anel de focus).
          INPUT_HEIGHTS[size],
          SURFACES[surface],
          startAdornment && 'pl-8',
          endAdornment && 'pr-8',
          isNumber && '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
          hasStepper && (endAdornment ? 'pr-16' : 'pr-10'),
          'placeholder:text-dark-100 dark:placeholder:text-light-900',
          // O "x" nativo do WebKit duplicaria um botão de limpar passado como
          // endAdornment. Só afeta type="search".
          '[&::-webkit-search-cancel-button]:hidden',
          inputClassName,
          errorMessage &&
            (errorInputClassName ??
              cn(PALETTE.red.border, 'focus-visible:ring-rose-300 dark:focus-visible:ring-rose-500')),
        )}
      />
      {(endAdornment || hasStepper) && (
        <span className="absolute right-2 flex shrink-0 items-center gap-1.5">
          {endAdornment}
          {hasStepper && (
            <span className="grid overflow-hidden rounded border border-divider bg-background text-foreground/70 divide-y divide-divider">
              {(['up', 'down'] as const).map((direction) => (
                <button
                  key={direction}
                  type="button"
                  tabIndex={-1}
                  disabled={props.disabled || props.readOnly}
                  aria-label={direction === 'up' ? 'Aumentar valor' : 'Diminuir valor'}
                  className="grid h-3 w-6 cursor-pointer place-items-center hover:bg-active hover:text-foreground disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => stepValue(direction)}
                >
                  <Icon icon={`lucide:chevron-${direction}`} className="size-3" aria-hidden="true" />
                </button>
              ))}
            </span>
          )}
        </span>
      )}
    </span>
  )

  const body = (
    <>
      {separateLabel ? <label htmlFor={inputId}>{label}</label> : label}
      {field}
      {errorMessage && (
        <span
          role="alert"
          className={cn('text-xs font-normal', errorClassName ?? PALETTE.red.text)}
        >
          {errorMessage}
        </span>
      )}
    </>
  )

  const stack = cn('flex flex-col gap-1 text-sm font-medium', className)

  // Os botões do campo numérico ficam fora do label associado ao input.
  return label && !separateLabel ? <label className={stack}>{body}</label> : <div className={stack}>{body}</div>
}

/** Versão ligada ao react-hook-form (via `name` + contexto do <FormProvider>). */
interface FormTextInputProps extends TextInputBaseProps {
  name: string
  rules?: RegisterOptions
}
function FormTextInput({ name, rules, onChange, ...rest }: FormTextInputProps) {
  const {
    register,
    formState: { errors },
  } = useFormContext()

  const registration = register(name, rules)
  const fieldError = errors[name]
  const message = typeof fieldError?.message === 'string' ? fieldError.message : undefined

  return (
    <TextInputView
      {...rest}
      {...registration}
      errorMessage={message}
      onChange={(event) => {
        void registration.onChange(event)
        onChange?.(event)
      }}
    />
  )
}

/**
 * Input de texto dual-mode — o mesmo componente nos dois fluxos do projeto:
 *
 *  • via FORM (react-hook-form): dentro de <FormProvider>, se registra sozinho.
 *    <TextInput name="cpf" label="..." mask="cpf" rules={...} />
 *  • via STATE: controlado à mão.
 *    <TextInput label="..." value={valor} onChange={(e) => setValor(e.target.value)}
 *      errorMessage={erro} />
 *
 * `name` presente = modo form (exige <FormProvider> acima). Sem `name`, é um
 * input controlado comum (value/onChange), com `errorMessage` opcional.
 *
 * `size`, `surface` e os adornos existem para que campos sem cara de
 * formulário — a busca da topbar, por exemplo — sejam ESTE componente, e não
 * um `<input>` avulso com classes copiadas.
 */
export interface TextInputProps extends TextInputBaseProps {
  /** Modo form: nome do campo no react-hook-form. */
  name?: string
  /** Modo form: regras de validação (validators do app). */
  rules?: RegisterOptions
  /** Modo state: mensagem de erro a exibir. */
  errorMessage?: string
}

export function TextInput({ name, rules, errorMessage, ...rest }: TextInputProps) {
  if (name != null) {
    return <FormTextInput name={name} rules={rules} {...rest} />
  }
  return <TextInputView errorMessage={errorMessage} {...rest} />
}
