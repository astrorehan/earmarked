'use client'

import type { HistoryPage } from '@/lib/budget'
import { HistoryPanel } from '../history'
import { useTreasury } from '../workspace'
import { ProgramMeta, ProgramPage, useProgramEyebrow } from './common'

/** `newest` is the first page of transactions as it came with the page. */
export function TransactionsPage({ newest }: { newest?: HistoryPage }) {
  const { revision, roles, inspect, href } = useTreasury()
  const eyebrow = useProgramEyebrow()
  return (
    <ProgramPage
      eyebrow={eyebrow}
      title="Transactions"
      description="Everything anyone signed on this fund, newest first, read from Onyx. Open a receipt to see exactly what moved."
      meta={<ProgramMeta />}
      loading="Reading transactions…"
    >
      {(workspace) => (
        <section className="dashboard-panel" aria-label="Fund transactions">
          <HistoryPanel
            program={workspace.program}
            newest={newest}
            revision={revision}
            roles={roles}
            onInspect={inspect}
            itemHref={(item) => href('/treasury/transactions', { lane: item.lane, item: item.id })}
          />
        </section>
      )}
    </ProgramPage>
  )
}
