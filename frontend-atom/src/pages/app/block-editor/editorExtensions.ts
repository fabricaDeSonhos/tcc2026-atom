import { Extension, isNodeEmpty, mergeAttributes, Node, type Editor } from '@tiptap/core'
import { Highlight } from '@tiptap/extension-highlight'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Mathematics } from '@tiptap/extension-mathematics'
import { TextAlign } from '@tiptap/extension-text-align'
import { Color, TextStyle } from '@tiptap/extension-text-style'
import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model'
import { NodeSelection, Plugin, Selection, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { ReactNodeViewRenderer } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'

import { i18n } from '@/lib/i18n'

import { ColumnLayoutRules } from './columnLayoutRules'
import {
  BlockColumnView,
  BlockRowView,
  CalloutView,
  EditableBlockView,
} from './EditorNodeViews'
import { EditorInlineLink, LinkCard } from './editorLinks'
import { EditorCodeBlock } from './codeBlock'
import { createEditorMention, EDITOR_MENTION_PLUGIN_KEY } from './editorMention'
import type { MentionOption } from '@/shared/mentions'
import type { EditorBlockKind } from './types'
import { isFormBlockKind, reconcileFormBlocks } from './formBlockPair'

const BLOCK_KINDS = new Set<EditorBlockKind>([
  'richText',
  'bulletList',
  'enumerateList',
  'checkList',
  'linkCard',
  'mathBlock',
  'codeBlock',
  'tableRecursive',
  'calendarRecursive',
  'form',
  'formSubmit',
])

function normalizeIndent(value: unknown): number {
  const indent = Number(value)
  if (!Number.isFinite(indent)) return 0
  return Math.min(3, Math.max(0, Math.round(indent)))
}

function normalizeKind(value: unknown): EditorBlockKind {
  return typeof value === 'string' && BLOCK_KINDS.has(value as EditorBlockKind)
    ? (value as EditorBlockKind)
    : 'richText'
}

function ancestorDepth(editor: Editor, nodeName: string): number | null {
  const { $from } = editor.state.selection
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === nodeName) return depth
  }
  return null
}

export function adjustCurrentBlockIndent(editor: Editor, delta: number): boolean {
  const blockDepth = ancestorDepth(editor, 'editableBlock')
  if (blockDepth === null) return false

  const { $from } = editor.state.selection
  const block = $from.node(blockDepth)
  const kind = normalizeKind(block.attrs.kind)
  if (kind !== 'bulletList' && kind !== 'enumerateList' && kind !== 'checkList') {
    return false
  }

  const indent = normalizeIndent(block.attrs.indent)
  const nextIndent = normalizeIndent(indent + delta)
  if (nextIndent === indent) return true

  editor.view.dispatch(
    editor.state.tr.setNodeMarkup($from.before(blockDepth), undefined, {
      ...block.attrs,
      indent: nextIndent,
    }),
  )
  return true
}

function emptyParagraph(schema: Schema) {
  return schema.nodes.paragraph.create()
}

export interface NextBlockSeed {
  content: ProseMirrorNode
  indent: number
  kind: EditorBlockKind
}

export function createNextBlockSeed(
  source: ProseMirrorNode,
  schema: Schema,
): NextBlockSeed {
  const kind = normalizeKind(source.attrs.kind)
  const sourceContent = source.firstChild
  const indent = normalizeIndent(source.attrs.indent)

  if (kind === 'bulletList') {
    return {
      kind,
      indent,
      content: schema.nodes.bulletList.create(
        sourceContent?.type.name === 'bulletList' ? sourceContent.attrs : null,
        schema.nodes.listItem.create(null, emptyParagraph(schema)),
      ),
    }
  }

  if (kind === 'enumerateList') {
    return {
      kind,
      indent,
      content: schema.nodes.orderedList.create(
        sourceContent?.type.name === 'orderedList' ? sourceContent.attrs : null,
        schema.nodes.listItem.create(null, emptyParagraph(schema)),
      ),
    }
  }

  if (kind === 'checkList') {
    return {
      kind,
      indent,
      content: schema.nodes.taskList.create(
        sourceContent?.type.name === 'taskList' ? sourceContent.attrs : null,
        schema.nodes.taskItem.create({ checked: false }, emptyParagraph(schema)),
      ),
    }
  }

  return {
    kind: 'richText',
    indent: 0,
    content: emptyParagraph(schema),
  }
}

