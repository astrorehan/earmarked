'use client'

import Link from 'next/link'
import { LockKeyIcon, Shield01Icon, ShieldAlertIcon, Tick02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Avatar } from '@/components/avatar'
import { CoinAmount } from '@/components/budget-card'
import { GnotCoin } from '@/components/coin'
import { LIVE_PROGRAM_URL } from '@/components/landing/live-program'
import { Icon } from '@/components/ui'
import { formatGnot, percentageOf } from '@/lib/budget'
import { type EarmarkLaneId } from '@/lib/earmark-model'
import {
  formatStoryClock,
  RELEASE5_CAST,
  RELEASE5_SCENE_TITLES,
  RELEASE5_SUMMARY_RULES,
  type Release5StoryStep,
} from '@/lib/story'

const RING_RADIUS = 37
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

function release5Tone(step: Release5StoryStep): 'emerald' | 'amber' | 'violet' | 'teal' {
  if (step.refused || step.kind === 'veto') return 'amber'
  if (step.kind === 'freeze' || step.kind === 'timelock') return 'teal'
  if (step.kind === 'earmark' || step.kind === 'redeem' || step.kind === 'close' || step.kind === 'settle') return 'emerald'
  if (step.lane === 'maintenance') return 'violet'
  if (step.lane === 'reimbursements') return 'amber'
  if (step.lane === 'escalation' || step.lane === 'agent') return 'teal'
  return 'emerald'
}

function shortGnot(amount: bigint): string {
  return formatGnot(String(amount)).replace(/ GNOT$/, '')
}

function EarmarkVaultRing({
  generalFree,
  reserve,
  earmarkFree,
  waiting,
  ready,
  paid,
  total,
}: {
  generalFree: bigint
  reserve: bigint
  earmarkFree: bigint
  waiting: bigint
  ready: bigint
  paid: bigint
  total: bigint
}) {
  const denom = Number(total) || 1
  const segments = [
    { key: 'general-free', value: Number(generalFree), color: 'var(--seg-free)' },
    { key: 'reserve', value: Number(reserve), color: 'var(--seg-reserve)' },
    { key: 'earmark', value: Number(earmarkFree), color: 'var(--seg-earmark)' },
    { key: 'waiting', value: Number(waiting), color: 'var(--seg-waiting)' },
    { key: 'ready', value: Number(ready), color: 'var(--seg-ready)' },
    { key: 'paid', value: Number(paid), color: 'var(--seg-paid)' },
  ].filter((seg) => seg.value > 0)

  let offset = 0
  const inPot = generalFree + reserve + earmarkFree + waiting + ready
  const centerValue = shortGnot(inPot)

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
        <small>{inPot === 0n ? 'settled' : 'in fund'}</small>
      </div>
    </div>
  )
}

function Release5Bridge({
  activeLane,
  direction,
  label,
  tone,
  stepKey,
}: {
  activeLane?: EarmarkLaneId
  direction?: 'down' | 'up'
  label?: string
  tone: 'emerald' | 'amber' | 'violet' | 'teal'
  stepKey: number
}) {
  const lanePos =
    activeLane === 'maintenance'
      ? 'maintenance'
      : activeLane === 'reimbursements' || activeLane === 'agent'
        ? 'reimbursements'
        : 'optimistic'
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
          data-active={activeLane === 'reimbursements' || activeLane === 'agent' || undefined}
          data-tone={tone}
        />
        <path
          className="story-flow-path"
          d="M 300 0 C 300 24, 500 16, 500 44"
          data-active={activeLane === 'escalation' || undefined}
          data-tone={tone}
        />
      </svg>
      {activeLane && direction && label && (
        <span
          key={`${stepKey}-${activeLane}-${direction}`}
          className="story-coin-pill"
          data-lane={lanePos}
          data-direction={direction}
        >
          <GnotCoin />
          <span>{label}</span>
        </span>
      )}
    </div>
  )
}

