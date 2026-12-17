'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { LIVE_PLACE, LIVE_PROGRAM, liveSpendingCheckURL } from '@/components/landing/live-program'
import { CopyCheck, SpendAmountInput, SpendMeters, SpendResult } from '@/components/spending-check'
import { ProofDrawer, ProofLink } from '@/components/treasury/proof-drawer'
import { Icon, PolicyTile } from '@/components/ui'
import { DEMO, formatAmount, isPositiveInt64, LANES, POLICIES, releasePlace, spendingCheckURL, type Lane } from '@/lib/budget'
import { EMERGENCY_RESERVE, PLAIN_SPEND_LIMITS, type SpendCheck } from '@/lib/spending'
import { evaluateRecorded, RECORDED_LANES, type RecordedCheck } from './recorded'

const presets = ['100000', '200000', '350000'] as const

type Receipt = { hash: string; label: string; description: string }

const TRAILS: Record<Lane, { title: string; intro: string; receipts: Receipt[] }> = {
  reimbursements: {
    title: `Reimbursements team · Expense #1 · ${formatAmount(DEMO.reimbursements)} ugnot`,
    intro: `This real expense in Fund #${DEMO.program} (v${DEMO.release}) was already reserved at block ${formatAmount(DEMO.block)}. Each receipt below proves the numbers on Onyx.`,
    receipts: [
      {
        hash: DEMO.reserveTx,
        label: 'Inspect the expense reservation',
        description: 'The submitter filed the reimbursement request and reserved the funds.',
      },
      {
        hash: DEMO.expenseDecisionTx,
        label: 'Inspect the finance approval',
        description: 'The finance approver approved the request, making the funds claimable.',
      },
      {
        hash: DEMO.expensePayoutTx,
        label: 'Inspect the expense payout',
        description: 'The recipient withdrew the funds by bank transfer and the expense was marked paid.',
      },
    ],
  },
  maintenance: {
    title: `Maintenance team · Milestone #1 · ${formatAmount(DEMO.maintenance)} ugnot`,
    intro: `This real milestone was reserved before block ${formatAmount(DEMO.block)} and paid once two of three reviewers approved it. Each receipt below proves the numbers on Onyx.`,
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

/**
 * Animates post-mount height changes with ResizeObserver across Chrome, Safari, and Firefox.
 * Stays `height: auto` on first paint (no CLS) and snaps immediately on width resizes or reduced motion.
 */
export function SmoothHeight({ children, className }: { children: ReactNode; className?: string }) {
  const outerRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const outer = outerRef.current
    const inner = innerRef.current
    if (!outer || !inner || typeof ResizeObserver === 'undefined') return

    let prevHeight = inner.getBoundingClientRect().height
    let prevWidth = inner.getBoundingClientRect().width
    let timer: number | undefined

    const finish = () => {
      if (timer !== undefined) {
        window.clearTimeout(timer)
        timer = undefined
      }
      outer.style.height = ''
      delete outer.dataset.animating
    }

    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target === outer && event.propertyName === 'height') finish()
    }
    outer.addEventListener('transitionend', onTransitionEnd)

    const observer = new ResizeObserver(() => {
      const rect = inner.getBoundingClientRect()
      const nextHeight = rect.height
      const nextWidth = rect.width

      if (Math.abs(nextWidth - prevWidth) >= 1) {
        prevWidth = nextWidth
        prevHeight = nextHeight
        finish()
        return
      }

      if (Math.abs(nextHeight - prevHeight) < 1) {
        prevHeight = nextHeight
        return
      }

      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        prevHeight = nextHeight
        finish()
        return
      }

      const startHeight = outer.dataset.animating === 'true'
        ? outer.getBoundingClientRect().height
        : prevHeight

      prevHeight = nextHeight

      if (timer !== undefined) {
        window.clearTimeout(timer)
        timer = undefined
      }

      outer.style.transition = 'none'
      outer.style.height = `${startHeight}px`
      outer.dataset.animating = 'true'
      void outer.offsetHeight
      outer.style.transition = ''
      outer.style.height = `${nextHeight}px`

      timer = window.setTimeout(finish, 340)
    })

    observer.observe(inner)
    return () => {
      observer.disconnect()
      outer.removeEventListener('transitionend', onTransitionEnd)
      finish()
    }
  }, [])

  return (
    <div ref={outerRef} className={className ? `check-smooth ${className}` : 'check-smooth'}>
      <div ref={innerRef} className="check-smooth-inner">
        {children}
      </div>
    </div>
  )
}

