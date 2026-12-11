'use client'

import Link from 'next/link'
import { LoadingScreen } from '@/components/loading-screen'
import { useHydrated, usePageQuery } from '@/components/page-query'
import { Icon } from '@/components/ui'
import { parseSignLink } from './helpers'
import { SignBatchWorkbench, SignWorkbench } from './sign-workbench'

/** The transaction named by the address bar. The page is stored without one, so the browser reads it. */
export function SignLink() {
  const query = usePageQuery()
  if (!useHydrated()) {
    return (
      <>
        <LoadingScreen label="Reading the transaction in this link…" />
        <noscript>
          <p className="sign-container">This page needs JavaScript to read the transaction in this link.</p>
        </noscript>
      </>
    )
  }
  const parsed = parseSignLink(query)
  // A new link starts over, so a receipt or an error never carries from one transaction to another.
  if (parsed.ok) {
    return parsed.kind === 'batch'
      ? <SignBatchWorkbench key={query.toString()} batch={parsed.batch} />
      : <SignWorkbench key={query.toString()} request={parsed.request} />
  }
  return (
    <div className="sign-container">
      <section className="sign-invalid" aria-labelledby="sign-invalid-title">
        <div className="sign-invalid-head">
          <span className="sign-invalid-icon" aria-hidden>
            <Icon name="alert" size={20} />
          </span>
          <div>
            <h1 id="sign-invalid-title">This link can&apos;t be signed</h1>
            <p className="sign-sub">
              The sign page only accepts valid release 5 and 6 Earmarked transaction links.
            </p>
          </div>
        </div>
        <p className="sign-invalid-message" role="alert">
          {parsed.error}
        </p>
        <div className="sign-invalid-links">
          <Link className="button" href="/treasury">
            Open treasury
            <Icon name="arrow" size={16} />
          </Link>
          <Link className="button button-outline" href="/ai">
            Connect your AI
          </Link>
        </div>
      </section>
    </div>
  )
}
