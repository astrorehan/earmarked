'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  createContext,
  Fragment,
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
}

export type WorkspaceNavSection = {
  id: string
  label?: string
  items: WorkspaceNavItem[]
  empty?: ReactNode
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
  const hasBadge = item.badge !== undefined && item.badge !== '' && item.badge !== 0
  const content = dock ? (
    <>
      <span className="ws-dock-icon">
        {item.icon}
        {hasBadge && <span className="ws-dock-badge">{item.badge}</span>}
      </span>
      <span className="ws-dock-label">{item.short ?? item.label}</span>
    </>
  ) : (
    <>
      <span className="ws-nav-icon">{item.icon}</span>
      <span className="ws-nav-label">{item.label}</span>
      {hasBadge && <span className="ws-nav-badge">{item.badge}</span>}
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
      aria-current={current ? 'page' : undefined}
      title={item.label}
      onClick={onNavigate}
    >
      {content}
    </Link>
  )
}

function SidebarContent({
  sections,
  resources,
  identity,
  switcher,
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
  sections: WorkspaceNavSection[]
  resources: WorkspaceNavItem[]
  identity: ReactNode
  switcher?: ReactNode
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
  const headingPrefix = useId()
  const scrollRef = useRef<HTMLDivElement>(null)
  const [canScrollDown, setCanScrollDown] = useState(false)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const update = () => {
      setCanScrollDown(el.scrollHeight - el.clientHeight - el.scrollTop > 4)
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    for (const child of el.children) ro.observe(child)
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
    }
  }, [sections, resources, rail])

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

      <div className="ws-sidebar-cards">
        {identity}
        {switcher}
      </div>

      <div className="ws-sidebar-scroll-wrap" data-overflow-bottom={canScrollDown ? 'true' : undefined}>
        <div ref={scrollRef} className="ws-sidebar-scroll">
          <nav className="ws-nav" aria-label="Workspace">
            {sections.map((section) => {
              const labelId = section.label ? `${headingPrefix}-${section.id}` : undefined
              return (
                <div
                  key={section.id}
                  className="ws-nav-group"
                  role="group"
                  aria-labelledby={labelId}
                >
                  {section.label && (
                    <div id={labelId} className="ws-section-label label-mono">
                      {section.label}
                    </div>
                  )}
                  {section.items.length > 0 ? (
                    <ul className="ws-nav-list">
                      {section.items.map((item) => (
                        <li key={`${section.id}:${item.href}:${item.label}`}>
                          <NavLink
                            item={item}
                            current={isItemCurrent(item, pathname)}
                            onNavigate={onNavigate}
                          />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    section.empty && <div className="ws-section-empty">{section.empty}</div>
                  )}
                </div>
              )
            })}
          </nav>

          {resources.length > 0 && (
            <nav className="ws-nav ws-resources" aria-label="Resources">
              <div className="ws-section-label label-mono">Resources</div>
              <ul className="ws-nav-list">
                {resources.map((item) => (
                  <li key={`resource:${item.href}:${item.label}`}>
                    <NavLink
                      item={item}
                      current={isItemCurrent(item, pathname)}
                      onNavigate={onNavigate}
                    />
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
      </div>

      <div className="ws-sidebar-foot">
        <button
          type="button"
          className="ws-nav-link"
          aria-label={themeLabel}
          title={themeLabel}
          onClick={onToggleTheme}
        >
          <span className="ws-nav-icon">
            <Icon name={dark ? 'sun' : 'moon'} size={18} />
          </span>
          <span className="ws-nav-label">{dark ? 'Light theme' : 'Dark theme'}</span>
        </button>
      </div>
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
  sections,
  resources,
  identity,
  switcher,
  breadcrumb,
  status,
  actions,
  homeHref = '/',
  homeLabel = 'Earmarked home',
  children,
}: {
  sections: WorkspaceNavSection[]
  resources: WorkspaceNavItem[]
  identity: ReactNode
  switcher?: ReactNode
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
    ...sections.flatMap((section) => section.items),
    ...resources,
  ].filter((item) => item.dock)

  const hasDock = dockItems.length > 0

  return (
    <div
      className={`ws-app${rail ? ' ws-app--rail' : ''}${hasDock ? ' ws-app--has-dock' : ''}`}
    >
      <aside className="ws-sidebar" aria-label="Primary sidebar">
        <SidebarContent
          sections={sections}
          resources={resources}
          identity={identity}
          switcher={switcher}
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
              <Fragment key={`dock:${item.href}:${item.label}`}>
                <NavLink
                  item={item}
                  current={isItemCurrent(item, pathname)}
                  dock
                />
              </Fragment>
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
              sections={sections}
              resources={resources}
              identity={identity}
              switcher={switcher}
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
