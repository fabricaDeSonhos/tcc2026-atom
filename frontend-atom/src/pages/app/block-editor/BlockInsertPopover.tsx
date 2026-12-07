import type { Editor } from '@tiptap/core'
import { Icon } from '@iconify/react'
import { Button, Popover } from 'cubs-components'
import { flowColumns } from 'cubs-database'
import { useId, useRef, useState } from 'react'

import { i18n } from '@/lib/i18n'
import { EDITOR_BLOCK_OPTIONS, EDITOR_BLOCK_SECTIONS, insertBlockFromCatalog, type EditorBlockOption, type EditorBlockOptionId } from './blockCatalog'
import { useEditorEnvironment } from './editorEnvironmentContext'
import { LinkFields } from './LinkFields'

export function BlockInsertPopover({ editor }: { editor: Editor }) {
  const cardId = useId()
  const returnToEditor = useRef(false)
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<'catalog' | 'form' | 'link-card'>('catalog')
  const choosingForm = step === 'form'
  const [creatingForm, setCreatingForm] = useState(false)
  const [formError, setFormError] = useState(false)
  const { formSource } = useEditorEnvironment()
  const flows = flowColumns(formSource?.columns ?? [])
  const forms = Object.entries(formSource?.views ?? {}).filter(([, view]) =>
    view.view === 'form' && flows.some((flow) => flow.id === view.form?.flowColumnId))
  const createFormView = flows.length > 0 ? formSource?.createView : undefined
  const canInsertForm = forms.length > 0 || Boolean(createFormView)
  const label = i18n('pages.block-editor.block-library.title')
  const heading = choosingForm ? i18n('pages.block-editor.block-library.choose-form')
    : step === 'link-card' ? i18n('pages.block-editor.blocks.link-card') : label

  const finishInsertion = () => {
    returnToEditor.current = true
    setOpen(false)
  }

  const selectOption = (id: EditorBlockOptionId) => {
    if (id === 'form') {
      setStep('form')
      setFormError(false)
      return
    }
    if (id === 'link-card') {
      setStep('link-card')
      return
    }
    if (insertBlockFromCatalog(editor, id)) finishInsertion()
  }

  const insertForm = (viewId: string) => {
    if (!editor.isDestroyed && insertBlockFromCatalog(editor, 'form', { formViewId: viewId })) {
      finishInsertion()
    } else {
      setFormError(true)
    }
  }

  const createForm = async () => {
    if (!createFormView || creatingForm) return
    setCreatingForm(true)
    setFormError(false)
    try {
      insertForm(await createFormView())
    } catch {
      setFormError(true)
    } finally {
      setCreatingForm(false)
    }
  }

  return <div className="fixed bottom-4 right-4 z-30 sm:bottom-5 sm:right-5" data-block-insert-control>
    <Popover
      trigger={<Button className="h-10 gap-2 rounded-full px-4 shadow-md"
        onPointerDown={(event) => event.preventDefault()}>
        <Icon icon="lucide:plus" aria-hidden="true" fontSize={20} />
        {i18n('pages.block-editor.block-library.add')}
      </Button>}
      open={open} onOpenChange={(value) => {
        if (creatingForm) return
        if (value) {
          returnToEditor.current = false
          setStep('catalog')
        }
        setOpen(value)
      }}
      side="top" align="end" sideOffset={10} collisionPadding={12} sticky="always"
      surface="paper" contentLabel={label}
      onCloseAutoFocus={(event) => { if (returnToEditor.current) event.preventDefault() }}
      className="w-[min(27rem,calc(100vw-1.5rem))] max-h-[min(34rem,var(--radix-popover-content-available-height))] overflow-hidden"
    >
      <div className="flex max-h-[inherit] flex-col">
        <div className="flex shrink-0 items-center gap-2 border-b border-divider px-4 py-3">
          {step !== 'catalog' && <Button type="button" variant="text" className="size-7 p-0"
            aria-label={i18n('pages.block-editor.block-library.back')} disabled={creatingForm} onClick={() => setStep('catalog')}>
            <Icon icon="lucide:arrow-left" className="size-4" aria-hidden="true" />
          </Button>}
          <h2 className="text-sm font-semibold">{heading}</h2>
        </div>
        <div className="min-h-0 space-y-4 overflow-y-scroll overscroll-contain px-3 py-3 [scrollbar-gutter:stable]">
          {choosingForm ? <div className="grid gap-2">
            {forms.map(([id, view]) => <Button key={id} type="button" variant="outlined" className="justify-start"
              disabled={creatingForm} onClick={() => insertForm(id)}>{view.name}</Button>)}
            {createFormView && <Button type="button" disabled={creatingForm} onClick={() => { void createForm() }}>
              <Icon icon={creatingForm ? 'lucide:loader-circle' : 'lucide:plus'} className={creatingForm ? 'size-4 animate-spin' : 'size-4'} aria-hidden="true" />
              {i18n('pages.block-editor.block-library.create-form')}
            </Button>}
            {formError && <p role="alert" className="text-sm text-p-red">{i18n('pages.block-editor.block-library.form-error')}</p>}
          </div> : step === 'link-card' ? <LinkFields card onApply={(href, title) => {
            const inserted = insertBlockFromCatalog(editor, 'link-card', { href, title })
            if (inserted) finishInsertion()
            return inserted
          }} /> : <>
            {EDITOR_BLOCK_SECTIONS.map(({ labelKey, options }) => <section key={labelKey} aria-label={i18n(labelKey)}>
              <h3 className="mb-2 px-1 text-xs font-semibold opacity-70">{i18n(labelKey)}</h3>
              <div className="grid gap-2">
                {options.filter((id) => id !== 'form' || canInsertForm).map((id) => {
                  const { image, keys, icon }: EditorBlockOption = EDITOR_BLOCK_OPTIONS[id]
                  const titleId = `${cardId}-${id}-title`
                  const descriptionId = `${cardId}-${id}-description`
                  return <button key={id} type="button" onClick={() => selectOption(id)}
                    aria-labelledby={titleId} aria-describedby={descriptionId}
                    className="grid h-[5.75rem] w-full grid-cols-[40%_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden rounded-xl border border-divider bg-background text-left transition-colors hover:border-primary-ring/50 hover:bg-contrast focus-visible:border-primary-ring focus-visible:outline-none disabled:opacity-50">
                    {image
                      ? <img src={image} alt="" draggable={false} className="h-full min-h-0 w-full rounded-l-[inherit] border-r border-divider bg-white object-contain" />
                      : <span className="grid h-full place-items-center border-r border-divider bg-primary/10 text-primary-ink">
                          <Icon icon={icon} fontSize={26} aria-hidden="true" />
                        </span>}
                    <span className="flex min-w-0 flex-col justify-center gap-1 px-2.5 py-1.5 sm:px-3">
                      <span id={titleId} className="text-sm font-semibold leading-tight">{i18n(keys.title)}</span>
                      <span id={descriptionId} className="text-xs leading-snug opacity-75">{i18n(keys.description)}</span>
                    </span>
                  </button>
                })}
              </div>
            </section>)}
          </>}
        </div>
      </div>
    </Popover>
  </div>
}
