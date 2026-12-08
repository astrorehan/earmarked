'use client'

import Link from 'next/link'
import { Shield01Icon, ShieldAlertIcon, Tick02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Avatar } from '@/components/avatar'
import { CoinAmount } from '@/components/budget-card'
import { GnotCoin } from '@/components/coin'
import { LIVE_PROGRAM_URL } from '@/components/landing/live-program'
import { Icon } from '@/components/ui'
import { formatGnot, percentageOf } from '@/lib/budget'
import { SANDBOX_POLICIES, type SandboxLane } from '@/lib/sandbox'
import {
  formatStoryClock,
  STORY_CAST,
  STORY_PAYEES,
  STORY_SUMMARY_RULES,
  type PayeeId,
  type StoryStep,
} from '@/lib/story'

const RING_RADIUS = 37
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

function stageTone(step: StoryStep): 'emerald' | 'amber' | 'violet' | 'teal' {
  if (step.refused || step.kind === 'veto') return 'amber'
  if (step.lane === 'maintenance') return 'violet'
  if (step.lane === 'reimbursements') return 'amber'
  if (step.lane === 'optimistic') return 'teal'
  return 'emerald'
}

function VaultRing({
  free,
  reserve,
  waiting,
  ready,
  paid,
  total,
}: {
  free: bigint
  reserve: bigint
  waiting: bigint
  ready: bigint
  paid: bigint
  total: bigint
}) {
  const denom = Number(total) || 1
  const segments = [
    { key: 'free', value: Number(free), color: 'var(--seg-free)' },
    { key: 'reserve', value: Number(reserve), color: 'var(--seg-reserve)' },
    { key: 'waiting', value: Number(waiting), color: 'var(--seg-waiting)' },
    { key: 'ready', value: Number(ready), color: 'var(--seg-ready)' },
    { key: 'paid', value: Number(paid), color: 'var(--seg-paid)' },
  ].filter((seg) => seg.value > 0)

  let offset = 0
  const remaining = free + reserve
  const centerValue = formatGnot(String(remaining)).replace(/ GNOT$/, '')

  return (
    <div className="story-ring-wrap" aria-hidden>
      <svg className="story-ring-svg" viewBox="0 0 92 92">
        <circle className="story-ring-track" cx="46" cy="46" r={RING_RADIUS} />
        {segments.map((seg) => {
          const length = (seg.value / denom) * RING_CIRCUMFERENCE
          const dashOffset = -offset
          offset += length
          return (
            <circle
              key={seg.key}
              className="story-ring-seg"
              cx="46"
              cy="46"
              r={RING_RADIUS}
              stroke={seg.color}
              strokeDasharray={`${length} ${RING_CIRCUMFERENCE - length}`}
              strokeDashoffset={dashOffset}
            />
          )
        })}
      </svg>
      <div className="story-ring-center">
        <strong>{centerValue}</strong>
        <small>in pot</small>
      </div>
    </div>
  )
}

function FlowBridge({
  activeLane,
  direction,
  tone,
  amount,
  stepKey,
}: {
  activeLane?: SandboxLane
  direction?: 'down' | 'up'
  tone: 'emerald' | 'amber' | 'violet' | 'teal'
  amount?: bigint
  stepKey: number
}) {
  return (
    <div className="story-flow-bridge" aria-hidden>
      <svg viewBox="0 0 600 44" preserveAspectRatio="none">
        <path
          className="story-flow-path"
          d="M 300 0 C 300 24, 100 16, 100 44"
          data-active={activeLane === 'maintenance' || undefined}
          data-tone={tone}
        />
        <path
          className="story-flow-path"
          d="M 300 0 L 300 44"
          data-active={activeLane === 'reimbursements' || undefined}
          data-tone={tone}
        />
        <path
          className="story-flow-path"
          d="M 300 0 C 300 24, 500 16, 500 44"
          data-active={activeLane === 'optimistic' || undefined}
          data-tone={tone}
        />
      </svg>
      {activeLane && direction && amount !== undefined && (
        <span
          key={`${stepKey}-${activeLane}-${direction}`}
          className="story-coin-pill"
          data-lane={activeLane}
          data-direction={direction}
        >
          <GnotCoin />
          <span>{direction === 'up' ? 'Returned ' : ''}{formatGnot(String(amount))}</span>
        </span>
      )}
    </div>
  )
}