function insertBlockAfterCurrentItem(editor: Editor): boolean {
  const { state } = editor
  const { selection } = state
  if (selection instanceof NodeSelection && (isFormBlockKind(selection.node.attrs.kind) || selection.node.attrs.kind === 'linkCard')) {
    const { to } = selection
    const newBlock = state.schema.nodes.editableBlock.create(
      { id: crypto.randomUUID(), kind: 'richText' },
      emptyParagraph(state.schema),
    )
    const transaction = state.tr.insert(to, newBlock)
    editor.view.dispatch(transaction.setSelection(Selection.near(transaction.doc.resolve(to + 1))).scrollIntoView())
    return true
  }
  const blockDepth = ancestorDepth(editor, 'editableBlock')
  const columnDepth = ancestorDepth(editor, 'blockColumn')
  if (blockDepth === null || columnDepth === null) return false

  const { $from } = state.selection
  const sourceBlock = $from.node(blockDepth)
  if (isFormBlockKind(sourceBlock.attrs.kind)) return false
  const blockEnd = $from.after(blockDepth)
  const nextBlockSeed = createNextBlockSeed(sourceBlock, state.schema)
  const newBlock = sourceBlock.type.create(
    {
      ...sourceBlock.attrs,
      formViewId: null,
      formAlignment: null,
      formPartnerId: null,
      formFullWidth: false,
      id: crypto.randomUUID(),
      kind: nextBlockSeed.kind,
      indent: nextBlockSeed.indent,
    },
    nextBlockSeed.content,
  )

  const transaction = state.tr.deleteSelection()
  const insertPosition = transaction.mapping.map(blockEnd)
  transaction.insert(insertPosition, newBlock)
  transaction.setSelection(Selection.near(transaction.doc.resolve(insertPosition + 1), 1))
  editor.view.dispatch(transaction.scrollIntoView())
  return true
}

function deleteEmptyBlock(editor: Editor): boolean {
  const { state, view } = editor
  const { selection } = state
  if (!editor.isEditable || !(selection instanceof TextSelection) || !selection.empty) return false

  const blockDepth = ancestorDepth(editor, 'editableBlock')
  if (blockDepth === null) return false
  const { $from } = selection
  const block = $from.node(blockDepth)
  const kind = normalizeKind(block.attrs.kind)
  if (kind === 'tableRecursive' || kind === 'calendarRecursive' || isFormBlockKind(kind) || !isNodeEmpty(block)) return false

  // Remove empty columns and rows when the schema requires them to have children.
  for (let depth = blockDepth; depth > 0; depth -= 1) {
    const parent = $from.node(depth - 1)
    const index = $from.index(depth - 1)
    if (!parent.canReplace(index, index + 1)) continue

    const from = $from.before(depth)
    const transaction = state.tr.delete(from, $from.after(depth))
    const position = transaction.doc.resolve(from)
    const selection = Selection.findFrom(position, -1, true)
      ?? Selection.findFrom(position, 1, true)
      ?? Selection.near(position, -1)
    view.dispatch(transaction.setSelection(selection).scrollIntoView())
    return true
  }

  // The document always needs one editable line.
  const paragraph = emptyParagraph(state.schema)
  if (kind !== 'richText' || block.childCount !== 1 || !block.firstChild?.eq(paragraph)) {
    const from = $from.before(blockDepth)
    const replacement = block.type.create(null, paragraph)
    const transaction = state.tr.replaceWith(from, $from.after(blockDepth), replacement)
    view.dispatch(transaction.setSelection(Selection.near(transaction.doc.resolve(from + 1))).scrollIntoView())
  }
  return true
}

const BlockKeyboardShortcuts = Extension.create({
  name: 'blockKeyboardShortcuts',
  priority: 1_000,

  addKeyboardShortcuts() {
    return {
      Backspace: () => deleteEmptyBlock(this.editor),
      Enter: () => this.editor.isActive('codeBlock') || EDITOR_MENTION_PLUGIN_KEY.getState(this.editor.state)?.active ? false : insertBlockAfterCurrentItem(this.editor),
      ArrowDown: () => {
        const { $from, empty } = this.editor.state.selection
        const depth = ancestorDepth(this.editor, 'editableBlock')
        if (!empty || depth === null || !this.editor.isActive('codeBlock')
          || $from.parentOffset !== $from.parent.content.size
          || $from.indexAfter(depth) !== $from.node(depth).childCount) return false
        return insertBlockAfterCurrentItem(this.editor)
      },
      Tab: () => adjustCurrentBlockIndent(this.editor, 1),
      'Shift-Tab': () => adjustCurrentBlockIndent(this.editor, -1),
    }
  },
})

const BlockDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: 'blockRow+',
})

const STRUCTURAL_NODES = new Set(['blockRow', 'blockColumn', 'editableBlock'])

const BlockIdentity = Extension.create({
  name: 'blockIdentity',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((transaction) => transaction.docChanged)) return null

          const transaction = newState.tr
          let changed = false
          newState.doc.descendants((node, position) => {
            const id = node.attrs.id
            if (
              !STRUCTURAL_NODES.has(node.type.name) ||
              (typeof id === 'string' && id.length > 0)
            ) {
              return
            }

            transaction.setNodeMarkup(position, undefined, {
              ...node.attrs,
              id: crypto.randomUUID(),
            })
            changed = true
          })

          return changed ? transaction : null
        },
      }),
    ]
  },
})

const TextBlockPlaceholder = Extension.create({
  name: 'textBlockPlaceholder',

  addProseMirrorPlugins() {
    const { editor } = this
    return [
      new Plugin({
        props: {
          decorations(state) {
            const { $from, empty } = state.selection
            const node = $from.parent
            let documentEmpty = state.doc.textContent.length === 0
            if (documentEmpty) state.doc.descendants((candidate) => {
              if (candidate.isLeaf && !['text', 'hardBreak'].includes(candidate.type.name)) documentEmpty = false
              return documentEmpty
            })
            let block: ProseMirrorNode | null = null
            for (let depth = $from.depth - 1; depth > 0; depth--) {
              if ($from.node(depth).type.name === 'editableBlock') { block = $from.node(depth); break }
            }
            if ((!editor.isFocused && !documentEmpty) || !empty || !node.isTextblock || node.type.name === 'codeBlock' || node.content.size > 0
              || !editor.isEditable || !block || ['mathBlock', 'codeBlock', 'tableRecursive', 'calendarRecursive'].includes(normalizeKind(block.attrs.kind))
              || isFormBlockKind(block.attrs.kind)) {
              return DecorationSet.empty
            }
            const position = $from.before()
            return DecorationSet.create(state.doc, [Decoration.node(position, position + node.nodeSize, {
                class: 'cubs-editor-text-placeholder',
                'data-placeholder': i18n('pages.block-editor.editor.text-placeholder'),
            })])
          },
        },
      }),
    ]
  },
})

export const BlockRow = Node.create({
  name: 'blockRow',
  group: 'block',
  content: 'blockColumn{1,4}',
  defining: true,
  isolating: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-row-id'),
        renderHTML: ({ id }) => (id ? { 'data-row-id': id } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-editor-row]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-editor-row': '' }), 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(BlockRowView, { trackNodeViewPosition: true })
  },
})

export const BlockColumn = Node.create({
  name: 'blockColumn',
  group: 'column',
  content: '(editableBlock|blockRow)+',
  defining: true,
  isolating: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-column-id'),
        renderHTML: ({ id }) => (id ? { 'data-column-id': id } : {}),
      },
      span: {
        default: ColumnLayoutRules.totalPercent,
        parseHTML: (element) => ColumnLayoutRules.storedWidth(
          element.getAttribute('data-column-width')
            ?? element.getAttribute('data-column-span'),
        ),
        renderHTML: ({ span }) => ({
          'data-column-width': ColumnLayoutRules.storedWidth(span),
        }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'section[data-editor-column]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['section', mergeAttributes(HTMLAttributes, { 'data-editor-column': '' }), 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(BlockColumnView, { trackNodeViewPosition: true })
  },
})

