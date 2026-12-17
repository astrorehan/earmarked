import Link from 'next/link'
import { Footer } from '@/components/footer'
import { Icon } from '@/components/ui'
import { Blueprint } from './blueprint'
import { DocsHeader } from './header'
import { LedgerAnatomy } from './ledger-anatomy'
import { Reader } from './reader'
import { RequestExplorer } from './request-explorer'
import { Contents, StoryLine, TryIt } from './sections'

/** The docs. `site` is the main site's origin when the page is served from the docs host, where its links leave the docs. */
export function DocsPage({ site = '' }: { site?: string }) {
  return (
    <>
      <DocsHeader site={site} />
      <main id="main" className="docs-page">
        <div className="docs wrap">
          <div className="docs-top">
            <div className="docs-hero-glow" aria-hidden />
            <header className="docs-hero" aria-labelledby="docs-title">
              <p className="docs-kicker">/ Earmarked · the docs</p>
              <h1 className="docs-display" id="docs-title">One fund. Every spend earmarked.</h1>
              <div className="docs-hero-bar">
                <p className="docs-lead">
                  A sponsor funds one treasury on Gno.land. Up to eight lanes reserve from it, each with its own approvers
                  and caps, while the treasury keeps the ledger and guards the reserve floor. Choose an example below and switch
                  outcomes to see how the rules change where the money goes.
                </p>
                {site ? (
                  <a className="docs-quicklink" href={`${site}/check`}>
                    New here? Run the spending check <Icon name="arrow" size={16} />
                  </a>
                ) : (
                  <Link className="docs-quicklink" href="/check">
                    New here? Run the spending check <Icon name="arrow" size={16} />
                  </Link>
                )}
              </div>
            </header>
            <RequestExplorer site={site} />
          </div>
          <StoryLine />
          <Contents />
          <LedgerAnatomy />
          <Blueprint />
          <Reader site={site} />
          <TryIt site={site} />
        </div>
      </main>
      <Footer scene site={site} />
    </>
  )
}
