import * as Dialog from '@radix-ui/react-dialog'
import { Icon } from '@iconify/react'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

import { i18n } from '@/lib/i18n'
import { cn } from '@/shared/cubs-components'
import { isDataViewKind, VIEW_KIND_ICON } from '@/shared/cubs-database/viewKinds'
import { PAGE_SEARCH_KINDS, searchPages, type PageSearchItem, type PageSearchKind, type PageSearchResult } from '@/services/PageSearchService'

const RESULT_ICONS = { page: 'lucide:file-text', record: 'lucide:rows-3', view: 'lucide:layout-grid' } as const
const FILTERS = ['all', ...PAGE_SEARCH_KINDS] as const
const NO_ITEMS: readonly PageSearchItem[] = []

function label(key: string, options?: Record<string, unknown>) {
  return i18n(`common.busca.${key}`, options)
}

function shortcut() {
  return /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'
}

export function PageSearchTrigger({ mobile = false, onOpen }: { mobile?: boolean; onOpen: (trigger: HTMLElement) => void }) {
  return <div role="search" className={mobile ? 'fixed right-3 top-2 z-30' : 'w-full'}>
    <button type="button" onClick={event => onOpen(event.currentTarget)} aria-label={label('rotulo')} aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      className={cn('flex items-center gap-2.5 border border-divider-contrast bg-background text-foreground/65 transition-colors hover:bg-active hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary',
        mobile ? 'size-11 justify-center rounded-xl shadow-sm' : 'h-9 w-full rounded-lg px-2.5 text-left text-sm')}>
      <Icon icon="lucide:search" aria-hidden="true" className="size-4 shrink-0" />
      {!mobile && <>
        <span className="flex-1 truncate">{label('placeholder')}</span>
        <kbd aria-hidden="true" className="rounded border border-divider-contrast px-1.5 py-0.5 font-sans text-[11px] leading-none">{shortcut()}</kbd>
      </>}
    </button>
  </div>
}

interface PageSearchPaletteProps {
  workspace: { id: string; name?: string } | null
  pageId?: string
  preferPage: boolean
  onClose: () => void
  onSelect: (item: PageSearchItem) => void
  returnFocus: HTMLElement | null
}

type SearchResponse = { key: string; data: PageSearchResult } | { key: string; error: true }

