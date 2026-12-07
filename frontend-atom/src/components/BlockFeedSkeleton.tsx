import { i18n } from '@/lib/i18n'

export function BlockFeedSkeleton() {
  return (
    <div role="status" aria-busy="true" data-block-editor-loading className="min-h-[30rem] w-full px-7 pb-16">
      <span className="sr-only">{i18n('pages.app.pagina.views.document.loading')}</span>
      <div aria-hidden="true" className="space-y-4 pt-1 motion-safe:animate-pulse">
        <div className="h-6 w-2/5 max-w-64 rounded-md bg-active" />
        <div className="space-y-2.5">
          <div className="h-3 w-4/5 max-w-160 rounded bg-active" />
          <div className="h-3 w-2/5 max-w-64 rounded bg-active" />
        </div>
        <ul className="space-y-2.5">
          {['w-4/5 max-w-160', 'w-2/5 max-w-64'].map((width) => (
            <li key={width} className="flex items-center gap-3 pl-1">
              <span className="size-1.5 shrink-0 rounded-full bg-active" />
              <span className={`h-3 rounded bg-active ${width}`} />
            </li>
          ))}
        </ul>
        <ul className="space-y-2.5">
          {['w-2/5 max-w-64', 'w-4/5 max-w-160'].map((width) => (
            <li key={width} className="flex items-center gap-2.5">
              <span className="size-4 shrink-0 rounded-full border-2 border-divider-contrast" />
              <span className={`h-3 rounded bg-active ${width}`} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
