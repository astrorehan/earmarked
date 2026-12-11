'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { EarmarkedMark } from './brand-mark'
import { usePillFx } from './pill-fx'
import { toggleTheme, useDarkTheme } from './theme'
import { Icon } from './ui'

/** Uses a plain <a> whenever a link crosses subdomains so Next.js never prefetches across a 308 redirect. */
function NavLink({
  site,
  path,
  className,
  children,
  'aria-label': ariaLabel,
  'aria-current': ariaCurrent,
}: {
  site: string
  path: string
  className?: string
  children: ReactNode
  'aria-label'?: string
  'aria-current'?: 'page'
}) {
  if (site) {
    return (
      <a className={className} href={`${site}${path}`} aria-label={ariaLabel} aria-current={ariaCurrent}>
        {children}
      </a>
    )
  }
  return (
    <Link className={className} href={path} aria-label={ariaLabel} aria-current={ariaCurrent}>
      {children}
    </Link>
  )
}

export function Header({
  site = '',
}: {
  /** The main site's origin when this page is served from the docs host, so home links leave the docs. */
  site?: string
}) {
  const dark = useDarkTheme()
  const pathname = usePathname()
  usePillFx()

  return (
    <header className="site-header">
      <nav className="nav-pill" aria-label="Main navigation">
        <NavLink site={site} path="/" className="brand" aria-label="Earmarked home">
          <EarmarkedMark className="brand-mark" size={29} />
          <span>Earmarked</span>
        </NavLink>
        <NavLink site={site} path="/#how" className="nav-link nav-optional">
          How it works
        </NavLink>
        <NavLink
          site={site}
          path="/check"
          className="nav-link nav-optional"
          aria-current={!site && pathname.startsWith('/check') ? 'page' : undefined}
        >
          Spending check
        </NavLink>
        {site ? (
          <Link className="nav-link nav-optional" href="/" aria-current="page">
            Docs
          </Link>
        ) : (
          <a className="nav-link nav-optional" href="/docs" aria-current={pathname === '/docs' ? 'page' : undefined}>
            Docs
          </a>
        )}
        <NavLink site={site} path="/#guarantees" className="nav-link nav-optional nav-wide-only">
          Guarantees
        </NavLink>
        <NavLink site={site} path="/#faq" className="nav-link nav-optional nav-wide-only">
          FAQ
        </NavLink>
        <div className="nav-tools">
          <span className="nav-divider" aria-hidden />
          <button
            className="theme-toggle"
            onClick={toggleTheme}
            type="button"
            aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            <Icon name="sun" className="theme-sun" size={17} />
            <Icon name="moon" className="theme-moon" size={17} />
          </button>
          <NavLink site={site} path="/treasury" className="button button-small button-pill fx-shine nav-open">
            Open app
          </NavLink>
        </div>
      </nav>
    </header>
  )
}
