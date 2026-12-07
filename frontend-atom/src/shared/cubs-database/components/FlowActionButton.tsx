import { Icon } from '@iconify/react'
import { cn } from 'cubs-components'
import type { HeaderCol } from '../types'

export function FlowActionButton({ column, compact, disabled, pending, onClick }: {
  column: HeaderCol
  compact?: boolean
  disabled?: boolean
  pending?: boolean
  onClick?: () => void
}) {
  const label = column.flowButton?.label ?? null
  return <button type="button" aria-label={label || `Executar ${column.title || 'Flow'}`}
    title={disabled ? 'Coluna bloqueada ou execução indisponível' : label || column.title}
    disabled={disabled || pending} onClick={onClick} aria-busy={pending || undefined}
    className={cn('inline-flex max-w-full shrink-0 items-center justify-center gap-1.5 border border-divider-contrast bg-primary/10 text-primary-ink transition-colors hover:bg-primary-hover hover:text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring/40 disabled:cursor-not-allowed disabled:opacity-40',
      compact ? 'size-5 rounded-sm' : label ? 'rounded-md px-2 py-1 text-xs font-semibold' : 'size-8 rounded-full')}>
    <Icon icon={pending ? 'lucide:loader-circle' : column.flowButton?.icon || 'lucide:play'} className={cn('shrink-0', compact ? 'size-3' : 'size-4', pending && 'animate-spin')} />
    {!compact && label ? <span className="truncate">{label}</span> : null}
  </button>
}
