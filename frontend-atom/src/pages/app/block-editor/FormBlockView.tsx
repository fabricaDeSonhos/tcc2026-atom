import { useCallback, useId, useMemo } from 'react'
import { FormView, reorderByIds, type FormFieldAlignment, type FormSubmitLayout } from 'cubs-database'

import { i18n } from '@/lib/i18n'
import { useEditorEnvironment } from './editorEnvironmentContext'
import { useFormSubmitTargets } from './FormSubmitTargets'

export function FormBlockView({ viewId, partnerId, alignment }: { viewId: string | null; partnerId: string | null; alignment: FormFieldAlignment }) {
  const { formSource, renderPublishedForm } = useEditorEnvironment()
  const formId = useId()
  const targets = useFormSubmitTargets()
  const submitTarget = partnerId ? targets?.targets.get(partnerId) : undefined
  const submitLayout: FormSubmitLayout | undefined = submitTarget && { ...submitTarget, target: submitTarget.element }
  const view = viewId ? formSource?.views[viewId] : undefined
  const sourceColumns = formSource?.columns
  const loadRelationOptions = formSource?.loadRelationOptions
  const submit = formSource?.submit
  const columns = useMemo(() => reorderByIds((sourceColumns ?? []).map((column) => {
    if (column.key === 'title' && view?.title) {
      return {
        ...column,
        title: view.title.column_name,
        mask: view.title.mask,
        publicKey: view.title.publicKey ?? column.publicKey,
      }
    }
    const relation = column.relation
    if (column.type === 'relation' && relation && loadRelationOptions) {
      return {
        ...column,
        loadRelationOptions: (input: { search?: string; cursor?: string; limit?: number }) =>
          loadRelationOptions(relation.targetDatabaseId, input),
      }
    }
    return column
  }), view?.orderedHeaderCols ?? []), [sourceColumns, loadRelationOptions, view?.orderedHeaderCols, view?.title])

  return <div className="w-full min-w-0" data-editor-form>
    {renderPublishedForm ? renderPublishedForm(viewId, { formId, alignment, submitLayout })
      : viewId && view?.view === 'form' ? <FormView
      key={viewId}
      columns={columns}
      config={view.form}
      lockedColumnKeys={formSource?.lockedColumnKeys}
      labels={formSource?.labels}
      initialMode="preview"
      showModeSwitch={false}
      embedded
      formId={formId}
      submitLayout={submitLayout}
      fieldAlignment={alignment}
      onSubmit={submit ? (input) => submit(viewId, input) : undefined}
    /> : <p role="status" contentEditable={false} className="py-3 text-sm opacity-70">{i18n('pages.block-editor.form-block.unavailable')}</p>}
  </div>
}

export function FormSubmitBlockTarget({ id, alignment, fullWidth, editable }: {
  id: string; alignment: FormFieldAlignment; fullWidth: boolean; editable: boolean
}) {
  const register = useFormSubmitTargets()?.register
  const ref = useCallback((element: HTMLDivElement | null) => {
    register?.(id, element && { element, alignment, fullWidth })
  }, [register, id, alignment, fullWidth])
  return <div ref={ref} contentEditable={false} className={editable ? 'min-h-9' : undefined} data-form-controls data-form-submit />
}
