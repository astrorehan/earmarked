'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { EarmarkedMark } from '@/components/brand-mark'
import { toggleTheme, useDarkTheme } from '@/components/theme'
import { Icon } from '@/components/ui'
import './workspace.css'

const RAIL_STORAGE_KEY = 'earmarked-workspace-rail'
const RAIL_EVENT = 'earmarked-workspace-rail-changed'
const DESKTOP_QUERY = '(min-width: 1280px)'

export type WorkspaceNavItem = {
  href: string
  label: string
  short?: string
  icon: ReactNode
  current?: boolean
  badge?: string | number
  external?: boolean
  dock?: boolean
  children?: WorkspaceNavItem[]
}

export type WorkspaceNavigation = {
  personal: WorkspaceNavItem
  switcher: ReactNode
  settings: WorkspaceNavItem
  groups: WorkspaceNavItem[][]
  shortcuts: WorkspaceNavItem[]
  resources: WorkspaceNavItem[]
}

const DrawerCloseContext = createContext<(() => void) | null>(null)

function subscribeMedia(callback: () => void) {
  const media = window.matchMedia(DESKTOP_QUERY)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

function getDesktopSnapshot() {
  return window.matchMedia(DESKTOP_QUERY).matches
}

function useIsDesktop() {
  return useSyncExternalStore(subscribeMedia, getDesktopSnapshot, () => true)
}

function subscribeRail(callback: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === RAIL_STORAGE_KEY) callback()
  }
  window.addEventListener(RAIL_EVENT, callback)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(RAIL_EVENT, callback)
    window.removeEventListener('storage', onStorage)
  }
}

