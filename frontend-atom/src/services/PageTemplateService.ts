import { serializeFormValue, type HeaderCol, type RowData } from 'cubs-database'
import { applyMask } from 'cubs-components'
import { FALLBACK_VIEW_ID, parseRows, TITLE_COLUMN_ID } from '@/lib/databaseParser'
import { i18n } from '@/lib/i18n'
import { formatDatetimeMention, mentionIds, mentionToken } from '@/shared/mentions'
import { AppError } from '@/lib/errors'
import { databaseService } from './DatabaseService'

export class PageTemplateUnavailableError extends Error {
  constructor() {
    super(i18n('pages.app.cubs-database.modelo-indisponivel'))
  }
}

export async function readPageTemplate(parentId: string, templateId: string) {
  const projection = await databaseService.queryView(parentId, FALLBACK_VIEW_ID, {
    view: 'table', metadataOnly: true, includeRowIds: [templateId],
  }).catch(error => {
    if (error instanceof AppError && (error.status === 403 || error.status === 404)) {
      throw new PageTemplateUnavailableError()
    }
    throw error
  })
  const row = parseRows(projection.includedRows ?? []).find(row => row.id === templateId)
  if (!row) throw new PageTemplateUnavailableError()
  return { row, relationTargets: projection.relationTargets }
}

export function pageTemplateDefaults(row: RowData, columns: readonly HeaderCol[], lockedKeys: ReadonlySet<string>) {
  const rawTitle = row.cells[TITLE_COLUMN_ID]?.value
  const title = !lockedKeys.has('title') && typeof rawTitle === 'string' ? rawTitle : null
  const values: Record<string, unknown> = {}
  for (const column of columns) {
    if (column.id === TITLE_COLUMN_ID || lockedKeys.has(column.id) ||
      column.type === 'formula' || column.type === 'extract_as' || column.type === 'flow') continue
    const value = row.cells[column.id]?.value
    if (value != null) values[column.id] = value
  }
  return { title, values }
}

export function formTemplateDefaults(row: RowData, columns: readonly HeaderCol[], lockedKeys: ReadonlySet<string>) {
  const { title, values } = pageTemplateDefaults(row, columns, lockedKeys)
  const defaults: Record<string, unknown> = {}
  if (title !== null) defaults[TITLE_COLUMN_ID] = renewTemplateTitle(title, new Date().toISOString())
  for (const column of columns) {
    const value = values[column.id]
    if (value == null) continue
    if (column.type === 'checkbox') {
      defaults[column.id] = value === true ? 'yes' : 'no'
    } else if (column.type === 'select' || column.type === 'multi-select') {
      const keys = new Map(column.options?.map(option => [option.id, option.publicKey?.key ?? option.id]))
      const selected = (Array.isArray(value) ? value : [value]).flatMap(id => {
        const key = typeof id === 'string' ? keys.get(id) : undefined
        return key ? [key] : []
      })
      if (selected.length) defaults[column.id] = column.type === 'select' ? selected[0] : selected
    } else if (column.type === 'numeric' && column.format && typeof value === 'number') {
      const masked = applyMask(column.format, String(value))
      defaults[column.id] = serializeFormValue('numeric', masked, column.format) === value ? masked : value
    } else {
      defaults[column.id] = value
    }
  }
  return defaults
}

/** Timestamp tokens in a model title come from the existing @hoje picker. */
export function renewTemplateTitle(title: string, instant: string): string {
  for (const id of mentionIds(title)) {
    if (formatDatetimeMention(id)) title = title.replaceAll(mentionToken(id), mentionToken(instant))
  }
  return title
}
