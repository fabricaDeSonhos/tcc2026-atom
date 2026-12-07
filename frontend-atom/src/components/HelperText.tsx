import { Icon } from '@iconify/react'
import { Tooltip, cn } from 'cubs-components'

interface HelperTextProps {
  content: string
  label: string
  className?: string
}

export function HelperText({ content, label, className }: HelperTextProps) {
  return (
    <Tooltip content={content}>
      <button
        type="button"
        aria-label={label}
        className={cn(
          'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-foreground/50 hover:text-primary-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring/40',
          className,
        )}
      >
        <Icon icon="lucide:circle-help" aria-hidden="true" className="size-4" />
      </button>
    </Tooltip>
  )
}
