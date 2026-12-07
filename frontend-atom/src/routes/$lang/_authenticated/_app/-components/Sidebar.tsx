import type { GlobalSettingsFragment } from "@/components/GlobalSettingsModal"
import { Typography } from "@/components/Typography"
import { useAuth } from "@/contexts/AuthContext"
import { useLanguage } from "@/contexts/LanguageContext"
import { useWorkspace } from "@/contexts/WorkspaceContext"
import { useTheme } from "@/hooks/useTheme"
import { useNotificationCounts } from '@/hooks/useNotifications'
import { useWorkspaceToolbar } from '@/hooks/useWorkspaceToolbar'
import { i18n } from "@/lib/i18n"
import { Button, cn, Popover, SOFT_SELECTION_CLASSES, Switch } from "@/shared/cubs-components"
import { Icon } from "@iconify/react"
import { useLocation, useNavigate } from "@tanstack/react-router"
import React, { useEffect, useRef, useState } from "react"
import { WorkspaceButton } from './WorkspaceButton'
import { SidebarToolbarLink } from './SidebarToolbarLink'
import './sidebar.css'

export interface SidebarProps {
    collapsed: boolean
    accountMenuOpen?: boolean
    setAccountMenuOpen: (open: boolean) => void
    openGlobalSettings: (fragment: GlobalSettingsFragment) => void
    openSignOutConfirmation: () => void
    mobile?: boolean
    onNavigate?: () => void
};

function SidebarScrollArea({ children }: { children: React.ReactNode }) {
    const scrollRef = useRef<HTMLDivElement>(null)
    const contentRef = useRef<HTMLDivElement>(null)
    const [moreBelow, setMoreBelow] = useState(false)

    useEffect(() => {
        const scroll = scrollRef.current
        const content = contentRef.current
        if (!scroll || !content) return
        const update = () => setMoreBelow(scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop > 1)
        const observer = new ResizeObserver(update)
        observer.observe(scroll)
        observer.observe(content)
        scroll.addEventListener('scroll', update, { passive: true })
        update()
        return () => {
            observer.disconnect()
            scroll.removeEventListener('scroll', update)
        }
    }, [])

    return <div className="sidebar-scroll-body relative min-h-0 w-full flex-1">
        <div className="sidebar-scroll" ref={scrollRef}>
            <div ref={contentRef} className="sidebar-scroll-content pb-2">{children}</div>
        </div>
        <div aria-hidden="true" className={cn(
            'pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-linear-to-t from-background to-transparent transition-opacity',
            moreBelow ? 'opacity-100' : 'opacity-0',
        )} />
    </div>
}

