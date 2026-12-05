import type { Metadata } from 'next'
import Link from 'next/link'
import { Blueprint } from '@/components/docs/blueprint'
import { LedgerAnatomy } from '@/components/docs/ledger-anatomy'
import { Reader } from '@/components/docs/reader'
import { RequestExplorer } from '@/components/docs/request-explorer'
import { Contents, StoryLine, TryIt } from '@/components/docs/sections'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { Icon } from '@/components/ui'
import './docs.css'

export const metadata: Metadata = {
  title: 'Docs',
  description:
    'How Earmarked works on Gno.land: follow a request through each policy realm, read the guide, the contract reference, the safety rules and the Onyx evidence, all on one page.',
}

export default function DocsPage() {
  return (
    <>
      <Header />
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
                  and caps, while the treasury keeps the ledger and guards the reserve floor. Pick a lane below to follow
                  one request from submission to payout, call by call.
                </p>
                <Link className="docs-quicklink" href="/check">
                  New here? Run the spending check <Icon name="arrow" size={16} />
                </Link>
              </div>
            </header>
            <RequestExplorer />
          </div>
          <StoryLine />
          <Contents />
          <LedgerAnatomy />
          <Blueprint />
          <Reader />
          <TryIt />
        </div>
      </main>
      <Footer scene />
    </>
  )
}
