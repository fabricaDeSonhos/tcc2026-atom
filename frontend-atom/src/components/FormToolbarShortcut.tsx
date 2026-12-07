import { Icon } from '@iconify/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactNode } from 'react'
import { Button, cn, Drawer, IconPicker } from 'cubs-components'
import { TextInput } from 'cubs-components/forms'
import { RelationCellEditor, type HeaderCol } from 'cubs-database'

import { i18n } from '@/lib/i18n'
import { databaseService } from '@/services/DatabaseService'
import { workspaceToolbarService, type ToolbarFormKey, type ToolbarFormSettings, type ToolbarFormShortcut, type WorkspaceToolbar } from '@/services/WorkspaceToolbarService'
import type { WorkspaceIcon } from '@/services/WorkspaceService'

interface Props {
  target: ToolbarFormKey
  queryKey: readonly unknown[]
  shortcut?: ToolbarFormShortcut
  initialLabel: string
}

const text = (key: string) => i18n('pages.app.cubs-database.form.toolbar.' + key)
const formText = (key: string) => i18n('pages.app.cubs-database.form.' + key)

export function FormToolbarShortcut({ target, queryKey, shortcut, initialLabel }: Props) {
  const [open, setOpen] = useState(false)
  const title = text('title')
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async (settings: ToolbarFormSettings | null) => {
      if (settings) return workspaceToolbarService.publish(target, settings)
      await workspaceToolbarService.remove(target)
      return null
    },
    onSuccess: (published) => {
      queryClient.setQueryData<WorkspaceToolbar>(queryKey, current => {
        if (!current) return current
        const existing = current.shortcuts.some(item => item.pageId === target.pageId && item.viewId === target.viewId)
        const shortcuts = current.shortcuts.flatMap(item =>
          item.pageId === target.pageId && item.viewId === target.viewId ? published ? [published] : [] : [item])
        if (!existing && published) shortcuts.push(published)
        return { ...current, shortcuts }
      })
      void queryClient.invalidateQueries({ queryKey, exact: true })
      setOpen(false)
    },
  })
  const error = mutation.isError
    ? <p role="alert" className="text-sm text-p-red">{mutation.error.message || text(shortcut ? 'remove-error' : 'save-error')}</p>
    : null

  return <Drawer open={open} onOpenChange={setOpen} accessibleTitle={title}
    showTitle closeLabel={i18n('common.fechar')} panelClassName="w-[29rem] max-w-full"
    trigger={<Button variant="outlined" color="from-theme" className="h-9 rounded whitespace-nowrap px-2.5">
      <Icon icon="lucide:pin" aria-hidden="true" className={cn('size-4 shrink-0', shortcut && 'fill-current')} />
      {title}
    </Button>}>
    {open && (shortcut ? <div className="grid gap-5">
      <p className="text-sm text-foreground/70">{i18n('pages.app.cubs-database.form.toolbar.pinned-description', { label: shortcut.label })}</p>
      {error}
      <Button color="red" variant="outlined" className="justify-self-end" disabled={mutation.isPending} onClick={() => mutation.mutate(null)}>
        {text('remove')}
      </Button>
    </div> : <PinShortcutForm pageId={target.pageId} viewId={target.viewId} initialLabel={initialLabel}
      pending={mutation.isPending} error={error} onPin={mutation.mutate} />)}
  </Drawer>
}

function PinShortcutForm({ pageId, viewId, initialLabel, pending, error, onPin }: {
  pageId: string; viewId: string; initialLabel: string; pending: boolean; error: ReactNode; onPin: (settings: ToolbarFormSettings) => void
}) {
  const pickerId = useId()
  const [templatePageId, setTemplatePageId] = useState('')
  const [label, setLabel] = useState(initialLabel.slice(0, 80))
  const [icon, setIcon] = useState<WorkspaceIcon>('lucide:clipboard-list')
  const picker: HeaderCol = {
    id: pickerId, type: 'relation', title: text('template'),
    relation: { version: 1, targetDatabaseId: pageId, cardinality: 'one' },
    loadRelationOptions: (input) => databaseService.listRelationOptions(pageId, input),
  }

  return <form className="grid gap-5" onSubmit={(event) => {
    event.preventDefault()
    if (templatePageId && label.trim() && !pending) onPin({ templatePageId, label: label.trim(), icon })
  }}>
    <p className="text-sm text-foreground/70">{text('description')}</p>
    <div className="grid gap-1">
      <label htmlFor={pickerId} className="text-sm font-medium">{text('template')}</label>
      <RelationCellEditor column={picker} rowId={viewId} value={templatePageId ? [templatePageId] : []}
        inputId={pickerId} disabled={pending}
        triggerClassName="min-h-9 rounded-md border border-divider-contrast focus-visible:outline-primary"
        onCommit={(value) => setTemplatePageId(Array.isArray(value) ? value[0] ?? '' : '')} />
    </div>
    <TextInput label={formText('button-label')} maxLength={80} value={label} disabled={pending}
      onChange={(event) => setLabel(event.target.value)} />
    <IconPicker label={formText('button-icon')} value={icon} onValueChange={setIcon} disabled={pending}
      labels={{
        choose: formText('icon-choose'), search: formText('icon-search'), empty: formText('icon-empty'),
        loading: formText('icon-loading'), loadMore: formText('icon-more'),
      }} />
    {error}
    <Button type="submit" className="justify-self-end" disabled={!templatePageId || !label.trim() || pending}>
      {text('pin')}
    </Button>
  </form>
}
