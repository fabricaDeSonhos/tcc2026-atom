import { isActive, type Editor } from '@tiptap/core'
import type { EditorState } from '@tiptap/pm/state'
import { useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { Icon } from '@iconify/react'
import { Button, OPTION_COLORS, OPTION_COLOR_SWATCH, Popover, cn } from 'cubs-components'
import { useState, type ReactNode } from 'react'

import { Typography } from '@components/Typography'
import { i18n } from '@/lib/i18n'

import { adjustCurrentBlockIndent } from './editorExtensions'
import { insertBlockFromCatalog } from './blockCatalog'
import { LinkFields } from './LinkFields'

interface EditorMenusProps {
  editor: Editor
}

interface MenuGroupProps {
  label: string
  icon: string
  children: ReactNode
}

interface ToolbarButtonProps {
  label: string
  icon?: string
  text?: string
  active?: boolean
  onSelect: () => void
}

function ToolbarButton({ label, icon, text, active, onSelect }: ToolbarButtonProps) {
  return (
    <Button
      variant="text"
      color="from-theme"
      className={cn('size-9 p-0', active && 'bg-active')}
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onSelect}
    >
      {icon && <Icon icon={icon} fontSize={17} />}
      {text && (
        <Typography variant="caption" as="span" className="font-semibold text-foreground">
          {text}
        </Typography>
      )}
    </Button>
  )
}

function MenuGroup({ label, icon, children }: MenuGroupProps) {
  return (
    <Popover
      side="top"
      align="center"
      sideOffset={8}
      className="p-2"
      trigger={
        <Button
          variant="text"
          color="from-theme"
          className="size-9 p-0"
          aria-label={label}
          onMouseDown={(event) => event.preventDefault()}
        >
          <Icon icon={icon} fontSize={17} />
        </Button>
      }
    >
      {children}
    </Popover>
  )
}

function EmphasisGroup({ editor }: EditorMenusProps) {
  return (
    <MenuGroup label={i18n('pages.block-editor.toolbar.emphasis')} icon="lucide:bold">
      <div className="flex items-center gap-1">
        <ToolbarButton
          label={i18n('pages.block-editor.toolbar.bold')}
          icon="lucide:bold"
          active={editor.isActive('bold')}
          onSelect={() => editor.chain().focus().toggleBold().run()}
        />
        <ToolbarButton
          label={i18n('pages.block-editor.toolbar.italic')}
          icon="lucide:italic"
          active={editor.isActive('italic')}
          onSelect={() => editor.chain().focus().toggleItalic().run()}
        />
        <ToolbarButton
          label={i18n('pages.block-editor.toolbar.underline')}
          icon="lucide:underline"
          active={editor.isActive('underline')}
          onSelect={() => editor.chain().focus().toggleUnderline().run()}
        />
      </div>
    </MenuGroup>
  )
}

type InsertMode = 'actions' | 'link' | 'link-card'

