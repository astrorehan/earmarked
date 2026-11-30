'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Icon } from '@/components/ui'
import { DEMO, formatAmount, programURL, spendingCheckURL, transactionLink, type DemoExpense } from '@/lib/budget'

const amounts = ['200000', '100000'] as const
const periodRoom = BigInt(DEMO.reimbursementPeriodCap) - BigInt(DEMO.reimbursements)
const limits = [
  { label: 'Per expense', available: BigInt(DEMO.reimbursementItemCap) },
  { label: 'Period budget left', available: periodRoom },
  { label: 'Shared funds left', available: BigInt(DEMO.balance.available) },
]

function CopyCheck({ amount }: { amount: DemoExpense }) {
  const [copyState, setCopyState] = useState<'ready' | 'copied' | 'manual'>('ready')
  const sharePath = spendingCheckURL(amount)

  async function copyCheck() {
    try {
      await navigator.clipboard.writeText(new URL(sharePath, window.location.href).href)
      setCopyState('copied')
    } catch {
      setCopyState('manual')
    }
  }

  return (
    <>
      <button type="button" className="quiet-link" onClick={copyCheck}>
        <Icon name="copy" size={15} /> Copy this check
      </button>
      <span role="status">
        {copyState === 'copied' && 'Link copied.'}
        {copyState === 'manual' && <a href={sharePath}>Copy this link manually</a>}
      </span>
    </>
  )
}

export function SpendingCheck({ amount }: { amount: DemoExpense | null }) {
  if (amount === null) {
    return (
      <p className="spend-context">
        This example covers v2 Program 1 at block 1,468,630.{' '}
        <Link href={spendingCheckURL('200000')}>Open the recorded spending check</Link>.
      </p>
    )
  }
  const limiting = limits.reduce((lowest, limit) => limit.available < lowest.available ? limit : lowest)
  const shortfall = BigInt(amount) - limiting.available
  return (
    <div className="spend-check">
      <p className="spend-context">
        At block <strong>{formatAmount(DEMO.block)}</strong>, the sponsor had funded{' '}
        <a href={transactionLink(DEMO.fundingTx)}>1,000,000 ugnot</a>. Maintenance had reserved{' '}
        <a href={transactionLink(DEMO.maintenanceHoldTx)}>600,000</a> and expenses had reserved{' '}
        <a href={transactionLink(DEMO.reserveTx)}>300,000</a>.
      </p>
      <div className="spend-columns">
        <div>
          <h3>How much can the clerk reserve?</h3>
          <nav aria-label="Proposed reimbursement" className="stage-toggle">
            {amounts.map((choice) => (
              <Link
                key={choice}
                href={spendingCheckURL(choice)}
                scroll={false}
                className="stage-tab"
                aria-current={choice === amount ? 'true' : undefined}
              >
                {formatAmount(choice)} ugnot
              </Link>
            ))}
          </nav>
          <div className="spend-result" role="status">
            <strong>{shortfall > 0n
              ? `Short by ${formatAmount(shortfall.toString())} ugnot`
              : 'Fits all three limits'}</strong>
            <p>{amount === '200000'
              ? 'Onyx simulation · shared balance exceeded. The expense fits both policy limits, but only 100,000 ugnot remained in the fund.'
              : 'What if · At this block the clerk could have reserved 100,000 ugnot, using the last of the available balance.'}</p>
          </div>
        </div>
        <div>
          <dl className="spend-limits">
            {limits.map(({ label, available }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{formatAmount(available.toString())} ugnot</dd>
              </div>
            ))}
          </dl>
          <p className="spend-note">Period limit {formatAmount(DEMO.reimbursementPeriodCap)} − {formatAmount(DEMO.reimbursements)} already reserved.</p>
        </div>
      </div>
      <div className="section-actions">
        <a className="button button-pill" href={transactionLink(DEMO.payoutTx)}>
          Verify the 600,000 payout <Icon name="external" size={15} />
        </a>
        <Link className="quiet-link" href={programURL(DEMO.release, DEMO.program)}>Inspect the settled program</Link>
        <CopyCheck key={amount} amount={amount} />
      </div>
      <p className="spend-note">
        The <a href={transactionLink('348a5253b169cdd4f85f72af53b61f806334485d22fa746d0091b61be18aabee')}>first vote</a> kept the milestone pending.
        The <a href={transactionLink('94cacd4b4ba151149f80d8e0e849c69324283e499b097b13e877104a5b8c394d')}>second vote</a> approved the claim.
        At block 1,468,696 the recipient withdrew the funds.
      </p>
    </div>
  )
}
