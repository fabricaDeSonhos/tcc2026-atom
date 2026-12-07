import { createContext, useContext, type ReactNode } from 'react'
import type { RecursiveColumn, RecursiveRelation } from '@/shared/recursive-template'
import type { PageCollaboration } from '@/services/PageCollaboration'
import type { DataViewSettings, FormFieldAlignment, FormSubmissionInput, FormSubmitLayout, FormViewLabels, HeaderCol } from 'cubs-database'
import type { DatabaseService } from '@/services/DatabaseService'

export interface EditorFormSource {
  views: DataViewSettings
  columns: HeaderCol[]
  lockedColumnKeys: ReadonlySet<string>
  labels: Partial<FormViewLabels>
  loadRelationOptions: DatabaseService['listRelationOptions']
  createView?: () => Promise<string>
  submit?: (viewId: string, input: FormSubmissionInput) => Promise<unknown>
}

export interface EditorEnvironmentValue {
  recursiveColumns?: RecursiveColumn[]
  recursiveRelations?: RecursiveRelation[]
  hasChildren?: boolean
  collaboration?: PageCollaboration
  formSource?: EditorFormSource
  renderPublishedForm?: (viewId: string | null, layout: {
    formId: string; alignment: FormFieldAlignment; submitLayout?: FormSubmitLayout
  }) => ReactNode
}

export const EditorEnvironmentContext = createContext<EditorEnvironmentValue>({})

export function useEditorEnvironment() {
  return useContext(EditorEnvironmentContext)
}
