import { createFileRoute } from '@tanstack/react-router'
import { OrganizationAppearancePage } from '@/pages/organizations/OrganizationAppearancePage'

export const Route = createFileRoute('/$lang/_authenticated/organizations/$organizationId/appearance')({
  component: OrganizationAppearancePage,
})
