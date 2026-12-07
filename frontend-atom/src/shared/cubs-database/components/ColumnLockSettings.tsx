import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import { Button, Checkbox, Popover, SOFT_SELECTION_CLASSES, Switch, Typography, cn } from 'cubs-components'
import { TextInput } from 'cubs-components/forms'

import type { ColumnLockEditor, ColumnLockMap, DataViewSettings, HeaderCol } from '../types'
import { VIEW_KIND_ICON } from '../viewKinds'
import { orderedViewIds } from './viewOrder'

export interface ColumnLockSettingsLabels {
  title: string
  description: string
  search: string
  empty: string
  allowed: string
  locked: string
}

/** Abas da drawer de acesso: mesmo formulário, contexto diferente. */
export type AccessSettingsTab = 'lock' | 'viewers'

/**
 * Pedido externo para abrir a drawer numa aba e focar um item (coluna ou
 * view). `nonce` permite repetir o mesmo pedido e focar de novo.
 */
export interface AccessFocusRequest {
  tab: AccessSettingsTab
  key?: string
  nonce: number
}

export interface AccessSettingsLabels {
  tabs: string
  lockTab: string
  lockDescription: string
  lockSearch: string
  lockEmpty: string
  lockAllowed: string
  locked: string
  viewersTab: string
  viewersDescription: string
  viewersSearch: string
  viewersEmpty: string
  viewersAllowed: string
  restricted: string
}

type AllowlistLabels = Pick<ColumnLockSettingsLabels, 'search' | 'empty' | 'allowed' | 'locked'>

const keyOf = (column: HeaderCol) => column.key === 'title' ? 'title' : column.id

/** Seletor pesquisável de pessoas da allowlist; o ator nunca sai da lista. */
function AllowlistPicker({ itemKey, selected, people, currentUserId, onChange, labels, side }: {
  itemKey: string
  selected: string[]
  people: ColumnLockEditor[]
  currentUserId: string
  onChange: (key: string, userIds: string[]) => void
  labels: AllowlistLabels
  side: 'bottom' | 'left'
}) {
  const [search, setSearch] = useState('')
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase()
    return people.filter((person) => `${person.name ?? ''} ${person.email}`.toLocaleLowerCase().includes(needle))
  }, [people, search])
  return <Popover
    side={side}
    align="start"
    className="p-2"
    trigger={<Button variant="text" color="from-theme" className="shrink-0 px-2 py-1 text-xs">
      <Icon icon="lucide:users" className="size-3.5" />
      {labels.allowed} · {selected.length}
    </Button>}
  >
    <div className="w-72 max-w-[calc(100vw-2rem)]">
      <TextInput
        type="search"
        size="sm"
        surface="plain"
        aria-label={labels.search}
        placeholder={labels.search}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className="group/search"
        startAdornment={<Icon icon="lucide:search" className="size-3.5 opacity-60 transition-colors group-focus-within/search:text-primary-ink" />}
        inputClassName="rounded-lg border-light-100/60 bg-floating-input text-xs shadow-sm shadow-primary/10 transition-[background-color,border-color,box-shadow] focus-visible:border-primary-ring/30 focus-visible:ring-2 focus-visible:ring-primary-ring/15 focus-visible:shadow-md focus-visible:shadow-primary/15 dark:border-light-100/5"
      />
      <div className="mt-3 max-h-56 space-y-1 overflow-y-auto">
        {!filtered.length && <p className="p-2 text-xs opacity-60">{labels.empty}</p>}
        {filtered.map((person) => {
          const checked = selected.includes(person.id)
          const actor = person.id === currentUserId
          return <label key={person.id} className={cn(
            'flex items-center gap-2 rounded-lg px-2 py-2 text-xs transition-[color,background-color,box-shadow]',
            'hover:bg-primary/10 hover:shadow-sm hover:shadow-primary/10 focus-within:bg-primary/10 focus-within:shadow-sm focus-within:shadow-primary/10',
            checked && SOFT_SELECTION_CLASSES,
            actor ? 'cursor-default' : 'cursor-pointer',
          )}>
            <Checkbox
              checked={checked}
              disabled={actor}
              aria-label={`${labels.allowed}: ${person.name || person.email}`}
              onCheckedChange={(next) => onChange(
                itemKey,
                next
                  ? [...new Set([...selected, person.id])]
                  : selected.filter((id) => id !== person.id),
              )}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{person.name || person.email}</span>
              {person.name && <span className="block truncate text-dark-100 dark:text-light-900">{person.email}</span>}
            </span>
          </label>
        })}
      </div>
    </div>
  </Popover>
}

