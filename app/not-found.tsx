import type { Metadata } from 'next'
import Link from 'next/link'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { RouteState } from '@/components/route-state'
import { Icon } from '@/components/ui'

export const metadata: Metadata = {
  title: 'Page not found',
}

export default function NotFound() {
  return (
    <>
      <Header />
      <RouteState
        code="404 · Not on this ledger"
        title="Nothing is earmarked here."
        actions={
          <>
            <Link href="/treasury" className="button button-large button-pill fx-shine fx-arrow">
              Open the treasury <Icon name="arrow" />
            </Link>
            <Link href="/" className="button button-large button-pill button-outline pill-fx">
              Back to home
            </Link>
          </>
        }
      >
        This page does not exist. The link may be old or mistyped; every program is still on Onyx.
      </RouteState>
      <Footer scene />
    </>
  )
}
