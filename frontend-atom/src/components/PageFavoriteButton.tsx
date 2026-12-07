import { PageHeaderIconButton } from '@components/PageHeaderIconButton'
import { useFavoriteMutation, usePageFavorite } from '@/hooks/usePageFavorites'
import { i18n } from '@/lib/i18n'

export function PageFavoriteButton({ pageId, title, enabled = true }: { pageId: string; title: string | null; enabled?: boolean }) {
  const state = usePageFavorite(pageId, enabled)
  const mutation = useFavoriteMutation()
  if (!enabled) return null
  const favorite = state.data?.favorite ?? false
  const label = state.isError ? i18n('favorites.retry') : i18n(favorite ? 'favorites.remove-named' : 'favorites.add-named', { title: title || i18n('pages.app.pagina.sem-titulo') })
  return <PageHeaderIconButton icon={state.isError ? 'lucide:rotate-cw' : 'lucide:star'} filled={favorite && !state.isError}
    aria-label={label} title={label} aria-pressed={favorite} disabled={state.isPending || mutation.pending}
    onClick={() => state.isError ? void state.refetch() : mutation.setFavorite(pageId, !favorite)} />
}
