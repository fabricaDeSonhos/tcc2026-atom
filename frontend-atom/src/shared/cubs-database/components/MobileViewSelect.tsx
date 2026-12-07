import { useState } from 'react'
import { Icon } from '@iconify/react'
import { Button, Drawer, NestedMenu, Popover, cn, type MenuNode } from 'cubs-components'
import { TextInput } from 'cubs-components/forms'

import type { DataViewKind, DataViewType } from '../types'
import { DATA_VIEW_KINDS, VIEW_KIND_ICON } from '../viewKinds'
import type { ViewTabsBarProps } from './ViewTabsBar'
import { orderedViewIds } from './viewOrder'

type MobileViewSelectProps = Pick<ViewTabsBarProps,
  'settings' | 'activeViewId' | 'onViewChange' | 'onAddView' | 'onRenameView' | 'viewTypeLabels' | 'availableViewKinds'
> & {
  activeView: DataViewType
  onDuplicateView?: (viewId: string) => boolean | void | Promise<boolean | void>
  onDeleteView?: (viewId: string) => boolean | void | Promise<boolean | void>
  /** Primeira view da ordem = a que abre por padrão. */
  mainViewId?: string
  onSetMainView?: (viewId: string) => void
  /** Fecha a lista e abre a drawer de acesso na aba "Quem pode ver?". */
  onRequestViewers?: (viewId: string) => void
  mainViewLabel?: string
  viewersLabel?: string
}

type ViewAction = { type: 'rename' | 'delete'; viewId: string }

const optionClass = 'flex min-h-12 w-full min-w-0 justify-start gap-3 rounded-lg text-left'