export default ({ 
    collapsed, 
    accountMenuOpen, 
    setAccountMenuOpen, 
    openGlobalSettings,
    openSignOutConfirmation,
    mobile = false,
    onNavigate,
}: SidebarProps) => {
    const { theme, toggleTheme } = useTheme()
    const auth = useAuth()
    const navigate = useNavigate()
    const { slug: currentLang } = useLanguage()
    const location = useLocation()

    const workspaceState = useWorkspace()

    const currentWorkspaceId = workspaceState.workspaceId
    const currentPageRootId = workspaceState.workspace?.pageRootId
    const userLabel = auth.user?.name ?? auth.user?.email ?? i18n('pages.app.account-menu.user')
    const { data: counts } = useNotificationCounts(currentWorkspaceId)
    const toolbar = useWorkspaceToolbar(currentWorkspaceId)
    const shortcuts = toolbar.data?.shortcuts ?? []

    const workspacePath = currentPageRootId
        ? `/${currentLang}/page/${currentPageRootId}`
        : null;

    const navItems = [
        {
            target: 'home' as const,
            name: i18n('common.navigation.home'),
            active: location.pathname === workspacePath,
            icon: 'cuida:home-outline',
        },
        {
            target: 'collaborating' as const,
            name: i18n('common.navigation.colaborando'),
            active: location.pathname === `/${currentLang}/colaborando`,
            icon: 'cuida:users-outline',
        },
        {
            target: 'chat' as const,
            name: i18n('common.navigation.chat'),
            active: location.pathname === `/${currentLang}/my-chat`,
            icon: 'cuida:chatbubble-outline',
        },
        {
            target: 'schedule' as const,
            name: i18n('common.navigation.agenda'),
            active: location.pathname === `/${currentLang}/schedule`,
            icon: 'cuida:calendar-clear-outline',
        },
    ];

    function navigateSidebar(target: 'home' | 'collaborating' | 'chat' | 'schedule') {
        if (!currentWorkspaceId || !currentPageRootId) return
        onNavigate?.()

        const mapRouteTarget = {
            home: `/${currentLang}/page/${currentPageRootId}`,
            collaborating: `/${currentLang}/colaborando`,
            chat: `/${currentLang}/my-chat`,
            schedule: `/${currentLang}/schedule`,
        } as const;

        if (location.pathname === mapRouteTarget[target]) return;

        if (target === 'collaborating') {
            void navigate({
                to: '/$lang/colaborando',
                params: { lang: currentLang },
                search: {},
                replace: true,
            })
            return
        }

        if (target === 'home') {
            void navigate({
                to: '/$lang/page/$pageId',
                params: { lang: currentLang, pageId: currentPageRootId },
                search: {},
                replace: true,
            })
            return
        }

        void navigate({
            to: target === 'chat' ? '/$lang/my-chat' : '/$lang/schedule',
            params: { lang: currentLang },
            search: {},
            replace: true,
        })
    }

    return <>
        <aside
            className={cn(
                'flex min-h-0 shrink-0 flex-col justify-between overflow-hidden bg-background',
                mobile
                    ? 'h-full w-full gap-3 p-3'
                    : cn(
                        'm-3 items-start rounded-2xl border border-divider-contrast px-2.25 py-2 shadow-2xl shadow-dark-900/15 backdrop-blur-xl',
                        'transition-[width] duration-300 ease-in-out',
                        collapsed ? 'w-14' : 'w-48',
                    ),
            )}
        >
            <SidebarScrollArea key={currentWorkspaceId}>
                {mobile && <div className="mb-3"><WorkspaceButton mobile onNavigate={onNavigate} /></div>}
                <nav>
                    <ul className={cn('flex flex-col gap-1')}>
                        {navItems.map((item, index) => (
                            <li key={index}>
                                <button
                                    type="button"
                                    disabled={!currentWorkspaceId || !currentPageRootId}
                                    onClick={() => navigateSidebar(item.target)}
                                    aria-label={item.name}
                                    aria-current={item.active ? 'page' : undefined}
                                    className={cn(
                                        'flex h-9 w-full items-center justify-start gap-1 overflow-clip rounded px-2 text-left text-sm transition-colors',
                                        mobile && 'h-11 rounded-lg',
                                        item.active
                                            ? SOFT_SELECTION_CLASSES
                                            : 'hover:bg-active',
                                        (!currentWorkspaceId || !currentPageRootId) && 'cursor-not-allowed opacity-45',
                                    )}
                                >
                                    <Icon icon={item.icon} fontSize={20} className={cn('shrink-0')} />
                                    <Typography variant="body" as="span" className="min-w-0 truncate">
                                        {item.name}
                                    </Typography>
                                </button>
                            </li>
                        ))}
                    </ul>
                </nav>
                {shortcuts.length > 0 && <>
                    <hr className="mx-1 my-2 border-divider" />
                    <nav aria-label={i18n('pages.app.cubs-database.form.toolbar.title')}>
                        <ul className="flex flex-col gap-1">
                            {shortcuts.map(shortcut => (
                                <li key={shortcut.revision}>
                                    <SidebarToolbarLink shortcut={shortcut} lang={currentLang} mobile={mobile} onNavigate={onNavigate} />
                                </li>
                            ))}
                        </ul>
                    </nav>
                </>}
            </SidebarScrollArea>
            <div className="flex w-full shrink-0 flex-col gap-2">
                <nav aria-label={i18n('pages.app.notifications.navigation')} className="flex flex-col gap-1">
                    {(['inbox', 'alerts'] as const).map((category) => {
                        const label = i18n('common.navigation.' + category)
                        const to = category === 'inbox' ? '/$lang/inbox' : '/$lang/alerts'
                        const active = location.pathname === '/' + currentLang + '/' + category
                        const count = counts?.[category] ?? 0
                        return <button key={category} type="button" disabled={!currentWorkspaceId}
                            title={collapsed ? label : undefined}
                            aria-label={label}
                            aria-describedby={count > 0 ? 'sidebar-unread-' + category : undefined}
                            aria-current={active ? 'page' : undefined}
                            onClick={() => {
                                onNavigate?.()
                                if (!active) void navigate({ to, params: { lang: currentLang }, search: {} })
                            }}
                            className={cn('relative flex h-9 w-full items-center gap-1.5 rounded px-2 text-left text-sm disabled:opacity-45',
                                mobile && 'h-11 rounded-lg',
                                active ? SOFT_SELECTION_CLASSES : 'hover:bg-active')}>
                            <Icon icon={category === 'inbox' ? 'lucide:inbox' : 'lucide:bell'} fontSize={20} className="shrink-0" aria-hidden="true" />
                            <span className="min-w-0 flex-1 truncate">{label}</span>
                            {count > 0 && <span
                                className={cn('flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-on-primary',
                                    collapsed && 'absolute right-0 top-0')}>
                                <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
                                <span className="sr-only" id={'sidebar-unread-' + category}>
                                    {i18n('pages.app.notifications.unread-count', { count })}
                                </span>
                            </span>}
                        </button>
                    })}
                </nav>
                <Popover
                    open={accountMenuOpen}
                    onOpenChange={setAccountMenuOpen}
                    side={mobile ? 'top' : 'right'}
                    align="end"
                    sideOffset={8}
                    trigger={
                        <Button
                            variant="text"
                            color="from-theme"
                            className={cn(
                                'flex h-9 w-full items-center justify-start gap-1 overflow-clip rounded px-2 text-left text-sm',
                                mobile && 'h-11 rounded-lg',
                            )}
                            aria-label={i18n('pages.app.account-menu.open')}
                        >
                            <Icon icon="lucide:circle-user-round" fontSize={20} className="shrink-0" aria-hidden="true" />
                            <Typography
                                variant="body"
                                as="span"
                                className="min-w-0 truncate"
                            >
                                {userLabel}
                            </Typography>
                        </Button>
                    }
                >
                    <div role="menu" className="flex flex-col gap-0.5">
                        {
                            ([
                                {
                                    render: () => (
                                        <Switch
                                            checked={theme === 'dark'}
                                            onCheckedChange={toggleTheme}
                                            label={i18n('common.modo-escuro')}
                                            className="cursor-pointer w-full flex-row-reverse justify-between h-6 rounded-lg px-2 py-4 bg-transparent"
                                        />
                                    )
                                },
                                { divider: true },
                                {
                                    onClick: () => openGlobalSettings('#profile'),
                                    icon: 'lucide:user-round',
                                    label: userLabel,
                                },
                                {
                                    onClick: () => openGlobalSettings('#settings'),
                                    icon: 'lucide:settings',
                                    label: i18n('pages.app.account-menu.settings')
                                },
                                {
                                    onClick: () => {
                                        setAccountMenuOpen(false)
                                        onNavigate?.()
                                        void navigate({
                                            to: '/$lang/workspaces',
                                            params: { lang: currentLang },
                                            search: { choose: true, tab: 'workspaces' },
                                        })
                                    },
                                    icon: 'lucide:layout-grid',
                                    label: i18n('common.navigation.workspace-overview'),
                                },
                                { divider: true },
                                {
                                    onClick: openSignOutConfirmation,
                                    icon: 'lucide:log-out',
                                    label: i18n('pages.app.account-menu.logout'),
                                    classNames: 'text-p-red hover:bg-p-red/10 focus-visible:bg-p-red/10 focus-visible:ring-p-red/25'
                                }
                            ] as { divider?: boolean; disabled?: boolean; render?: () => React.ReactNode; onClick?: () => void; icon?: string; label?: string; classNames?: string }[]).map((item, index) => {
                                if (item.divider) 
                                    return <hr key={index} className="border-divider-contrast my-1 z-0" />

                                if (item.render) 
                                    return <React.Fragment key={index}>{item.render()}</React.Fragment>
                                
                                return (
                                    <Button
                                        key={index}
                                        type="button"
                                        variant="text"
                                        color="from-theme"
                                        role="menuitem"
                                        className={cn(
                                            "cursor-pointer flex w-full justify-start items-center gap-2 h-6 rounded-lg px-2 py-4 text-left text-sm transition-[color,background-color] bg-transparent focus-visible:outline-none",
                                            item.classNames ?? 'hover:bg-primary/10 hover:text-primary-ink focus-visible:bg-primary/10 focus-visible:text-primary-ink',
                                        )}
                                        onClick={item?.onClick}
                                        disabled={item?.disabled}
                                    >
                                        {item.icon && <Icon icon={item.icon} className="sizes-5 shrink-0" />}
                                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                                    </Button>
                                )
                            })
                        }
                    </div>
                </Popover>
            </div>
        </aside>
    </>
}
