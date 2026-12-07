import type { JSONContent } from '@tiptap/core'
import { EditorContent, useEditor } from '@tiptap/react'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import { useEffect, useRef, useState } from 'react'
import { useOptionalMention } from '@/hooks/useMention'

import 'katex/dist/katex.min.css'
import './editor.css'

import { i18n } from '@/lib/i18n'

import { EditorMenus } from './EditorMenus'
import { EditorDnd } from './EditorDnd'
import { FormSubmitTargets } from './FormSubmitTargets'
import { BlockInsertPopover } from './BlockInsertPopover'
import { createEditorExtensions } from './editorExtensions'
import { EditorEnvironmentProvider } from './EditorEnvironment'
import type { EditorEnvironmentValue } from './editorEnvironmentContext'
import { BODY_FRAGMENT } from '@/services/PageCollaboration'
import { EditorMathPopup } from './EditorMathPopup'
import { createDocumentChangeDebouncer } from './documentChanges'
import type { RecursiveColumn, RecursiveRelation } from '@/shared/recursive-template'
import { pdfMentionOptions } from './recursiveEditor'

function createBlockId(): string {
  return crypto.randomUUID()
}

function emptyEditableBlock(): JSONContent {
  return {
    type: 'editableBlock',
    attrs: { id: createBlockId(), kind: 'richText', indent: 0 },
    content: [{ type: 'paragraph' }],
  }
}

function emptyBlockColumn(): JSONContent {
  return {
    type: 'blockColumn',
    attrs: { id: createBlockId(), span: 100 },
    content: [emptyEditableBlock()],
  }
}

function createEmptyEditorContent(): JSONContent {
  return {
    type: 'doc',
    content: [
      {
        type: 'blockRow',
        attrs: { id: createBlockId() },
        content: [emptyBlockColumn()],
      },
    ],
  }
}

export function Editor({
  content,
  onChange = () => undefined,
  onChangeDeferred,
  recursiveColumns = [],
  recursiveRelations = [],
  hasChildren = false,
  readOnly = false,
  collaboration,
  formSource,
  renderPublishedForm,
}: {
  content?: JSONContent
  onChange?: (content: JSONContent) => void
  onChangeDeferred?: (readContent: () => JSONContent) => void
  recursiveColumns?: RecursiveColumn[]
  recursiveRelations?: RecursiveRelation[]
  hasChildren?: boolean
  readOnly?: boolean
  collaboration?: EditorEnvironmentValue['collaboration']
  formSource?: EditorEnvironmentValue['formSource']
  renderPublishedForm?: EditorEnvironmentValue['renderPublishedForm']
}) {
  const [mathPosition, setMathPosition] = useState<number | null>(null)
  const mentions = useOptionalMention()
  const mentionRef = useRef(mentions)
  mentionRef.current = mentions
  const recursiveRef = useRef<ReturnType<typeof pdfMentionOptions>>([])
  recursiveRef.current = pdfMentionOptions(recursiveColumns)
  const changeRef = useRef(onChange)
  changeRef.current = onChange
  const changesRef = useRef<ReturnType<typeof createDocumentChangeDebouncer> | null>(null)
  if (!changesRef.current) changesRef.current = createDocumentChangeDebouncer((snapshot) => changeRef.current(snapshot))
  useEffect(() => () => changesRef.current?.flush(), [])
  const editor = useEditor({
    editable: !readOnly,
    extensions: [
      ...createEditorExtensions({ collaborative: Boolean(collaboration), publicDocument: Boolean(renderPublishedForm),
        onMathClick: setMathPosition, mentionOptions: () => [...mentionRef.current?.options ?? [], ...recursiveRef.current] }),
      ...(collaboration ? [
        Collaboration.configure({ document: collaboration.doc, field: BODY_FRAGMENT }),
        CollaborationCaret.configure({ provider: { awareness: collaboration.getAwareness(BODY_FRAGMENT) }, user: collaboration.getAwareness(BODY_FRAGMENT).getLocalState()?.user }),
      ] : []),
    ],
    ...(collaboration ? {} : { content: content ?? createEmptyEditorContent() }),
    onUpdate: ({ editor: current }) => {
      if (collaboration) return
      const { doc } = current.state
      const readContent = () => doc.toJSON() as JSONContent
      if (onChangeDeferred) onChangeDeferred(readContent)
      else changesRef.current!.schedule(readContent)
    },
    editorProps: {
      attributes: {
        'aria-label': i18n('pages.block-editor.editor.accessible-name'),
      },
    },
  })

  useEffect(() => { editor?.setEditable(!readOnly, false) }, [editor, readOnly])
  if (!editor) return null

  return (
    <EditorEnvironmentProvider value={{ recursiveColumns, recursiveRelations, hasChildren, collaboration, formSource, renderPublishedForm }}>
    <section className="cubs-editor w-full">
      <EditorDnd editor={editor}>
        <FormSubmitTargets><EditorContent editor={editor} /></FormSubmitTargets>
        {!readOnly && <><BlockInsertPopover editor={editor} />
        <EditorMenus editor={editor} />
        <EditorMathPopup editor={editor} position={mathPosition} onPositionChange={setMathPosition} /></>}
      </EditorDnd>
    </section>
    </EditorEnvironmentProvider>
  )
}