export const EditableBlock = Node.create({
  name: 'editableBlock',
  group: 'blockItem',
  content:
    '(paragraph|heading|bulletList|orderedList|taskList|blockquote|codeBlock|horizontalRule|callout|blockMath|linkCard)+',
  defining: true,
  isolating: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-block-id'),
        renderHTML: ({ id }) => (id ? { 'data-block-id': id } : {}),
      },
      kind: {
        default: 'richText',
        parseHTML: (element) => element.getAttribute('data-block-kind') ?? 'richText',
        renderHTML: ({ kind }) => ({ 'data-block-kind': normalizeKind(kind) }),
      },
      indent: {
        default: 0,
        parseHTML: (element) => normalizeIndent(element.getAttribute('data-block-indent')),
        renderHTML: ({ indent }) => ({ 'data-block-indent': normalizeIndent(indent) }),
      },
      recursive: { default: null, parseHTML: (element) => { try { return JSON.parse(element.getAttribute('data-recursive') ?? 'null') } catch { return null } }, renderHTML: ({ recursive }) => recursive ? { 'data-recursive': JSON.stringify(recursive) } : {} },
      formViewId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-form-view-id'),
        renderHTML: ({ formViewId }) => formViewId ? { 'data-form-view-id': formViewId } : {},
      },
      formAlignment: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-form-alignment'),
        renderHTML: ({ formAlignment }) => formAlignment ? { 'data-form-alignment': formAlignment } : {},
      },
      formPartnerId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-form-partner-id'),
        renderHTML: ({ formPartnerId }) => formPartnerId ? { 'data-form-partner-id': formPartnerId } : {},
      },
      formFullWidth: {
        default: false,
        parseHTML: (element) => element.getAttribute('data-form-full-width') === 'true',
        renderHTML: ({ formFullWidth }) => formFullWidth ? { 'data-form-full-width': 'true' } : {},
      },
    }
  },

  parseHTML() {
    return [{ tag: 'section[data-editor-block]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['section', mergeAttributes(HTMLAttributes, { 'data-editor-block': '' }), 0]
  },

  addNodeView() {
    const createView = ReactNodeViewRenderer(EditableBlockView, { trackNodeViewPosition: true })
    return (props) => {
      const view = createView(props), stopEvent = view.stopEvent?.bind(view)
      view.stopEvent = (event) => event.target instanceof Element && Boolean(event.target.closest('.recursive-table-editor, [data-form-controls]'))
        ? true : stopEvent?.(event) ?? false
      return view
    }
  },
})

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'inline*',
  defining: true,

  parseHTML() {
    return [{ tag: 'aside[data-type="callout"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['aside', mergeAttributes(HTMLAttributes, { 'data-type': 'callout' }), 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutView)
  },
})

export function createEditorExtensions(options: { onMathClick?: (position: number) => void; mentionOptions?: () => MentionOption[]; collaborative?: boolean; publicDocument?: boolean } = {}) {
  return [
    StarterKit.configure({
      document: false,
      ...(options.collaborative && { undoRedo: false as const }),
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: options.publicDocument ?? false, defaultProtocol: 'https' },
      trailingNode: false,
      dropcursor: false,
      codeBlock: false,
    }),
    BlockDocument,
    TaskList,
    TaskItem.configure({
      nested: true,
      a11y: {
        checkboxLabel: (node, checked) =>
          i18n(
            checked
              ? 'pages.block-editor.editor.uncheck-item'
              : 'pages.block-editor.editor.check-item',
            { item: node.textContent },
          ),
      },
    }),
    TextStyle,
    Color,
    TextAlign.configure({ types: ['paragraph', 'heading'] }),
    Highlight.configure({ multicolor: true }),
    Mathematics.configure({ katexOptions: { throwOnError: false },
      inlineOptions: { onClick: options.onMathClick ? (_node, pos) => options.onMathClick?.(pos) : undefined },
      blockOptions: { onClick: options.onMathClick ? (_node, pos) => options.onMathClick?.(pos) : undefined },
    }),
    EditorCodeBlock,
    createEditorMention(options.mentionOptions),
    BlockRow,
    BlockColumn,
    EditableBlock,
    Callout,
    LinkCard,
    EditorInlineLink,
    BlockIdentity,
    Extension.create({
      name: 'linkedFormBlocks',
      onCreate() {
        const transaction = reconcileFormBlocks(this.editor.state.tr)
        if (transaction.docChanged) this.editor.view.dispatch(transaction.setMeta('addToHistory', false)
          .setMeta('preventUpdate', !this.editor.isEditable))
      },
      addProseMirrorPlugins() {
        return [new Plugin({ appendTransaction(transactions, _oldState, state) {
          if (!transactions.some((transaction) => transaction.docChanged)) return null
          const transaction = reconcileFormBlocks(state.tr)
          return transaction.docChanged ? transaction : null
        } })]
      },
    }),
    TextBlockPlaceholder,
    BlockKeyboardShortcuts,
  ]
}
