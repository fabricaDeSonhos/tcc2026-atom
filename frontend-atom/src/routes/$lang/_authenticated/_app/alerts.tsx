import { createFileRoute } from '@tanstack/react-router'

import { NotificationPage } from '@/pages/app/notifications/NotificationPage'

export const Route = createFileRoute('/$lang/_authenticated/_app/alerts')({
  component: () => <NotificationPage category="alerts" />,
})
