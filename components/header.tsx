'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { EarmarkedMark } from './brand-mark'
import { usePillFx } from './pill-fx'
import { toggleTheme, useDarkTheme } from './theme'
import { Icon } from './ui'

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
        <Link className="brand" href={`${site}/`} aria-label="Earmarked home">
          <EarmarkedMark className="brand-mark" size={29} />
          <span>Earmarked</span>
        </Link>
        <Link className="nav-link nav-optional" href={`${site}/#how`}>
          How it works
        </Link>
        <Link className="nav-link nav-optional" href={`${site}/check`} aria-current={pathname === '/check' ? 'page' : undefined}>
          Spending check
        </Link>
        <Link className="nav-link nav-optional" href={site ? '/' : '/docs'} aria-current={site || pathname === '/docs' ? 'page' : undefined}>
          Docs
        </Link>
        <Link className="nav-link nav-optional nav-wide-only" href={`${site}/#guarantees`}>
          Guarantees
        </Link>
        <Link className="nav-link nav-optional nav-wide-only" href={`${site}/#faq`}>
          FAQ
        </Link>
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
          <Link className="button button-small button-pill fx-shine nav-open" href="/treasury">
            Open app
          </Link>
        </div>
      </nav>
    </header>
  )
}
