import type { Editor } from '@tiptap/core'
import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model'
import { NodeSelection, Selection } from '@tiptap/pm/state'

import textPreview from '@/assets/block-previews/text.webp'
import bulletListPreview from '@/assets/block-previews/bullet-list.webp'
import numberedListPreview from '@/assets/block-previews/numbered-list.webp'
import checkListPreview from '@/assets/block-previews/check-list.webp'
import mathPreview from '@/assets/block-previews/math-block.webp'
import codePreview from '@/assets/block-previews/code-block.webp'
import tablePreview from '@/assets/block-previews/table-recursive.webp'
import calendarPreview from '@/assets/block-previews/calendar-recursive.webp'
import formPreview from '@/assets/block-previews/form.webp'

import type { EditorBlockKind } from './types'
import { defaultRecursiveConfig } from '@/shared/recursive-template'
import { webLink } from './linkAddress'

export type EditorBlockOptionId =
  | 'text'
  | 'link-card'
  | 'bullet-list'
  | 'numbered-list'
  | 'check-list'
  | 'math-block'
  | 'code-block'
  | 'table-recursive'
  | 'calendar-recursive'
  | 'form'

export type EditorBlockContentPreset =
  | 'paragraph'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'blockMath'
  | 'codeBlock'

export interface EditorBlockPayloadPreset {
  action: 'insert'
  kind: EditorBlockKind
  content?: EditorBlockContentPreset
  attrs: {
    indent: number
  }
}

export interface EditorBlockOption {
  id: EditorBlockOptionId
  icon: string
  image?: string
  keys: { title: string; description: string }
  payload: EditorBlockPayloadPreset
}

export const EDITOR_BLOCK_OPTIONS = {
  form: {
    id: 'form',
    icon: 'lucide:list-checks',
    image: formPreview,
    keys: { title: 'pages.block-editor.blocks.form', description: 'pages.block-editor.block-library.cards.form.description' },
    payload: { action: 'insert', kind: 'form', content: 'paragraph', attrs: { indent: 0 } },
  },
  'table-recursive': {
    id: 'table-recursive',
    icon: 'lucide:table',
    image: tablePreview,
    keys: { title: 'recursive.table', description: 'pages.block-editor.block-library.cards.table-recursive.description' },
    payload: { action: 'insert', kind: 'tableRecursive', content: 'paragraph', attrs: { indent: 0 } },
  },
  'calendar-recursive': {
    id: 'calendar-recursive',
    icon: 'lucide:calendar-days',
    image: calendarPreview,
    keys: { title: 'recursive.calendar', description: 'pages.block-editor.block-library.cards.calendar-recursive.description' },
    payload: { action: 'insert', kind: 'calendarRecursive', content: 'paragraph', attrs: { indent: 0 } },
  },
  text: {
    id: 'text',
    icon: 'lucide:text-cursor-input',
    image: textPreview,
    keys: { title: 'pages.block-editor.blocks.rich-text', description: 'pages.block-editor.block-library.cards.text.description' },
    payload: {
      action: 'insert',
      kind: 'richText',
      content: 'paragraph',
      attrs: { indent: 0 },
    },
  },
  'link-card': {
    id: 'link-card',
    icon: 'lucide:link',
    keys: { title: 'pages.block-editor.blocks.link-card', description: 'pages.block-editor.block-library.cards.link-card.description' },
    payload: { action: 'insert', kind: 'linkCard', attrs: { indent: 0 } },
  },
  'bullet-list': {
    id: 'bullet-list',
    icon: 'lucide:list',
    image: bulletListPreview,
    keys: { title: 'pages.block-editor.blocks.bullet-list', description: 'pages.block-editor.block-library.cards.bullet-list.description' },
    payload: {
      action: 'insert',
      kind: 'bulletList',
      content: 'bulletList',
      attrs: { indent: 0 },
    },
  },
  'numbered-list': {
    id: 'numbered-list',
    icon: 'lucide:list-ordered',
    image: numberedListPreview,
    keys: { title: 'pages.block-editor.blocks.enumerate-list', description: 'pages.block-editor.block-library.cards.numbered-list.description' },
    payload: {
      action: 'insert',
      kind: 'enumerateList',
      content: 'orderedList',
      attrs: { indent: 0 },
    },
  },
  'check-list': {
    id: 'check-list',
    icon: 'lucide:list-checks',
    image: checkListPreview,
    keys: { title: 'pages.block-editor.blocks.check-list', description: 'pages.block-editor.block-library.cards.check-list.description' },
    payload: {
      action: 'insert',
      kind: 'checkList',
      content: 'taskList',
      attrs: { indent: 0 },
    },
  },
  'math-block': {
    id: 'math-block', icon: 'lucide:sigma',
    image: mathPreview,
    keys: { title: 'pages.block-editor.blocks.math-block', description: 'pages.block-editor.block-library.cards.math-block.description' },
    payload: { action: 'insert', kind: 'mathBlock', content: 'blockMath', attrs: { indent: 0 } },
  },
  'code-block': {
    id: 'code-block', icon: 'lucide:code',
    image: codePreview,
    keys: { title: 'pages.block-editor.blocks.code-block', description: 'pages.block-editor.block-library.cards.code-block.description' },
    payload: { action: 'insert', kind: 'codeBlock', content: 'codeBlock', attrs: { indent: 0 } },
  },
} as const satisfies Record<EditorBlockOptionId, EditorBlockOption>

export const DEFAULT_EDITOR_BLOCK_OPTION_ID: EditorBlockOptionId = 'text'

