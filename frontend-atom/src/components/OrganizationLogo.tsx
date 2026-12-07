import { Icon } from '@iconify/react'
import { cn } from 'cubs-components'

/** Marca fixa da organização; não há upload de logo. */
export function OrganizationLogo({ className }: { className?: string | undefined }) {
  return <span aria-hidden="true" className={cn('inline-grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg border border-divider bg-contrast', className)}>
    <Icon icon="lucide:building-2" className="size-1/2 text-primary-ink" />
  </span>
}
