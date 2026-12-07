import type { Editor } from '@tiptap/core'

export type EditorBlockKind =
  | 'richText'
  | 'bulletList'
  | 'enumerateList'
  | 'checkList'
  | 'linkCard'
  | 'mathBlock'
  | 'codeBlock'
  | 'tableRecursive'
  | 'calendarRecursive'
  | 'form'
  | 'formSubmit'

export interface EditorBlockActionProps {
  editor: Editor
  compact?: boolean
  onSelect?: () => void
}
