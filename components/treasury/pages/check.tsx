'use client'

import { usePageQuery } from '@/components/page-query'
import { LiveSpendingCheck } from '../spending-check'
import { useTreasury } from '../workspace'
import { ProgramMeta, ProgramPage, useProgramEyebrow } from './common'

export function CheckPage() {
  const { revision } = useTreasury()
  const params = usePageQuery()
  const field = (key: string) => {
    const values = params.getAll(key)
    return values.length > 1 ? '' : values[0] ?? null
  }
  const amount = field('amount')
  const lane = field('checkLane')
  const eyebrow = useProgramEyebrow()
  return (
    <ProgramPage
      eyebrow={<>Spending check · {eyebrow}</>}
      title="Will it fit?"
      description="Try an amount before anyone asks for it. Onyx checks it against the team's limit per request, its budget for this period, what the shared fund has left and the emergency reserve, without signing anything."
      meta={<ProgramMeta />}
    >
      {(workspace) => (
        <LiveSpendingCheck
          key={JSON.stringify([workspace.program.release, workspace.program.id, amount, lane])}
          program={workspace.program}
          height={workspace.height}
          revision={revision}
          initialAmount={amount}
          initialLane={lane}
        />
      )}
    </ProgramPage>
  )
}
