import { Icon } from '@iconify/react'
import { useEffect, useMemo, useState } from 'react'

import { Button } from './Button'
import { Popover } from './Popover'
import { TextInput } from './forms/TextInput'
import { cn } from './lib/utils'
import { SOFT_SELECTION_CLASSES } from './menuStyles'
import { loadIconCatalog, type CatalogIcon, type IconCatalogOption } from './iconCatalog'

export interface IconPickerLabels {
  choose: string
  search: string
  empty: string
  loading: string
  loadMore: string
  loadError?: string
  retry?: string
}

export interface IconPickerProps {
  label: string
  labels: IconPickerLabels
  value?: CatalogIcon
  onValueChange?: (value: CatalogIcon) => void
  onBlur?: () => void
  disabled?: boolean
  errorMessage?: string
  className?: string
  /** Keeps search and selection inside a containing dialog's focus scope. */
  portalContainer?: HTMLElement | null
  /** Ícone editável usado em cabeçalhos; mantém o catálogo e o popover. */
  variant?: 'field' | 'icon'
  /** Injeção opcional para catálogos de host/teste; o padrão cobre Cuida + Lucide. */
  loadCatalog?: () => Promise<IconCatalogOption[]>
}

const PAGE_SIZE = 96
const EMPTY_CATALOG: IconCatalogOption[] = []

type CatalogLoad =
  | { status: 'idle' | 'loading' | 'error' }
  | { status: 'ready'; icons: IconCatalogOption[] }

export function IconPicker({
  label,
  labels,
  value,
  onValueChange,
  onBlur,
  disabled,
  errorMessage,
  className,
  portalContainer,
  variant = 'field',
  loadCatalog = loadIconCatalog,
}: IconPickerProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [catalogLoad, setCatalogLoad] = useState<CatalogLoad>({ status: 'idle' })
  const [attempt, setAttempt] = useState(0)
  const catalog = catalogLoad.status === 'ready' ? catalogLoad.icons : EMPTY_CATALOG

  useEffect(() => {
    if (!open) return
    let active = true
    setCatalogLoad({ status: 'loading' })
    void loadCatalog().then(
      (icons) => { if (active) setCatalogLoad({ status: 'ready', icons }) },
      () => { if (active) setCatalogLoad({ status: 'error' }) },
    )
    return () => { active = false }
  }, [attempt, loadCatalog, open])

  useEffect(() => setLimit(PAGE_SIZE), [query])

  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('pt-BR')
    return catalog
      .filter((option) =>
        !normalized || option.name.toLocaleLowerCase('pt-BR').includes(normalized),
      )
      .sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'))
  }, [catalog, query])
  const selectedName = value?.replace(/^(?:cuida|lucide):/, '')

  return (
    <div className={cn('flex flex-col gap-1 text-sm font-medium', className)}>
      <span className={variant === 'icon' ? 'sr-only' : undefined}>{label}</span>
      <Popover
        portalContainer={portalContainer}
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) onBlur?.()
        }}
        className="flex w-[30rem] flex-col p-3"
        trigger={
          <Button
            type="button"
            variant="text"
            color="from-theme"
            disabled={disabled}
            aria-label={label}
            aria-invalid={errorMessage ? true : undefined}
            className={cn(
              variant === 'icon'
                ? `relative size-16 shrink-0 rounded-2xl p-0 ${SOFT_SELECTION_CLASSES}`
                : 'h-10 w-full justify-start rounded border border-divider bg-background px-2.5',
              'focus-visible:border-divider-contrast focus-visible:ring-2 focus-visible:ring-foreground/20',
              errorMessage && 'border-p-red',
            )}
          >
            <Icon icon={value ?? 'lucide:shapes'} className={variant === 'icon' ? 'size-8 shrink-0' : 'size-5 shrink-0'} />
            {variant === 'icon'
              ? <span className="absolute -bottom-1 -right-1 flex size-6 items-center justify-center rounded-lg border border-divider bg-background text-foreground"><Icon icon="lucide:pencil" className="size-3" /></span>
              : <span className="truncate font-normal">{selectedName ?? labels.choose}</span>}
          </Button>
        }
      >
        <div className="flex min-h-0 flex-col gap-3">
          <TextInput
            className="shrink-0"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={labels.search}
            placeholder={labels.search}
            size="sm"
            startAdornment={<Icon icon="lucide:search" className="size-4" />}
          />
          {catalogLoad.status === 'idle' || catalogLoad.status === 'loading' ? (
            <p role="status" className="py-8 text-center text-sm text-dark-100 dark:text-light-900">{labels.loading}</p>
          ) : catalogLoad.status === 'error' ? (
            <div className="grid justify-items-center gap-2 py-4">
              <p role="alert" className="text-sm text-p-red">{labels.loadError ?? 'Não foi possível carregar os ícones.'}</p>
              <Button variant="outlined" onClick={() => setAttempt((current) => current + 1)}>{labels.retry ?? 'Tentar novamente'}</Button>
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-dark-100 dark:text-light-900">{labels.empty}</p>
          ) : (
            <div role="listbox" aria-label={label} className="min-h-12 max-h-72 overflow-y-auto pr-1">
              <div className="grid grid-cols-4 gap-1 sm:grid-cols-6">
                {filtered.slice(0, limit).map((option) => (
                  <Button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={value === option.value}
                    aria-label={option.name}
                    title={option.name}
                    variant="text"
                    color="from-theme"
                    className={cn(
                      'aspect-square h-auto min-w-0 flex-col gap-1 overflow-hidden p-1',
                      value === option.value && SOFT_SELECTION_CLASSES,
                    )}
                    onClick={() => {
                      onValueChange?.(option.value)
                      setOpen(false)
                      onBlur?.()
                    }}
                  >
                    <Icon icon={option.value} className="size-5 shrink-0" />
                    <span className="w-full truncate text-[9px] font-normal">{option.name}</span>
                  </Button>
                ))}
              </div>
            </div>
          )}
          {limit < filtered.length ? (
            <Button type="button" variant="text" color="from-theme" className="w-full shrink-0 bg-active" onClick={() => setLimit((current) => current + PAGE_SIZE)}>
              {labels.loadMore}
            </Button>
          ) : null}
        </div>
      </Popover>
      {errorMessage ? <span role="alert" className="text-xs font-normal text-p-red">{errorMessage}</span> : null}
    </div>
  )
}