function InsertGroup({ editor }: EditorMenusProps) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<InsertMode>('actions')
  const [href, setHref] = useState('')

  const close = () => {
    setOpen(false)
    setMode('actions')
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) setMode('actions')
      }}
      side="top"
      align="center"
      sideOffset={8}
      className="p-2"
      onCloseAutoFocus={(event) => event.preventDefault()}
      trigger={
        <Button
          variant="text"
          color="from-theme"
          className="size-9 p-0"
          aria-label={i18n('pages.block-editor.toolbar.insert')}
          onMouseDown={(event) => event.preventDefault()}
        >
          <Icon icon="lucide:braces" fontSize={17} />
        </Button>
      }
    >
      {mode === 'actions' ? (
        <div className="flex items-center gap-1">
          <ToolbarButton
            label={i18n('pages.block-editor.toolbar.inline-link')}
            icon="lucide:link"
            active={editor.isActive('link')}
            onSelect={() => {
              const currentHref = editor.getAttributes('link').href
              setHref(typeof currentHref === 'string' ? currentHref : '')
              setMode('link')
            }}
          />
          <ToolbarButton
            label={i18n('pages.block-editor.blocks.link-card')}
            icon="lucide:panel-top"
            onSelect={() => setMode('link-card')}
          />
          <ToolbarButton
            label={i18n('pages.block-editor.toolbar.code')}
            icon="lucide:code-2"
            active={editor.isActive('code')}
            onSelect={() => {
              editor.chain().focus().toggleCode().run()
              close()
            }}
          />
          <ToolbarButton
            label={i18n('pages.block-editor.toolbar.equation')}
            icon="lucide:sigma"
            onSelect={() => {
              const position = editor.state.selection.from
              close()
              editor.chain().focus().insertInlineMath({ latex: 'x^2' }).setNodeSelection(position).run()
            }}
          />
          <ToolbarButton label={i18n('pages.block-editor.blocks.math-block')} icon="lucide:square-sigma"
            onSelect={() => { close(); insertBlockFromCatalog(editor, 'math-block') }} />
          <ToolbarButton label={i18n('pages.block-editor.blocks.code-block')} icon="lucide:square-code"
            onSelect={() => { close(); insertBlockFromCatalog(editor, 'code-block') }} />
        </div>
      ) : (
        <div className="w-[min(18rem,calc(100vw-3rem))] p-1">
          <LinkFields
            card={mode === 'link-card'}
            initialHref={mode === 'link' ? href : undefined}
            initialTitle={mode === 'link-card' ? editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, ' ') : undefined}
            onApply={(address, title) => {
              const applied = mode === 'link-card'
                ? insertBlockFromCatalog(editor, 'link-card', { href: address, title })
                : editor.chain().focus().extendMarkRange('link').setLink({ href: address }).run()
              if (applied) close()
              return applied
            }}
            onRemove={mode === 'link' && href ? () => {
              editor.chain().focus().extendMarkRange('link').unsetLink().run()
              close()
            } : undefined}
          />
        </div>
      )}
    </Popover>
  )
}

interface ColorSwatchProps {
  label: string
  className: string
  active: boolean
  onSelect: () => void
}

function ColorSwatch({ label, className, active, onSelect }: ColorSwatchProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      className={cn(
        'size-6 rounded-full border-2 border-background shadow-sm transition-transform hover:scale-110',
        className,
        active && 'ring-2 ring-foreground ring-offset-1 ring-offset-background',
      )}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onSelect}
    />
  )
}

