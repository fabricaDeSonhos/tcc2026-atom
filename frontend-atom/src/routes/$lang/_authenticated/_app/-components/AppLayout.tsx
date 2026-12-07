import { Outlet, useLocation, useMatches, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'

import {
  GlobalSettingsContent,
  type GlobalSettingsFragment,
} from '@components/GlobalSettingsModal'
import { SignOutConfirmationContent } from '@components/SignOutConfirmationModal'
import { PageSearchPalette, PageSearchTrigger } from '@/components/PageSearchPalette'
import { useLanguage } from '@/contexts/LanguageContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useOrganizationBranding } from '@/lib/organizationBranding'
import { useAuth } from '@/contexts/AuthContext'
import { useChatRealtime } from '@/hooks/useChatRealtime'
import { useModal } from '@/hooks/useModal'
import { useLocalStorageState } from '@/hooks/useClientStorage'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import { MobileSidebar } from './MobileSidebar'
import { useMediaQuery } from '@/shared/cubs-components/lib/useMediaQuery'
import type { PageSearchItem } from '@/services/PageSearchService'

export function AppLayout() {
  useChatRealtime()
  const { workspace, workspaceId } = useWorkspace()
  const pageRoute = useMatches({
    select: matches => matches.find(match => match.routeId === '/$lang/_authenticated/_app/page/$pageId'),
  })
  const pageWorkspaceId = pageRoute?.loaderData?.pageBrandingWorkspaceId
  const currentPageId = pageRoute?.params.pageId
  useOrganizationBranding(pageWorkspaceId === undefined || pageWorkspaceId === workspace?.id
    ? workspace?.organizationBrandingTemplate?.preset : null)
  const [collapsed, setCollapsed] = useLocalStorageState('sidebarCollapsed', false);
  const [accountMenuOpen, setAccountMenuOpen] = useState<boolean>(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const searchReturnFocus = useRef<HTMLElement | null>(null)
  const mobile = useMediaQuery('(width < 48rem)')
  const location = useLocation()
  const auth = useAuth()
  const navigate = useNavigate()
  const { slug: lang } = useLanguage()
  const { openModal } = useModal()
  const searchWorkspaceId = pageWorkspaceId ?? workspaceId
  const searchWorkspace = searchWorkspaceId ? {
    id: searchWorkspaceId,
    name: searchWorkspaceId === workspace?.id ? workspace.name ?? undefined : undefined,
  } : null

  useEffect(() => {
    setMobileMenuOpen(false)
    setAccountMenuOpen(false)
    setSearchOpen(false)
  }, [location.pathname, mobile])

  const openSearch = useCallback((trigger?: HTMLElement) => {
    searchReturnFocus.current = trigger ?? null
    setMobileMenuOpen(false)
    setAccountMenuOpen(false)
    setSearchOpen(true)
  }, [])

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.isComposing || event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      if (event.repeat) return
      if (searchOpen) {
        setSearchOpen(false)
      } else {
        openSearch(document.activeElement instanceof HTMLElement ? document.activeElement : undefined)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [openSearch, searchOpen])

  function openSearchResult(item: PageSearchItem) {
    setSearchOpen(false)
    void navigate({
      to: '/$lang/page/$pageId', params: { lang, pageId: item.pageId },
      search: item.kind === 'view' ? { view: item.viewKey || item.id } : {},
      state: item.kind === 'view' ? { openDatabaseView: true } : {},
    })
  }

  function setMobileNavigationOpen(open: boolean) {
    setMobileMenuOpen(open)
    if (!open) setAccountMenuOpen(false)
  }

  function openGlobalSettings(fragment: GlobalSettingsFragment) {
    setAccountMenuOpen(false)
    setMobileMenuOpen(false)
    openModal({
      size: 'lg',
      className: 'p-0',
      content: <GlobalSettingsContent initialFragment={fragment} onSignOut={openSignOutConfirmation} />,
    })
  }

  function openSignOutConfirmation() {
    setAccountMenuOpen(false)
    setMobileMenuOpen(false)
    openModal({
      size: 'sm',
      className: 'px-5 pb-5 pt-1',
      content: ({ closeModal }) => <SignOutConfirmationContent
        onClose={closeModal}
        onConfirm={async () => {
          closeModal()
          await auth.signOut()
        }}
      />,
    })
  }

  return (
    <div data-app-layout className='flex h-dvh flex-col overflow-hidden bg-background'>
      {mobile ? <PageSearchTrigger mobile onOpen={openSearch} />
        : <Topbar collapsed={collapsed} setCollapsed={() => setCollapsed((c) => !c)} onSearch={openSearch} />}
      {searchOpen && <PageSearchPalette key={JSON.stringify([auth.user?.id, searchWorkspaceId, currentPageId])}
        workspace={searchWorkspace} pageId={currentPageId} preferPage={pageWorkspaceId === null}
        returnFocus={searchReturnFocus.current} onClose={() => setSearchOpen(false)} onSelect={openSearchResult} />}

      <div className='flex flex-1 min-h-0'>
        {mobile ? <MobileSidebar
          open={mobileMenuOpen}
          onOpenChange={setMobileNavigationOpen}
          accountMenuOpen={accountMenuOpen}
          openGlobalSettings={openGlobalSettings}
          openSignOutConfirmation={openSignOutConfirmation}
          setAccountMenuOpen={setAccountMenuOpen}
        /> : <Sidebar
          accountMenuOpen={accountMenuOpen} 
          collapsed={collapsed}
          openGlobalSettings={openGlobalSettings}
          openSignOutConfirmation={openSignOutConfirmation}
          setAccountMenuOpen={setAccountMenuOpen}
        />}

        <main className='min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-contain pt-16 md:pt-0'>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
