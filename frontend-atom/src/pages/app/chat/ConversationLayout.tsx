import { Icon } from '@iconify/react'
import type { ReactNode } from 'react'
import { cn } from 'cubs-components'
import { i18n } from '@/lib/i18n'

export type ConversationPresentation = { title: string; icon: string; preview?: string }
export type ConversationStrategy<T> = (item: T) => ConversationPresentation

export function ConversationListItem<T>({ item, strategy, selected, unread, onSelect }: {
  item: T; strategy: ConversationStrategy<T>; selected: boolean; unread?: boolean; onSelect: () => void
}) {
  const display = strategy(item)
  return <button type="button" onClick={onSelect} aria-current={selected ? 'true' : undefined}
    className={cn('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-active focus-visible:outline-2 focus-visible:outline-primary-ring', selected && 'bg-primary/10')}>
    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary-ink">
      <Icon icon={display.icon} aria-hidden="true" className="size-4" />
    </span>
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-medium">{display.title}</span>
      {display.preview && <span className="block truncate text-xs text-foreground/65">{display.preview}</span>}
    </span>
    {unread && <span className="size-2 shrink-0 rounded-full bg-primary" aria-label={i18n('pages.app.notifications.unread')} />}
  </button>
}

export function ConversationLayout({ title, list, detail, selected, onBack }: {
  title: string; list: ReactNode; detail: ReactNode; selected: boolean; onBack: () => void
}) {
  return <section className="mx-auto grid h-full min-h-0 max-w-6xl grid-rows-[auto_minmax(0,1fr)] gap-4 px-4 py-5 sm:px-6">
    <h1 className="text-2xl font-semibold">{title}</h1>
    <div className="grid min-h-0 overflow-hidden rounded-2xl border border-divider md:grid-cols-[minmax(14rem,1fr)_minmax(0,2fr)]">
      <aside className={cn('min-h-0 overflow-auto border-divider p-2 md:block md:border-r', selected && 'hidden')}>{list}</aside>
      <div className={cn('min-h-0 min-w-0 flex-col overflow-hidden md:flex', selected ? 'flex' : 'hidden')}>
        {selected && <button type="button" className="flex items-center gap-2 self-start px-4 py-3 text-sm text-primary-ink md:hidden" onClick={onBack}>
          <Icon icon="lucide:arrow-left" aria-hidden="true" /> {i18n('pages.app.chat.back')}
        </button>}
        {detail}
      </div>
    </div>
  </section>
}