export function Release5Stage({
  step,
  playing,
  elapsedMs,
  totalDurationMs,
  onTryYourself,
  onSwitchToCore,
}: {
  step: Release5StoryStep
  playing: boolean
  elapsedMs: number
  totalDurationMs: number
  onTryYourself: () => void
  onSwitchToCore: () => void
}) {
  const { state, aggregate, donorReceipts } = step
  const generalLedger = state.general.ledger
  const reimbEarmark = state.policies.reimbursements.earmark.ledger
  const agentPolicy = state.policies.agent
  const agentEarmark = agentPolicy?.earmark.ledger
  const agentPayeePaid = agentPolicy ? agentPolicy.earmark.ledger.paid - agentPolicy.earmark.refunded : 0n
  const agentUsed = state.usage.agent?.[0] ?? 0n
  const protectedReserve =
    generalLedger.available < state.reserveFloor ? generalLedger.available : state.reserveFloor
  const generalFree = generalLedger.available - protectedReserve
  const earmarkFree = reimbEarmark.available + (agentEarmark?.available ?? 0n)
  const fundedNum = Number(aggregate.funded) || 1
  const tone = release5Tone(step)

  const liveState =
    step.kind === 'summary'
      ? 'done'
      : step.refused || step.kind === 'freeze' || step.kind === 'veto'
        ? 'blocked'
        : playing
          ? 'playing'
          : 'paused'

  const liveLabel =
    liveState === 'done'
      ? 'Complete'
      : step.kind === 'freeze'
        ? 'Frozen'
        : step.kind === 'veto'
          ? 'Vetoed'
          : liveState === 'blocked'
            ? 'Refused'
            : liveState === 'playing'
              ? 'Playing'
              : 'Paused'

  const progressPct =
    totalDurationMs > 0
      ? Math.min(100, (elapsedMs / totalDurationMs) * 100)
      : step.kind === 'summary'
        ? 100
        : 0

  const topFlow = (() => {
    if (step.kind === 'earmark' && step.lane && step.amount) {
      return { lane: step.lane, direction: 'down' as const, label: `Earmarked ${formatGnot(String(step.amount))}` }
    }
    if ((step.kind === 'reserve' || step.kind === 'escalate') && step.lane && step.amount) {
      return { lane: step.lane, direction: 'down' as const, label: formatGnot(String(step.amount)) }
    }
    if (step.kind === 'partial' && step.split?.released) {
      return { lane: 'reimbursements' as const, direction: 'up' as const, label: `Returned ${formatGnot(String(step.split.released))}` }
    }
    if (step.kind === 'veto' && step.lane && step.veto) {
      return { lane: step.lane, direction: 'up' as const, label: `Returned ${formatGnot(String(step.veto.returnedAmount))}` }
    }
    if (step.kind === 'redeem' && step.lane && step.amount) {
      return { lane: step.lane, direction: 'up' as const, label: `Redeemed ${formatGnot(String(step.amount))}` }
    }
    return undefined
  })()

  const reimbItem = state.items.find((entry) => entry.lane === 'reimbursements')
  const escItems = state.items.filter((entry) => entry.lane === 'escalation')
  const latestEsc = escItems.at(-1)
  const escPolicy = state.policies.escalation

  const noraStakes = donorReceipts.nora.stakes
  const noraStake = noraStakes[0]
  const claireStake = donorReceipts.claire.stakes[0]
  const showDonorReceipt = step.sceneIndex >= 6

  return (
    <section
      className="story-stage"
      data-tone={tone}
      aria-label="Releases 5–6 earmarks simulation stage"
    >
      {/* Top Caption Bar */}
      <div className="story-caption-bar">
        <span className="story-live-pill" data-state={liveState}>
          <span className="story-live-dot" aria-hidden />
          {liveLabel} · Beat {step.sceneIndex + 1}/{RELEASE5_SCENE_TITLES.length}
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

      {/* Multi-Bucket Vault */}
      <div
        className="story-vault"
        data-highlight={
          step.kind === 'open' || step.kind === 'earmark'
            ? 'open'
            : step.refused && step.spendCheck?.bindingConstraint === 'earmarked_elsewhere'
              ? 'reserve-shake'
              : undefined
        }
      >
        <div>
          <div className="story-vault-head">
            <div className="story-treasurer">
              <Avatar address={RELEASE5_CAST.sponsor.name} size={34} label="Claire, Treasurer" />
              <div className="story-treasurer-meta">
                <strong>Releases 5–6 shared fund</strong>
                <small>
                  Claire (Treasurer) · {noraStake ? 'Nora (Earmark donor)' : 'General bucket'}
                </small>
              </div>
            </div>
            <div className="story-vault-figures">
              <span className="story-vault-main">
                <CoinAmount value={String(aggregate.available)} />
              </span>
              <span className="story-vault-sub">
                free of {formatGnot(String(aggregate.funded))} funded
              </span>
            </div>
          </div>

          <div className="story-seg-bar" aria-hidden>
            {generalFree > 0n && (
              <span className="story-seg-free" style={{ flexGrow: (100 * Number(generalFree)) / fundedNum }} />
            )}
            {protectedReserve > 0n && (
              <span className="story-seg-reserve" style={{ flexGrow: (100 * Number(protectedReserve)) / fundedNum }} />
            )}
            {earmarkFree > 0n && (
              <span className="story-seg-earmark" style={{ flexGrow: (100 * Number(earmarkFree)) / fundedNum }} />
            )}
            {aggregate.reserved > 0n && (
              <span className="story-seg-waiting" style={{ flexGrow: (100 * Number(aggregate.reserved)) / fundedNum }} />
            )}
            {aggregate.claimable > 0n && (
              <span className="story-seg-ready" style={{ flexGrow: (100 * Number(aggregate.claimable)) / fundedNum }} />
            )}
            {aggregate.paid > 0n && (
              <span className="story-seg-paid" style={{ flexGrow: (100 * Number(aggregate.paid)) / fundedNum }} />
            )}
          </div>

          <div className="story-seg-legend">
            <span className="story-seg-chip">
              <span className="story-seg-dot story-seg-free" aria-hidden />
              General free <strong>{shortGnot(generalFree)}</strong>
            </span>
            <span className="story-seg-chip">
              <HugeiconsIcon icon={Shield01Icon} size={13} strokeWidth={2} color="#f59e0b" aria-hidden />
              Reserve <strong>{shortGnot(protectedReserve)}</strong>
            </span>
            <span
              className="story-seg-chip"
              data-pulse={
                (step.kind === 'earmark' && step.lane === 'reimbursements') ||
                step.spendCheck?.bindingConstraint === 'earmarked_elsewhere' ||
                undefined
              }
            >
              <span className="story-seg-dot story-seg-earmark" aria-hidden />
              Reimb. earmark <strong>{shortGnot(reimbEarmark.available)}</strong>
            </span>
            {agentEarmark && (
              <span
                className="story-seg-chip"
                data-pulse={(step.kind === 'earmark' && step.lane === 'agent') || undefined}
              >
                <span className="story-seg-dot story-seg-earmark" aria-hidden />
                Agent earmark <strong>{shortGnot(agentEarmark.available)}</strong>
              </span>
            )}
            <span className="story-seg-chip">
              <span className="story-seg-dot story-seg-waiting" aria-hidden />
              Waiting <strong>{shortGnot(aggregate.reserved)}</strong>
            </span>
            <span className="story-seg-chip">
              <span className="story-seg-dot story-seg-ready" aria-hidden />
              {state.status === 'closed' ? 'Refund pool' : 'Ready'} <strong>{shortGnot(aggregate.claimable)}</strong>
            </span>
            <span className="story-seg-chip">
              <span className="story-seg-dot story-seg-paid" aria-hidden />
              Settled <strong>{shortGnot(aggregate.paid)}</strong>
            </span>
          </div>

          {/* Two live buckets: General vs Reimbursements earmark */}
          <div className="r5-buckets" aria-label="Fund buckets">
            <div className="r5-bucket" data-kind="general">
              <div className="r5-bucket-top">
                <span className="r5-bucket-title">
                  <Avatar address={RELEASE5_CAST.sponsor.name} size={18} label="Claire" />
                  General bucket
                </span>
                <span className="r5-bucket-tag">Floor {shortGnot(state.reserveFloor)}</span>
              </div>
              <div className="r5-bucket-nums">
                <span>Free <strong>{shortGnot(generalLedger.available)}</strong></span>
                <span>Waiting <strong>{shortGnot(generalLedger.reserved)}</strong></span>
                <span>{state.status === 'closed' ? 'Pool' : 'Ready'} <strong>{shortGnot(generalLedger.claimable)}</strong></span>
                <span>Paid <strong>{shortGnot(generalLedger.paid)}</strong></span>
              </div>
            </div>

            <div
              className="r5-bucket"
              data-kind="earmark"
              data-highlight={
                step.kind === 'earmark' ||
                step.kind === 'partial' ||
                step.spendCheck?.bindingConstraint === 'earmarked_elsewhere' ||
                undefined
              }
            >
              <div className="r5-bucket-top">
                <span className="r5-bucket-title">
                  <Avatar address={RELEASE5_CAST.donor.name} size={18} label="Nora" />
                  Reimbursements earmark
                </span>
                <span className="r5-bucket-tag">
                  {reimbEarmark.funded > 0n ? 'Reimb. only' : 'Empty'}
                </span>
              </div>
              <div className="r5-bucket-nums">
                <span>Free <strong>{shortGnot(reimbEarmark.available)}</strong></span>
                <span>Waiting <strong>{shortGnot(reimbEarmark.reserved)}</strong></span>
                <span>{state.status === 'closed' ? 'Pool' : 'Ready'} <strong>{shortGnot(reimbEarmark.claimable)}</strong></span>
                <span>Paid <strong>{shortGnot(reimbEarmark.paid)}</strong></span>
              </div>
            </div>

            {agentEarmark && (
              <div
                className="r5-bucket r5-bucket-full"
                data-kind="earmark"
                data-highlight={step.lane === 'agent' || undefined}
              >
                <div className="r5-bucket-top">
                  <span className="r5-bucket-title">
                    <Avatar address={RELEASE5_CAST.agent.name} size={18} label="Agent" />
                    AI agent earmark
                  </span>
                  <span className="r5-bucket-tag">Agent only</span>
                </div>
                <div className="r5-bucket-nums">
                  <span>Funded <strong>{shortGnot(agentEarmark.funded)}</strong></span>
                  <span>Free <strong>{shortGnot(agentEarmark.available)}</strong></span>
                  <span>Waiting <strong>{shortGnot(agentEarmark.reserved)}</strong></span>
                  <span>{state.status === 'closed' ? 'Pool' : 'Ready'} <strong>{shortGnot(agentEarmark.claimable)}</strong></span>
                  <span>Paid <strong>{shortGnot(agentEarmark.paid)}</strong></span>
                </div>
              </div>
            )}
          </div>
        </div>

        <EarmarkVaultRing
          generalFree={generalFree}
          reserve={protectedReserve}
          earmarkFree={earmarkFree}
          waiting={aggregate.reserved}
          ready={aggregate.claimable}
          paid={aggregate.paid}
          total={aggregate.funded}
        />
      </div>

      <Release5Bridge
        activeLane={topFlow?.lane}
        direction={topFlow?.direction}
        label={topFlow?.label}
        tone={tone}
        stepKey={step.index}
      />

      {/* Three Release 5 Team Desks */}
      <div className="story-desks">
        {/* Desk 1: Maintenance */}
        <article
          className="story-desk"
          data-lane="maintenance"
          data-active={step.lane === 'maintenance' || step.kind === 'open' || undefined}
          data-shake={(step.refused && step.lane === 'maintenance') || undefined}
        >
          <div className="story-desk-head">
            <strong>Maintenance</strong>
            <span className="story-desk-badge">2 of 3</span>
          </div>
          <small className="story-desk-limit">
            Earmark 0.00 · General room {shortGnot(generalFree)} GNOT
          </small>

          <div className="story-people">
            {(['coordinator', 'reviewer1', 'reviewer2'] as const).map((role) => {
              const member = RELEASE5_CAST[role]
              const blocked = step.refused && step.lane === 'maintenance' && role === 'coordinator'
              const acting = step.lane === 'maintenance' && step.actorName === member.name
              return (
                <span
                  key={role}
                  className="story-person"
                  data-acting={acting || undefined}
                  data-blocked={blocked || undefined}
                >
                  <Avatar address={member.name} size={20} label={`${member.name}, ${member.role}`} />
                  <span>{member.name}</span>
                  {blocked && (
                    <span className="story-person-shield" title="Earmarked elsewhere">
                      <HugeiconsIcon icon={ShieldAlertIcon} size={11} strokeWidth={2.4} aria-hidden />
                    </span>
                  )}
                </span>
              )
            })}
          </div>

          {step.refused && step.lane === 'maintenance' && step.spendCheck ? (
            <div className="story-desk-status" data-tone="blocked">
              <HugeiconsIcon icon={ShieldAlertIcon} size={15} strokeWidth={2} color="#fbbf24" aria-hidden />
              <span>
                0.70 GNOT refused (earmarked elsewhere): 0.30 GNOT belongs to Reimbursements.
              </span>
            </div>
          ) : (
            <div className="story-desk-status">
              <Icon name="layers" size={14} />
              <span>Can draw from general room only (0.00 GNOT earmarked).</span>
            </div>
          )}
        </article>

        {/* Desk 2: Reimbursements (Earmark + Partial Approval) */}
        <article
          className="story-desk"
          data-lane="reimbursements"
          data-active={step.lane === 'reimbursements' || step.kind === 'earmark' || undefined}
        >
          <div className="story-desk-head">
            <strong>Reimbursements</strong>
            <span className="story-desk-badge">
              {reimbEarmark.funded > 0n ? `Earmark ${shortGnot(reimbEarmark.available)}` : 'Finance'}
            </span>
          </div>
          <small className="story-desk-limit">
            Earmark spent first · Partial approvals enabled
          </small>

          <div className="story-desk-meter">
            <div className="story-desk-meter-row">
              <span>This period</span>
              <span>{shortGnot(state.usage.reimbursements[0] ?? 0n)} / 0.50 GNOT</span>
            </div>
            <div className="story-desk-bar" aria-hidden>
              <span
                style={{
                  width: `${percentageOf(
                    String(state.usage.reimbursements[0] ?? 0n),
                    String(state.policies.reimbursements.periodCap),
                  )}%`,
                }}
              />
            </div>
          </div>

          <div className="story-people">
            {(['donor', 'clerk', 'finance'] as const).map((role) => {
              const member = RELEASE5_CAST[role]
              const acting = step.actorName === member.name
              const approved = role === 'finance' && reimbItem?.status === 'approved'
              return (
                <span
                  key={role}
                  className="story-person"
                  data-acting={acting || undefined}
                  data-approved={approved || undefined}
                >
                  <Avatar address={member.name} size={20} label={`${member.name}, ${member.role}`} />
                  <span>{member.name}</span>
                  {approved && (
                    <span className="story-person-check" title="Partial approval recorded">
                      <HugeiconsIcon icon={Tick02Icon} size={11} strokeWidth={2.6} aria-hidden />
                    </span>
                  )}
                </span>
              )
            })}
          </div>

          {step.kind === 'partial' && step.split ? (
            <div className="story-desk-status" data-tone="approved">
              <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2.4} color="#34d399" aria-hidden />
              <span>
                Approved 0.20 of 0.25 GNOT (“{step.split.note}”) · 0.05 GNOT back to earmark.
              </span>
            </div>
          ) : reimbItem?.status === 'reserved' ? (
            <div className="story-desk-status">
              <Icon name="clock" size={14} />
              <span>0.25 GNOT set aside · 0.25 earmark + 0.00 general</span>
            </div>
          ) : reimbItem?.paid ? (
            <div className="story-desk-status" data-tone="approved">
              <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2.4} color="#34d399" aria-hidden />
              <span>
                0.20 GNOT paid to CloudHost · {shortGnot(reimbEarmark.available)} GNOT free
              </span>
            </div>
          ) : reimbEarmark.funded > 0n ? (
            <div className="story-desk-status" data-tone="earmark">
              <Icon name="coins" size={14} />
              <span>Nora earmarked 0.30 GNOT for Reimbursements only.</span>
            </div>
          ) : null}
        </article>

        {/* Desk 3: Escalation (Approval Matrix + Freeze) */}
        <article
          className="story-desk"
          data-lane="optimistic"
          data-active={step.lane === 'escalation' || undefined}
          data-frozen={escPolicy.frozen || undefined}
          data-shake={(step.refused && step.lane === 'escalation') || undefined}
        >
          <div className="story-desk-head">
            <strong>Escalation</strong>
            <span className="story-desk-badge">
              {escPolicy.frozen ? (
                <>
                  <HugeiconsIcon icon={LockKeyIcon} size={11} strokeWidth={2.4} aria-hidden />
                  Frozen
                </>
              ) : (
                '3-tier matrix'
              )}
            </span>
          </div>
          <small className="story-desk-limit">
            Petty ≤ 0.04 · Standard ≤ 0.10 · Major &gt; 0.10 GNOT
          </small>

          {/* Compact 3-tier matrix strip */}
          <div className="r5-tiers" aria-label="Approval matrix tiers">
            <span className="r5-tier" data-active={step.escalation?.tier === 1 || undefined}>
              T1 · Petty
            </span>
            <span className="r5-tier" data-active={step.escalation?.tier === 2 || undefined}>
              T2 · Standard
            </span>
            <span
              className="r5-tier"
              data-active={step.escalation?.tier === 3 || undefined}
              data-escalated={step.escalation?.tier === 3 || undefined}
            >
              T3 · Major
            </span>
          </div>

          <div className="story-people">
            {(['requester', 'finance', 'reviewer1', 'reviewer2'] as const).map((role) => {
              const member = RELEASE5_CAST[role]
              const acting = step.lane === 'escalation' && step.actorName === member.name
              const voted =
                latestEsc &&
                ((role === 'finance' && latestEsc.financeVote === 'approved') ||
                  (role !== 'requester' && role !== 'finance' && latestEsc.votes[member.name] === 'approved'))
              const blocked = step.refused && step.lane === 'escalation' && role === 'requester'
              return (
                <span
                  key={role}
                  className="story-person"
                  data-acting={acting || undefined}
                  data-approved={voted || undefined}
                  data-blocked={blocked || undefined}
                >
                  <Avatar address={member.name} size={20} label={`${member.name}, ${member.role}`} />
                  <span>{member.name}</span>
                  {voted && (
                    <span className="story-person-check" title="Approved">
                      <HugeiconsIcon icon={Tick02Icon} size={11} strokeWidth={2.6} aria-hidden />
                    </span>
                  )}
                  {blocked && (
                    <span className="story-person-shield" title="Blocked by freeze">
                      <HugeiconsIcon icon={ShieldAlertIcon} size={11} strokeWidth={2.4} aria-hidden />
                    </span>
                  )}
                </span>
              )
            })}
          </div>

          {step.refused && step.lane === 'escalation' ? (
            <div className="story-desk-status" data-tone="blocked">
              <HugeiconsIcon icon={ShieldAlertIcon} size={15} strokeWidth={2} color="#fbbf24" aria-hidden />
              <span>0.04 GNOT stopped — Escalation is frozen.</span>
            </div>
          ) : step.freeze?.timelockWaiting ? (
            <div className="story-desk-status" data-tone="frozen">
              <Icon name="clock" size={14} />
              <span>Unfreeze queued · waiting for governance timelock.</span>
            </div>
          ) : escPolicy.frozen ? (
            <div className="story-desk-status" data-tone="frozen">
              <HugeiconsIcon icon={LockKeyIcon} size={14} strokeWidth={2.2} color="#38bdf8" aria-hidden />
              <span>
                {step.kind === 'collect'
                  ? 'Frozen, yet David still collected 0.08 GNOT.'
                  : 'Frozen instantly · new requests halted.'}
              </span>
            </div>
          ) : step.escalation?.tier === 3 ? (
            <div className="story-desk-status" data-tone={step.kind === 'approve' ? 'approved' : 'blocked'}>
              <HugeiconsIcon
                icon={step.kind === 'approve' ? Tick02Icon : ShieldAlertIcon}
                size={14}
                strokeWidth={2.3}
                color={step.kind === 'approve' ? '#34d399' : '#fbbf24'}
                aria-hidden
              />
              <span>
                {step.kind === 'approve'
                  ? 'Tier 3 met (Finance + 2 of 3) · 0.08 GNOT ready.'
                  : 'Anti-splitting: 0.16 GNOT exposure > 0.10 limit → Tier 3.'}
              </span>
            </div>
          ) : step.escalation?.tier === 2 ? (
            <div className="story-desk-status" data-tone={step.kind === 'approve' ? 'approved' : undefined}>
              <Icon name={step.kind === 'approve' ? 'check' : 'clock'} size={14} />
              <span>
                Tier 2 · 0.08 GNOT exposure ≤ 0.10 limit (Finance decides).
              </span>
            </div>
          ) : step.freeze?.timelockDone ? (
            <div className="story-desk-status" data-tone="approved">
              <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2.4} color="#34d399" aria-hidden />
              <span>Timelock finished · Escalation unfrozen.</span>
            </div>
          ) : null}
        </article>
      </div>

      {/* Featured Desk 4: AI Agent (appears once added in Beat 6) */}
      {agentPolicy && agentEarmark && (
        <article
          className="story-desk r5-agent-desk"
          data-lane="agent"
          data-active={step.lane === 'agent' || undefined}
          data-shake={(step.lane === 'agent' && (step.refused || step.kind === 'veto')) || undefined}
          aria-label="AI agent team desk"
        >
          <div className="story-desk-head">
            <div className="r5-agent-head-left">
              <strong>AI agent</strong>
              <span className="r5-agent-role-note">{RELEASE5_CAST.agent.note}</span>
            </div>
            <span className="story-desk-badge">
              Optimistic · {agentPolicy.optimistic?.challengeBlocks ?? 30}-block window
            </span>
          </div>
          <small className="story-desk-limit">
            Item cap {formatGnot(String(agentPolicy.itemCap))} · Period cap {formatGnot(String(agentPolicy.periodCap))} · Guardians: {agentPolicy.optimistic?.guardians.join(' & ')}
          </small>

          <div className="story-desk-meter">
            <div className="story-desk-meter-row">
              <span>Period cap used</span>
              <span>
                {shortGnot(agentUsed)} / {shortGnot(agentPolicy.periodCap)} GNOT
              </span>
            </div>
            <div className="story-desk-bar" aria-hidden>
              <span
                style={{
                  width: `${percentageOf(String(agentUsed), String(agentPolicy.periodCap))}%`,
                }}
              />
            </div>
          </div>

          <div className="r5-agent-row">
            <div className="story-people">
              {(['agent', 'guardian', 'guardian2', 'keeper'] as const).map((role) => {
                const member = RELEASE5_CAST[role]
                const acting = step.lane === 'agent' && step.actorName === member.name
                const blocked =
                  (step.refused && step.lane === 'agent' && role === 'agent') ||
                  (step.kind === 'veto' && role === 'guardian')
                const settled =
                  role === 'keeper' && Boolean(step.kind === 'settle' || step.agent?.windowDone)
                return (
                  <span
                    key={role}
                    className="story-person"
                    data-acting={acting || undefined}
                    data-approved={settled || undefined}
                    data-blocked={blocked || undefined}
                  >
                    <Avatar address={member.name} size={20} label={`${member.name}, ${member.role}`} />
                    <span>{member.name}</span>
                    {settled && (
                      <span className="story-person-check" title="Settled after review window">
                        <HugeiconsIcon icon={Tick02Icon} size={11} strokeWidth={2.6} aria-hidden />
                      </span>
                    )}
                    {blocked && (
                      <span
                        className="story-person-shield"
                        title={role === 'guardian' ? 'Guardian vetoed proposal' : 'Blocked by item cap'}
                      >
                        <HugeiconsIcon
                          icon={role === 'guardian' ? Shield01Icon : ShieldAlertIcon}
                          size={11}
                          strokeWidth={2.4}
                          aria-hidden
                        />
                      </span>
                    )}
                  </span>
                )
              })}
            </div>

            {step.agent?.evidenceHash && step.agent.evidenceShort && (
              <div
                className="r5-digest-chip"
                title={`Sample SHA-256 decision hash: ${step.agent.evidenceHash}`}
              >
                <span>{step.agent.evidenceLabel ?? 'Sample decision digest'}</span>
                <code>{step.agent.evidenceShort}</code>
              </div>
            )}
          </div>

          {step.refused && step.lane === 'agent' && step.spendCheck ? (
            <div className="story-desk-status" data-tone="blocked">
              <HugeiconsIcon icon={ShieldAlertIcon} size={15} strokeWidth={2} color="#fbbf24" aria-hidden />
              <span>
                {formatGnot(String(step.spendCheck.amount))} refused at the {formatGnot(String(step.spendCheck.itemRoom))} item cap. Nothing reserved.
              </span>
            </div>
          ) : step.kind === 'veto' && step.veto ? (
            <div className="story-desk-status" data-tone="blocked">
              <HugeiconsIcon icon={Shield01Icon} size={15} strokeWidth={2} color="#fbbf24" aria-hidden />
              <span>
                {step.veto.guardian} vetoed {formatGnot(String(step.veto.returnedAmount))} for {step.veto.payee}: &ldquo;{step.veto.reason}&rdquo; Hold returned to earmark.
              </span>
            </div>
          ) : step.kind === 'settle' ? (
            <div className="story-desk-status" data-tone="approved">
              <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2.4} color="#34d399" aria-hidden />
              <span>
                30-block review window ended. {step.actorName} settled {formatGnot(String(step.amount ?? 0n))} for CloudHost.
              </span>
            </div>
          ) : step.agent?.chapterComplete ? (
            <div className="r5-agent-end">
              <div className="r5-agent-end-stats" aria-label="AI agent earmark summary">
                <div>
                  <small>Funded</small>
                  <strong>{formatGnot(String(agentEarmark.funded))}</strong>
                </div>
                <div>
                  <small>Paid</small>
                  <strong>{formatGnot(String(agentEarmark.paid))}</strong>
                </div>
                <div>
                  <small>Free</small>
                  <strong>{formatGnot(String(agentEarmark.available))}</strong>
                </div>
                <div>
                  <small>Period used</small>
                  <strong>
                    {shortGnot(agentUsed)} / {shortGnot(agentPolicy.periodCap)} GNOT
                  </strong>
                </div>
              </div>
              <div className="r5-agent-end-foot">
                <span>CloudHost withdrew {formatGnot(String(agentEarmark.paid))}. General funds stayed untouched.</span>
                <Link href="/ai" className="story-cta-secondary r5-agent-cta">
                  Connect your AI <Icon name="arrow" size={14} />
                </Link>
              </div>
            </div>
          ) : step.kind === 'reserve' && step.lane === 'agent' ? (
            <div className="story-desk-status">
              <Icon name="clock" size={14} />
              <span>
                {formatGnot(String(step.amount ?? 0n))} held for {step.agent?.payee ?? 'payee'} · 30-block review window open.
              </span>
            </div>
          ) : step.kind === 'earmark' && step.lane === 'agent' ? (
            <div className="story-desk-status" data-tone="earmark">
              <Icon name="coins" size={14} />
              <span>Nora earmarked {formatGnot(String(agentEarmark.funded))} for the AI agent team.</span>
            </div>
          ) : (
            <div className="story-desk-status" data-tone="approved">
              <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2.4} color="#34d399" aria-hidden />
              <span>
                {agentPolicy.earmark.refunded > 0n
                  ? `${formatGnot(String(agentPayeePaid))} paid to CloudHost · ${formatGnot(String(agentPolicy.earmark.refunded))} redeemed by Nora`
                  : `${formatGnot(String(agentPayeePaid))} paid to CloudHost · ${formatGnot(String(agentEarmark.available))} free`}
              </span>
            </div>
          )}
        </article>
      )}

      {/* Payees + Funders Strip */}
      <div className="story-payees r5-payees" aria-label="Payees and donor redemptions">
        <div
          className="story-payee"
          data-paid={step.paidByPayee.cloudhost > 0n || undefined}
          data-active={(step.kind === 'collect' && step.actorName === RELEASE5_CAST.cloudhost.name) || undefined}
        >
          <div className="story-payee-id">
            <Avatar address={RELEASE5_CAST.cloudhost.name} size={28} label="CloudHost, Hosting vendor" />
            <span>
              <strong>CloudHost</strong>
              <small>{agentEarmark && agentEarmark.paid > 0n ? 'Reimb. + Agent' : 'Reimb. earmark'}</small>
            </span>
          </div>
          <div className="story-payee-amount">
            <CoinAmount value={String(step.paidByPayee.cloudhost)} />
          </div>
        </div>

        <div
          className="story-payee"
          data-paid={step.paidByPayee.david > 0n || undefined}
          data-active={(step.kind === 'collect' && step.actorName === RELEASE5_CAST.david.name) || undefined}
        >
          <div className="story-payee-id">
            <Avatar address={RELEASE5_CAST.david.name} size={28} label="David, Contractor" />
            <span>
              <strong>David</strong>
              <small>Escalation · General</small>
            </span>
          </div>
          <div className="story-payee-amount">
            <CoinAmount value={String(step.paidByPayee.david)} />
          </div>
        </div>

        <div
          className="story-payee"
          data-paid={step.redeemedByDonor.nora > 0n || undefined}
          data-active={(step.kind === 'redeem' && step.actorName === RELEASE5_CAST.donor.name) || undefined}
        >
          <div className="story-payee-id">
            <Avatar address={RELEASE5_CAST.donor.name} size={28} label="Nora, Earmark donor" />
            <span>
              <strong>Nora</strong>
              <small>{step.redeemedByDonor.nora > 0n ? 'Earmark redeemed' : 'Earmark donor'}</small>
            </span>
          </div>
          <div className="story-payee-amount">
            <CoinAmount value={String(step.redeemedByDonor.nora)} />
          </div>
        </div>
      </div>

      {/* Donor Receipt Panel (Beat 7 & Beat 8) */}
      {showDonorReceipt && noraStake && claireStake && (
        <div className="r5-receipts" role="region" aria-label="Donor receipts">
          <div
            className="r5-receipt-card"
            data-done={noraStakes.every((stake) => stake.redeemed > 0n) || undefined}
          >
            <div className="r5-receipt-head">
              <div className="story-payee-id">
                <Avatar address={RELEASE5_CAST.donor.name} size={26} label="Nora, Earmark donor" />
                <span>
                  <strong>Nora’s donor receipt</strong>
                  <small>
                    {noraStakes.length > 1 ? 'Reimbursements & AI agent earmarks' : 'Reimbursements earmark'}
                  </small>
                </span>
              </div>
              <span
                className="r5-receipt-pill"
                data-redeemed={noraStakes.every((stake) => stake.redeemed > 0n) || undefined}
              >
                {noraStakes.every((stake) => stake.redeemed > 0n) ? 'Redeemed' : 'Redeemable'}
              </span>
            </div>
            <div className="r5-receipt-stakes">
              {noraStakes.map((stake) => (
                <div key={stake.earmark || 'general'} className="r5-receipt-stake">
                  {noraStakes.length > 1 && (
                    <span className="r5-receipt-stake-label">
                      {stake.earmark === 'agent' ? 'AI agent earmark' : 'Reimbursements earmark'}
                    </span>
                  )}
                  <dl className="r5-receipt-grid">
                    <div>
                      <dt>Gave</dt>
                      <dd>{formatGnot(String(stake.gave))}</dd>
                    </div>
                    <div>
                      <dt>Spent from earmark</dt>
                      <dd>{formatGnot(String(stake.spentFromShare))}</dd>
                    </div>
                    <div>
                      <dt>{stake.redeemed > 0n ? 'Came back' : 'Left to redeem'}</dt>
                      <dd className="r5-receipt-return">
                        {formatGnot(String(stake.redeemed > 0n ? stake.redeemed : stake.estimate))}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
          </div>

          <div className="r5-receipt-card" data-done={claireStake.redeemed > 0n || undefined}>
            <div className="r5-receipt-head">
              <div className="story-payee-id">
                <Avatar address={RELEASE5_CAST.sponsor.name} size={26} label="Claire, Treasurer" />
                <span>
                  <strong>Claire’s treasurer receipt</strong>
                  <small>General fund</small>
                </span>
              </div>
              <span className="r5-receipt-pill" data-redeemed={claireStake.redeemed > 0n || undefined}>
                {claireStake.redeemed > 0n ? 'Redeemed' : 'Redeemable'}
              </span>
            </div>
            <dl className="r5-receipt-grid">
              <div>
                <dt>Gave</dt>
                <dd>{formatGnot(String(claireStake.gave))}</dd>
              </div>
              <div>
                <dt>Spent from general</dt>
                <dd>{formatGnot(String(claireStake.spentFromShare))}</dd>
              </div>
              <div>
                <dt>{claireStake.redeemed > 0n ? 'Came back' : 'Left to redeem'}</dt>
                <dd className="r5-receipt-return">
                  {formatGnot(String(claireStake.redeemed > 0n ? claireStake.redeemed : claireStake.estimate))}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* Beat 8 Wrap-Up Summary */}
      {step.kind === 'summary' && (
        <div className="story-summary" role="region" aria-label="Releases 5–6 run summary">
          <div className="story-summary-stats">
            <div className="story-summary-stat">
              <small>Paid to payees</small>
              <strong><CoinAmount value={String(step.paidByPayee.cloudhost + step.paidByPayee.david)} /></strong>
            </div>
            <div className="story-summary-stat">
              <small>Returned to funders</small>
              <strong><CoinAmount value={String(step.redeemedByDonor.nora + step.redeemedByDonor.claire)} /></strong>
            </div>
            <div className="story-summary-stat">
              <small>Requests stopped</small>
              <strong>
                {step.blockedCount} refused{step.vetoCount > 0 ? ` · ${step.vetoCount} vetoed` : ''}
              </strong>
            </div>
          </div>

          <ul className="story-summary-rules">
            {RELEASE5_SUMMARY_RULES.map((item) => (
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
            <button type="button" className="story-cta-secondary" onClick={onSwitchToCore}>
              Watch the shared fund story
            </button>
            <Link href="/ai" className="story-cta-secondary">
              Connect your AI <Icon name="arrow" size={15} />
            </Link>
            <Link href={LIVE_PROGRAM_URL} className="story-cta-secondary">
              See a real fund on Onyx <Icon name="external" size={15} />
            </Link>
          </div>
        </div>
      )}
    </section>
  )
}