export function PageSearchPalette({ workspace, pageId, preferPage, onClose, onSelect, returnFocus }: PageSearchPaletteProps) {
  const [scope, setScope] = useState<'workspace' | 'page'>(pageId && (preferPage || !workspace) ? 'page' : 'workspace')
  const [filter, setFilter] = useState<PageSearchKind | 'all'>('all')
  const [text, setText] = useState('')
  const [response, setResponse] = useState<SearchResponse>()
  const [selection, setSelection] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const listId = useId()
  const scopeId = scope === 'workspace' ? workspace?.id : pageId
  const query = text.trim()
  const enabled = Boolean(scopeId) && (query.length >= 2 || (query === '' && Boolean(pageId)))
  const requestKey = JSON.stringify([scope, scopeId, pageId, query, filter, attempt])
  const currentResponse = enabled && response?.key === requestKey ? response : undefined
  const items = currentResponse && 'data' in currentResponse ? currentResponse.data.items : NO_ITEMS
  const activeIndex = selection < items.length ? selection : 0

  useEffect(() => {
    if (!enabled || !scopeId) return
    const abort = new AbortController()
    const timer = window.setTimeout(() => {
      void searchPages({ q: query, scope, scopeId, currentPageId: pageId, kind: filter === 'all' ? undefined : filter }, abort.signal)
        .then(data => { if (!abort.signal.aborted) setResponse({ key: requestKey, data }) })
        .catch(() => { if (!abort.signal.aborted) setResponse({ key: requestKey, error: true }) })
    }, query ? 200 : 0)
    return () => {
      window.clearTimeout(timer)
      abort.abort()
    }
  }, [enabled, filter, pageId, query, requestKey, scope, scopeId])

  function handleKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || !items.length) return
    if (event.key === 'Enter') {
      event.preventDefault()
      onSelect(items[activeIndex]!)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = (activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      setSelection(next)
      list.current?.children.item(next)?.scrollIntoView?.({ block: 'nearest' })
    }
  }

  const status = !scopeId ? 'sem-escopo' : enabled && !currentResponse ? 'carregando'
    : currentResponse && 'error' in currentResponse ? 'erro'
      : items.length ? null : query.length >= 2 ? 'sem-resultados' : 'digite'

  return <Dialog.Root open onOpenChange={open => { if (!open) onClose() }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-dark-900/40" />
      <Dialog.Content aria-describedby={undefined}
        className="fixed inset-x-3 top-3 z-50 mx-auto flex max-h-[min(34rem,calc(100dvh-1.5rem))] max-w-xl flex-col overflow-hidden rounded-2xl border border-divider-contrast bg-background text-foreground shadow-2xl outline-none md:top-[min(14vh,8rem)] md:max-h-[min(34rem,78dvh)]"
        onOpenAutoFocus={event => { event.preventDefault(); input.current?.focus() }}
        onCloseAutoFocus={event => { event.preventDefault(); if (returnFocus?.isConnected) returnFocus.focus() }}>
        <Dialog.Title className="sr-only">{label('rotulo')}</Dialog.Title>
        <div className="flex shrink-0 items-center gap-3 px-4 py-2.5">
          <Icon icon="lucide:search" aria-hidden="true" className="size-5 shrink-0 text-foreground/55" />
          <input ref={input} type="text" role="combobox" aria-label={label('rotulo')} aria-autocomplete="list"
            aria-controls={listId} aria-expanded="true"
            aria-activedescendant={items.length ? `${listId}-${activeIndex}` : undefined}
            autoComplete="off" maxLength={120} placeholder={label('paleta-placeholder')} value={text}
            onChange={event => {
              const next = event.target.value
              if (next.trim() !== query) setResponse(undefined)
              setText(next)
              setSelection(0)
            }} onKeyDown={handleKeys}
            className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none placeholder:text-foreground/55" />
          <Dialog.Close aria-label={i18n('common.fechar')}
            className="grid size-8 shrink-0 place-items-center rounded-md text-foreground/60 hover:bg-active hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
            <Icon icon="lucide:x" aria-hidden="true" className="size-4" />
          </Dialog.Close>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-divider px-4 pb-2.5 text-xs">
          {scopeId && <div className="flex max-w-full items-center gap-1 text-foreground/65">
            <Icon icon={scope === 'workspace' ? 'lucide:panels-top-left' : 'lucide:file-text'} aria-hidden="true" className="size-3.5 shrink-0" />
            {workspace && pageId ? <select aria-label={label('escopo')} value={scope}
              onChange={event => { setResponse(undefined); setScope(event.target.value === 'page' ? 'page' : 'workspace'); setSelection(0) }}
              className="max-w-40 truncate rounded bg-background px-1 py-1 focus-visible:outline-2 focus-visible:outline-primary">
              <option value="workspace">{workspace.name || label('workspace')}</option>
              <option value="page">{label('pagina-atual')}</option>
            </select> : <span className="truncate py-1">{scope === 'page' ? label('pagina-atual') : workspace?.name || label('workspace')}</span>}
          </div>}
          <div role="group" aria-label={label('tipo')} className="flex flex-wrap gap-0.5">
            {FILTERS.map(kind => <button key={kind} type="button" aria-pressed={filter === kind}
              onClick={() => { if (kind !== filter) setResponse(undefined); setFilter(kind); setSelection(0); input.current?.focus() }}
              className="rounded-md px-2 py-1 leading-4 text-foreground/65 hover:bg-active hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-active aria-pressed:font-medium aria-pressed:text-foreground">
              {label(`filtros.${kind}`)}
            </button>)}
          </div>
        </div>

        <div className="min-h-20 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
          {status && <div role="status" className="px-3 py-4 text-sm text-foreground/65">
            {label(status)}
            {status === 'erro' && <button type="button" className="ml-2 rounded px-2 py-1 text-primary-ink hover:bg-active focus-visible:outline-2 focus-visible:outline-primary"
              onClick={() => { setAttempt(value => value + 1); input.current?.focus() }}>{label('tentar')}</button>}
          </div>}
          {!query && items.length > 0 && <p className="px-3 pb-1 text-xs text-foreground/60">{label('sugestoes')}</p>}
          <div ref={list} id={listId} role="listbox" aria-label={label('resultados')}>
            {items.map((item, index) => {
              const icon = isDataViewKind(item.viewKind) ? VIEW_KIND_ICON[item.viewKind] : RESULT_ICONS[item.kind]
              return <div key={`${item.kind}:${item.pageId}:${item.id}`} id={`${listId}-${index}`} role="option" aria-selected={index === activeIndex}
                onPointerMove={event => { if (event.pointerType === 'mouse') setSelection(index) }}
                onMouseDown={event => event.preventDefault()} onClick={() => onSelect(item)}
                className="group flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm aria-selected:bg-active">
                <Icon icon={icon} aria-hidden="true" className="size-4 shrink-0 text-foreground/65" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{item.title?.trim() || label('sem-titulo')}</span>
                  {item.contextTitle && <span className="mt-0.5 block truncate text-xs text-foreground/60">{item.contextTitle}</span>}
                </span>
                <span className="shrink-0 text-xs text-foreground/60">{label(`tipos.${item.kind}`)}</span>
                <Icon icon="lucide:corner-down-left" aria-hidden="true" className="hidden size-3.5 shrink-0 text-foreground/55 opacity-0 group-aria-selected:opacity-100 md:block" />
              </div>
            })}
          </div>
          {currentResponse && 'data' in currentResponse && currentResponse.data.hasMore &&
            <p className="px-3 py-2 text-xs text-foreground/60">{label('refinar')}</p>}
        </div>

        <footer className="hidden shrink-0 items-center gap-4 border-t border-divider px-4 py-2 text-[11px] text-foreground/60 md:flex">
          <span><kbd className="font-sans">↑ ↓</kbd> {label('navegar')}</span>
          <span><kbd className="font-sans">↵</kbd> {label('abrir')}</span>
          <span className="ml-auto"><kbd className="font-sans">Esc</kbd> {label('fechar')}</span>
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