function getRailSnapshot() {
  try {
    return localStorage.getItem(RAIL_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function setRailPreference(collapsed: boolean) {
  try {
    localStorage.setItem(RAIL_STORAGE_KEY, collapsed ? '1' : '0')
  } catch {
    /* Preference stays active for this visit if storage is unavailable. */
  }
  window.dispatchEvent(new Event(RAIL_EVENT))
}

function isItemCurrent(item: WorkspaceNavItem, pathname: string) {
  if (item.current !== undefined) return item.current
  if (item.external || item.href.includes('?')) return false
  return pathname === item.href
}

function NavLink({
  item,
  current,
  dock = false,
  onNavigate,
}: {
  item: WorkspaceNavItem
  current: boolean
  dock?: boolean
  onNavigate?: () => void
}) {
  const className = dock ? 'ws-dock-link' : 'ws-nav-link'
  const hasBadge = Boolean(item.badge) && (!dock || typeof item.badge === 'number')
  const badge = hasBadge && (
    <span key={item.badge} className={dock ? 'ws-dock-badge' : 'ws-nav-badge'} aria-hidden>
      {item.badge}
    </span>
  )
  const content = dock ? (
    <>
      <span className="ws-dock-icon">{item.icon}{badge}</span>
      <span className="ws-dock-label">{item.short ?? item.label}</span>
    </>
  ) : (
    <>
      <span className="ws-nav-icon">{item.icon}</span>
      <span className="ws-nav-label">{item.label}</span>
      {badge}
      {item.external && (
        <span className="ws-nav-external" aria-hidden>
          <Icon name="external" size={14} />
        </span>
      )}
    </>
  )

  if (item.external) {
    return (
      <a
        href={item.href}
        target="_blank"
        rel="noreferrer"
        className={className}
        title={item.label}
        onClick={onNavigate}
      >
        {content}
      </a>
    )
  }

  return (
    <Link
      href={item.href}
      className={className}
      aria-current={current ? 'page' : item.children?.some((child) => child.current) ? 'location' : undefined}
      aria-description={hasBadge ? typeof item.badge === 'number' ? `${item.badge} waiting for you` : item.badge : undefined}
      title={item.label}
      onClick={onNavigate}
    >
      {content}
    </Link>
  )
}

function SidebarContent({
  navigation,
  homeHref,
  homeLabel,
  pathname,
  dark,
  rail,
  drawer,
  desktop,
  drawerId,
  drawerOpen,
  onToggle,
  onNavigate,
  onToggleTheme,
}: {
  navigation: WorkspaceNavigation
  homeHref: string
  homeLabel: string
  pathname: string
  dark: boolean
  rail: boolean
  drawer: boolean
  desktop: boolean
  drawerId?: string
  drawerOpen?: boolean
  onToggle: () => void
  onNavigate?: () => void
  onToggleTheme: () => void
}) {
  const toggleLabel = drawer
    ? 'Close navigation'
    : !desktop
      ? 'Open navigation'
      : rail
        ? 'Expand sidebar'
        : 'Collapse sidebar'
  const toggleIcon = drawer ? 'close' : rail ? 'panelOpen' : 'panelClose'
  const themeLabel = dark ? 'Switch to light theme' : 'Switch to dark theme'
  const { personal, switcher, settings, groups, shortcuts, resources } = navigation
  const [panel, setPanel] = useState<string>()
  const parent = groups.flat().find((item) => item.href === panel)
  const items = panel === 'resources' ? resources : parent?.children
  const panelId = useId()
  const navRef = useRef<HTMLElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLButtonElement>(null)

  function openPanel(name: string, button: HTMLButtonElement) {
    opener.current = button
    setPanel(name)
  }

  function closePanel() {
    setPanel(undefined)
    requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }))
  }

  function followPanelLink() {
    setPanel(undefined)
    onNavigate?.()
  }

  useLayoutEffect(() => setPanel(undefined), [pathname, rail])

  useLayoutEffect(() => {
    if (!panel) return
    back.current?.focus({ preventScroll: true })
    const outside = (event: Event) => {
      if (!navRef.current?.contains(event.target as Node)) setPanel(undefined)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [panel])

  useLayoutEffect(() => {
    const scroll = scrollRef.current!
    const update = () => {
      const active = scroll.querySelector<HTMLElement>('.ws-nav-link[aria-current]')
      if (active) {
        scroll.style.setProperty('--ws-active-top', `${active.offsetTop}px`)
        scroll.style.setProperty('--ws-active-height', `${active.offsetHeight}px`)
      }
      scroll.toggleAttribute('data-marked', Boolean(active))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(scroll)
    for (const child of scroll.children) observer.observe(child)
    return () => observer.disconnect()
  }, [pathname, rail])

  function entry(item: WorkspaceNavItem) {
    const current = isItemCurrent(item, pathname)
    const count = item.children?.length
    const expanded = panel === item.href
    return (
      <li className="ws-nav-row" key={item.href}>
        {(!count || !rail) && <NavLink item={item} current={current} onNavigate={onNavigate} />}
        {!!count && (
          <button
            type="button"
            className={rail ? 'ws-nav-link' : 'ws-team-picker'}
            title="Choose a team"
            aria-label="Choose a team"
            aria-controls={expanded ? panelId : undefined}
            aria-expanded={expanded}
            aria-current={rail && (current || item.children?.some((child) => child.current)) ? 'location' : undefined}
            onClick={(event) => expanded ? closePanel() : openPanel(item.href, event.currentTarget)}
          >
            {rail ? <span className="ws-nav-icon">{item.icon}</span> : <>{count} <Icon name="chevronRight" size={14} /></>}
          </button>
        )}
      </li>
    )
  }

  return (
    <div className={`ws-sidebar-body${rail ? ' ws-sidebar-body--rail' : ''}`}>
      <div className="ws-sidebar-head">
        <Link href={homeHref} className="ws-brand" aria-label={homeLabel} onClick={onNavigate}>
          <span className="ws-brand-mark">
            <EarmarkedMark size={28} className="brand-mark" />
          </span>
          <span className="ws-brand-name">Earmarked</span>
        </Link>
        <button
          type="button"
          className="ws-icon-btn ws-rail-toggle"
          aria-label={toggleLabel}
          aria-controls={!drawer && !desktop ? drawerId : undefined}
          aria-expanded={!drawer && !desktop ? drawerOpen : undefined}
          title={toggleLabel}
          onClick={onToggle}
        >
          <Icon name={toggleIcon} size={18} />
        </button>
      </div>

      <nav
        className="ws-nav"
        aria-label="Workspace"
        ref={navRef}
        onKeyDown={(event) => {
          if (panel && event.key === 'Escape') {
            event.preventDefault()
            closePanel()
          }
        }}
      >
        <div className="ws-sidebar-scroll" ref={scrollRef} inert={Boolean(items && !rail)}>
          <span className="ws-nav-marker" aria-hidden />
          <NavLink item={personal} current={isItemCurrent(personal, pathname)} onNavigate={onNavigate} />
          <div className="ws-switcher">
            {switcher}
            <Link
              className="ws-icon-btn ws-settings"
              href={settings.href}
              aria-current={isItemCurrent(settings, pathname) ? 'page' : undefined}
              title={settings.label}
              aria-label={settings.label}
              onClick={onNavigate}
            >
              {settings.icon}
            </Link>
          </div>
          {groups.map((group) => (
            <ul className="ws-nav-list" key={group[0].href}>{group.map(entry)}</ul>
          ))}
          <div className="ws-sidebar-foot">
            {shortcuts.map((item) => (
              <NavLink key={item.href} item={item} current={isItemCurrent(item, pathname)} onNavigate={onNavigate} />
            ))}
            <div className="ws-nav-row">
              <button
                type="button"
                className="ws-nav-link"
                title="Resources"
                aria-controls={panel === 'resources' ? panelId : undefined}
                aria-expanded={panel === 'resources'}
                onClick={(event) => panel === 'resources' ? closePanel() : openPanel('resources', event.currentTarget)}
              >
                <span className="ws-nav-icon"><Icon name="book" /></span>
                <span className="ws-nav-label">Resources</span>
                <span className="ws-nav-external"><Icon name="chevronRight" size={14} /></span>
              </button>
              <button
                type="button"
                className="ws-icon-btn ws-theme"
                aria-label={themeLabel}
                title={themeLabel}
                onClick={onToggleTheme}
              >
                <Icon name={dark ? 'sun' : 'moon'} size={18} />
              </button>
            </div>
          </div>
        </div>
        {items && (
          <div className="ws-nav-panel" id={panelId} role="group" aria-label={parent?.label ?? 'Resources'}>
            <button className="ws-nav-link ws-panel-back" type="button" onClick={closePanel} ref={back}>
              <Icon name="chevronRight" size={16} /> Back to workspace
            </button>
            <h2>{parent?.label ?? 'Resources'}</h2>
            {parent && (
              <NavLink
                item={{ ...parent, label: 'All teams', children: undefined }}
                current={isItemCurrent(parent, pathname)}
                onNavigate={followPanelLink}
              />
            )}
            {items.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                current={isItemCurrent(item, pathname)}
                onNavigate={followPanelLink}
              />
            ))}
          </div>
        )}
      </nav>
    </div>
  )
}

export function ShellCard({
  icon,
  title,
  subtitle,
  onClick,
  href,
  trailing,
  'aria-label': ariaLabel,
  'aria-haspopup': ariaHaspopup,
}: {
  icon: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  onClick?: () => void
  href?: string
  trailing?: ReactNode
  'aria-label'?: string
  'aria-haspopup'?: 'dialog'
}): React.JSX.Element {
  const closeDrawer = useContext(DrawerCloseContext)
  const tooltip =
    ariaLabel ??
    (typeof title === 'string'
      ? typeof subtitle === 'string' && subtitle
        ? `${title} — ${subtitle}`
        : title
      : undefined)

  const content = (
    <>
      <span className="ws-shell-card-icon">{icon}</span>
      <span className="ws-shell-card-text">
        <span className="ws-shell-card-title">{title}</span>
        {subtitle && <span className="ws-shell-card-subtitle">{subtitle}</span>}
      </span>
      {trailing !== null && (
        <span className="ws-shell-card-trailing" aria-hidden>
          {trailing ?? <Icon name="chevronRight" size={15} />}
        </span>
      )}
    </>
  )

  if (href) {
    return (
      <Link
        href={href}
        className="ws-shell-card"
        title={tooltip}
        aria-label={ariaLabel}
        onClick={() => {
          closeDrawer?.()
          onClick?.()
        }}
      >
        {content}
      </Link>
    )
  }

  return (
    <button
      type="button"
      className="ws-shell-card"
      title={tooltip}
      aria-label={ariaLabel}
      aria-haspopup={ariaHaspopup}
      onClick={() => {
        closeDrawer?.()
        onClick?.()
      }}
    >
      {content}
    </button>
  )
}

export function WorkspacePage({
  eyebrow,
  title,
  description,
  meta,
  actions,
  children,
}: {
  eyebrow?: ReactNode
  title: ReactNode
  description?: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  children: ReactNode
}): React.JSX.Element {
  return (
    <div className="ws-page">
      <div className="ws-page-head">
        <div className="ws-page-intro">
          {eyebrow && <div className="ws-page-eyebrow label-mono">{eyebrow}</div>}
          <h1 className="ws-page-title">{title}</h1>
          {description && <p className="ws-page-desc">{description}</p>}
          {meta && <div className="ws-page-meta">{meta}</div>}
        </div>
        {actions && <div className="ws-page-actions">{actions}</div>}
      </div>
      <div className="ws-page-body">{children}</div>
    </div>
  )
}

export function WorkspaceShell({
  navigation,
  breadcrumb,
  status,
  actions,
  homeHref = '/',
  homeLabel = 'Earmarked home',
  children,
}: {
  navigation: WorkspaceNavigation
  breadcrumb: { label: string; href?: string }[]
  status?: ReactNode
  actions?: ReactNode
  homeHref?: string
  homeLabel?: string
  children: ReactNode
}): React.JSX.Element {
  const pathname = usePathname()
  const desktop = useIsDesktop()
  const dark = useDarkTheme()
  const folded = useSyncExternalStore(subscribeRail, getRailSnapshot, () => false)
  const [drawerPath, setDrawerPath] = useState<string | null>(null)
  const drawerRef = useRef<HTMLDialogElement>(null)
  const drawerId = useId()

  const rail = !desktop || folded
  // The class below now says what the attribute said before the first paint (app/layout.tsx).
  useLayoutEffect(() => document.documentElement.removeAttribute('data-rail'), [])
  const drawerOpen = !desktop && drawerPath === pathname

  useLayoutEffect(() => {
    const dialog = drawerRef.current
    if (!dialog) return
    if (drawerOpen && !dialog.open) dialog.showModal()
    if (!drawerOpen && dialog.open) dialog.close()
  }, [drawerOpen])

  const closeDrawer = useCallback(() => {
    setDrawerPath(null)
  }, [])

  const toggleSidebar = useCallback(() => {
    if (!desktop) {
      setDrawerPath((prev) => (prev === pathname ? null : pathname))
      return
    }
    setRailPreference(!folded)
  }, [desktop, folded, pathname])

  const dockItems = [
    ...navigation.groups.flat(),
    navigation.personal,
    ...navigation.shortcuts,
  ].filter((item) => item.dock)

  const hasDock = dockItems.length > 0

  return (
    <div
      className={`ws-app${rail ? ' ws-app--rail' : ''}${hasDock ? ' ws-app--has-dock' : ''}`}
    >
      <aside className="ws-sidebar" aria-label="Primary sidebar">
        <SidebarContent
          navigation={navigation}
          homeHref={homeHref}
          homeLabel={homeLabel}
          pathname={pathname}
          dark={dark}
          rail={rail}
          drawer={false}
          desktop={desktop}
          drawerId={drawerId}
          drawerOpen={drawerOpen}
          onToggle={toggleSidebar}
          onToggleTheme={toggleTheme}
        />
      </aside>

      <div className="ws-workspace">
        <header className="ws-topbar">
          <div className="ws-topbar-inner">
            <div className="ws-topbar-primary">
              <button
                type="button"
                className="ws-icon-btn ws-menu-trigger"
                aria-label="Open navigation"
                aria-controls={drawerId}
                aria-expanded={drawerOpen}
                onClick={toggleSidebar}
              >
                <Icon name="menu" size={20} />
              </button>

              <Link href={homeHref} className="ws-mobile-brand" aria-label={homeLabel}>
                <EarmarkedMark size={24} className="brand-mark" />
                <span>Earmarked</span>
              </Link>

              {actions && <div className="ws-topbar-actions">{actions}</div>}
            </div>

            {(breadcrumb.length > 0 || status) && (
              <div className="ws-topbar-context">
                {breadcrumb.length > 0 && (
                  <nav className="ws-breadcrumb" aria-label="Breadcrumb">
                    <ol>
                      {breadcrumb.map((crumb, index) => {
                        const isLast = index === breadcrumb.length - 1
                        return (
                          <li key={`${index}:${crumb.label}`}>
                            {index > 0 && (
                              <span className="ws-breadcrumb-sep" aria-hidden>
                                <Icon name="chevronRight" size={14} />
                              </span>
                            )}
                            {isLast || !crumb.href ? (
                              <span
                                className={isLast ? 'ws-breadcrumb-current' : 'ws-breadcrumb-label'}
                                aria-current={isLast ? 'page' : undefined}
                              >
                                {crumb.label}
                              </span>
                            ) : (
                              <Link href={crumb.href} className="ws-breadcrumb-link">
                                {crumb.label}
                              </Link>
                            )}
                          </li>
                        )
                      })}
                    </ol>
                  </nav>
                )}

                {status && <div className="ws-topbar-status">{status}</div>}
              </div>
            )}
          </div>
        </header>

        <main id="main" tabIndex={-1} className="ws-main">
          {children}
        </main>

        {hasDock && (
          <nav
            className="ws-dock"
            aria-label="Quick navigation"
            style={{
              gridTemplateColumns: `repeat(${dockItems.length}, minmax(0, 1fr))`,
            }}
          >
            {dockItems.map((item) => (
              <NavLink key={item.href} item={item} current={isItemCurrent(item, pathname)} dock />
            ))}
          </nav>
        )}
      </div>

      <dialog
        id={drawerId}
        ref={drawerRef}
        className="ws-drawer"
        aria-label="Workspace navigation"
        onCancel={(event) => {
          event.preventDefault()
          closeDrawer()
        }}
        onClick={(event) => {
          if (event.target === drawerRef.current) closeDrawer()
        }}
      >
        {drawerOpen && (
          <DrawerCloseContext.Provider value={closeDrawer}>
            <SidebarContent
              navigation={navigation}
              homeHref={homeHref}
              homeLabel={homeLabel}
              pathname={pathname}
              dark={dark}
              rail={false}
              drawer
              desktop={desktop}
              onToggle={closeDrawer}
              onNavigate={closeDrawer}
              onToggleTheme={toggleTheme}
            />
          </DrawerCloseContext.Provider>
        )}
      </dialog>
    </div>
  )
}
