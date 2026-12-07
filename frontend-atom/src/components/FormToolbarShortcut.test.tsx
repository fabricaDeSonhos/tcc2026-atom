import { QueryClient, QueryClientProvider, skipToken, useQuery } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { FormToolbarShortcut } from './FormToolbarShortcut'
import type { ToolbarFormShortcut, WorkspaceToolbar } from '@/services/WorkspaceToolbarService'

const api = vi.hoisted(() => ({ publish: vi.fn(), remove: vi.fn() }))
vi.mock('@/services/WorkspaceToolbarService', () => ({ workspaceToolbarService: api }))
vi.mock('cubs-database', () => ({
  RelationCellEditor: ({ onCommit }: { onCommit: (value: string[]) => void }) => (
    <button type="button" onClick={() => onCommit(['page-template'])}>Selecionar modelo</button>
  ),
}))

afterEach(() => { cleanup(); vi.resetAllMocks() })

it('opens the same drawer to pin or delete the shortcut according to its saved state', async () => {
  const target = { workspaceId: 'workspace', pageId: 'page', viewId: 'view' }
  const shortcut: ToolbarFormShortcut = { ...target, label: 'Inscrição', icon: 'lucide:clipboard-list', templatePageId: 'page-template', revision: '1' }
  const queryKey = ['workspace-toolbar', 'user', target.workspaceId]
  const client = new QueryClient()
  client.setQueryData<WorkspaceToolbar>(queryKey, { canManage: true, shortcuts: [] })
  api.publish.mockResolvedValue(shortcut)
  api.remove.mockResolvedValue(undefined)

  function Probe() {
    const { data } = useQuery<WorkspaceToolbar>({ queryKey, queryFn: skipToken })
    return <FormToolbarShortcut target={target} queryKey={queryKey} shortcut={data?.shortcuts[0]} initialLabel="Inscrição" />
  }

  render(<QueryClientProvider client={client}><Probe /></QueryClientProvider>)
  const trigger = screen.getByRole('button', { name: 'Barra de ferramentas' })
  fireEvent.click(trigger)
  const drawer = await screen.findByRole('dialog', { name: 'Barra de ferramentas' })
  expect(within(drawer).queryByRole('button', { name: 'Excluir' })).toBeNull()
  fireEvent.click(within(drawer).getByRole('button', { name: 'Selecionar modelo' }))
  fireEvent.click(within(drawer).getByRole('button', { name: 'Fixar' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(api.publish).toHaveBeenCalledExactlyOnceWith(target, { label: 'Inscrição', icon: 'lucide:clipboard-list', templatePageId: 'page-template' })

  fireEvent.click(trigger)
  const pinnedDrawer = await screen.findByRole('dialog', { name: 'Barra de ferramentas' })
  expect(within(pinnedDrawer).queryByRole('textbox')).toBeNull()
  expect(within(pinnedDrawer).queryByRole('button', { name: /Fixar|Atualizar publicação/ })).toBeNull()
  fireEvent.click(within(pinnedDrawer).getByRole('button', { name: 'Excluir' }))
  await waitFor(() => expect(client.getQueryData<WorkspaceToolbar>(queryKey)?.shortcuts).toEqual([]))
  expect(api.remove).toHaveBeenCalledExactlyOnceWith(target)
  expect(api.publish).toHaveBeenCalledOnce()
})
