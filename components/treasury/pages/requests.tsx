'use client'

import Link from 'next/link'
import { Icon } from '@/components/ui'
import { Activity } from '../activity'
import { useTreasury } from '../workspace'
import { NewRequestButton, ProgramMeta, ProgramPage, useNewRequest, useProgramEyebrow } from './common'

export function RequestsPage() {
  const { revision, address, roles, openItem, openRefund, openPolicy, href, program } = useTreasury()
  const eyebrow = useProgramEyebrow()
  const request = useNewRequest()
  return (
    <ProgramPage
      eyebrow={eyebrow}
      title="Requests"
      description="Every request for money, team by team. Open one to see who approved it, its receipt and whether it was paid."
      meta={<ProgramMeta />}
      actions={program?.status === 'active' ? (
        <>
          <Link href={href('/treasury/check')} className="button button-outline button-small">
            <Icon name="fileCheck" size={16} /> Check a spend
          </Link>
          {request && <NewRequestButton request={request} />}
        </>
      ) : undefined}
    >
      {(workspace) => (
        <section className="dashboard-panel activity-section" id="activity" aria-label="Requests by team">
          <Activity
            key={`${workspace.program.release}:${workspace.program.id}`}
            workspace={workspace}
            revision={revision}
            address={address}
            policy={roles}
            onItem={openItem}
            onRefund={openRefund}
            onPolicy={openPolicy}
          />
        </section>
      )}
    </ProgramPage>
  )
}