function PayeeBridge({
  activeLane,
  amount,
  stepKey,
}: {
  activeLane?: SandboxLane
  amount?: bigint
  stepKey: number
}) {
  return (
    <div className="story-flow-bridge" aria-hidden>
      <svg viewBox="0 0 600 44" preserveAspectRatio="none">
        <path
          className="story-flow-path"
          d="M 100 0 L 100 44"
          data-active={activeLane === 'maintenance' || undefined}
          data-tone="emerald"
        />
        <path
          className="story-flow-path"
          d="M 300 0 L 300 44"
          data-active={activeLane === 'reimbursements' || undefined}
          data-tone="emerald"
        />
        <path
          className="story-flow-path"
          d="M 500 0 L 500 44"
          data-active={activeLane === 'optimistic' || undefined}
          data-tone="emerald"
        />
      </svg>
      {activeLane && amount !== undefined && (
        <span
          key={`${stepKey}-pay-${activeLane}`}
          className="story-coin-pill"
          data-lane={activeLane}
          data-direction="down"
        >
          <GnotCoin />
          <span>Paid {formatGnot(String(amount))}</span>
        </span>
      )}
    </div>
  )
}

export function StoryStage({
  step,
  playing,
  elapsedMs,
  totalDurationMs,
  speed,
  onTryYourself,
  onWatchRelease5,
}: {
  step: StoryStep
  playing: boolean
  elapsedMs: number
  totalDurationMs: number
  speed: 1 | 3
  onTryYourself: () => void
  onWatchRelease5?: () => void
}) {
  const { balance, reserveFloor, items, usage } = step.state
  const protectedReserve = balance.available < reserveFloor ? balance.available : reserveFloor
  const free = balance.available - protectedReserve
  const fundedNum = Number(balance.funded) || 1
  const tone = stageTone(step)

  const liveState =
    step.kind === 'summary'
      ? 'done'
      : step.refused || step.kind === 'veto'
        ? 'blocked'
        : playing
          ? 'playing'
          : 'paused'

  const liveLabel =
    liveState === 'done'
      ? 'Complete'
      : liveState === 'blocked'
        ? 'Blocked'
        : liveState === 'playing'
          ? 'Playing'
          : 'Paused'

  const progressPct = totalDurationMs > 0
    ? Math.min(100, (elapsedMs / totalDurationMs) * 100)
    : step.kind === 'summary'
      ? 100
      : 0

  const topFlow =
    step.motion.type === 'coin' && step.motion.from === 'fund' && step.lane
      ? { lane: step.lane, direction: 'down' as const, amount: step.motion.amount, tone: step.motion.tone }
      : step.motion.type === 'coin' && step.motion.to === 'fund' && step.lane
        ? { lane: step.lane, direction: 'up' as const, amount: step.motion.amount, tone: step.motion.tone }
        : undefined

  const bottomFlow =
    step.kind === 'collect' && step.lane && step.amount !== undefined
      ? { lane: step.lane, amount: step.amount }
      : undefined

  const maintenanceItem = items.find((entry) => entry.lane === 'maintenance')
  const reimbursementItem = items.find((entry) => entry.lane === 'reimbursements')
  const emergencyItem = items.filter((entry) => entry.lane === 'optimistic').at(-1)

  const payeeOrder: PayeeId[] = ['sophie', 'cloudhost', 'netops']

  return (
    <section
      className="story-stage"
      data-tone={tone}
      aria-label="Animated treasury simulation stage"
    >
      {/* Top Caption Bar */}
      <div className="story-caption-bar">
        <span className="story-live-pill" data-state={liveState}>
          <span className="story-live-dot" aria-hidden />
          {liveLabel} · Scene {step.sceneIndex + 1}/6
        </span>
        <p className="story-caption-text" role="status" aria-live="polite" key={step.index}>
          {step.caption}
        </p>
        <span className="story-caption-clock" aria-label={`Elapsed time ${formatStoryClock(elapsedMs)}`}>
          {formatStoryClock(elapsedMs)}
        </span>
        <div className="story-caption-progress" aria-hidden>
          <span style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      {/* Shared Fund Vault */}
      <div
        className="story-vault"
        data-highlight={
          step.motion.type === 'fund-open'
            ? 'open'
            : step.motion.type === 'shake' && step.motion.target === 'reserve'
              ? 'reserve-shake'
              : undefined
        }
      >
        <div>
          <div className="story-vault-head">
            <div className="story-treasurer">
              <Avatar address={STORY_CAST.sponsor.name} size={34} label="Claire, Treasurer" />
              <div className="story-treasurer-meta">
                <strong>Shared fund</strong>
                <small>Claire · Treasurer</small>
              </div>
            </div>
            <div className="story-vault-figures">
              <span className="story-vault-main">
                <CoinAmount value={String(balance.available)} />
              </span>
              <span className="story-vault-sub">
                of {formatGnot(String(balance.funded))} funded
              </span>
            </div>
          </div>

          <div className="story-seg-bar" aria-hidden>
            {free > 0n && <span className="story-seg-free" style={{ flexGrow: (100 * Number(free)) / fundedNum }} />}
            {protectedReserve > 0n && (
              <span className="story-seg-reserve" style={{ flexGrow: (100 * Number(protectedReserve)) / fundedNum }} />
            )}
            {balance.reserved > 0n && (
              <span className="story-seg-waiting" style={{ flexGrow: (100 * Number(balance.reserved)) / fundedNum }} />
            )}
            {balance.claimable > 0n && (
              <span className="story-seg-ready" style={{ flexGrow: (100 * Number(balance.claimable)) / fundedNum }} />
            )}
            {balance.paid > 0n && (
              <span className="story-seg-paid" style={{ flexGrow: (100 * Number(balance.paid)) / fundedNum }} />
            )}
          </div>

          <div className="story-seg-legend">
            <span className="story-seg-chip">
              <span className="story-seg-dot story-seg-free" aria-hidden />
              Free <strong>{formatGnot(String(free)).replace(/ GNOT$/, '')}</strong>
            </span>
            <span
              className="story-seg-chip"
              data-pulse={
                (step.motion.type === 'shake' && step.motion.target === 'reserve') ||
                (step.lane === 'optimistic' && step.kind === 'reserve') ||
                undefined
              }
            >
              <HugeiconsIcon icon={Shield01Icon} size={13} strokeWidth={2} color="#f59e0b" aria-hidden />
              Emergency reserve <strong>{formatGnot(String(protectedReserve)).replace(/ GNOT$/, '')}</strong>
            </span>
            <span className="story-seg-chip">
              <span className="story-seg-dot story-seg-waiting" aria-hidden />
              Waiting <strong>{formatGnot(String(balance.reserved)).replace(/ GNOT$/, '')}</strong>
            </span>
            <span className="story-seg-chip">
              <span className="story-seg-dot story-seg-ready" aria-hidden />
              Ready <strong>{formatGnot(String(balance.claimable)).replace(/ GNOT$/, '')}</strong>
            </span>
            <span className="story-seg-chip">
              <span className="story-seg-dot story-seg-paid" aria-hidden />
              Paid <strong>{formatGnot(String(balance.paid)).replace(/ GNOT$/, '')}</strong>
            </span>
          </div>
        </div>

        <VaultRing
          free={free}
          reserve={protectedReserve}
          waiting={balance.reserved}
          ready={balance.claimable}
          paid={balance.paid}
          total={balance.funded}
        />
      </div>

      {/* Animated Coin Bridge: Fund <-> Teams */}
      <FlowBridge
        activeLane={topFlow?.lane}
        direction={topFlow?.direction}
        tone={topFlow?.tone ?? tone}
        amount={topFlow?.amount}
        stepKey={step.index}
      />

      {/* Three Team Desks */}
      <div className="story-desks">
        {/* Desk 1: Maintenance */}
        <article
          className="story-desk"
          data-lane="maintenance"
          data-active={step.lane === 'maintenance' || step.kind === 'open' || undefined}
          data-shake={step.motion.type === 'shake' && step.motion.target === 'maintenance' || undefined}
        >
          <div className="story-desk-head">
            <strong>Maintenance</strong>
            <span className="story-desk-badge">2 of 3</span>
          </div>
          <small className="story-desk-limit">Limit 0.60 GNOT per request</small>

          <div className="story-desk-meter">
            <div className="story-desk-meter-row">
              <span>This period</span>
              <span>
                {formatGnot(String(usage.maintenance[0] ?? 0n)).replace(/ GNOT$/, '')} / 0.80 GNOT
              </span>
            </div>
            <div className="story-desk-bar" aria-hidden>
              <span style={{ width: `${percentageOf(String(usage.maintenance[0] ?? 0n), String(SANDBOX_POLICIES.maintenance.periodCap))}%` }} />
            </div>
          </div>

          <div className="story-people">
            {(['coordinator', 'reviewer1', 'reviewer2', 'reviewer3'] as const).map((role) => {
              const member = STORY_CAST[role]
              const voted = role !== 'coordinator' && maintenanceItem?.votes[role] === 'approved'
              const selfBlocked = step.refused && step.actor === role && role === 'reviewer3'
              const acting = step.lane === 'maintenance' && step.actor === role
              return (
                <span
                  key={role}
                  className="story-person"
                  data-acting={acting || undefined}
                  data-approved={voted || undefined}
                  data-blocked={selfBlocked || undefined}
                >
                  <Avatar address={member.name} size={20} label={`${member.name}, ${member.title}`} />
                  <span>{member.name}</span>
                  {voted && (
                    <span className="story-person-check" title="Approved">
                      <HugeiconsIcon icon={Tick02Icon} size={11} strokeWidth={2.6} aria-hidden />
                    </span>
                  )}
                  {selfBlocked && (
                    <span className="story-person-shield" title="Self-approval blocked">
                      <HugeiconsIcon icon={ShieldAlertIcon} size={11} strokeWidth={2.4} aria-hidden />
                    </span>
                  )}
                </span>
              )
            })}
          </div>

          {step.motion.type === 'shake' && step.motion.target === 'maintenance' ? (
            <div className="story-desk-status" data-tone="blocked">
              <HugeiconsIcon icon={ShieldAlertIcon} size={15} strokeWidth={2} color="#fbbf24" aria-hidden />
              <span>Blocked: payees cannot approve their own payment.</span>
            </div>
          ) : maintenanceItem?.status === 'reserved' ? (
            <div className="story-desk-status">
              <Icon name="clock" size={14} />
              <span>
                0.50 GNOT set aside · {Object.values(maintenanceItem.votes).filter((v) => v === 'approved').length} of 2 approvals
              </span>
            </div>
          ) : maintenanceItem?.status === 'approved' ? (
            <div className="story-desk-status" data-tone="approved">
              <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2.4} color="#34d399" aria-hidden />
              <span>{maintenanceItem.paid ? '0.50 GNOT paid to Sophie' : '0.50 GNOT ready for Sophie'}</span>
            </div>
          ) : null}
        </article>

        {/* Desk 2: Reimbursements */}
        <article
          className="story-desk"
          data-lane="reimbursements"
          data-active={step.lane === 'reimbursements' || step.kind === 'open' || undefined}
          data-shake={step.motion.type === 'shake' && step.motion.target === 'reserve' || undefined}
        >
          <div className="story-desk-head">
            <strong>Reimbursements</strong>
            <span className="story-desk-badge">Finance</span>
          </div>
          <small className="story-desk-limit">Limit 0.30 GNOT per request</small>

          <div className="story-desk-meter">
            <div className="story-desk-meter-row">
              <span>This period</span>
              <span>
                {formatGnot(String(usage.reimbursements[0] ?? 0n)).replace(/ GNOT$/, '')} / 0.50 GNOT
              </span>
            </div>
            <div className="story-desk-bar" aria-hidden>
              <span style={{ width: `${percentageOf(String(usage.reimbursements[0] ?? 0n), String(SANDBOX_POLICIES.reimbursements.periodCap))}%` }} />
            </div>
          </div>

          <div className="story-people">
            {(['clerk', 'finance'] as const).map((role) => {
              const member = STORY_CAST[role]
              const approved = role === 'finance' && reimbursementItem?.votes.finance === 'approved'
              const blocked = step.motion.type === 'shake' && step.motion.target === 'reserve' && role === 'clerk'
              const acting = step.lane === 'reimbursements' && step.actor === role
              return (
                <span
                  key={role}
                  className="story-person"
                  data-acting={acting || undefined}
                  data-approved={approved || undefined}
                  data-blocked={blocked || undefined}
                >
                  <Avatar address={member.name} size={20} label={`${member.name}, ${member.title}`} />
                  <span>{member.name}</span>
                  {approved && (
                    <span className="story-person-check" title="Approved">
                      <HugeiconsIcon icon={Tick02Icon} size={11} strokeWidth={2.6} aria-hidden />
                    </span>
                  )}
                  {blocked && (
                    <span className="story-person-shield" title="Emergency reserve protected">
                      <HugeiconsIcon icon={ShieldAlertIcon} size={11} strokeWidth={2.4} aria-hidden />
                    </span>
                  )}
                </span>
              )
            })}
          </div>

          {step.motion.type === 'shake' && step.motion.target === 'reserve' ? (
            <div className="story-desk-status" data-tone="blocked">
              <HugeiconsIcon icon={ShieldAlertIcon} size={15} strokeWidth={2} color="#fbbf24" aria-hidden />
              <span>0.20 GNOT stopped — only 0.10 GNOT free above reserve.</span>
            </div>
          ) : reimbursementItem?.status === 'reserved' ? (
            <div className="story-desk-status">
              <Icon name="clock" size={14} />
              <span>0.30 GNOT waiting for Oliver’s approval</span>
            </div>
          ) : reimbursementItem?.status === 'approved' ? (
            <div className="story-desk-status" data-tone="approved">
              <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2.4} color="#34d399" aria-hidden />
              <span>{reimbursementItem.paid ? '0.30 GNOT paid to CloudHost' : '0.30 GNOT ready for CloudHost'}</span>
            </div>
          ) : null}
        </article>

        {/* Desk 3: Emergency */}
        <article
          className="story-desk"
          data-lane="optimistic"
          data-active={step.lane === 'optimistic' || step.kind === 'open' || undefined}
          data-shake={step.kind === 'veto' || undefined}
        >
          <div className="story-desk-head">
            <strong>Emergency</strong>
            <span className="story-desk-badge">Uses reserve</span>
          </div>
          <small className="story-desk-limit">Limit 0.25 GNOT per request</small>

          <div className="story-desk-meter">
            <div className="story-desk-meter-row">
              <span>This period</span>
              <span>
                {formatGnot(String(usage.optimistic[0] ?? 0n)).replace(/ GNOT$/, '')} / 0.40 GNOT
              </span>
            </div>
            <div className="story-desk-bar" aria-hidden>
              <span style={{ width: `${percentageOf(String(usage.optimistic[0] ?? 0n), String(SANDBOX_POLICIES.optimistic.periodCap))}%` }} />
            </div>
          </div>

          <div className="story-people">
            {(['proposer', 'guardian'] as const).map((role) => {
              const member = STORY_CAST[role]
              const blocked = step.kind === 'veto' && role === 'guardian'
              const acting = step.lane === 'optimistic' && step.actor === role
              return (
                <span
                  key={role}
                  className="story-person"
                  data-acting={acting || undefined}
                  data-blocked={blocked || undefined}
                >
                  <Avatar address={member.name} size={20} label={`${member.name}, ${member.title}`} />
                  <span>{member.name}</span>
                  {blocked && (
                    <span className="story-person-shield" title="Guardian blocked duplicate">
                      <HugeiconsIcon icon={Shield01Icon} size={11} strokeWidth={2.4} aria-hidden />
                    </span>
                  )}
                </span>
              )
            })}
          </div>

          {step.kind === 'veto' ? (
            <div className="story-desk-status" data-tone="blocked">
              <HugeiconsIcon icon={Shield01Icon} size={15} strokeWidth={2} color="#fbbf24" aria-hidden />
              <span>Henrik blocked duplicate · 0.125 GNOT returned.</span>
            </div>
          ) : step.kind === 'window' || (emergencyItem?.status === 'reserved') ? (
            <div
              className="story-countdown"
              data-sweeping={step.kind === 'window' ? 'true' : 'idle'}
              style={{ ['--sweep-ms' as string]: `${Math.round(step.durationMs / speed)}ms` }}
            >
              <svg className="story-countdown-svg" viewBox="0 0 32 32" aria-hidden>
                <circle className="story-countdown-track" cx="16" cy="16" r="12" />
                <circle className="story-countdown-arc" cx="16" cy="16" r="12" />
              </svg>
              <span>
                {step.kind === 'window'
                  ? 'Review window finishing — no blocks'
                  : 'Review window open · guardians watching'}
              </span>
            </div>
          ) : emergencyItem?.status === 'approved' ? (
            <div className="story-desk-status" data-tone="approved">
              <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2.4} color="#34d399" aria-hidden />
              <span>{emergencyItem.paid ? '0.125 GNOT paid to NetOps' : 'Finalized · ready for NetOps'}</span>
            </div>
          ) : null}
        </article>
      </div>

      {/* Animated Coin Bridge: Teams → Payees */}
      <PayeeBridge
        activeLane={bottomFlow?.lane}
        amount={bottomFlow?.amount}
        stepKey={step.index}
      />

      {/* Payees Strip */}
      <div className="story-payees" aria-label="Payees">
        {payeeOrder.map((payeeId) => {
          const payee = STORY_PAYEES[payeeId]
          const paidAmount = step.paidByPayee[payeeId]
          const isPaid = paidAmount > 0n
          const isActive = step.kind === 'collect' && step.payeeId === payeeId
          return (
            <div
              key={payeeId}
              className="story-payee"
              data-paid={isPaid || undefined}
              data-active={isActive || undefined}
            >
              <div className="story-payee-id">
                <Avatar address={payee.name} size={28} label={`${payee.name}, ${payee.role}`} />
                <span>
                  <strong>{payee.name}</strong>
                  <small>{payee.role}</small>
                </span>
              </div>
              <div className="story-payee-amount">
                <CoinAmount value={String(paidAmount)} />
              </div>
            </div>
          )
        })}
      </div>

      {/* Scene 6 Wrap-Up Summary */}
      {step.kind === 'summary' && (
        <div className="story-summary" role="region" aria-label="Treasury run summary">
          <div className="story-summary-stats">
            <div className="story-summary-stat">
              <small>Total paid</small>
              <strong><CoinAmount value={String(balance.paid)} /></strong>
            </div>
            <div className="story-summary-stat">
              <small>Bad spends stopped</small>
              <strong>{step.blockedCount} refused · {step.vetoCount} blocked</strong>
            </div>
            <div className="story-summary-stat">
              <small>Left in fund</small>
              <strong><CoinAmount value={String(balance.available)} /></strong>
            </div>
          </div>

          <ul className="story-summary-rules">
            {STORY_SUMMARY_RULES.map((item) => (
              <li key={item.id}>
                <strong>{item.outcome}</strong>
                <span>{item.rule}</span>
              </li>
            ))}
          </ul>

          <div className="story-summary-ctas">
            <button type="button" className="story-cta-primary" onClick={onTryYourself}>
              Try it yourself <Icon name="arrow" size={16} />
            </button>
            {onWatchRelease5 && (
              <button type="button" className="story-cta-secondary" onClick={onWatchRelease5}>
                Watch Releases 5–6: Earmarks <Icon name="arrow" size={15} />
              </button>
            )}
            <Link href={LIVE_PROGRAM_URL} className="story-cta-secondary">
              See a real fund on Onyx <Icon name="external" size={15} />
            </Link>
          </div>
        </div>
      )}
    </section>
  )
}
