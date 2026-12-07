import { Icon } from '@iconify/react'
import { Link } from '@tanstack/react-router'

import type { ToolbarFormShortcut } from '@/services/WorkspaceToolbarService'
import { cn } from '@/shared/cubs-components'

export function SidebarToolbarLink({ shortcut, lang, mobile, onNavigate }: {
  shortcut: ToolbarFormShortcut
  lang: string
  mobile: boolean
  onNavigate?: () => void
}) {
  return <Link
    to="/$lang/page/$pageId"
    params={{ lang, pageId: shortcut.pageId }}
    search={{ view: shortcut.viewId, toolbarForm: shortcut.viewId }}
    activeOptions={{ exact: true }}
    aria-label={shortcut.label}
    title={shortcut.label}
    onClick={onNavigate}
    className={cn(
      'glow-primary-hover flex h-9 w-full items-center gap-1.5 overflow-hidden rounded bg-primary px-2 text-left text-sm font-semibold text-on-primary',
      'transition-[color,background-color,box-shadow,transform] hover:bg-primary-hover active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring',
      mobile && 'h-11 rounded-lg',
    )}
  >
    <Icon icon={shortcut.icon} aria-hidden="true" className="size-5 shrink-0" />
    <span className="min-w-0 truncate">{shortcut.label}</span>
  </Link>
}
