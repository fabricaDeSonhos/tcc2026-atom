import { Icon } from '@iconify/react'
import { useId, useState } from 'react'
import { Button, Popover, cn } from 'cubs-components'

import { formInputFieldFromColumn } from '../formView'
import { formChoiceBranchKey, validFormVisibilityValues, type FormVisibilityRule, type FormVisibilityType } from '../formVisibility'
import type { HeaderCol } from '../types'
import { ulidAfter } from '../utils'
import type { FilterValueInput } from '../viewFilters'
import { TYPE_ICON } from './columnTypeIcons'
import { FilterValueEditor } from './FilterPopover'

const INPUTS = {
  text: 'text', numeric: 'number', select: 'select', 'multi-select': 'select',
  date: 'date', checkbox: 'checkbox', relation: 'relation',
} satisfies Record<FormVisibilityType, FilterValueInput>

const VALUE_LABELS = {
  value: 'Valor da condição', valueFrom: 'De', valueTo: 'Até', true: 'Sim', false: 'Não',
}
const ROW_HEIGHT = 44
const ROW_STEP = ROW_HEIGHT + 8
const rowCenter = (index: number) => index * ROW_STEP + ROW_HEIGHT / 2

function upstreamFields(sourceId: string, rules: readonly FormVisibilityRule[]): Set<string> {
  const incoming = new Map<string, Set<string>>()
  for (const rule of rules) {
    for (const target of rule.targetFieldIds) {
      const upstream = incoming.get(target) ?? new Set<string>()
      upstream.add(rule.sourceFieldId)
      incoming.set(target, upstream)
    }
  }
  const upstream = new Set([sourceId])
  const queue = [sourceId]
  for (let index = 0; index < queue.length; index++) {
    for (const field of incoming.get(queue[index]!) ?? []) {
      if (upstream.has(field)) continue
      upstream.add(field)
      queue.push(field)
    }
  }
  return upstream
}

function VisibilityConnections({ activeIndex, targets, linked, hovered, rows }: {
  activeIndex: number
  targets: readonly HeaderCol[]
  linked: readonly string[]
  hovered: string | null
  rows: number
}) {
  if (activeIndex < 0) return <div />
  const start = rowCenter(activeIndex)
  const edges = targets.flatMap(({ id }, index) => {
    if (linked.includes(id)) return [{ id, end: rowCenter(index), preview: false }]
    return hovered === id ? [{ id, end: rowCenter(index), preview: true }] : []
  })
  const arrow = (x: number, y: number) => `M ${x - 8} ${y - 4} L ${x} ${y} L ${x - 8} ${y + 4}`
  return <svg
    aria-hidden="true"
    viewBox={`0 0 100 ${rows * ROW_STEP - 8}`}
    preserveAspectRatio="none"
    className="pointer-events-none w-full overflow-visible text-primary"
    style={{ height: rows * ROW_STEP - 8 }}
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {edges.map(({ id, end, preview }) => (
      <g key={id} opacity={preview ? 0.55 : 1}>
        <path vectorEffect="non-scaling-stroke" strokeDasharray={preview ? '4 4' : undefined}
          d={`M 0 ${start} C 48 ${start}, 52 ${end}, 100 ${end}`} />
        <path vectorEffect="non-scaling-stroke" d={arrow(100, end)} />
      </g>
    ))}
    {!edges.length && <path vectorEffect="non-scaling-stroke" opacity={0.6}
      d={`M 0 ${start} H 52 ${arrow(52, start)}`} />}
  </svg>
}

interface FormVisibilityEditorProps {
  column: HeaderCol
  fields: readonly HeaderCol[]
  rules: readonly FormVisibilityRule[]
  onChange: (rules: FormVisibilityRule[]) => void
}

