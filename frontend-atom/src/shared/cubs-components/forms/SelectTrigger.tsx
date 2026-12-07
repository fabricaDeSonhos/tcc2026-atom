import { Icon } from '@iconify/react'
import type { ComponentProps } from 'react'

import { cn } from '../lib/utils'
import { INPUT_CLASSES, INPUT_HEIGHTS, type InputSize } from './inputStyles'

interface SelectTriggerProps extends ComponentProps<'button'> {
  size?: InputSize
}

export function SelectTrigger({ size = 'md', className, children, ...props }: SelectTriggerProps) {
  return <button type="button" {...props} className={cn(
    INPUT_CLASSES,
    INPUT_HEIGHTS[size],
    'group/select-trigger inline-flex min-w-0 items-center justify-between gap-2 border-divider bg-background',
    'enabled:cursor-pointer enabled:hover:border-divider-contrast disabled:cursor-not-allowed disabled:opacity-50',
    className,
  )}>
    {children}
    <Icon icon="lucide:chevron-down" aria-hidden="true" fontSize={16}
      className="shrink-0 opacity-60 group-data-[state=open]/select-trigger:rotate-180" />
  </button>
}
