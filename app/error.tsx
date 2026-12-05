'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { RouteState } from '@/components/route-state'
import { Icon } from '@/components/ui'

export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <>
      <Header />
      <RouteState
        code="Error · This page stopped"
        title="Something broke on our side."
        actions={
          <>
            <button type="button" className="button button-large button-pill fx-shine" onClick={() => retry()}>
              <Icon name="refresh" /> Try again
            </button>
            <Link href="/" className="button button-large button-pill button-outline pill-fx">
              Back to home
            </Link>
          </>
        }
      >
        The page failed while drawing. Nothing on chain changed; programs, reservations and payouts are exactly where
        they were.
      </RouteState>
      <Footer />
    </>
  )
}
