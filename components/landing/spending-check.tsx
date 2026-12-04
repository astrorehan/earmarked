'use client'

import Link from 'next/link'
import { useState } from 'react'
import { CopyCheck, SpendAmountInput, SpendMeters, SpendResult } from '@/components/spending-check'
import { ProofLink } from '@/components/treasury/proof-drawer'
import { Icon } from '@/components/ui'
import { DEMO, formatAmount, isLane, isPositiveInt64, LANES, POLICIES, spendingCheckURL, type Lane } from '@/lib/budget'
import { EMERGENCY_RESERVE, evaluateSpend } from '@/lib/spending'
import { LIVE_PROGRAM, liveSpendingCheckURL } from './live-program'

export type RecordedCheck = { amount: string; lane: Lane; protect: boolean }

const presets = ['200000', '100000', '350000'] as const
const demoCaps = {
  maintenance: { item: DEMO.maintenanceItemCap, period: DEMO.maintenancePeriodCap },
  reimbursements: { item: DEMO.reimbursementItemCap, period: DEMO.reimbursementPeriodCap },
}
const expenseReceipts = [
  {
    hash: DEMO.reserveTx,
    label: 'Inspect the expense reservation',
    description: 'The expense clerk submitted the bill and reserved the funds.',
  },
  {
    hash: DEMO.expenseDecisionTx,
    label: 'Inspect the finance approval',
    description: 'The finance officer approved the expense, making the funds claimable.',
  },
  {
    hash: DEMO.expensePayoutTx,
    label: 'Inspect the expense payout',
    description: 'The recipient withdrew the funds by bank transfer and the expense was marked paid.',
  },
]

export function SpendingCheck({ initial, onInspect }: {
  initial: RecordedCheck | null
  onInspect: (hash: string) => void
}) {
  if (!initial) {
    return (
      <p className="spend-context">
        This link does not describe a valid spending check for v2 Program 1 at block 1,468,630.{' '}
        Enter a positive whole amount and choose Maintenance or Reimbursements.{' '}
        <Link href={spendingCheckURL('200000')}>Open the recorded spending check</Link>.
      </p>
    )
  }
  return <RecordedSpendingCheck initial={initial} onInspect={onInspect} />
}

