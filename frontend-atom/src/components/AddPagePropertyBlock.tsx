import {useState} from 'react'
import {Icon} from '@iconify/react'
import {Popover} from 'cubs-components'
import {COLUMN_TYPE_SECTIONS, TYPE_ICON, type ColumnDataType} from 'cubs-database'
import {i18n} from '@/lib/i18n'

export function AddPagePropertyBlock({busy, workspaceId, onSelect}: {
  busy: boolean
  workspaceId?: string
  onSelect: (type: ColumnDataType) => void
}) {
  const [open, setOpen] = useState(false)
  const label = i18n('pages.app.cubs-database.adicionar-propriedade')
  return <Popover open={open} onOpenChange={setOpen} sideOffset={6} contentLabel={label}
    className="min-w-[min(13rem,var(--radix-popover-content-available-width))] p-2"
    trigger={<button type="button" disabled={busy} aria-busy={busy || undefined}
      className="mt-1.5 flex min-h-11 w-full items-center gap-2 rounded-lg border border-dashed border-divider px-3 text-left text-sm font-medium text-primary-ink transition-colors hover:border-primary-ring/50 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary-ring disabled:opacity-60">
      <Icon icon={busy ? 'lucide:loader-circle' : 'lucide:plus'} aria-hidden="true" className={busy ? 'size-4 animate-spin' : 'size-4'} />
      {label}
    </button>}>
    {Object.entries(COLUMN_TYPE_SECTIONS).map(([section, types]) => <div key={section} className="p-1">
      <p className="px-2 pb-1 text-xs opacity-70">{i18n(`pages.app.cubs-database.secoes-tipos.${section}`)}</p>
      {types.map(type => <button key={type} type="button" disabled={type === 'relation' && !workspaceId}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-active focus-visible:outline-2 focus-visible:outline-primary-ring disabled:opacity-50"
        onClick={() => {setOpen(false); onSelect(type)}}>
        <Icon icon={TYPE_ICON[type]} className="size-4" aria-hidden="true" />
        {i18n(`pages.app.cubs-database.tipos.${type}`)}
      </button>)}
    </div>)}
  </Popover>
}
