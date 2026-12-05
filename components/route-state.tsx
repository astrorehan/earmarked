import Link from 'next/link'
import type { ReactNode } from 'react'

/** The body of a page that could not be shown: the 404 page and the error boundary. */
export function RouteState({ code, title, children, actions }: {
  code: string
  title: string
  children: ReactNode
  actions: ReactNode
}) {
  return (
    <main id="main" className="route-state">
      <div className="route-state-body wrap">
        <div className="route-state-glow" aria-hidden />
        <p className="route-state-chip label-mono">{code}</p>
        <h1 className="text-display route-state-title">{title}</h1>
        <p className="route-state-lede">{children}</p>
        <div className="route-state-actions">{actions}</div>
        <nav className="route-state-links" aria-label="Elsewhere on Earmarked">
          <Link className="quiet-link" href="/check">Spending check</Link>
          <Link className="quiet-link" href="/treasury?mode=sandbox">Sandbox</Link>
          <Link className="quiet-link" href="/docs">Docs</Link>
        </nav>
      </div>
    </main>
  )
}
