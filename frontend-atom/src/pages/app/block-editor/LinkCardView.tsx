import { Icon } from '@iconify/react'
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { Button, Popover, cn } from 'cubs-components'
import { useState } from 'react'

import { i18n } from '@/lib/i18n'

import { LinkFields } from './LinkFields'
import { webLink } from './linkAddress'

export function LinkCardView({ editor, node, selected, updateAttributes }: NodeViewProps) {
  const [open, setOpen] = useState(false)
  const url = webLink(node.attrs.href)
  const title = typeof node.attrs.title === 'string' ? node.attrs.title : ''
  const label = i18n('pages.block-editor.toolbar.edit-link')
  const details = <>
    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-p-purple/10 text-p-purple" aria-hidden="true">
      <Icon icon="lucide:link" fontSize={19} />
    </span>
    <span className="grid min-w-0 flex-1 gap-0.5">
      <span className="truncate text-sm font-semibold">{title || url?.hostname || i18n('pages.block-editor.toolbar.link-invalid')}</span>
      {url && <span className="truncate text-xs opacity-65">{url.host}{url.pathname === '/' ? '' : url.pathname}</span>}
    </span>
    {url && <Icon icon="lucide:external-link" className="size-4 shrink-0 text-p-purple" aria-hidden="true" />}
  </>

  return (
    <NodeViewWrapper
      contentEditable={false}
      data-editor-link-card=""
      className={cn(
        'flex min-w-0 items-center rounded-xl border bg-background focus-within:border-primary-ring hover:border-primary-ring',
        selected ? 'border-primary-ring' : 'border-divider',
      )}
    >
      {url
        ? <a className="cubs-editor-card-link flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-contrast"
            href={url.href} target="_blank" rel="noopener noreferrer">{details}</a>
        : <span className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5">{details}</span>}
      {editor.isEditable && <Popover open={open} onOpenChange={setOpen} side="top" align="end" sideOffset={8}
        className="w-[min(20rem,calc(100vw-1.5rem))] p-3"
        trigger={<Button type="button" variant="text" color="from-theme" className="me-2 size-8 shrink-0 p-0" aria-label={label}>
          <Icon icon="lucide:pencil" fontSize={16} aria-hidden="true" />
        </Button>}>
        <LinkFields card initialHref={url?.href} initialTitle={title} onApply={(href, nextTitle) => {
          updateAttributes({ href, title: nextTitle })
          setOpen(false)
          return true
        }} />
      </Popover>}
    </NodeViewWrapper>
  )
}