function RecordedSpendingCheck({ initial, onInspect }: {
  initial: RecordedCheck
  onInspect: (hash: string) => void
}) {
  const route = `${initial.amount}:${initial.lane}:${initial.protect}`
  const [selection, setSelection] = useState({ ...initial, route })
  const { amount, lane, protect } = selection.route === route ? selection : initial
  if (selection.route !== route) setSelection({ ...initial, route })
  function update(patch: Partial<RecordedCheck>) {
    setSelection({ amount, lane, protect, ...patch, route })
  }

  const caps = demoCaps[lane]
  const valid = isPositiveInt64(amount)
  const check = evaluateSpend({
    amount: valid ? BigInt(amount) : 0n,
    itemCap: BigInt(caps.item),
    periodCap: BigInt(caps.period),
    used: BigInt(DEMO[lane]),
    available: BigInt(DEMO.balance.available),
    reserveFloor: protect ? EMERGENCY_RESERVE : 0n,
  })
  const description = lane === 'reimbursements' && !protect
    ? amount === '200000'
      ? 'Onyx simulation · shared balance exceeded. The proposed next bill fits both policy limits, but only 100,000 ugnot remained in the fund.'
      : amount === '100000'
        ? 'What if · At this block the clerk could have reserved 100,000 ugnot, using the last of the available balance.'
        : undefined
    : undefined
  const sharePath = spendingCheckURL(amount, lane, protect)
  const liveCheckPath = valid ? liveSpendingCheckURL(amount, lane) : undefined

  return (
    <div className="spend-check">
      <p className="spend-context">
        At block <strong>{formatAmount(DEMO.block)}</strong>, the sponsor had funded{' '}
        <ProofLink hash={DEMO.fundingTx} onInspect={onInspect}>1,000,000 ugnot</ProofLink>.
        Maintenance had reserved{' '}
        <ProofLink hash={DEMO.maintenanceHoldTx} onInspect={onInspect}>600,000</ProofLink> and expenses had reserved{' '}
        <ProofLink hash={DEMO.reserveTx} onInspect={onInspect}>300,000</ProofLink>.
      </p>
      <div className="spend-columns">
        <div className="spend-controls">
          <h3>How much can this policy reserve?</h3>
          <div className="spend-fields">
            <SpendAmountInput amount={amount} onChange={(next) => update({ amount: next })} />
            <label className="form-field">
              <span>Spending lane</span>
              <select value={lane} onChange={(event) => {
                if (isLane(event.target.value)) update({ lane: event.target.value })
              }}>
                {LANES.map((key) => <option key={key} value={key}>{POLICIES[key].title}</option>)}
              </select>
            </label>
          </div>
          <label className="spend-slider form-field">
            <span>Adjust amount (ugnot)</span>
            <input
              type="range"
              min="50000"
              max="600000"
              step="10000"
              value={valid ? Math.max(50_000, Math.min(600_000, Number(amount))) : 50_000}
              onChange={(event) => update({ amount: event.target.value })}
            />
          </label>
          <nav aria-label={lane === 'maintenance' ? 'Proposed milestone' : 'Proposed reimbursement'} className="stage-toggle">
            {presets.map((choice) => (
              <Link
                key={choice}
                href={spendingCheckURL(choice, lane, protect)}
                scroll={false}
                className="stage-tab"
                aria-current={choice === amount ? 'true' : undefined}
                onClick={(event) => {
                  if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
                    update({ amount: choice })
                  }
                }}
              >
                {formatAmount(choice)} ugnot
              </Link>
            ))}
          </nav>
          <label className="spend-reserve">
            <input type="checkbox" checked={protect} onChange={(event) => update({ protect: event.target.checked })} />
            <span>Include 100,000 ugnot emergency reserve floor</span>
          </label>
          {protect && (
            <p className="muted">
              This what-if applies the v3 floor to the recorded v2 balance. The{' '}
              <Link className="quiet-link" href="/treasury?mode=sandbox">Emergency lane in the sandbox</Link>{' '}
              can draw from the floor.
            </p>
          )}
        </div>
        <div className="spend-assessment">
          {valid ? (
            <>
              <SpendResult check={check} amount={amount} description={description} />
              <SpendMeters check={check} amount={amount} />
            </>
          ) : <p role="status" className="muted">Enter a positive whole amount in ugnot.</p>}
          <p className="spend-note">
            Period limit {formatAmount(caps.period)} − {formatAmount(DEMO[lane])} already reserved.
          </p>
        </div>
      </div>
      <div className="spend-assessment">
        {lane === 'reimbursements' && (
          <section className="spend-assessment" aria-labelledby="recorded-expense-title">
            <h3 id="recorded-expense-title">Reimbursements lane · Expense #1 · {formatAmount(DEMO.reimbursements)} ugnot</h3>
            <p className="spend-context">The original expense in v2 Program 1 was already reserved at the snapshot block.</p>
            <ol className="mini-timeline" role="list">
              {expenseReceipts.map(({ hash, label, description }, index) => (
                <li key={hash} className="mini-step">
                  {index < expenseReceipts.length - 1 && <span className="mini-step-line" aria-hidden />}
                  <span className="mini-step-dot candy-green" aria-hidden><Icon name="receipt" size={16} /></span>
                  <div className="mini-step-body spend-note">
                    <ProofLink hash={hash} onInspect={onInspect}>{label}</ProofLink>
                    <p>{description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}
        <div className="section-actions">
          <ProofLink className="quiet-link" hash={DEMO.payoutTx} onInspect={onInspect}>
            Inspect the 600,000 ugnot Maintenance payout <Icon name="receipt" size={16} />
          </ProofLink>
          {liveCheckPath ? (
            <Link className="quiet-link" href={liveCheckPath}>
              Compare v2 Program #{DEMO.program} with live v3 Program #{LIVE_PROGRAM.id} <Icon name="arrow" size={16} />
            </Link>
          ) : (
            <span className="spend-note">Enter a valid amount before comparing with live v3 Program #{LIVE_PROGRAM.id}.</span>
          )}
          <p className="spend-note">
            Recorded v2 Program #{DEMO.program} at block {formatAmount(DEMO.block)} → live v3 Program #{LIVE_PROGRAM.id} at the latest block. The live check applies its own reserve floor.
          </p>
          {valid && <CopyCheck key={sharePath} sharePath={sharePath} />}
        </div>
        {lane === 'maintenance' && (
          <p className="spend-note">
            The <ProofLink hash={DEMO.firstVoteTx} onInspect={onInspect}>first vote</ProofLink> kept the milestone pending.
            The <ProofLink hash={DEMO.quorumTx} onInspect={onInspect}>second vote</ProofLink> approved the claim.
            At block 1,468,696 the recipient withdrew the funds.
          </p>
        )}
      </div>
    </div>
  )
}