export const EDITOR_BLOCK_SECTIONS: { labelKey: string; options: EditorBlockOptionId[] }[] = [
  { labelKey: 'pages.block-editor.block-library.sections.text', options: ['text', 'bullet-list', 'numbered-list', 'check-list'] },
  { labelKey: 'pages.block-editor.block-library.sections.technical', options: ['math-block', 'code-block'] },
  { labelKey: 'pages.block-editor.block-library.sections.media', options: ['link-card'] },
  { labelKey: 'pages.block-editor.block-library.sections.custom-fields', options: ['table-recursive', 'calendar-recursive', 'form'] },
]

const EDITOR_BLOCK_OPTION_BY_KIND: Record<EditorBlockKind, EditorBlockOptionId> = {
  richText: 'text',
  linkCard: 'link-card',
  bulletList: 'bullet-list',
  enumerateList: 'numbered-list',
  checkList: 'check-list',
  mathBlock: 'math-block',
  codeBlock: 'code-block',
  tableRecursive: 'table-recursive',
  calendarRecursive: 'calendar-recursive',
  form: 'form',
  formSubmit: 'form',
}

export function editorBlockOptionForKind(kind: string): EditorBlockOption {
  const optionId = EDITOR_BLOCK_OPTION_BY_KIND[kind as EditorBlockKind]
    ?? DEFAULT_EDITOR_BLOCK_OPTION_ID
  return EDITOR_BLOCK_OPTIONS[optionId]
}

const CONTENT_BUILDERS: Record<
  EditorBlockContentPreset,
  (schema: Schema) => ProseMirrorNode
> = {
  blockMath: (schema) => schema.nodes.blockMath.create({ latex: 'x^2' }),
  codeBlock: (schema) => schema.nodes.codeBlock.create({ language: 'plaintext' }),
  paragraph: (schema) => schema.nodes.paragraph.create(),
  bulletList: (schema) => schema.nodes.bulletList.create(
    null,
    schema.nodes.listItem.create(null, schema.nodes.paragraph.create()),
  ),
  orderedList: (schema) => schema.nodes.orderedList.create(
    null,
    schema.nodes.listItem.create(null, schema.nodes.paragraph.create()),
  ),
  taskList: (schema) => schema.nodes.taskList.create(
    null,
    schema.nodes.taskItem.create(
      { checked: false },
      schema.nodes.paragraph.create(),
    ),
  ),
}

function editableBlockDepth(editor: Editor): number | null {
  const { $from } = editor.state.selection
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === 'editableBlock') return depth
  }
  return null
}

function isEmptyTextBlock(node: ProseMirrorNode): boolean {
  return (
    node.attrs.kind === 'richText' &&
    node.childCount === 1 &&
    node.firstChild?.type.name === 'paragraph' &&
    node.firstChild.content.size === 0
  )
}

export function insertBlockFromCatalog(
  editor: Editor,
  optionId: EditorBlockOptionId,
  { formViewId, href, title }: { formViewId?: string; href?: string; title?: string } = {},
): boolean {
  const option = EDITOR_BLOCK_OPTIONS[optionId]
  if (!editor.isEditable || option.payload.action !== 'insert') return false
  if (optionId === 'form' && !formViewId) return false
  const { schema } = editor.state
  const url = optionId === 'link-card' ? webLink(href) : null
  const content = 'content' in option.payload ? CONTENT_BUILDERS[option.payload.content](schema)
    : url ? schema.nodes.linkCard.create({ href: url.href, title }) : null
  if (!content) return false

  const { state } = editor
  const { selection } = state
  const { $from } = selection
  const id = crypto.randomUUID()
  const partnerId = optionId === 'form' ? crypto.randomUUID() : undefined
  const block = state.schema.nodes.editableBlock.create(
    {
      id,
      kind: option.payload.kind,
      ...(partnerId && { formViewId, formPartnerId: partnerId }),
      ...(['tableRecursive', 'calendarRecursive'].includes(option.payload.kind) ? { recursive: defaultRecursiveConfig() } : {}),
      ...option.payload.attrs,
    },
    content,
  )
  const blocks = partnerId ? [block, block.type.create({ id: partnerId, kind: 'formSubmit', formPartnerId: id, formAlignment: 'right' },
    state.schema.nodes.paragraph.create())] : [block]
  const transaction = state.tr
  const depth = editableBlockDepth(editor)
  let insertionPosition: number
  if (selection instanceof NodeSelection && selection.node.type.name === 'editableBlock') {
    insertionPosition = selection.to
    transaction.insert(insertionPosition, blocks)
  } else if (depth !== null) {
    const sourceStart = $from.before(depth)
    const sourceEnd = $from.after(depth)
    insertionPosition = sourceEnd
    if (isEmptyTextBlock($from.node(depth))) {
      insertionPosition = sourceStart
      transaction.replaceWith(sourceStart, sourceEnd, blocks)
    } else {
      transaction.insert(insertionPosition, blocks)
    }
  } else {
    const column = state.schema.nodes.blockColumn.create({ id: crypto.randomUUID(), span: 100 }, blocks)
    const row = state.schema.nodes.blockRow.create({ id: crypto.randomUUID() }, column)
    insertionPosition = state.doc.content.size + 2
    transaction.insert(state.doc.content.size, row)
  }
  transaction.setSelection(
    optionId === 'form' || optionId === 'link-card' ? NodeSelection.create(transaction.doc, insertionPosition)
      : Selection.near(transaction.doc.resolve(insertionPosition + 1), 1),
  )
  editor.view.dispatch(transaction.scrollIntoView())
  editor.commands.focus()
  return true
}
