// Keep this portable contract and evaluator in sync with backend-cubs/src/services/forms/form-visibility.ts.
export const FORM_VISIBILITY_TYPES = ['text', 'numeric', 'select', 'multi-select', 'date', 'checkbox', 'relation'] as const
export type FormVisibilityType = typeof FORM_VISIBILITY_TYPES[number]

export interface FormVisibilityRule {
  id: string
  sourceFieldId: string
  type: FormVisibilityType
  values: string[]
  targetFieldIds: string[]
}

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/i
const isFieldId = (id: unknown): id is string => typeof id === 'string' && (id === 'page_title' || ULID.test(id))
const isUlid = (id: string) => ULID.test(id)
const choice = (type: FormVisibilityType) => type === 'select' || type === 'multi-select'

export function validFormVisibilityValues(type: FormVisibilityType, values: readonly string[]): boolean {
  if (!values.length || values.some((value) => !value.trim() || value.length > 10_000)) return false
  if (type === 'multi-select' || type === 'relation') {
    return new Set(values).size === values.length && values.every(isUlid)
  }
  if (values.length !== 1) return false
  const value = values[0]!
  if (type === 'select') return isUlid(value)
  if (type === 'numeric') return Number.isFinite(Number(value))
  if (type === 'date') return Number.isFinite(Date.parse(value))
  if (type === 'checkbox') return value === 'true' || value === 'false'
  return true
}

export function formChoiceBranchKey(rule: FormVisibilityRule): string | null {
  return choice(rule.type) ? JSON.stringify([rule.sourceFieldId, rule.type, [...rule.values].sort()]) : null
}

export function parseFormVisibilityRules(raw: unknown): FormVisibilityRule[] | null {
  if (!Array.isArray(raw) || raw.length > 500) return null
  const rules: FormVisibilityRule[] = []
  const ids = new Set<string>()
  const branches = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Object.keys(item).some((key) =>
      !['id', 'sourceFieldId', 'type', 'values', 'targetFieldIds'].includes(key))) return null
    const { id, sourceFieldId, type, values, targetFieldIds } = item as Partial<FormVisibilityRule>
    if (typeof id !== 'string' || !isUlid(id) || ids.has(id.toUpperCase()) || !isFieldId(sourceFieldId)
      || !type || !FORM_VISIBILITY_TYPES.includes(type) || !Array.isArray(values) || values.length > 500
      || !values.every((value) => typeof value === 'string') || !validFormVisibilityValues(type, values)
      || !Array.isArray(targetFieldIds) || !targetFieldIds.length || targetFieldIds.length > 500
      || !targetFieldIds.every(isFieldId) || targetFieldIds.includes(sourceFieldId)
      || new Set(targetFieldIds).size !== targetFieldIds.length) return null
    const rule = { id: id.toUpperCase(), sourceFieldId, type, values, targetFieldIds }
    const key = formChoiceBranchKey(rule)
    if (key && branches.has(key)) return null
    if (key) branches.add(key)
    ids.add(rule.id)
    rules.push(rule)
  }
  return rules
}

interface FormVisibilityField {
  id: string
  key: string
  type: FormVisibilityType
  options?: ReadonlyMap<string, string>
}

/** Resolve against the current form and translate column and option IDs into answer keys. */
export function projectFormVisibilityRules(
  rules: readonly FormVisibilityRule[] | undefined,
  fields: readonly FormVisibilityField[],
): FormVisibilityRule[] {
  if (!rules?.length) return []
  const byId = new Map(fields.map((field) => [field.id, field]))
  return rules.flatMap((rule) => {
    const source = byId.get(rule.sourceFieldId)
    if (source?.type !== rule.type) return []
    const targetFieldIds = rule.targetFieldIds.flatMap((id) => byId.get(id)?.key ?? [])
    if (!targetFieldIds.length) return []
    const values = choice(rule.type) ? rule.values.flatMap((id) => source.options?.get(id) ?? []) : rule.values
    if (values.length !== rule.values.length) return []
    return [{ ...rule, sourceFieldId: source.key, values, targetFieldIds }]
  })
}

function normalizedText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function matches(rule: FormVisibilityRule, answer: unknown): boolean {
  const expected = rule.values[0]!
  switch (rule.type) {
    case 'select': return answer === expected
    case 'multi-select': {
      if (!Array.isArray(answer) || answer.length !== rule.values.length) return false
      const selected = new Set(answer)
      return rule.values.every((value) => selected.has(value))
    }
    case 'relation': return Array.isArray(answer) && rule.values.some((value) => answer.includes(value))
    case 'checkbox': return answer === (expected === 'true')
    case 'numeric': return typeof answer === 'number' && answer === Number(expected)
    case 'text': return typeof answer === 'string' && normalizedText(answer) === normalizedText(expected)
    case 'date': {
      if (typeof answer !== 'string') return false
      const parts = answer.split('@')
      if (parts.length > 2) return false
      const start = Date.parse(parts[0]!)
      const end = Date.parse(parts[1] ?? parts[0]!)
      const instant = Date.parse(expected)
      return start <= instant && instant <= end
    }
  }
}

/** A linked field is visible when reached from a visible answer through a matching branch. */
export function visibleFormFieldIds(
  fieldIds: readonly string[],
  rules: readonly FormVisibilityRule[] | undefined,
  readAnswer: (fieldId: string) => unknown,
): Set<string> {
  if (!rules?.length) return new Set(fieldIds)
  const available = new Set(fieldIds)
  const linked = new Set<string>()
  const bySource = new Map<string, FormVisibilityRule[]>()
  for (const rule of rules) {
    for (const target of rule.targetFieldIds) linked.add(target)
    const group = bySource.get(rule.sourceFieldId)
    if (group) group.push(rule)
    else bySource.set(rule.sourceFieldId, [rule])
  }
  const queue = fieldIds.filter((id) => !linked.has(id))
  const visible = new Set(queue)
  for (let index = 0; index < queue.length; index++) {
    const id = queue[index]!
    const group = bySource.get(id)
    if (!group) continue
    const answer = readAnswer(id)
    let winner: FormVisibilityRule | undefined
    for (const rule of group) {
      if ((!winner || rule.id > winner.id) && matches(rule, answer)) winner = rule
    }
    for (const target of winner?.targetFieldIds ?? []) {
      if (visible.has(target) || !available.has(target)) continue
      visible.add(target)
      queue.push(target)
    }
  }
  return visible
}
