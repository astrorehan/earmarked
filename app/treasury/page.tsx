import type { Metadata } from 'next'
import { Suspense } from 'react'
import { TreasuryScreen } from '@/components/treasury/screen'
import './treasury.css'

export const metadata: Metadata = {
  title: 'Treasury',
  description: 'Explore Shared Budget programs, policy approvals, and payouts on Onyx testnet.',
}

export default function TreasuryPage() {
  return (
    <Suspense
      fallback={
        <main id="main" className="workspace-fetch" role="status">
          Loading treasury…
        </main>
      }
    >
      <TreasuryScreen />
    </Suspense>
  )
}
