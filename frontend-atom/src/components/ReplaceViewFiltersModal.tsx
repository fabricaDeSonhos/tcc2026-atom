import { Button } from 'cubs-components'

import { Typography } from '@components/Typography'
import { i18n } from '@/lib/i18n'

export interface ReplaceViewFiltersContentProps {
  onReplace: () => void
  onKeepSaved: () => void
}

/**
 * Confirma se o estado soberano da URL também deve substituir o snapshot.
 * Fechar, Escape e backdrop equivalem à escolha segura “Não”.
 */
export function ReplaceViewFiltersContent({
  onReplace,
  onKeepSaved,
}: ReplaceViewFiltersContentProps) {
  return (
    <>
      <Typography variant="body" as="p" className="text-base">
        {i18n('pages.app.cubs-database.url-filters.question')}
      </Typography>
      <Typography variant="body" as="p" className="mt-2 text-sm opacity-70">
        {i18n('pages.app.cubs-database.url-filters.description')}
      </Typography>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="text" color="from-theme" onClick={onReplace}>
          {i18n('pages.app.cubs-database.url-filters.yes')}
        </Button>
        <Button variant="filled" color="primary" autoFocus onClick={onKeepSaved}>
          {i18n('pages.app.cubs-database.url-filters.no')}
        </Button>
      </div>
    </>
  )
}
