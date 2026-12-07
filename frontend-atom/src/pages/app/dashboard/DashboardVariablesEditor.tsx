import { useState } from 'react'
import { Button } from 'cubs-components'
import type { HeaderCol } from 'cubs-database'
import { DASHBOARD_AGGREGATIONS, DASHBOARD_MAX_VARIABLES, type DashboardAggregation, type DashboardVariable, type DashboardWidget } from '@/shared/cubs-database/dashboardContract'
import { ulid } from '@/shared/cubs-database/utils'
import { Choice, ColumnChoice, dashboardFieldLabel, fieldClass, filterType, OperatorChoice, OPERATIONS, OPERATORS } from './DashboardWidgetEditor'

export function DashboardVariablesEditor({ variables, widgets, columns, onChange, onClose }: { variables: DashboardVariable[];
  widgets: DashboardWidget[]; columns: HeaderCol[]; onChange: (variables: DashboardVariable[]) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<DashboardVariable>()
  const [error, setError] = useState('')
  const fields = columns.filter(column => column.type !== 'flow')
  const numeric = fields.filter(column => filterType(column) === 'numeric')
  const name = (id: string) => variables.find(variable => variable.id === id)?.name ?? 'Variável indisponível'

  function dependsOn(variable: DashboardVariable, id: string): boolean {
    if (variable.id === id) return true
    return variable.kind === 'arithmetic' && variables.some(item => (item.id === variable.leftId || item.id === variable.rightId) && dependsOn(item, id))
  }

  function save() {
    if (!draft) return
    const name = draft.name.trim()
    if (!name) { setError('Dê um nome à variável.'); return }
    if (variables.some(variable => variable.id !== draft.id && variable.name.trim().toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) {
      setError('Já existe uma variável com esse nome.'); return
    }
    if (draft.kind === 'aggregate' ? draft.operation !== 'rows' && !draft.columnId : !draft.leftId || !draft.rightId) {
      setError('Selecione os dados que entram no cálculo.'); return
    }
    onChange(variables.some(variable => variable.id === draft.id)
      ? variables.map(variable => variable.id === draft.id ? { ...draft, name } : variable) : [...variables, { ...draft, name }])
    setDraft(undefined)
    setError('')
  }

  const operands = draft ? variables.filter(variable => !dependsOn(variable, draft.id)) : []
  return <div className="grid gap-4">
    <p className="text-sm text-foreground/75">Crie um resumo com nome, como “Total de entradas”. Você pode mostrá-lo em vários widgets ou combiná-lo com outra variável.</p>
    {draft ? <div className="grid gap-3 rounded-lg border border-divider p-3">
      <label className="grid gap-1.5 text-xs font-medium">Nome da variável
        <input className={fieldClass} value={draft.name} maxLength={80} onChange={event => setDraft({ ...draft, name: event.target.value })} />
      </label>
      <Choice label="Como calcular?" value={draft.kind} onChange={value => setDraft(value === 'aggregate'
        ? { id: draft.id, name: draft.name, kind: 'aggregate', operation: 'sum' }
        : { id: draft.id, name: draft.name, kind: 'arithmetic', operator: '*', leftId: '', rightId: '' })}>
        <option value="aggregate">Resumir uma propriedade</option><option value="arithmetic" disabled={!operands.length}>Combinar variáveis</option>
      </Choice>
      {draft.kind === 'aggregate' ? <>
        <Choice label="Resumo" value={draft.operation} onChange={value => setDraft({ ...draft, operation: value as DashboardAggregation, columnId: undefined })}>
          {DASHBOARD_AGGREGATIONS.map(operation => <option key={operation} value={operation}>{OPERATIONS[operation]}</option>)}
        </Choice>
        {draft.operation !== 'rows' && <ColumnChoice label="Propriedade" value={draft.columnId} columns={draft.operation === 'count' ? fields : numeric}
          onChange={columnId => setDraft({ ...draft, columnId })} />}
      </> : <>
        <Choice label="Primeira variável" value={draft.leftId} onChange={leftId => setDraft({ ...draft, leftId })}>
          <option value="">Selecione uma variável</option>{operands.map(variable => <option key={variable.id} value={variable.id}>{variable.name}</option>)}
        </Choice>
        <OperatorChoice value={draft.operator} onChange={operator => setDraft({ ...draft, operator })} />
        <Choice label="Segunda variável" value={draft.rightId} onChange={rightId => setDraft({ ...draft, rightId })}>
          <option value="">Selecione uma variável</option>{operands.map(variable => <option key={variable.id} value={variable.id}>{variable.name}</option>)}
        </Choice>
      </>}
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="text" color="from-theme" onClick={() => { setDraft(undefined); setError('') }}>Cancelar</Button>
        <Button color="primary" onClick={save}>Concluir variável</Button>
      </div>
    </div> : <>
      {variables.length > 0 && <ul className="divide-y divide-divider rounded-lg border border-divider">
        {variables.map(variable => {
          const inUse = variables.some(item => item.id !== variable.id && dependsOn(item, variable.id))
            || widgets.some(widget => widget.kind === 'metric' && widget.operation === 'variable' && widget.variableId === variable.id)
          return <li key={variable.id} className="flex flex-wrap items-center gap-2 p-3">
            <div className="min-w-0 flex-1 basis-36 break-words text-sm">
              <p className="font-medium">{variable.name}</p>
              <p className="text-xs text-foreground/70">{variable.kind === 'aggregate'
                ? `${OPERATIONS[variable.operation]}${variable.columnId ? ` · ${dashboardFieldLabel(columns, variable.columnId)}` : ''}`
                : `${name(variable.leftId)} ${OPERATORS[variable.operator].at(-2)} ${name(variable.rightId)}`}</p>
            </div>
            <Button variant="text" color="from-theme" onClick={() => setDraft(variable)} aria-label={`Editar ${variable.name}`}>Editar</Button>
            {inUse ? <span className="text-xs text-foreground/65">Em uso</span> :
              <Button variant="text" color="red" aria-label={`Remover ${variable.name}`} onClick={() => onChange(variables.filter(item => item.id !== variable.id))}>Remover</Button>}
          </li>
        })}
      </ul>}
      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="outlined" color="from-theme" disabled={variables.length >= DASHBOARD_MAX_VARIABLES}
          onClick={() => setDraft({ id: ulid(), name: '', kind: 'aggregate', operation: 'sum' })}>Criar variável</Button>
        <Button color="primary" onClick={onClose}>Voltar</Button>
      </div>
    </>}
  </div>
}
