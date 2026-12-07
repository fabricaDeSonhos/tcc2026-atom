import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Switch } from 'cubs-components'
import { SelectInput, TextInput } from 'cubs-components/forms'

import { i18n } from '@/lib/i18n'
import { databaseService } from '@/services/DatabaseService'
import type { ColumnConfigPatch, HeaderCol, RollupOperation } from 'cubs-database'

export type ColumnRelationRollupTarget =
  | { mode: 'create'; type: 'relation' | 'extract_as' }
  | { mode: 'update'; columnId: string; type: 'relation' | 'extract_as' }

export function ColumnRelationRollupDialog({ target, workspaceId, columns, onClose, onSave }: {
  target: ColumnRelationRollupTarget
  workspaceId?: string
  columns: HeaderCol[]
  onClose: () => void
  onSave: (target: ColumnRelationRollupTarget, config: ColumnConfigPatch) => Promise<void>
}) {
  const [databases, setDatabases] = useState<Array<{ id: string; title: string | null }>>([])
  const [databaseId, setDatabaseId] = useState('')
  const [databaseSearch, setDatabaseSearch] = useState('')
  const [databaseCursor, setDatabaseCursor] = useState<string | null>(null)
  const [databaseLoading, setDatabaseLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const relationColumns = useMemo(() => columns.filter((column) => column.type === 'relation' && column.relation), [columns])
  const [relationColumnId, setRelationColumnId] = useState('')
  const [operation, setOperation] = useState<RollupOperation>('count')
  const [rollupSources, setRollupSources] = useState<{ databaseId: string; options: Array<{ value: string; label: string }> } | null>(null)
  const [targetColumnId, setTargetColumnId] = useState('')
  const [cardinality, setCardinality] = useState<'one' | 'many'>('many')
  const [bidirectional, setBidirectional] = useState(false)
  const [inverseName, setInverseName] = useState('Relação')
  const [inverseCardinality, setInverseCardinality] = useState<'one' | 'many'>('many')
  const [savedInverse, setSavedInverse] = useState<{ name: string; cardinality: 'one' | 'many' } | null>(null)
  const [inverseError, setInverseError] = useState(false)
  const [saving, setSaving] = useState(false)
  const initialized = useRef<ColumnRelationRollupTarget | null>(null)
  const existing = target?.mode === 'update' ? columns.find(column => column.id === target.columnId) : undefined
  const inverseColumnId = existing?.relation?.inverseColumnId
  const inverseDatabaseId = existing?.relation?.targetDatabaseId
  const cardinalityOptions = [{value: 'many', label: 'Várias páginas'}, {value: 'one', label: 'Uma página'}]
  const rollupDatabaseId = target.type === 'extract_as' && operation !== 'count'
    ? relationColumns.find(column => column.id === relationColumnId)?.relation?.targetDatabaseId
    : undefined
  const rollupOptions = rollupDatabaseId && rollupSources?.databaseId === rollupDatabaseId ? rollupSources.options : undefined

  useEffect(() => {
    if (initialized.current === target) return
    initialized.current = target
    setDatabaseId(existing?.relation?.targetDatabaseId ?? '')
    setCardinality(existing?.relation?.cardinality ?? 'many')
    setBidirectional(Boolean(existing?.relation?.inverseColumnId))
    setInverseName(existing?.relation?.inverseName || 'Relação')
    setInverseCardinality(existing?.relation?.inverseCardinality ?? 'many')
    setSavedInverse(null)
    setInverseError(false)
    setRelationColumnId(existing?.rollup?.relationColumnId ?? '')
    setOperation(existing?.rollup?.operation ?? 'count')
    setTargetColumnId(existing?.rollup?.targetColumnId ?? '')
    setRollupSources(null)
    setDatabaseSearch(''); setError(null)
  }, [target, existing])

  useEffect(() => {
    if (target.type !== 'relation' || !inverseColumnId || !inverseDatabaseId) return
    let alive = true
    void databaseService.getColumns(inverseDatabaseId).then(remote => {
      if (!alive) return
      const inverse = remote.find(column => column.id === inverseColumnId)
      if (!inverse?.data?.relation) {
        setInverseError(true)
        return
      }
      const details = { name: inverse.name || 'Relação', cardinality: inverse.data.relation.cardinality ?? 'many' }
      setSavedInverse(details)
      setInverseName(details.name)
      setInverseCardinality(details.cardinality)
    }).catch(() => { if (alive) setInverseError(true) })
    return () => { alive = false }
  }, [target, inverseColumnId, inverseDatabaseId])

  useEffect(() => {
    if (!target || !workspaceId || target.type !== 'relation') return
    let alive = true
    const timer = setTimeout(() => {
      setDatabaseLoading(true)
      setError(null)
      void databaseService.listRelationDatabases(workspaceId, { search: databaseSearch.trim() || undefined, limit: 50 }).then((page) => {
        if (!alive) return
        setDatabases(page.items)
        setDatabaseCursor(page.nextCursor)
        setDatabaseId((current) => current || page.items[0]?.id || '')
      }).catch(() => { if (alive) setError(i18n('pages.app.cubs-database.relation-config.erro-databases')) })
        .finally(() => { if (alive) setDatabaseLoading(false) })
    }, 180)
    return () => { alive = false; clearTimeout(timer) }
  }, [databaseSearch, target, workspaceId])

  const loadMoreDatabases = () => {
    if (!workspaceId || !databaseCursor || databaseLoading) return
    setDatabaseLoading(true)
    setError(null)
    void databaseService.listRelationDatabases(workspaceId, { search: databaseSearch.trim() || undefined, cursor: databaseCursor, limit: 50 })
      .then((page) => {
        setDatabases((current) => {
          const known = new Set(current.map((database) => database.id))
          return [...current, ...page.items.filter((database) => !known.has(database.id))]
        })
        setDatabaseCursor(page.nextCursor)
      })
      .catch(() => setError(i18n('pages.app.cubs-database.relation-config.erro-mais-databases')))
      .finally(() => setDatabaseLoading(false))
  }

  useEffect(() => {
    if (!target || target.type !== 'extract_as') return
    setRelationColumnId((current) => current || relationColumns[0]?.id || '')
  }, [relationColumns, target])

  useEffect(() => {
    if (!rollupDatabaseId) return
    let alive = true
    setError(null)
    setRollupSources(null)
    void databaseService.getColumns(rollupDatabaseId).then((remote) => {
      if (!alive) return
      const options = remote.filter(column =>
        (target.mode !== 'update' || column.id !== target.columnId) &&
        (column.type === 'numeric' || (column.type === 'extract_as' && column.data?.rollupResult?.type === 'numeric')),
      ).map(column => ({ value: column.id, label: column.name || i18n('pages.app.cubs-database.relation-config.sem-nome') }))
      setRollupSources({ databaseId: rollupDatabaseId, options })
      setTargetColumnId(current => options.some(option => option.value === current) ? current : options[0]?.value ?? '')
    }).catch(() => {
      if (!alive) return
      setRollupSources({ databaseId: rollupDatabaseId, options: [] })
      setError(i18n('pages.app.cubs-database.relation-config.erro-propriedades'))
    })
    return () => { alive = false }
  }, [rollupDatabaseId, target])

  const canSave = target?.type === 'relation' ? Boolean(databaseId && (!bidirectional || inverseName.trim()))
    : Boolean(relationColumnId && (operation === 'count' || rollupOptions?.some(option => option.value === targetColumnId)))
  const inverseFieldsDisabled = saving || Boolean(inverseColumnId && !savedInverse)
  const save = async () => {
    if (!target || !canSave || saving) return
    setSaving(true); setError(null)
    try {
      const name = inverseName.trim()
      await onSave(target, target.type === 'relation'
        ? { relation: {
          version: 1, targetDatabaseId: databaseId, cardinality, bidirectional,
          ...(bidirectional && {
            ...(!inverseColumnId || (savedInverse && name !== savedInverse.name.trim()) ? { inverseName: name } : {}),
            ...(!inverseColumnId || (savedInverse && inverseCardinality !== savedInverse.cardinality) ? { inverseCardinality } : {}),
          }),
        } }
        : { rollup: { version: 1, relationColumnId, operation, ...(operation !== 'count' && { targetColumnId }) } })
      onClose()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Não foi possível salvar a configuração.')
    } finally { setSaving(false) }
  }

  return <>
    <p className="mt-1 text-sm opacity-60">{target?.type === 'relation'
      ? i18n('pages.app.cubs-database.relation-config.descricao-relacao')
      : i18n('pages.app.cubs-database.relation-config.descricao-resumo')}</p>
    <div className="mt-4 grid gap-4">
      {error ? <p role="alert" className="text-sm text-p-red">{error}</p> : null}
      {target?.type === 'relation' ? <>
        <TextInput label={i18n('pages.app.cubs-database.relation-config.buscar-database')} value={databaseSearch} placeholder={i18n('pages.app.cubs-database.relation-config.buscar-placeholder')}
          onChange={(event) => setDatabaseSearch(event.target.value)} />
        <SelectInput label={i18n('pages.app.cubs-database.relation-config.database-destino')} value={databaseId}
          options={[...databases.map((database) => ({ value: database.id, label: database.title || i18n('pages.app.pagina.sem-titulo') })),
            ...databaseId && !databases.some(database => database.id === databaseId) ? [{value: databaseId, label: 'Base selecionada'}] : []]}
          disabled={Boolean(existing?.relation?.inverseColumnId)}
          onValueChange={setDatabaseId} />
        {databaseCursor ? <Button variant="text" color="primary" disabled={databaseLoading} onClick={loadMoreDatabases}>
          {databaseLoading ? i18n('pages.app.cubs-database.relation-config.carregando') : i18n('pages.app.cubs-database.relation-config.carregar-mais')}
        </Button> : null}
        <SelectInput label="Limite de páginas" aria-label="Limite de páginas" value={cardinality} options={cardinalityOptions}
          onValueChange={value => setCardinality(value as 'one' | 'many')} />
        <Switch label="Mostrar no destino" aria-label="Mostrar no destino" checked={bidirectional} onCheckedChange={setBidirectional} />
        {bidirectional ? <>
          {inverseError && <p role="alert" className="text-sm text-p-red">Não foi possível carregar a propriedade no destino.</p>}
          <TextInput label="Propriedade no destino" value={inverseName} maxLength={120} disabled={inverseFieldsDisabled}
            onChange={event => setInverseName(event.target.value)} />
          <SelectInput label="Limite no destino" aria-label="Limite no destino" value={inverseCardinality} options={cardinalityOptions} disabled={inverseFieldsDisabled}
            onValueChange={value => setInverseCardinality(value as 'one' | 'many')} />
          <p className="text-xs opacity-60">Os vínculos são atualizados nos dois lados ao editar qualquer uma das propriedades.</p>
        </> : existing?.relation?.inverseColumnId ? <p className="text-xs opacity-60">Ao desativar, as duas propriedades e seus vínculos serão preservados como relações independentes.</p> : null}
      </> : <>
        <SelectInput label={i18n('pages.app.cubs-database.tipos.relation')} value={relationColumnId}
          options={relationColumns.map((column) => ({ value: column.id, label: column.title }))}
          onValueChange={setRelationColumnId} />
        <SelectInput label={i18n('pages.app.cubs-database.relation-config.calculo')} value={operation}
          options={[{ value: 'count', label: i18n('pages.app.cubs-database.relation-config.contagem') }, { value: 'sum', label: i18n('pages.app.cubs-database.relation-config.soma') }, { value: 'min', label: i18n('pages.app.cubs-database.relation-config.minimo') }, { value: 'max', label: i18n('pages.app.cubs-database.relation-config.maximo') }]}
          onValueChange={(value) => setOperation(value as RollupOperation)} />
        {operation !== 'count' ? <SelectInput label={i18n('pages.app.cubs-database.relation-config.propriedade-numerica')} value={targetColumnId}
          options={rollupOptions ?? []} disabled={!rollupOptions?.length}
          placeholder={i18n(rollupDatabaseId && !rollupOptions
            ? 'pages.app.cubs-database.relation-config.carregando'
            : 'pages.app.cubs-database.relation-config.sem-propriedades')}
          onValueChange={setTargetColumnId} /> : null}
      </>}
    </div>
    <div className="mt-5 flex justify-end gap-2">
      <Button variant="text" color="from-theme" disabled={saving} onClick={onClose}>{i18n('pages.app.cubs-database.relation-config.cancelar')}</Button>
      <Button variant="filled" color="primary" disabled={!canSave || saving} onClick={() => {void save()}}>{saving ? 'Salvando…' : i18n('pages.app.cubs-database.relation-config.salvar')}</Button>
    </div>
  </>
}