function VisibilityEditorBody({ column, fields, rules, sourceRules, onChange, onClose }: FormVisibilityEditorProps & {
  sourceRules: readonly FormVisibilityRule[]
  onClose: () => void
}) {
  const [draft, setDraft] = useState<FormVisibilityRule | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const type = formInputFieldFromColumn(column).type
  const activeIndex = draft?.id ? sourceRules.findIndex((rule) => rule.id === draft.id) : draft ? sourceRules.length : -1
  const targets = fields.filter((field) => field.id !== column.id)
  const ancestors = draft ? upstreamFields(column.id, rules.filter((rule) => rule.id !== draft.id)) : new Set<string>()
  const targetIds = draft?.targetFieldIds.filter((id) => targets.some((field) => field.id === id) && !ancestors.has(id)) ?? []
  const branchKey = draft ? formChoiceBranchKey(draft) : null
  const duplicateChoice = branchKey !== null && sourceRules.some((rule) => rule.id !== draft?.id && formChoiceBranchKey(rule) === branchKey)
  const validOptions = type !== 'select' && type !== 'multi-select'
    || draft?.values.every((value) => column.options?.some((option) => option.id === value))
  const canSave = draft && targetIds.length > 0 && validOptions && !duplicateChoice && validFormVisibilityValues(type, draft.values)
  const add = () => {
    setHovered(null)
    setDraft({ id: '', sourceFieldId: column.id, type, values: [], targetFieldIds: [] })
  }
  const edit = (rule: FormVisibilityRule) => {
    setHovered(null)
    setDraft(draft?.id === rule.id ? null : {
      ...rule,
      type,
      values: rule.type === type ? rule.values : [],
    })
  }
  const save = () => {
    if (!draft || !canSave) return
    const latest = rules.reduce((id, rule) => rule.id > id ? rule.id : id, '')
    const next = { ...draft, id: draft.id || ulidAfter(latest), targetFieldIds: targetIds }
    onChange(draft.id ? rules.map((rule) => rule.id === next.id ? next : rule) : [...rules, next])
    setDraft(null)
  }

  return <div className="flex h-full min-h-0 flex-col">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider px-3 py-2.5">
      <h3 className="text-sm font-semibold">Condições de visibilidade</h3>
      <div className="flex items-center gap-1">
        <Button variant="outlined" color="from-theme" className="px-2 py-1 text-xs"
          disabled={!targets.length || draft?.id === '' || rules.length >= 500} onClick={add}>
          <Icon icon="lucide:plus" className="size-3.5" /> Nova condição
        </Button>
        <Button variant="text" color="from-theme" className="size-7 p-0" aria-label="Fechar condições" onClick={onClose}>
          <Icon icon="lucide:x" className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
    {draft && <div className="grid shrink-0 gap-1.5 border-b border-divider p-3">
      <div className="flex flex-wrap items-start gap-x-2 gap-y-1.5">
        <p className="min-w-0 pt-2 text-sm">Quando <strong className="break-words">{column.title}</strong> for</p>
        <div className="min-w-36 flex-1">
          <FilterValueEditor input={INPUTS[type]} values={draft.values} column={column} labels={VALUE_LABELS}
            singleOption={type === 'select'} useColumnNumberFormat
            onChange={(values) => setDraft({ ...draft, values })} />
        </div>
      </div>
      <p className={cn('text-xs opacity-70', duplicateChoice && 'text-p-red opacity-100')} role={duplicateChoice ? 'alert' : undefined}>
        {duplicateChoice ? 'Já existe uma condição para esta seleção.' : type === 'multi-select'
          ? 'A condição corresponde à combinação exata. Clique nos campos que ela exibe.'
          : 'Clique nos campos que devem aparecer para esta resposta.'}
      </p>
    </div>}
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      {!sourceRules.length && !draft ? <p className="px-1 py-3 text-sm text-muted-foreground">
        {targets.length ? 'Adicione uma condição para exibir campos de acordo com a resposta.' : 'Adicione outro campo visível ao formulário para criar uma condição.'}
      </p> : <div className="grid grid-cols-[minmax(0,1fr)_clamp(2rem,10vw,5rem)_minmax(0,1fr)] items-start">
        <div className="grid auto-rows-[44px] gap-2">
          {[...sourceRules, ...(draft?.id === '' ? [draft] : [])].map((rule, index) => (
            <div key={rule.id || 'new'} className={cn(
              'flex min-w-0 items-center justify-between gap-1 rounded-lg border border-divider bg-background pl-2 pr-1.5',
              index === activeIndex && 'border-primary-ring bg-primary/5',
            )}>
              <span className="truncate text-xs font-medium sm:text-sm">Condição {index + 1}</span>
              <Button variant="outlined" color={index === activeIndex ? 'primary' : 'from-theme'}
                className={cn(
                  'relative size-7 shrink-0 rounded-full p-0',
                  index === activeIndex && 'after:pointer-events-none after:absolute after:left-full after:top-1/2 after:w-2 after:-translate-y-1/2 after:border-t-2 after:border-primary',
                )}
                aria-label={`Editar condição ${index + 1}`} aria-pressed={index === activeIndex}
                onClick={() => edit(rule)}>
                <Icon icon="lucide:eye" className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>
        <VisibilityConnections
          activeIndex={activeIndex} targets={targets} linked={targetIds} hovered={hovered}
          rows={Math.max(sourceRules.length + Number(draft?.id === ''), targets.length, 1)}
        />
        {draft && <div className="grid auto-rows-[44px] gap-2">
          {targets.map((target) => {
            const linked = targetIds.includes(target.id)
            const circular = ancestors.has(target.id)
            return <Button key={target.id} variant="outlined" color={linked ? 'primary' : 'from-theme'}
              title={circular ? 'Este campo já controla uma pergunta da qual a condição depende' : target.title}
              className={cn('min-w-0 justify-start gap-1.5 rounded-lg px-2 py-1 text-left text-xs sm:text-sm', linked && 'bg-primary/10')}
              disabled={circular} aria-pressed={linked}
              onMouseEnter={() => { if (!circular) setHovered(target.id) }}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(circular ? null : target.id)}
              onBlur={() => setHovered(null)}
              onClick={() => setDraft({ ...draft, targetFieldIds: linked
                ? targetIds.filter((id) => id !== target.id)
                : [...targetIds, target.id] })}>
              <Icon icon={TYPE_ICON[target.type ?? 'text']} className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="line-clamp-2 min-w-0 flex-1 break-words leading-tight">{target.title}</span>
              {linked && <Icon icon="lucide:check" className="size-3.5 shrink-0" aria-hidden="true" />}
            </Button>
          })}
        </div>}
      </div>}
    </div>
    {draft && <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-divider p-2.5">
      {draft.id && <Button variant="text" color="from-theme" className="mr-auto px-2 text-xs text-p-red"
        onClick={() => { onChange(rules.filter((rule) => rule.id !== draft.id)); setDraft(null) }}>
        <Icon icon="lucide:trash-2" className="size-3.5" /> Excluir
      </Button>}
      <Button variant="text" color="from-theme" className="px-2 text-xs" onClick={() => setDraft(null)}>Cancelar</Button>
      <Button className="px-2 text-xs" disabled={!canSave} onClick={save}>Salvar condição</Button>
    </div>}
  </div>
}

export function FormVisibilityEditor(props: FormVisibilityEditorProps) {
  const [open, setOpen] = useState(false)
  const countId = useId()
  const sourceRules = props.rules.filter((rule) => rule.sourceFieldId === props.column.id)
  const count = sourceRules.length
  return <Popover
    open={open} onOpenChange={setOpen}
    align="start" sideOffset={0} collisionPadding={12} sticky="always" surface="paper"
    anchor={<span aria-hidden="true" className="pointer-events-none absolute right-0 top-0 size-px" />}
    contentLabel={`Condições de visibilidade: ${props.column.title}`}
    className="h-[min(29rem,var(--radix-popover-content-available-height))] w-[min(38rem,calc(100vw-1.5rem))] max-w-[calc(100vw-1.5rem)] rounded-xl"
    trigger={<Button variant="outlined" color="from-theme" className="px-2 py-1 text-xs"
      aria-label={`Condições de visibilidade de ${props.column.title}`} aria-describedby={countId}>
      <Icon icon="lucide:git-branch" className="size-3.5" aria-hidden="true" />
      Condições
      <span id={countId} className="min-w-4 rounded-full bg-active px-1 text-center text-[10px] leading-4 tabular-nums">
        {count}<span className="sr-only">{count === 1 ? ' condição salva' : ' condições salvas'}</span>
      </span>
    </Button>}
  >
    <VisibilityEditorBody {...props} sourceRules={sourceRules} onClose={() => setOpen(false)} />
  </Popover>
}
