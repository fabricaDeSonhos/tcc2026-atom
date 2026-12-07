import { formulaText, isFormulaDisplayFormat, type FormulaDisplayFormat } from '../formulaValue'
import { OptionChip } from './cells/OptionChip'
import type { ColumnOption } from '../types'
import { DatabaseMentionText, useDatabaseMentions } from '../mentions'
import { displayMentionText } from 'cubs-components'


export function FormulaResult({ value, format, currency }: { value: unknown; format?: FormulaDisplayFormat; currency?: string }) {
  const mentions = useDatabaseMentions()
  if (Array.isArray(value)) return <span className="flex min-w-0 flex-wrap gap-1">{value.slice(0,250).map((item,index)=><FormulaResult key={index} value={item} format={format} currency={currency}/>)}</span>
  if (value && typeof value === 'object') {
    const item=value as Record<string,unknown>
    if (item.kind === 'formatted-number' && isFormulaDisplayFormat(item.format)) return <FormulaResult value={item.value} format={item.format} currency={typeof item.currency === 'string' ? item.currency : undefined} />
    if(item.kind==='markup') return <OptionChip option={{id:'formula',label:formulaText(item.value, format, currency),color:item.color as ColumnOption['color']}} />
    if(item.kind==='formula-error') return <span className="truncate text-xs text-p-orange-600" title={displayMentionText(formulaText(value), mentions?.resolve)}>⚠ <DatabaseMentionText value={formulaText(value)} /></span>
  }
  return <span className="truncate tabular-nums"><DatabaseMentionText value={formulaText(value, format, currency)} /></span>
}
