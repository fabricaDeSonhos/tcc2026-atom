import type { HeaderCol } from './types'

export function selectedOptions(column: Pick<HeaderCol, 'options'>, value: unknown) {
  const ids = new Set(Array.isArray(value) ? value : [value])
  return column.options?.filter((option) => ids.has(option.id)) ?? []
}
