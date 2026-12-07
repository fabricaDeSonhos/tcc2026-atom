import { Icon } from '@iconify/react'
import { useLocation } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { Button, Drawer, cn } from 'cubs-components'

import { useLocalStorageState } from '@/hooks/useClientStorage'
import { i18n } from '@/lib/i18n'
import { THEME } from '@/lib/theme'
import { useMediaQuery } from '@/shared/cubs-components/lib/useMediaQuery'

/**
 * Moldura das telas de configurações (organização e workspace). Segue o shell
 * do app: no desktop a barra lateral recolhe e expande, com a preferência
 * salva; abaixo de 48rem ela vira uma gaveta aberta pelo botão de menu e
 * fecha sozinha ao trocar de seção.
 */
export function SettingsShell({ title, sidebar, children }: { title: string; sidebar: ReactNode; children: ReactNode }) {
  const mobile = useMediaQuery('(width < 48rem)')
  const pathname = useLocation({ select: (location) => location.pathname })
  const [collapsed, setCollapsed] = useLocalStorageState('settingsSidebarCollapsed', false)
  // A gaveta guarda a rota em que foi aberta; navegar a fecha sem efeito colateral.
  const [openAt, setOpenAt] = useState<string | null>(null)
  const open = openAt === pathname

  if (mobile) {
    return <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-divider bg-background/95 px-3 py-2 backdrop-blur">
        <Drawer
          open={open}
          onOpenChange={(next) => setOpenAt(next ? pathname : null)}
          side="left"
          accessibleTitle={i18n('pages.workspaces.settings.navigation')}
          closeLabel={i18n('common.recolher-menu')}
          panelClassName="w-[min(20rem,85vw)]"
          className="flex flex-col p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
          trigger={<Button type="button" variant="text" color="from-theme" aria-label={i18n('common.expandir-menu')}
            className="size-11 shrink-0 rounded-xl border border-divider-contrast p-0 active:translate-y-0">
            <Icon aria-hidden="true" icon="lucide:menu" className="pointer-events-none size-5" />
          </Button>}
        >
          {sidebar}
        </Drawer>
        <p className="min-w-0 truncate text-sm font-semibold">{title}</p>
      </header>
      <main className="min-w-0 flex-1 p-4 sm:p-6">
        <div className="mx-auto w-full max-w-5xl">{children}</div>
      </main>
    </div>
  }

  return <div className={cn('grid min-h-dvh grid-cols-1 bg-background text-foreground transition-[grid-template-columns]',
    collapsed ? 'md:grid-cols-[0_minmax(0,1fr)]' : 'md:grid-cols-[18rem_minmax(0,1fr)]')}>
    <aside aria-hidden={collapsed || undefined} inert={collapsed || undefined}
      className={cn('flex min-w-0 flex-col overflow-hidden border-divider bg-contrast', collapsed ? 'invisible' : 'border-r p-4')}>
      {sidebar}
    </aside>
    <main className="min-w-0 p-5 sm:p-8 lg:p-10">
      <div className="mx-auto w-full max-w-5xl">
        <Button type="button" variant="text" color="from-theme" className="-ml-1 mb-3 p-1 hover:bg-transparent"
          aria-label={i18n(collapsed ? 'common.expandir-menu' : 'common.recolher-menu')} aria-expanded={!collapsed}
          onClick={() => setCollapsed((current) => !current)}>
          <Icon aria-hidden="true" icon={collapsed ? 'cuida:sidebar-collapse-outline' : 'cuida:sidebar-expand-outline'} fontSize={22} className={THEME.textMuted} />
        </Button>
        {children}
      </div>
    </main>
  </div>
}