interface AllowlistRowProps {
  itemKey: string
  title: string
  icon?: string
  userIds?: string[]
  people: ColumnLockEditor[]
  currentUserId: string
  onChange: (key: string, userIds: string[]) => void
  labels: AllowlistLabels
  focused?: AccessFocusRequest
}

/** Linha da drawer: switch liga a allowlist (com o ator) e o popover a edita. */
function AllowlistRow({ itemKey, title, icon, userIds, people, currentUserId, onChange, labels, focused }: AllowlistRowProps) {
  const rowRef = useRef<HTMLDivElement>(null)
  const enabled = Boolean(userIds)
  useEffect(() => {
    if (!focused) return
    const row = rowRef.current
    // A drawer acabou de montar; espera o layout para rolar até o item certo.
    const frame = requestAnimationFrame(() => {
      row?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
      row?.querySelector<HTMLButtonElement>('[role="switch"]')?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [focused])
  return <div ref={rowRef} data-access-key={itemKey} data-focused={focused ? '' : undefined} className={cn(
    'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-divider px-3 py-2.5',
    'transition-[border-color,box-shadow] duration-300',
    focused && 'border-primary-ring/50 shadow-sm shadow-primary/15 ring-2 ring-primary-ring/15',
  )}>
    {icon && <Icon icon={icon} aria-hidden="true" className="size-4 shrink-0 text-primary-ink" />}
    <Switch
      checked={enabled}
      label={title}
      className="min-w-0 flex-1"
      onCheckedChange={(checked) => onChange(itemKey, checked ? [currentUserId] : [])}
    />
    {enabled && <AllowlistPicker itemKey={itemKey} selected={userIds ?? []} people={people}
      currentUserId={currentUserId} onChange={onChange} labels={labels} side="left" />}
    {enabled && <span className="sr-only">{labels.locked}</span>}
  </div>
}

export function ColumnLockSettings({
  columns,
  locks,
  editors,
  currentUserId,
  onChange,
  labels,
  focusRequest,
}: {
  columns: HeaderCol[]
  locks: ColumnLockMap
  editors: ColumnLockEditor[]
  currentUserId: string
  onChange: (columnKey: string, userIds: string[]) => void
  labels: ColumnLockSettingsLabels
  focusRequest?: AccessFocusRequest
}) {
  return <section className="grid gap-3">
    <div>
      <Typography as="h3" className="inline-flex items-center gap-1.5 font-semibold">
        {labels.title}
        <Icon icon="lucide:lock-keyhole" aria-hidden="true" className="size-[1em] shrink-0" />
      </Typography>
      <p className="mt-1 text-xs leading-5 opacity-60">{labels.description}</p>
    </div>
    <ColumnLockList columns={columns} locks={locks} editors={editors} currentUserId={currentUserId}
      onChange={onChange} labels={labels} focusRequest={focusRequest} />
  </section>
}

function ColumnLockList({ columns, locks, editors, currentUserId, onChange, labels, focusRequest }: {
  columns: HeaderCol[]
  locks: ColumnLockMap
  editors: ColumnLockEditor[]
  currentUserId: string
  onChange: (columnKey: string, userIds: string[]) => void
  labels: AllowlistLabels
  focusRequest?: AccessFocusRequest
}) {
  return <div className="grid gap-2">
    {columns.map((column) => {
      const key = keyOf(column)
      return <AllowlistRow key={key} itemKey={key} title={column.title} userIds={locks[key]?.userIds}
        people={editors} currentUserId={currentUserId} onChange={onChange} labels={labels}
        focused={focusRequest?.tab === 'lock' && focusRequest.key === key ? focusRequest : undefined} />
    })}
  </div>
}

export interface AccessSettingsProps {
  columns: HeaderCol[]
  locks: ColumnLockMap
  editors: ColumnLockEditor[]
  onLockChange?: (columnKey: string, userIds: string[]) => void
  /** Todas as views (inclusive as ocultas para quem gerencia). */
  views: DataViewSettings
  viewers: ColumnLockEditor[]
  onViewersChange?: (viewId: string, userIds: string[]) => void
  currentUserId: string
  labels: AccessSettingsLabels
  tab: AccessSettingsTab
  onTabChange: (tab: AccessSettingsTab) => void
  focusRequest?: AccessFocusRequest
}

/**
 * Bloqueio de edição e "Quem pode ver?" no MESMO componente: o tab-group só
 * troca o contexto (colunas × views, editores × leitores).
 */
export function AccessSettings({
  columns, locks, editors, onLockChange, views, viewers, onViewersChange,
  currentUserId, labels, tab, onTabChange, focusRequest,
}: AccessSettingsProps) {
  const id = useId()
  const tabs = ([
    onLockChange && { id: 'lock', label: labels.lockTab, icon: 'lucide:lock-keyhole' },
    onViewersChange && { id: 'viewers', label: labels.viewersTab, icon: 'lucide:eye' },
  ] as const).filter(Boolean) as Array<{ id: AccessSettingsTab; label: string; icon: string }>
  if (!tabs.length) return null
  const active = tabs.some((candidate) => candidate.id === tab) ? tab : tabs[0]!.id
  const viewIds = orderedViewIds(views)
  return <section className="grid gap-3" data-access-settings>
    <div role="tablist" aria-label={labels.tabs} className="flex items-center gap-1 rounded-xl bg-contrast p-1.5"
      onKeyDown={(event) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
        const index = tabs.findIndex((candidate) => candidate.id === active)
        const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]!
        onTabChange(next.id)
        document.getElementById(`${id}-tab-${next.id}`)?.focus()
      }}>
      {tabs.map((candidate) => {
        const selected = candidate.id === active
        return <Button key={candidate.id} variant="text" color="from-theme" role="tab"
          id={`${id}-tab-${candidate.id}`} aria-selected={selected} aria-controls={`${id}-panel`}
          tabIndex={selected ? 0 : -1}
          className={cn('h-8 flex-1 gap-1.5 rounded-lg px-2 text-xs font-medium hover:bg-active focus-visible:bg-active',
            selected ? 'bg-active text-foreground shadow-sm' : 'opacity-70')}
          onClick={() => onTabChange(candidate.id)}>
          <Icon icon={candidate.icon} aria-hidden="true" className={cn('size-3.5 shrink-0', selected && 'text-primary-ink')} />
          {candidate.label}
        </Button>
      })}
    </div>
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`} className="grid gap-3">
      <p className="text-xs leading-5 opacity-60">{active === 'lock' ? labels.lockDescription : labels.viewersDescription}</p>
      {active === 'lock' && onLockChange ? (
        <ColumnLockList columns={columns} locks={locks} editors={editors} currentUserId={currentUserId}
          onChange={onLockChange} focusRequest={focusRequest}
          labels={{ search: labels.lockSearch, empty: labels.lockEmpty, allowed: labels.lockAllowed, locked: labels.locked }} />
      ) : onViewersChange ? (
        <div className="grid gap-2">
          {viewIds.map((viewId) => {
            const view = views[viewId]!
            return <AllowlistRow key={viewId} itemKey={viewId} title={view.name} icon={VIEW_KIND_ICON[view.view]}
              userIds={view.viewers?.userIds} people={viewers} currentUserId={currentUserId} onChange={onViewersChange}
              focused={focusRequest?.tab === 'viewers' && focusRequest.key === viewId ? focusRequest : undefined}
              labels={{ search: labels.viewersSearch, empty: labels.viewersEmpty, allowed: labels.viewersAllowed, locked: labels.restricted }} />
          })}
        </div>
      ) : null}
    </div>
  </section>
}

export interface ColumnLockControlProps {
  column: HeaderCol
  locks?: ColumnLockMap
  editors?: ColumnLockEditor[]
  currentUserId: string
  onChange: (columnKey: string, userIds: string[]) => void
  labels: Pick<ColumnLockSettingsLabels, 'search' | 'empty' | 'allowed' | 'locked'>
  inline?: boolean
}

export function ColumnLockControl({ column, locks, editors, currentUserId, onChange, labels, inline }: ColumnLockControlProps) {
  const columnKey = keyOf(column)
  const lock = locks?.[columnKey]
  if (!inline) {
    return <AllowlistRow itemKey={columnKey} title={column.title} userIds={lock?.userIds}
      people={editors ?? []} currentUserId={currentUserId} onChange={onChange} labels={labels} />
  }
  const enabled = Boolean(lock)
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
    <Button variant="text" color={enabled ? 'purple' : 'from-theme'} aria-pressed={enabled}
      aria-label={`Bloquear edição de ${column.title}`} className="gap-1.5 px-1.5 text-xs font-medium"
      onClick={() => onChange(columnKey, enabled ? [] : [currentUserId])}>
      <Icon icon={enabled ? 'lucide:lock-keyhole' : 'lucide:lock-keyhole-open'} className="size-3.5" aria-hidden="true" />
      Bloquear edição
    </Button>
    {enabled && <AllowlistPicker itemKey={columnKey} selected={lock?.userIds ?? []} people={editors ?? []}
      currentUserId={currentUserId} onChange={onChange} labels={labels} side="bottom" />}
    {enabled && <span className="sr-only">{labels.locked}</span>}
  </div>
}
