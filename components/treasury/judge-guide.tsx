'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Icon } from '@/components/ui'
import { DEMO, formatGnot, programURL, spendingCheckURL, V3_DEMO, type Release } from '@/lib/budget'
import { ProofLink } from './proof-drawer'

const dismissalKey = 'earmarked-onyx-tour-dismissed'
// Dismissals saved before the rename to Earmarked.
const legacyDismissalKey = 'shared-budget-onyx-tour-dismissed'

const settledSteps = [
  {
    title: 'One fund, two committees',
    body: 'Available funds can be reserved. Reserved funds are held for a decision. Claimable funds can be withdrawn. Paid funds have left the treasury.',
    links: [['See the balance', '#balance-title']],
    proofs: [[DEMO.fundingTx, 'Inspect the funding receipt']],
  },
  {
    title: 'Reservations protect the shared balance',
    body: 'Both lanes held 900,000 of 1,000,000 ugnot. A further 200,000 ugnot expense fit its policy caps, but the Onyx simulation hit the shared balance limit.',
    links: [['Try the recorded spending check', spendingCheckURL('200000')]],
    proofs: [[DEMO.maintenanceHoldTx, 'Inspect the milestone hold'], [DEMO.reserveTx, 'Inspect the expense hold']],
  },
  {
    title: 'Each policy has its own approval rule',
    body: 'Maintenance needed two of three eligible reviewers. Reimbursements needed the finance officer, who cannot receive an expense.',
    links: [['See the spending policies', '#policies-title']],
    proofs: [[DEMO.firstVoteTx, 'Inspect the first vote'], [DEMO.quorumTx, 'Inspect the quorum vote'], [DEMO.expenseDecisionTx, 'Inspect the finance decision']],
  },
  {
    title: 'Every ugnot is accounted for',
    body: 'The recipients withdrew 600,000 and 300,000 ugnot. The sponsor withdrew the 100,000 ugnot refund. Funded equals available plus reserved, claimable, and paid.',
    links: [['See the program activity', '#activity']],
    proofs: [[DEMO.payoutTx, 'Inspect the milestone payout'], [DEMO.expensePayoutTx, 'Inspect the expense payout'], [DEMO.refundTx, 'Inspect the sponsor refund']],
  },
] as const

const liveSteps = [
  {
    title: 'One fund with a protected reserve floor',
    body: `${V3_DEMO.title} was funded with 1.00 GNOT. The ${formatGnot(V3_DEMO.reserveFloor)} reserve floor protects Dana Darurat for the Emergency lane.`,
    links: [['See the protected reserve', '#balance-title']],
    proofs: [[V3_DEMO.openTx, 'Inspect the funding receipt']],
  },
  {
    title: 'Competing lanes in real time',
    body: 'Maintenance is holding 500,000 ugnot while it awaits a second reviewer vote. Reimbursements approved and paid a 300,000 ugnot expense from the same fund.',
    links: [['See the reservations', '#activity']],
    proofs: [[V3_DEMO.milestoneHoldTx, 'Inspect the milestone hold'], [V3_DEMO.firstVoteTx, 'Inspect the first vote']],
  },
  {
    title: 'Test on-chain CheckSpend',
    body: 'Enter 150,000 ugnot in the spending check. The reserve floor blocks Reimbursements at that amount. Switch to Emergency to see an allowed result.',
    links: [['Try the live spending check', '#live-spending-check']],
    proofs: [],
  },
  {
    title: 'Full lifecycle proof and storage refund',
    body: 'Verify the 300,000 ugnot payout, then open Program #2 to trace a reviewer deadlock, a guardian veto, settlement, and the storage refund after pruning.',
    links: [['Open v3 Program #2', programURL(V3_DEMO.release, V3_DEMO.program2)], ['Try the lifecycle in Sandbox', '/treasury?mode=sandbox']],
    proofs: [[V3_DEMO.expensePayoutTx, 'Inspect the expense payout'], [V3_DEMO.pruneTx, 'Inspect pruning and the storage refund']],
  },
] as const

export function JudgeGuide({ release, onInspect }: { release: Release; onInspect: (hash: string) => void }) {
  const live = release === '3'
  const key = live ? `${dismissalKey}-v3` : dismissalKey
  const legacyKey = live ? `${legacyDismissalKey}-v3` : legacyDismissalKey
  const steps = live ? liveSteps : settledSteps
  const [visible, setVisible] = useState(false)
  const [step, setStep] = useState(0)

  useEffect(() => {
    try {
      setVisible((localStorage.getItem(key) ?? localStorage.getItem(legacyKey)) !== 'true')
    } catch {
      setVisible(true)
    }
  }, [key, legacyKey])

  function dismiss() {
    setVisible(false)
    try {
      localStorage.setItem(key, 'true')
    } catch {
      // The tour stays dismissed in this tab when storage is unavailable.
    }
  }

  if (!visible) return null
  const current = steps[step]
  return (
    <section className="judge-guide dashboard-panel" aria-label="Wallet-free guided tour">
      <div className="judge-guide-top">
        <div>
          <span className="candy-tile candy-green"><Icon name="layers" size={17} /></span>
          <span className="label-mono">{live ? 'Live v3 showcase' : 'Settled showcase'} · step {step + 1} of {steps.length}</span>
        </div>
        <button className="quiet-link" type="button" onClick={dismiss}>
          Skip tour <Icon name="close" size={15} />
        </button>
      </div>
      <div className="judge-guide-content" aria-live="polite">
        <h2>{current.title}</h2>
        <p>{current.body}</p>
      </div>
      <div className="judge-guide-footer">
        <div className="judge-guide-links">
          {current.links.map(([label, href]) => (
            <Link className="quiet-link" key={href} href={href}>{label} <Icon name="arrow" size={15} /></Link>
          ))}
          {current.proofs.map(([hash, label]) => (
            <ProofLink className="quiet-link" key={hash} hash={hash} onInspect={onInspect}>
              <Icon name="receipt" size={16} /> {label}
            </ProofLink>
          ))}
        </div>
        <div className="judge-guide-controls">
          {step > 0 && <button type="button" className="quiet-link" onClick={() => setStep(step - 1)}>Back</button>}
          <button className="button button-small" type="button" onClick={step === steps.length - 1 ? dismiss : () => setStep(step + 1)}>
            {step === steps.length - 1 ? 'Finish tour' : 'Next step'}
            <Icon name={step === steps.length - 1 ? 'check' : 'arrow'} size={16} />
          </button>
        </div>
      </div>
    </section>
  )
}