function ColorGroup({ editor }: EditorMenusProps) {
  return (
    <MenuGroup label={i18n('pages.block-editor.toolbar.colors')} icon="lucide:palette">
      <div className="grid gap-2 p-1">
        {(['text-color', 'markup-color'] as const).map((mode) => {
          const markup = mode === 'markup-color'
          const label = i18n(`pages.block-editor.toolbar.${mode}`)
          return <div key={mode} role="group" aria-label={label}>
            <div className="flex items-center justify-between gap-3">
              <Typography variant="caption" as="span">{label}</Typography>
              <ToolbarButton
                label={i18n(`pages.block-editor.toolbar.${markup ? 'clear-markup' : 'clear-color'}`)}
                icon="lucide:rotate-ccw"
                onSelect={() => {
                  const chain = editor.chain().focus()
                  if (markup) chain.unsetHighlight().run()
                  else chain.unsetColor().run()
                }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {OPTION_COLORS.map((color) => {
                const token = `var(--p-${color})`
                const value = markup ? `color-mix(in oklab, ${token} 28%, transparent)` : token
                return <ColorSwatch
                  key={color}
                  label={i18n(`pages.block-editor.colors.${color}`)}
                  className={OPTION_COLOR_SWATCH[color]}
                  active={editor.isActive(markup ? 'highlight' : 'textStyle', { color: value })}
                  onSelect={() => {
                    const chain = editor.chain().focus()
                    if (markup) chain.setHighlight({ color: value }).run()
                    else chain.setColor(value).run()
                  }}
                />
              })}
            </div>
          </div>
        })}
      </div>
    </MenuGroup>
  )
}

function HeadingGroup({ editor }: EditorMenusProps) {
  return (
    <MenuGroup label={i18n('pages.block-editor.toolbar.headings')} icon="lucide:heading">
      <div className="flex items-center gap-1">
        {([1, 2, 3] as const).map((level) => (
          <ToolbarButton
            key={level}
            label={i18n('pages.block-editor.toolbar.heading', { level })}
            text={`H${level}`}
            active={editor.isActive('heading', { level })}
            onSelect={() => editor.chain().focus().toggleHeading({ level }).run()}
          />
        ))}
      </div>
    </MenuGroup>
  )
}

const TEXT_ALIGNMENTS = ['left', 'center', 'right', 'justify'] as const

function TextAlignmentGroup({ editor }: EditorMenusProps) {
  return (
    <MenuGroup label={i18n('pages.block-editor.toolbar.alignment')} icon="lucide:align-left">
      <div className="flex items-center gap-1">
        {TEXT_ALIGNMENTS.map((alignment) => (
          <ToolbarButton
            key={alignment}
            label={i18n(`pages.block-editor.toolbar.align-${alignment}`)}
            icon={`lucide:align-${alignment}`}
            active={editor.isActive({ textAlign: alignment }) || (alignment === 'left' && editor.isActive({ textAlign: null }))}
            onSelect={() => editor.chain().focus().setTextAlign(alignment).run()}
          />
        ))}
      </div>
    </MenuGroup>
  )
}

function isListSelected(editor: Editor): boolean {
  return (
    !editor.state.selection.empty &&
    (editor.isActive('taskList') ||
      editor.isActive('bulletList') ||
      editor.isActive('orderedList'))
  )
}

function ListIndentControls({ editor }: EditorMenusProps) {
  return (
    <>
      <ToolbarButton
        label={i18n('pages.block-editor.toolbar.outdent')}
        icon="lucide:indent-decrease"
        onSelect={() => {
          editor.chain().focus().run()
          adjustCurrentBlockIndent(editor, -1)
        }}
      />
      <ToolbarButton
        label={i18n('pages.block-editor.toolbar.indent')}
        icon="lucide:indent-increase"
        onSelect={() => {
          editor.chain().focus().run()
          adjustCurrentBlockIndent(editor, 1)
        }}
      />
    </>
  )
}

function shouldShowBubbleMenu({ state, from, to }: { state: EditorState; from: number; to: number }) {
  return !state.selection.empty && from !== to &&
    !isActive(state, 'inlineMath') && !isActive(state, 'blockMath') && !isActive(state, 'codeBlock') &&
    !isActive(state, 'linkCard')
}

export function EditorMenus({ editor }: EditorMenusProps) {
  const menuState = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) => {
      const currentSelection = currentEditor.state.selection
      return {
        from: currentSelection.from,
        to: currentSelection.to,
        empty: currentSelection.empty,
        listSelected: isListSelected(currentEditor),
        activeFormatting: [
          currentEditor.isActive('bold'),
          currentEditor.isActive('italic'),
          currentEditor.isActive('underline'),
          currentEditor.isActive('link'),
          currentEditor.isActive('code'),
          currentEditor.getAttributes('textStyle').color ?? '',
          currentEditor.getAttributes('highlight').color ?? '',
          currentEditor.getAttributes('heading').level ?? '',
          ...TEXT_ALIGNMENTS.map((alignment) => currentEditor.isActive({ textAlign: alignment })),
        ].join('|'),
      }
    },
  })

  return (
    <>
      <BubbleMenu
        editor={editor}
        pluginKey="cubs-rich-text-bubble-menu"
        updateDelay={0}
        resizeDelay={0}
        shouldShow={shouldShowBubbleMenu}
        appendTo={() => editor.view.dom.closest<HTMLElement>('[role="dialog"]') ?? document.body}
        options={{ strategy: 'fixed', placement: 'top', offset: 10 }}
        className="z-[80] flex items-center gap-1 rounded-lg border border-divider-contrast bg-glass p-1 shadow-xl backdrop-blur-md"
      >
        <EmphasisGroup editor={editor} />
        <span className="mx-0.5 h-6 w-px bg-divider" aria-hidden="true" />
        <InsertGroup editor={editor} />
        <span className="mx-0.5 h-6 w-px bg-divider" aria-hidden="true" />
        <ColorGroup editor={editor} />
        <span className="mx-0.5 h-6 w-px bg-divider" aria-hidden="true" />
        {menuState.listSelected && (
          <>
            <ListIndentControls editor={editor} />
            <span className="mx-0.5 h-6 w-px bg-divider" aria-hidden="true" />
          </>
        )}
        <HeadingGroup editor={editor} />
        <span className="mx-0.5 h-6 w-px bg-divider" aria-hidden="true" />
        <TextAlignmentGroup editor={editor} />
      </BubbleMenu>

    </>
  )
}
