'use client'

import Link from 'next/link'
import { useState, type CSSProperties } from 'react'
import { LIVE_PROGRAM, liveSpendingCheckURL } from '@/components/landing/live-program'
import { CopyCheck, SpendAmountInput, SpendMeters, SpendResult } from '@/components/spending-check'
import { ProofDrawer, ProofLink } from '@/components/treasury/proof-drawer'
import { Icon, PolicyTile } from '@/components/ui'
import { DEMO, formatAmount, isPositiveInt64, LANES, POLICIES, spendingCheckURL, type Lane } from '@/lib/budget'
import { EMERGENCY_RESERVE, type SpendCheck } from '@/lib/spending'
import { evaluateRecorded, RECORDED_LANES, type RecordedCheck } from './recorded'

const presets = ['100000', '200000', '350000'] as const

type Receipt = { hash: string; label: string; description: string }

const TRAILS: Record<Lane, { title: string; intro: string; receipts: Receipt[] }> = {
  reimbursements: {
    title: `Reimbursements lane · Expense #1 · ${formatAmount(DEMO.reimbursements)} ugnot`,
    intro: 'The original expense in v2 Program 1 was already reserved at the snapshot block.',
    receipts: [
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
    ],
  },
  maintenance: {
    title: `Maintenance lane · Milestone #1 · ${formatAmount(DEMO.maintenance)} ugnot`,
    intro: 'The milestone was reserved before the snapshot block and paid once two of three reviewers approved it.',
    receipts: [
      {
        hash: DEMO.maintenanceHoldTx,
        label: 'Inspect the milestone reservation',
        description: 'The coordinator submitted the milestone and reserved 600,000 ugnot.',
      },
      {
        hash: DEMO.firstVoteTx,
        label: 'Inspect the first reviewer vote',
        description: 'The first approval kept the milestone pending, one vote short of quorum.',
      },
      {
        hash: DEMO.quorumTx,
        label: 'Inspect the quorum vote',
        description: 'The second approval reached the 2-of-3 quorum and made the funds claimable.',
      },
      {
        hash: DEMO.payoutTx,
        label: 'Inspect the 600,000 ugnot Maintenance payout',
        description: 'At block 1,468,696 the recipient withdrew the funds.',
      },
    ],
  },
}

export function CheckWorkbench({ initial }: { initial: RecordedCheck | null }) {
  const [proof, setProof] = useState<string>()
  return (
    <>
      {initial ? <RecordedWorkbench initial={initial} onInspect={setProof} /> : <InvalidLink />}
      {proof && <ProofDrawer hash={proof} onClose={() => setProof(undefined)} />}
    </>
  )
}

function InvalidLink() {
  return (
    <div className="check-body wrap">
      <div className="check-invalid">
        <span className="check-invalid-icon" aria-hidden><Icon name="alert" size={20} /></span>
        <p>
          This link does not describe a valid spending check for v2 Program 1 at block 1,468,630.{' '}
          Enter a positive whole amount and choose Maintenance or Reimbursements.{' '}
          <Link href={spendingCheckURL('200000')}>Open the recorded spending check</Link>.
        </p>
      </div>
    </div>
  )
}

