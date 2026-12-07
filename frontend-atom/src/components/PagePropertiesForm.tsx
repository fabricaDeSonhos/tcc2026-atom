import {useEffect, useMemo, type ComponentProps, type ReactNode} from 'react'
import {Controller, FormProvider, useForm} from 'react-hook-form'
import {PagePropertyFields, useDatabaseMentions, type HeaderCol, type RowData, type CellChange} from 'cubs-database'
import {PageTitleInput} from './PageTitleInput'
import {i18n} from '@/lib/i18n'

const PAGE_LAYOUT = 'flex h-full w-full flex-col'
const PAGE_SCROLL = 'min-h-0 flex-1 overflow-auto p-4 [scrollbar-gutter:stable_both-edges]'
const PAGE_BODY = 'mx-auto w-full space-y-6 md:max-w-[80%]'
const PAGE_FOOTER = 'shrink-0 border-t border-divider px-4 pt-3 pb-4'
const PAGE_HEADING = 'space-y-1.5'
const DESTINATION_STYLE = 'text-xs text-dark-100 dark:text-light-900'

export function PagePropertiesSkeleton({destinationLabel, editing, calendarActions}: {
  destinationLabel: string
  editing: boolean
  calendarActions: boolean
}) {
  return <div className={PAGE_LAYOUT} role="status">
    <span className="sr-only">{i18n('pages.app.cubs-database.carregando-previa')}</span>
    <div aria-hidden="true" data-page-properties-scroll className={PAGE_SCROLL}><div className={PAGE_BODY}>
      <div className={PAGE_HEADING}>
        <p className={DESTINATION_STYLE}>{destinationLabel}</p>
        <div className="h-9 w-2/3 max-w-72 rounded-lg bg-active motion-safe:animate-pulse" />
      </div>
      <div className="motion-safe:animate-pulse">
        <div className="space-y-1">
          {[['w-14', 'w-24'], ['w-20', 'w-32'], ['w-16', 'w-16']].map(([label, value]) =>
            <div key={label} className="grid min-w-0 grid-cols-[20px_minmax(100px,0.35fr)_minmax(0,1fr)] items-center gap-3 rounded-lg p-1.5">
              <div className="mx-auto h-3 w-1 rounded bg-active" />
              <div className={`h-2.5 max-w-full rounded bg-active ${label}`} />
              <div className="flex h-9 min-w-0 items-center rounded-md border border-divider px-2">
                <div className={`h-2.5 max-w-full rounded bg-active ${value}`} />
              </div>
            </div>)}
        </div>
        <div className="mt-1.5 flex h-11 items-center gap-2 rounded-lg border border-dashed border-divider px-3">
          <div className="size-4 rounded bg-active" />
          <div className="h-2.5 w-28 rounded bg-active" />
        </div>
      </div>
    </div></div>
    <div aria-hidden="true" className={PAGE_FOOTER}><div className="flex flex-wrap justify-end gap-2 motion-safe:animate-pulse">
      <div className={editing ? 'h-10 w-28 rounded border border-divider bg-active/60' : 'h-10 w-20 rounded bg-active/60'} />
      {editing && calendarActions && <div className="size-10 rounded border border-divider bg-active/60" />}
      <div className="h-10 w-24 rounded bg-active" />
    </div></div>
  </div>
}

/** Shared page-shaped presentation; persistence belongs to the modal host. */
export function PagePropertiesForm({destinationLabel, title, onTitleChange, onTitleBlur, titleReadOnly, columns, row, lockedKeys, onChange, onOrderChange, onSortingChange, configuration, disabled, afterProperties, children, footer, onSubmit}: {
  destinationLabel: string
  title: string
  onTitleChange: (title: string) => void
  onTitleBlur?: () => void
  titleReadOnly?: boolean
  columns: HeaderCol[]
  row: RowData
  lockedKeys?: ReadonlySet<string>
  onChange?: (change: CellChange) => void
  onOrderChange?: (columnIds: string[]) => void
  onSortingChange?: (active: boolean) => void
  configuration?: ComponentProps<typeof PagePropertyFields>['configuration']
  disabled?: boolean
  afterProperties?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  onSubmit?: (values: {title: string; cells: RowData['cells']}) => void | Promise<void>
}) {
  const mentions = useDatabaseMentions()
  const titleMentions = useMemo(() => mentions && ({
    ...mentions,
    options: mentions.options.filter(option => option.id !== `pages:${row.id}:title`),
  }), [mentions, row.id])
  const form = useForm<{title: string; cells: RowData['cells']}>({defaultValues: {title, cells: row.cells}})
  useEffect(() => {form.setValue('title', title); form.setValue('cells', row.cells)}, [form, title, row.cells])
  return <FormProvider {...form}><form className={PAGE_LAYOUT} data-calendar-page-editor
    onSubmit={form.handleSubmit(async values => { await onSubmit?.(values) })}>
    <div data-page-properties-scroll className={PAGE_SCROLL}><div className={PAGE_BODY}>
      <div className={PAGE_HEADING}>
        <p className={DESTINATION_STYLE}>{destinationLabel}</p>
        <div className="text-3xl font-bold"><Controller control={form.control} name="title" render={({field}) => <PageTitleInput autoFocus mentions={titleMentions} value={field.value} onValueChange={value => {field.onChange(value); onTitleChange(value)}} readOnly={titleReadOnly} onBlur={() => {field.onBlur(); onTitleBlur?.()}} />}/></div>
      </div>
      <fieldset disabled={disabled} className="min-w-0">
        <PagePropertyFields columns={columns} row={row} lockedKeys={lockedKeys} onChange={onChange ? change => {form.setValue(`cells.${change.columnId}`, {value: change.value}); onChange(change)} : undefined}
          onOrderChange={disabled ? undefined : onOrderChange} onSortingChange={onSortingChange}
          configuration={disabled ? undefined : configuration} />
        {afterProperties}
      </fieldset>
      {children}
    </div></div>
    {footer && <div className={PAGE_FOOTER}>{footer}</div>}
  </form></FormProvider>
}
