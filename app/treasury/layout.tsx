import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Skeleton } from '@/components/treasury/states'
import { TreasuryWorkspace } from '@/components/treasury/workspace'
import './treasury.css'
import './dashboard.css'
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
        <main id="main" className="workspace-fetch wrap">
          <Skeleton label="Loading treasury…" variant="ledger" />
        </main>
      }
    >
      <TreasuryWorkspace>{children}</TreasuryWorkspace>
    </Suspense>
  )
}
