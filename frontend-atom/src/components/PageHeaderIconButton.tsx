import { Icon } from '@iconify/react'
import { cn } from 'cubs-components'
import type { ComponentProps, ReactNode } from 'react'

type PageHeaderIconButtonProps = Omit<ComponentProps<'button'>, 'children'> & {
  icon: string
  filled?: boolean
  children?: ReactNode
}

export function PageHeaderIconButton({ icon, filled, className, children, ...props }: PageHeaderIconButtonProps) {
  return <button type="button" {...props}
    className={cn('relative inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring/40 disabled:opacity-40', className)}>
    <Icon icon={icon} aria-hidden="true" className={cn('size-5', filled && 'fill-current [&_path]:fill-current')} />
    {children}
  </button>
}