export function CheckWorkbench({ initial }: { initial: RecordedCheck | null }) {
  const [proof, setProof] = useState<string>()
  return (
    <>
      {initial ? <RecordedWorkbench initial={initial} onInspect={setProof} /> : <InvalidLink />}
      {proof && <ProofDrawer hash={proof} release={DEMO.release} onClose={() => setProof(undefined)} />}
    </>
  )
}

function InvalidLink() {
  return (
    <div className="check-body wrap">
      <div className="check-invalid">
        <span className="check-invalid-icon" aria-hidden><Icon name="alert" size={20} /></span>
        <p>
          This link does not describe a valid spending check for Fund #{DEMO.program} (v{DEMO.release}) at block{' '}
          {formatAmount(DEMO.block)}. Enter a positive whole amount and choose Maintenance or Reimbursements.{' '}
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
  // Keep the last valid snapshot rendered while the limits panel smoothly collapses away.
  const [lastValid, setLastValid] = useState<RecordedCheck>(initial)
  if (valid && (lastValid.amount !== amount || lastValid.lane !== lane || lastValid.protect !== protect)) {
    setLastValid({ amount, lane, protect })
  }

  const check = evaluateRecorded(valid ? BigInt(amount) : 0n, lane, protect)
  const limitsSnapshot = valid ? { amount, lane, protect } : lastValid
  const limitsCheck = valid ? check : evaluateRecorded(BigInt(limitsSnapshot.amount), limitsSnapshot.lane, limitsSnapshot.protect)
  const limitsCaps = RECORDED_LANES[limitsSnapshot.lane]

  const description = lane === 'reimbursements' && !protect
    ? amount === '200000'
      ? 'Why 200,000 is refused: it fits Reimbursements’ 300,000 limit per request and 200,000 period budget left, but the shared pool only had 100,000 ugnot free.'
      : amount === '100000'
        ? 'Replay · At this block, Reimbursements could have reserved 100,000 ugnot, taking the last free balance in the shared pool.'
        : undefined
    : undefined

  // Key cross-fades only on semantic state transitions, never on every keystroke.
  const verdictKey = !valid
    ? 'invalid'
    : check.allowed
      ? `allowed:${description ? 'note' : 'plain'}`
      : `refused:${check.highlight}:${description ? 'note' : 'plain'}`

  const liveFundLabel = `live Fund #${LIVE_PROGRAM.id} on ${LIVE_PLACE}`
  const sharePath = spendingCheckURL(amount, lane, protect)
  const liveCheckPath = valid ? liveSpendingCheckURL(amount, lane) : undefined
  const trail = TRAILS[lane]

  return (
    <div className="check-body wrap">
      <div className="check-grid">
        <div className="check-panel check-controls">
          <div className="check-panel-head">
            <p className="label-mono">01 · Propose a request</p>
            <h2>Test a request against this recorded block</h2>
            <p className="check-panel-sub">
              Starts at 0.20 GNOT (200,000 ugnot): it fits Reimbursements’ caps, but only 0.10 GNOT (100,000 ugnot)
              was free in the shared pool, so the chain refuses it. Nothing is sent anywhere.
            </p>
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
            <legend>Team</legend>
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

          <div className="check-reserve-group">
            <label className="check-switch">
              <input type="checkbox" checked={protect} onChange={(event) => update({ protect: event.target.checked })} />
              <span className="check-switch-track" aria-hidden><span /></span>
              <span>Include 100,000 ugnot emergency reserve floor</span>
            </label>
            <div className="check-collapse" data-open={protect ? 'true' : 'false'} aria-hidden={!protect} inert={!protect}>
              <div className="check-collapse-inner">
                <p className="check-hint">
                  This what-if protects 100,000 ugnot as a reserve floor on top of the recorded balance, leaving 0 free
                  for ordinary teams. The <Link href="/treasury/playground">Emergency team in the sandbox</Link> can draw
                  from it.
                </p>
              </div>
            </div>
          </div>

          <dl className="check-lane-caps">
            <div><dt>Limit per request</dt><dd className="mono">{formatAmount(caps.item)}</dd></div>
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
              Replay · Fund #{DEMO.program} (v{DEMO.release}) · Block {formatAmount(DEMO.block)}
            </p>
            <div className="check-verdict-stack">
              <div className="check-verdict glass-pane">
                <p className="label-mono">02 · Verdict</p>
                <SmoothHeight>
                  <div key={verdictKey} className="check-swap">
                    {valid ? (
                      <SpendResult check={check} amount={amount} description={description} limits={PLAIN_SPEND_LIMITS} />
                    ) : (
                      <p role="status" className="check-empty">
                        Enter a positive whole amount in ugnot to see whether the treasury would accept it at block{' '}
                        {formatAmount(DEMO.block)} and which rule decides.
                      </p>
                    )}
                  </div>
                </SmoothHeight>
              </div>
              <div
                className="check-collapse check-limits-collapse"
                data-open={valid ? 'true' : 'false'}
                aria-hidden={!valid}
                inert={!valid}
              >
                <div className="check-collapse-inner">
                  <div className="check-limits-frame">
                    <div className="check-limits glass-pane">
                      <SmoothHeight>
                        <div className="check-limits-body">
                          <SpendMeters check={limitsCheck} amount={limitsSnapshot.amount} limits={PLAIN_SPEND_LIMITS} />
                          <p className="spend-note">
                            Period budget {formatAmount(limitsCaps.period)} − {formatAmount(limitsCaps.used)} already reserved.
                          </p>
                        </div>
                      </SmoothHeight>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <FundBar
              amount={valid ? BigInt(amount) : BigInt(lastValid.amount)}
              active={valid}
              protect={protect}
              check={valid ? check : undefined}
            />
          </div>
        </div>
      </div>

      <p className="check-context">
        At block <strong>{formatAmount(DEMO.block)}</strong>, the sponsor had funded{' '}
        <ProofLink release={DEMO.release} hash={DEMO.fundingTx} onInspect={onInspect}>1,000,000 ugnot</ProofLink>.
        Maintenance had reserved{' '}
        <ProofLink release={DEMO.release} hash={DEMO.maintenanceHoldTx} onInspect={onInspect}>600,000</ProofLink> and Reimbursements had reserved{' '}
        <ProofLink release={DEMO.release} hash={DEMO.reserveTx} onInspect={onInspect}>300,000</ProofLink>, leaving 100,000 ugnot free.
      </p>

      <div className="check-lower">
        <section className="check-panel check-trail" aria-labelledby="recorded-trail-title">
          <SmoothHeight>
            <div key={lane} className="check-trail-body check-swap">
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
                      <ProofLink release={DEMO.release} hash={hash} onInspect={onInspect}>
                        {label} <Icon name="arrow" size={14} />
                      </ProofLink>
                      <p>{description}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </SmoothHeight>
        </section>

        <aside className="check-panel check-share" aria-label="Share and compare">
          <div className="check-panel-head">
            <p className="label-mono">04 · Share and compare</p>
            <h2>Take this check further.</h2>
          </div>
          <div className="check-share-dynamic">
            <SmoothHeight>
              {valid ? (
                <div className="check-share-copy check-swap">
                  <CopyCheck key={sharePath} sharePath={sharePath} />
                </div>
              ) : null}
            </SmoothHeight>
            <SmoothHeight>
              <div key={liveCheckPath ? 'valid' : 'invalid'} className="check-swap">
                {liveCheckPath ? (
                  <Link className="check-compare" href={liveCheckPath}>
                    <span>
                      Compare recorded Fund #{DEMO.program} with {liveFundLabel}
                    </span>
                    <Icon name="arrow" size={18} />
                  </Link>
                ) : (
                  <p className="spend-note">Enter a valid amount before comparing with {liveFundLabel}.</p>
                )}
              </div>
            </SmoothHeight>
          </div>
          <p className="spend-note">
            Recorded Fund #{DEMO.program} on {releasePlace(DEMO.release)} at block {formatAmount(DEMO.block)} → {liveFundLabel} at the
            latest block. The live check applies its own reserve floor.
          </p>
          <Link className="quiet-link" href="/treasury/playground">
            Try approvals in the sandbox <Icon name="arrow" size={15} />
          </Link>
        </aside>
      </div>
    </div>
  )
}

/** The shared pool at the recorded block, with the proposed hold drawn against what is left. */
function FundBar({ amount, active, protect, check }: { amount: bigint; active: boolean; protect: boolean; check?: SpendCheck }) {
  const funded = BigInt(DEMO.balance.funded)
  const maintenance = BigInt(DEMO.maintenance)
  const expenses = BigInt(DEMO.reimbursements)
  const held = maintenance + expenses
  const free = BigInt(DEMO.balance.available)
  const floor = protect ? EMERGENCY_RESERVE : 0n
  const open = free > floor ? free - floor : 0n
  const displayAmount = active ? amount : 0n
  // Wide requests stretch the scale so the overrun stays visible, up to twice the fund.
  const scale = [funded, held + displayAmount].reduce((a, b) => (b > a ? b : a))
  const capped = scale > funded * 2n ? funded * 2n : scale
  const pct = (value: bigint) => `${Number(((value > capped ? capped : value) * 10_000n) / capped) / 100}%`
  const fitsPool = displayAmount <= open
  const over = displayAmount > open ? displayAmount - open : 0n
  const status = !check
    ? 'Enter a valid amount to measure it against the 100,000 ugnot left in the shared pool.'
    : fitsPool
      ? `Fits the ${protect ? 'unprotected ' : ''}shared pool with ${formatAmount((open - displayAmount).toString())} ugnot to spare.`
      : `Overruns the ${protect ? 'unprotected ' : ''}shared pool by ${formatAmount(over.toString())} ugnot.`

  return (
    <figure className="check-fund glass-pane" data-fits={check ? fitsPool : undefined}>
      <SmoothHeight>
        <div className="check-fund-inner">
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
                <span
                  className="check-fund-floor"
                  data-visible={protect ? 'true' : 'false'}
                  style={{ width: `${Number((EMERGENCY_RESERVE * 10_000n) / free) / 100}%` }}
                />
              </span>
            </div>
            <div
              className="check-fund-ask"
              data-visible={check && displayAmount > 0n ? 'true' : 'false'}
              style={{ left: pct(held), width: `calc(${pct(held + displayAmount)} - ${pct(held)})` }}
            >
              <span
                className="check-fund-ask-fill"
                style={{ width: displayAmount > 0n ? (fitsPool ? '100%' : `${Number((open * 10_000n) / displayAmount) / 100}%`) : '0%' }}
              />
              {scale > capped && <span className="check-fund-ask-tear" />}
            </div>
          </div>
          <ul className="check-fund-legend" role="list">
            <li data-kind="maintenance">Maintenance {formatAmount(maintenance.toString())}</li>
            <li data-kind="reimbursements">Reimbursements {formatAmount(expenses.toString())}</li>
            <li data-kind="free">Free {formatAmount(free.toString())}</li>
            {protect && <li data-kind="floor" className="check-swap">Reserve floor {formatAmount(floor.toString())}</li>}
          </ul>
        </div>
      </SmoothHeight>
    </figure>
  )
}