function RecordedWorkbench({ initial, onInspect }: {
  initial: RecordedCheck
  onInspect: (hash: string) => void
}) {
  // A new link (a preset, Back, a shared URL) replaces whatever the visitor typed.
  const route = `${initial.amount}:${initial.lane}:${initial.protect}`
  const [selection, setSelection] = useState({ ...initial, route })
  const { amount, lane, protect } = selection.route === route ? selection : initial
  if (selection.route !== route) setSelection({ ...initial, route })
  function update(patch: Partial<RecordedCheck>) {
    setSelection({ amount, lane, protect, ...patch, route })
  }

  const caps = RECORDED_LANES[lane]
  const valid = isPositiveInt64(amount)
  const check = evaluateRecorded(valid ? BigInt(amount) : 0n, lane, protect)
  const description = lane === 'reimbursements' && !protect
    ? amount === '200000'
      ? 'Onyx simulation · shared balance exceeded. The proposed next bill fits both policy limits, but only 100,000 ugnot remained in the fund.'
      : amount === '100000'
        ? 'What if · At this block the clerk could have reserved 100,000 ugnot, using the last of the available balance.'
        : undefined
    : undefined
  const sharePath = spendingCheckURL(amount, lane, protect)
  const liveCheckPath = valid ? liveSpendingCheckURL(amount, lane) : undefined
  const trail = TRAILS[lane]

  return (
    <div className="check-body wrap">
      <div className="check-grid">
        <div className="check-panel check-controls">
          <div className="check-panel-head">
            <p className="label-mono">01 · Propose</p>
            <h2>How much can this policy reserve?</h2>
          </div>

          <div className="check-amount">
            <SpendAmountInput amount={amount} onChange={(next) => update({ amount: next })} />
          </div>

          <label className="check-slider form-field">
            <span>Adjust amount (ugnot)</span>
            <input
              type="range"
              min="50000"
              max="600000"
              step="10000"
              value={valid ? Math.max(50_000, Math.min(600_000, Number(amount))) : 50_000}
              style={{ '--fill': `${((valid ? Math.max(50_000, Math.min(600_000, Number(amount))) : 50_000) - 50_000) / 5_500}%` } as CSSProperties}
              onChange={(event) => update({ amount: event.target.value })}
            />
            <span className="check-slider-scale" aria-hidden><span>50,000</span><span>600,000</span></span>
          </label>

          <nav aria-label={lane === 'maintenance' ? 'Proposed milestone' : 'Proposed reimbursement'} className="check-presets">
            {presets.map((choice) => (
              <Link
                key={choice}
                href={spendingCheckURL(choice, lane, protect)}
                scroll={false}
                className="check-preset"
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

          <fieldset className="check-lanes">
            <legend>Spending lane</legend>
            <div className="check-lane-options" style={{ '--lane-index': LANES.indexOf(lane) } as CSSProperties}>
              <span className="check-lane-thumb" aria-hidden />
              {LANES.map((key) => (
                <label key={key} className="check-lane">
                  <input
                    type="radio"
                    name="recorded-lane"
                    value={key}
                    checked={lane === key}
                    onChange={() => update({ lane: key })}
                  />
                  <PolicyTile lane={key} />
                  <span className="check-lane-copy">
                    <strong>{POLICIES[key].title}</strong>
                    <small>{POLICIES[key].rule}</small>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className="check-switch">
            <input type="checkbox" checked={protect} onChange={(event) => update({ protect: event.target.checked })} />
            <span className="check-switch-track" aria-hidden><span /></span>
            <span>Include 100,000 ugnot emergency reserve floor</span>
          </label>
          {protect && (
            <p className="check-hint">
              This what-if applies the v3 floor to the recorded v2 balance. The{' '}
              <Link href="/treasury?mode=sandbox">Emergency lane in the sandbox</Link> can draw from the floor.
            </p>
          )}

          <dl className="check-lane-caps">
            <div><dt>Item cap</dt><dd className="mono">{formatAmount(caps.item)}</dd></div>
            <div><dt>Period budget</dt><dd className="mono">{formatAmount(caps.period)}</dd></div>
            <div><dt>Already reserved</dt><dd className="mono">{formatAmount(caps.used)}</dd></div>
          </dl>
        </div>

        <div className="check-stage" data-allowed={valid ? check.allowed : undefined}>
          <div className="check-stage-art" aria-hidden />
          <div className="check-stage-grain" aria-hidden />
          <div className="check-stage-body">
            <p className="check-stage-chip glass-pane">
              <span className="check-stage-dot" aria-hidden />
              v2 Program #{DEMO.program} · Block {formatAmount(DEMO.block)}
            </p>
            <div className="check-verdict glass-pane">
              <p className="label-mono">02 · Verdict</p>
              {valid ? (
                <SpendResult check={check} amount={amount} description={description} />
              ) : <p role="status" className="check-empty">Enter a positive whole amount in ugnot.</p>}
            </div>
            {valid && (
              <div className="check-limits glass-pane">
                <SpendMeters check={check} amount={amount} />
                <p className="spend-note">
                  Period limit {formatAmount(caps.period)} − {formatAmount(caps.used)} already reserved.
                </p>
              </div>
            )}
            <FundBar amount={valid ? BigInt(amount) : 0n} protect={protect} check={valid ? check : undefined} />
          </div>
        </div>
      </div>

      <p className="check-context">
        At block <strong>{formatAmount(DEMO.block)}</strong>, the sponsor had funded{' '}
        <ProofLink hash={DEMO.fundingTx} onInspect={onInspect}>1,000,000 ugnot</ProofLink>.
        Maintenance had reserved{' '}
        <ProofLink hash={DEMO.maintenanceHoldTx} onInspect={onInspect}>600,000</ProofLink> and expenses had reserved{' '}
        <ProofLink hash={DEMO.reserveTx} onInspect={onInspect}>300,000</ProofLink>.
      </p>

      <div className="check-lower">
        <section className="check-panel check-trail" aria-labelledby="recorded-trail-title">
          <div className="check-panel-head">
            <p className="label-mono">03 · On-chain receipts</p>
            <h2 id="recorded-trail-title">{trail.title}</h2>
            <p className="check-panel-sub">{trail.intro}</p>
          </div>
          <ol className="check-rail" role="list">
            {trail.receipts.map(({ hash, label, description }, index) => (
              <li key={hash} className="check-hop" style={{ '--hop': index } as CSSProperties}>
                <span className="check-hop-dot" aria-hidden><Icon name="receipt" size={15} /></span>
                <div className="check-hop-body">
                  <ProofLink hash={hash} onInspect={onInspect}>
                    {label} <Icon name="arrow" size={14} />
                  </ProofLink>
                  <p>{description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <aside className="check-panel check-share" aria-label="Share and compare">
          <div className="check-panel-head">
            <p className="label-mono">04 · Share and compare</p>
            <h2>Take this check further.</h2>
          </div>
          <div className="check-share-copy">{valid && <CopyCheck key={sharePath} sharePath={sharePath} />}</div>
          {liveCheckPath ? (
            <Link className="check-compare" href={liveCheckPath}>
              <span>
                Compare v2 Program #{DEMO.program} with live v3 Program #{LIVE_PROGRAM.id}
              </span>
              <Icon name="arrow" size={18} />
            </Link>
          ) : (
            <span className="spend-note">Enter a valid amount before comparing with live v3 Program #{LIVE_PROGRAM.id}.</span>
          )}
          <p className="spend-note">
            Recorded v2 Program #{DEMO.program} at block {formatAmount(DEMO.block)} → live v3 Program #{LIVE_PROGRAM.id} at
            the latest block. The live check applies its own reserve floor.
          </p>
          <Link className="quiet-link" href="/treasury?mode=sandbox">
            Try approvals in the sandbox <Icon name="arrow" size={15} />
          </Link>
        </aside>
      </div>
    </div>
  )
}

/** The shared pool at the recorded block, with the proposed hold drawn against what is left. */
function FundBar({ amount, protect, check }: { amount: bigint; protect: boolean; check?: SpendCheck }) {
  const funded = BigInt(DEMO.balance.funded)
  const maintenance = BigInt(DEMO.maintenance)
  const expenses = BigInt(DEMO.reimbursements)
  const held = maintenance + expenses
  const free = BigInt(DEMO.balance.available)
  const floor = protect ? EMERGENCY_RESERVE : 0n
  const open = free > floor ? free - floor : 0n
  // Wide requests stretch the scale so the overrun stays visible, up to twice the fund.
  const scale = [funded, held + amount].reduce((a, b) => (b > a ? b : a))
  const capped = scale > funded * 2n ? funded * 2n : scale
  const pct = (value: bigint) => `${Number(((value > capped ? capped : value) * 10_000n) / capped) / 100}%`
  const fitsPool = amount <= open
  const over = amount > open ? amount - open : 0n
  const status = !check
    ? 'Enter an amount to draw it against the pool.'
    : fitsPool
      ? `Fits the ${protect ? 'unprotected ' : ''}shared pool with ${formatAmount((open - amount).toString())} ugnot to spare.`
      : `Overruns the ${protect ? 'unprotected ' : ''}shared pool by ${formatAmount(over.toString())} ugnot.`

  return (
    <figure className="check-fund glass-pane" data-fits={check ? fitsPool : undefined}>
      <figcaption>
        <span className="label-mono">Shared pool · {formatAmount(funded.toString())} ugnot funded</span>
        <span className="check-fund-status">{status}</span>
      </figcaption>
      <div
        className="check-fund-bars"
        role="img"
        aria-label={`Maintenance holds ${formatAmount(maintenance.toString())} ugnot, Reimbursements holds ${formatAmount(expenses.toString())} ugnot and ${formatAmount(free.toString())} ugnot is free${protect ? `, of which ${formatAmount(floor.toString())} is the protected reserve floor` : ''}. ${status}`}
      >
        <div className="check-fund-track" style={{ width: pct(funded) }}>
          <span className="check-fund-seg" data-kind="maintenance" style={{ width: `${Number((maintenance * 10_000n) / funded) / 100}%` }} />
          <span className="check-fund-seg" data-kind="reimbursements" style={{ width: `${Number((expenses * 10_000n) / funded) / 100}%` }} />
          <span className="check-fund-seg" data-kind="free" style={{ width: `${Number((free * 10_000n) / funded) / 100}%` }}>
            {protect && <span className="check-fund-floor" style={{ width: `${Number((floor * 10_000n) / free) / 100}%` }} />}
          </span>
        </div>
        {check && amount > 0n && (
          <div className="check-fund-ask" style={{ left: pct(held), width: `calc(${pct(held + amount)} - ${pct(held)})` }}>
            <span className="check-fund-ask-fill" style={{ width: fitsPool ? '100%' : `${Number((open * 10_000n) / amount) / 100}%` }} />
            {scale > capped && <span className="check-fund-ask-tear" />}
          </div>
        )}
      </div>
      <ul className="check-fund-legend" role="list">
        <li data-kind="maintenance">Maintenance {formatAmount(maintenance.toString())}</li>
        <li data-kind="reimbursements">Reimbursements {formatAmount(expenses.toString())}</li>
        <li data-kind="free">Free {formatAmount(free.toString())}</li>
        {protect && <li data-kind="floor">Reserve floor {formatAmount(floor.toString())}</li>}
      </ul>
    </figure>
  )
}
