import { createFileRoute } from '@tanstack/react-router'
import { PublicPage } from '@/pages/public/PublicPage'

export const Route = createFileRoute('/$lang/_public/public-page/$publicationId')({
  component: PublicPageRoute,
})

function PublicPageRoute() {
  const { publicationId } = Route.useParams()
  return <PublicPage key={publicationId} publicationId={publicationId} />
}
