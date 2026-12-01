'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Icon } from '@/components/ui'
import { DEMO, spendingCheckURL } from '@/lib/budget'
import { ProofLink } from './proof-drawer'

const dismissalKey = 'shared-budget-onyx-tour-dismissed'

const steps = [
  {
    title: 'One fund, two committees',
    body: 'Available funds can be reserved. Reserved funds are held for a decision. Claimable funds can be withdrawn. Paid funds have left the treasury.',
    section: ['See the balance', '#balance-title'],
    proofs: [[DEMO.fundingTx, 'Inspect the funding receipt']],
  },
  {
    title: 'Reservations protect the shared balance',
    body: 'Both lanes held 900,000 of 1,000,000 ugnot. A further 200,000 ugnot expense fit its policy caps, but the Onyx simulation hit the shared balance limit.',
    section: ['Try the recorded spending check', spendingCheckURL('200000')],
    proofs: [[DEMO.maintenanceHoldTx, 'Inspect the milestone hold'], [DEMO.reserveTx, 'Inspect the expense hold']],
  },
  {
    title: 'Each policy has its own approval rule',
    body: 'Maintenance needed two of three eligible reviewers. Reimbursements needed the finance officer, who cannot receive an expense.',
    section: ['See the spending policies', '#policies-title'],
    proofs: [[DEMO.firstVoteTx, 'Inspect the first vote'], [DEMO.quorumTx, 'Inspect the quorum vote'], [DEMO.expenseDecisionTx, 'Inspect the finance decision']],
  },
  {
    title: 'Every ugnot is accounted for',
    body: 'The recipients withdrew 600,000 and 300,000 ugnot. The sponsor withdrew the 100,000 ugnot refund. Funded equals available plus reserved, claimable, and paid.',
    section: ['See the program activity', '#activity'],
    proofs: [[DEMO.payoutTx, 'Inspect the milestone payout'], [DEMO.expensePayoutTx, 'Inspect the expense payout'], [DEMO.refundTx, 'Inspect the sponsor refund']],
  },
] as const

export function JudgeGuide({ onInspect }: { onInspect: (hash: string) => void }) {
  const [visible, setVisible] = useState(false)
  const [step, setStep] = useState(0)

  useEffect(() => {
    try {
      setVisible(localStorage.getItem(dismissalKey) !== 'true')
    } catch {
      setVisible(true)
    }
  }, [])

  function dismiss() {
    setVisible(false)
    try {
      localStorage.setItem(dismissalKey, 'true')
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
          <span className="label-mono">Settled showcase · step {step + 1} of {steps.length}</span>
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
          <Link className="quiet-link" href={current.section[1]}>{current.section[0]} <Icon name="arrow" size={15} /></Link>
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