export function MobileViewSelect({
  settings,
  activeViewId,
  activeView,
  onViewChange,
  onAddView,
  onRenameView,
  onDuplicateView,
  onDeleteView,
  mainViewId,
  onSetMainView,
  onRequestViewers,
  mainViewLabel = 'Visualização principal',
  viewersLabel = 'Quem pode ver?',
  viewTypeLabels,
  availableViewKinds = DATA_VIEW_KINDS,
}: MobileViewSelectProps) {
  const [open, setOpen] = useState(false)
  const [choosingType, setChoosingType] = useState(false)
  const [adding, setAdding] = useState(false)
  const [addFailed, setAddFailed] = useState(false)
  const [menuViewId, setMenuViewId] = useState<string | null>(null)
  const [action, setAction] = useState<ViewAction | null>(null)
  const [name, setName] = useState('')
  const [pendingAction, setPendingAction] = useState(false)
  const [actionError, setActionError] = useState('')
  const viewIds = orderedViewIds(settings)
  const createLabel = 'Criar Visualização'
  const actionView = action ? settings[action.viewId] : undefined
  const showAction = Boolean(action && actionView)
  const showList = !choosingType && !showAction
  const backToList = () => {
    setAction(null)
    setActionError('')
  }
  const close = () => {
    setOpen(false)
    setChoosingType(false)
    setAddFailed(false)
    setMenuViewId(null)
    backToList()
  }
  const createView = async (kind: DataViewKind) => {
    if (!onAddView || adding) return
    setAdding(true)
    setAddFailed(false)
    try {
      await onAddView(kind)
      close()
    } catch {
      setAddFailed(true)
    } finally {
      setAdding(false)
    }
  }

  const runAction = async (execute: () => boolean | void | Promise<boolean | void>, errorMessage: string) => {
    if (pendingAction) return
    setPendingAction(true)
    setActionError('')
    try {
      if (await execute() === false) setActionError(errorMessage)
      else backToList()
    } catch {
      setActionError(errorMessage)
    } finally {
      setPendingAction(false)
    }
  }

  const renderViewMenu = (viewId: string, view: DataViewType) => {
    const nodes: MenuNode[] = []
    const select = (next: () => void) => () => {
      setMenuViewId(null)
      setActionError('')
      next()
    }
    if (onSetMainView) nodes.push({
      id: 'main-view', name: mainViewLabel, icon: mainViewId === viewId ? 'lucide:check' : 'lucide:star',
      onSelect: select(() => { if (mainViewId !== viewId) onSetMainView(viewId) }),
    })
    if (onRequestViewers) nodes.push({
      id: 'view-viewers', name: viewersLabel, icon: 'lucide:eye',
      onSelect: select(() => {
        close()
        onRequestViewers(viewId)
      }),
    })
    const accessGroupSize = nodes.length
    if (onRenameView) nodes.push({
      id: 'rename', name: 'Renomear', icon: 'lucide:pencil',
      onSelect: select(() => {
        setName(view.name)
        setAction({ type: 'rename', viewId })
      }),
    })
    if (onDuplicateView) nodes.push({
      id: 'duplicate', name: 'Duplicar', icon: 'lucide:copy',
      onSelect: select(() => { void runAction(() => onDuplicateView(viewId), 'Não foi possível duplicar a visualização.') }),
    })
    if (onDeleteView) nodes.push({
      id: 'delete', name: 'Excluir', icon: 'lucide:trash-2', danger: true, separatorBefore: true,
      onSelect: select(() => setAction({ type: 'delete', viewId })),
    })
    // Divider entre "principal / quem pode ver" e as demais ações.
    if (accessGroupSize && nodes[accessGroupSize]) nodes[accessGroupSize] = { ...nodes[accessGroupSize]!, separatorBefore: true }
    if (!nodes.length) return null
    const label = `Ações da visualização: ${view.name}`
    return (
      <Popover open={menuViewId === viewId} onOpenChange={(next) => setMenuViewId(next ? viewId : null)}
        align="end" contentLabel={label} className="min-w-[min(10rem,var(--radix-popover-content-available-width))]"
        trigger={
          <Button variant="text" color="from-theme" aria-label={label} disabled={pendingAction}
            className="size-12 shrink-0 rounded-lg p-0">
            <Icon aria-hidden="true" icon="lucide:ellipsis" className="size-5" />
          </Button>
        }>
        <NestedMenu nodes={nodes} />
      </Popover>
    )
  }

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => next ? setOpen(true) : close()}
      accessibleTitle={choosingType ? createLabel : showAction
        ? action?.type === 'rename' ? 'Renomear visualização' : 'Excluir visualização'
        : 'Visualizações'}
      closeLabel="Fechar visualizações"
      showTitle
      panelClassName="inset-0 w-full border-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      className="px-4 py-3"
      trigger={
        <Button variant="outlined" color="from-theme" className="h-9 min-w-0 justify-start">
          <Icon aria-hidden="true" icon={VIEW_KIND_ICON[activeView.view]} className="size-4 shrink-0 text-primary-ink" />
          <span className="min-w-0 truncate">{activeView.name}</span>
          <Icon aria-hidden="true" icon="lucide:chevron-down" className="ml-auto size-4 shrink-0" />
        </Button>
      }
    >
      {choosingType ? (
        <>
          <Button variant="text" color="from-theme" autoFocus onClick={() => setChoosingType(false)} className="mb-3 gap-2">
            <Icon aria-hidden="true" icon="lucide:arrow-left" className="size-4" />
            Voltar às visualizações
          </Button>
          <ul aria-label="Tipos de visualização" aria-busy={adding} className="grid gap-1">
            {availableViewKinds.map((kind) => (
              <li key={kind}>
                <Button variant="text" color="from-theme" className={optionClass} disabled={adding}
                  onClick={() => { void createView(kind) }}>
                  <Icon aria-hidden="true" icon={VIEW_KIND_ICON[kind]} className="size-5 shrink-0 text-primary-ink" />
                  {viewTypeLabels?.[kind] ?? kind}
                </Button>
              </li>
            ))}
          </ul>
          {adding && <p role="status" className="px-3 py-2 text-sm">Criando visualização…</p>}
          {addFailed && <p role="alert" className="px-3 py-2 text-sm text-p-red">Não foi possível criar a visualização. Tente novamente.</p>}
        </>
      ) : null}
      {action?.type === 'rename' && actionView && (
        <form className="grid gap-4" onSubmit={(event) => {
          event.preventDefault()
          const next = name.trim()
          if (!next || !onRenameView) return
          if (next === actionView.name && !actionError) backToList()
          else void runAction(() => onRenameView(action.viewId, next), 'Não foi possível renomear a visualização.')
        }}>
          <TextInput label="Nome da visualização" value={name} onChange={(event) => setName(event.target.value)}
            maxLength={120} disabled={pendingAction} autoFocus />
          <div className="flex justify-end gap-2">
            <Button variant="text" color="from-theme" disabled={pendingAction} onClick={backToList}>Cancelar</Button>
            <Button type="submit" disabled={!name.trim() || pendingAction}>Salvar</Button>
          </div>
        </form>
      )}
      {action?.type === 'delete' && actionView && (
        <div className="grid gap-4">
          <p className="break-words text-sm">Deseja realmente excluir a visualização “{actionView.name}”?</p>
          <div className="flex justify-end gap-2">
            <Button variant="text" color="from-theme" autoFocus disabled={pendingAction} onClick={backToList}>Cancelar</Button>
            <Button color="red" disabled={pendingAction} onClick={() => {
              if (onDeleteView) void runAction(() => onDeleteView(action.viewId), 'Não foi possível excluir a visualização.')
            }}>Excluir visualização</Button>
          </div>
        </div>
      )}
      {showList && (
        <ul aria-label="Visualizações disponíveis" className="grid gap-1">
          {(viewIds.length ? viewIds : [activeViewId]).map((viewId) => {
            const view = settings[viewId] ?? activeView
            const current = viewId === activeViewId
            return (
              <li key={viewId} className={cn('flex min-w-0 items-center gap-1 rounded-lg', current && 'bg-active')}>
                <Button variant="text" color="from-theme" aria-current={current || undefined}
                  disabled={pendingAction} className={cn(optionClass, 'flex-1')}
                  onClick={() => {
                    if (!current) onViewChange(viewId)
                    close()
                  }}>
                  <Icon aria-hidden="true" icon={VIEW_KIND_ICON[view.view]} className="size-5 shrink-0 text-primary-ink" />
                  <span className="min-w-0 flex-1 break-words">{view.name}</span>
                  {current && <Icon aria-hidden="true" icon="lucide:check" className="size-5 shrink-0 text-primary-ink" />}
                </Button>
                {settings[viewId] && renderViewMenu(viewId, view)}
              </li>
            )
          })}
          {onAddView && (
            <li className="mt-2 border-t border-divider pt-2">
              <Button variant="text" color="primary" className={optionClass} disabled={adding || pendingAction}
                onClick={() => { setAddFailed(false); setChoosingType(true) }}>
                <Icon aria-hidden="true" icon="lucide:plus" className="size-5 shrink-0" />
                {createLabel}
              </Button>
            </li>
          )}
        </ul>
      )}
      {pendingAction && <p role="status" className="px-3 py-2 text-sm">Salvando alterações…</p>}
      {actionError && <p role="alert" className="px-3 py-2 text-sm text-p-red">{actionError}</p>}
    </Drawer>
  )
}
