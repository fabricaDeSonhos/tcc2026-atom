import { formatNumericValue } from './utils'
import { formatDurationDays } from './formatDurationDays'
import { formatFormulaCurrency } from './formatFormulaCurrency'
import type { NumberFormat } from './types'

export type FormulaDisplayFormat = NumberFormat | 'duration-days'

export function isFormulaDisplayFormat(value: unknown): value is FormulaDisplayFormat {
  return value === 'currency' || value === 'percentage' || value === 'duration-days'
}

export function formulaText(value: unknown, format?: FormulaDisplayFormat, currency?: string): string {
  if (value === null || value === undefined) return '—'
  if (Array.isArray(value)) return value.map(item => formulaText(item, format, currency)).join(', ')
  if (typeof value === 'object') {
    const item = value as Record<string, unknown>
    if (item.kind === 'formatted-number' && isFormulaDisplayFormat(item.format)) {
      return formulaText(item.value, item.format, typeof item.currency === 'string' ? item.currency : undefined)
    }
    if (item.kind === 'markup') return formulaText(item.value, format, currency)
    if (item.kind === 'formula-error') return typeof item.message === 'string' ? item.message : 'Fórmula indisponível'
    return '—'
  }
  if (typeof value === 'number' && format) {
    if (format === 'currency') return formatFormulaCurrency(value, currency)
    return format === 'duration-days' ? formatDurationDays(value) : formatNumericValue(value, format)
  }
  return typeof value === 'boolean' ? (value ? 'Sim' : 'Não') : String(value)
}

