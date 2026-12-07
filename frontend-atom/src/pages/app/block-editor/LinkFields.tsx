import { Icon } from '@iconify/react'
import { Button } from 'cubs-components'
import { TextInput } from 'cubs-components/forms'
import { useState } from 'react'

import { i18n } from '@/lib/i18n'

import { normalizeEditorLink } from './linkAddress'

interface LinkFieldsProps {
  card?: boolean
  initialHref?: string
  initialTitle?: string
  onApply: (href: string, title: string) => boolean
  onRemove?: () => void
}

export function LinkFields({ card = false, initialHref = '', initialTitle = '', onApply, onRemove }: LinkFieldsProps) {
  const [value, setValue] = useState(initialHref)
  const [title, setTitle] = useState(initialTitle)
  const [invalid, setInvalid] = useState(false)

  return (
    <form
      className="grid w-full max-w-80 gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        const href = normalizeEditorLink(value, card)
        if (!href || !onApply(href, title.trim())) setInvalid(true)
      }}
    >
      <TextInput
        autoFocus
        size="sm"
        label={i18n('pages.block-editor.toolbar.link-value')}
        inputMode="url"
        placeholder="https://"
        value={value}
        errorMessage={invalid ? i18n('pages.block-editor.toolbar.link-invalid') : undefined}
        onChange={(event) => {
          setValue(event.target.value)
          setInvalid(false)
        }}
      />
      {card && <TextInput
        size="sm"
        label={i18n('pages.block-editor.toolbar.link-title')}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />}
      <div className="flex items-center justify-end gap-2">
        {onRemove && <Button type="button" variant="text" color="from-theme" onClick={onRemove}>
          {i18n('pages.block-editor.toolbar.unlink')}
        </Button>}
        <Button type="submit" className="gap-1.5">
          <Icon icon="lucide:check" aria-hidden="true" />
          {i18n('pages.block-editor.toolbar.apply')}
        </Button>
      </div>
    </form>
  )
}
