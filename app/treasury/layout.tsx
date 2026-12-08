import type { Metadata } from 'next'
import { Suspense } from 'react'
import { LoadingScreen } from '@/components/loading-screen'
import { TreasuryWorkspace } from '@/components/treasury/workspace'
import './treasury.css'
import './dashboard.css'
import '@/components/treasury/lobby.css'
import '@/components/treasury/follow-dialog.css'
import '@/components/treasury/setup-wizard.css'

export const metadata: Metadata = {
  title: 'Treasury',
  description: 'Run Earmarked programs on Onyx testnet: team budgets, approvals, requests and payouts from one shared fund.',
}

export default function TreasuryLayout({ children }: LayoutProps<'/treasury'>) {
  return (
    <Suspense
      fallback={
        <main id="main">
          <LoadingScreen label="Loading treasury…" />
        </main>
      }
    >
      <TreasuryWorkspace>{children}</TreasuryWorkspace>
    </Suspense>
  )
}
