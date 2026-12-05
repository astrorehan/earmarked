'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSyncExternalStore } from 'react'
import { shortenAddress } from '@/lib/budget'
import { EarmarkedMark } from './brand-mark'
import { usePillFx } from './pill-fx'
import { Icon, Status } from './ui'

const themeEvent = 'earmarked-theme-changed'
const darkQuery = '(prefers-color-scheme: dark)'

function subscribeTheme(callback: () => void) {
  const media = window.matchMedia(darkQuery)
  media.addEventListener('change', callback)
  window.addEventListener(themeEvent, callback)
  return () => {
    media.removeEventListener('change', callback)
    window.removeEventListener(themeEvent, callback)
  }
}

function isDark() {
  const theme = document.documentElement.dataset.theme
  return theme ? theme === 'dark' : window.matchMedia(darkQuery).matches
}

function toggleTheme() {
  const theme = isDark() ? 'light' : 'dark'
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem('earmarked-theme', theme)
  } catch {
    /* The page can still change theme. */
  }
  window.dispatchEvent(new Event(themeEvent))
}

export function Header({
  product = false,
  simulation = false,
  address,
  onWallet,
}: {
  product?: boolean
  simulation?: boolean
  address?: string
  onWallet?: () => void
}) {
  const dark = useSyncExternalStore(subscribeTheme, isDark, () => false)
  const pathname = usePathname()
  usePillFx()

  return (
    <header className={product ? 'workspace-header' : 'site-header'}>
      <nav className={product ? 'workspace-nav wrap' : 'nav-pill'} aria-label="Main navigation">
        <Link className="brand" href="/" aria-label="Earmarked home">
          <EarmarkedMark className="brand-mark" size={29} />
          <span>Earmarked</span>
        </Link>
        {product ? (
          <div className="workspace-navigation">
            <a className="nav-link" href="#main" aria-current="page">
              Overview
            </a>
            <a className="nav-link" href="#activity">
              Activity
            </a>
          </div>
        ) : (
          <>
            <Link className="nav-link nav-optional" href="/#how">
              How it works
            </Link>
            <Link className="nav-link nav-optional" href="/check" aria-current={pathname === '/check' ? 'page' : undefined}>
              Spending check
            </Link>
            <Link className="nav-link nav-optional" href="/docs" aria-current={pathname === '/docs' ? 'page' : undefined}>
              Docs
            </Link>
            <Link className="nav-link nav-optional nav-wide-only" href="/#guarantees">
              Guarantees
            </Link>
            <Link className="nav-link nav-optional nav-wide-only" href="/#faq">
              FAQ
            </Link>
          </>
        )}
        <div className="nav-tools">
          {product && (
            <span className="workspace-network">
              <Status tone={simulation ? 'violet' : 'green'}>{simulation ? 'Local sandbox' : 'Onyx testnet'}</Status>
            </span>
          )}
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
          {product ? !simulation && (
            <button className="nav-wallet" onClick={onWallet} type="button" aria-haspopup="dialog">
              <Icon name="wallet" size={16} />
              <span className={address ? 'mono' : undefined}>
                {address ? shortenAddress(address) : 'Connect'}
              </span>
            </button>
          ) : (
            <Link className="button button-small button-pill fx-shine nav-open" href="/treasury">
              Open app
            </Link>
          )}
        </div>
      </nav>
    </header>
  )
}
