'use client'

// "What if a request doesn't fit?": five requests against the live showcase fund on one stage. Pick a case:
// the request lands on the water as a notice, Earmarked answers with the rule the treasury enforces, and the card
// shows the on-chain limits it was checked against. Every case shares one grid cell, so the stage keeps its height.
import Link from 'next/link'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { EarmarkedMark } from '@/components/brand-mark'
import { Icon, PolicyTile } from '@/components/ui'
import { formatAmount, formatGnot, policyInfo, type SpendConstraint } from '@/lib/budget'
import { SPEND_LIMITS } from '@/lib/spending'
import { Ambient } from './ambient'
import { LIVE_CHAIN, LIVE_FREE_BALANCE, LIVE_PLACE, LIVE_PROGRAM, LIVE_PROGRAM_URL, LIVE_SPENDING_CHECK_URL, liveCheckURL } from './live-program'

const ADVANCE_MS = 5600

type LiveLaneKey = keyof typeof LIVE_PROGRAM.lanes

type Case = {
  title: string
  amount: string
  lane: LiveLaneKey
  actor: string
  request: string
  reply: string
}

// Every figure in a reply comes from the live snapshot, so the copy and the limits card always agree.
const { lanes: LANES, reserveFloor: FLOOR } = LIVE_PROGRAM
const REIMBURSEMENTS_FROM_GENERAL = (300_000n - BigInt(LANES.reimbursements.earmarkFree)).toString()

const GROUPS: { title: string; kind: 'fits' | 'refused'; cases: Case[] }[] = [
  {
    title: 'Requests that fit',
    kind: 'fits',
    cases: [
      {
        title: 'Reimbursements asks 0.30 GNOT',
        amount: '300000',
        lane: 'reimbursements',
        actor: 'Submitter',
        request: 'ops reimbursement',
        reply:
          `Passes. Treasury draws ${formatGnot(LANES.reimbursements.earmarkFree)} (${formatAmount(LANES.reimbursements.earmarkFree)} ugnot) from the Reimbursements earmark first, then ${formatGnot(REIMBURSEMENTS_FROM_GENERAL)} (${formatAmount(REIMBURSEMENTS_FROM_GENERAL)} ugnot) from general funds above the floor. The hold waits for the finance approver.`,
      },
      {
        title: 'Emergency asks 0.15 GNOT',
        amount: '150000',
        lane: 'emergency',
        actor: 'Emergency responder',
        request: 'urgent proposal',
        reply:
          `Passes. Routine teams stop at ${formatGnot(LIVE_FREE_BALANCE)} above the floor, but Emergency may draw into the ${formatGnot(FLOOR)} reserve floor. A guardian can still veto during the challenge window.`,
      },
    ],
  },
  {
    title: 'Requests the treasury refuses',
    kind: 'refused',
    cases: [
      {
        title: 'Maintenance asks 0.30 GNOT (earmarked elsewhere)',
        amount: '300000',
        lane: 'maintenance',
        actor: 'Maintainer',
        request: 'milestone',
        reply:
          `Refused (earmarked_elsewhere). The fund holds ${formatGnot(LIVE_PROGRAM.balance.available)} free, but ${formatGnot(LIVE_PROGRAM.earmarkedFree)} is earmarked for Reimbursements and the AI agent. Maintenance can reserve at most ${formatGnot(LIVE_FREE_BALANCE)}.`,
      },
      {
        title: 'Maintenance asks 0.15 GNOT (reserve floor)',
        amount: '150000',
        lane: 'maintenance',
        actor: 'Maintainer',
        request: 'milestone',
        reply:
          `Refused (reserve_floor). General funds hold ${formatGnot(LIVE_PROGRAM.generalFree)}, but ${formatGnot(FLOOR)} is locked as the reserve floor for Emergency, leaving ${formatGnot(LIVE_FREE_BALANCE)} free for routine teams.`,
      },
      {
        title: 'AI agent asks 0.08 GNOT (item cap)',
        amount: '80000',
        lane: 'agent',
        actor: 'AI agent',
        request: 'agent proposal',
        reply:
          `Refused (item_cap). Even with ${formatGnot(LANES.agent.earmarkFree)} free in its own earmark, the agent team’s cap is ${formatGnot(LANES.agent.itemCap)} (${formatAmount(LANES.agent.itemCap)} ugnot) per request. The chain stops it before anything moves.`,
      },
    ],
  },
]

function evaluateLiveCase(laneKey: LiveLaneKey, rawAmount: string) {
  const amount = BigInt(rawAmount)
  const lane = LIVE_PROGRAM.lanes[laneKey]
  const itemRoom = BigInt(lane.itemCap)
  const periodCap = BigInt(lane.periodCap)
  const used = BigInt(lane.used)
  const periodRoom = periodCap > used ? periodCap - used : 0n
  const earmarkRoom = BigInt(lane.earmarkFree)
  const generalAvailable = BigInt(LIVE_PROGRAM.generalFree)
  const reserveFloor = BigInt(LIVE_PROGRAM.reserveFloor)
  const generalRoom = lane.canBreachFloor
    ? generalAvailable
    : generalAvailable > reserveFloor ? generalAvailable - reserveFloor : 0n
  const elsewhereEarmarked = BigInt(LIVE_PROGRAM.earmarkedFree) - earmarkRoom
  const rawAvailable = earmarkRoom + generalAvailable
  const poolRoom = earmarkRoom + generalRoom
  const protectedPool = reserveFloor > 0n && !lane.canBreachFloor
  const poolKey: SpendConstraint = protectedPool
    ? 'reserve_floor'
    : elsewhereEarmarked > 0n ? 'earmarked_elsewhere' : 'shared_balance'

  const limits: { key: SpendConstraint; room: bigint }[] = [
    { key: 'item_cap', room: itemRoom },
    { key: 'period_cap', room: periodRoom },
    ...(protectedPool
      ? [{ key: (elsewhereEarmarked > 0n ? 'earmarked_elsewhere' : 'shared_balance') as SpendConstraint, room: rawAvailable }]
      : []),
    { key: poolKey, room: poolRoom },
  ]

  const maxAllowed = [itemRoom, periodRoom, poolRoom].reduce((low, val) => (val < low ? val : low))
  let bindingConstraint: SpendConstraint | null = null
  if (amount > maxAllowed) {
    if (maxAllowed === itemRoom) bindingConstraint = 'item_cap'
    else if (maxAllowed === periodRoom) bindingConstraint = 'period_cap'
    else if (amount <= rawAvailable) bindingConstraint = 'reserve_floor'
    else if (amount - rawAvailable <= elsewhereEarmarked) bindingConstraint = 'earmarked_elsewhere'
    else bindingConstraint = 'shared_balance'
  }
  const tightest = limits.reduce((low, entry) => (entry.room < low.room ? entry : low))

  return {
    allowed: amount > 0n && bindingConstraint === null,
    shortfall: amount > maxAllowed ? amount - maxAllowed : 0n,
    highlight: bindingConstraint ?? tightest.key,
    bindingConstraint,
    limits,
  }
}

const CASES = GROUPS.flatMap((group) =>
  group.cases.map((item) => {
    const check = evaluateLiveCase(item.lane, item.amount)
    return { ...item, kind: group.kind, check }
  }),
)

// Where each group's cases start in CASES.
const STARTS = GROUPS.map((_, index) => GROUPS.slice(0, index).reduce((sum, group) => sum + group.cases.length, 0))
const FIRST_REFUSAL = STARTS[1]

export function WhatIfSection() {
  const ref = useRef<HTMLElement>(null)
  const [seen, setSeen] = useState(false)
  const [inView, setInView] = useState(false)
  const [active, setActive] = useState(FIRST_REFUSAL)
  const [auto, setAuto] = useState(true)
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduced(media.matches)
    sync()
    media.addEventListener('change', sync)
    const element = ref.current
    if (!element) return () => media.removeEventListener('change', sync)
    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting)
        if (entry.isIntersecting) setSeen(true)
      },
      { threshold: 0.08 },
    )
    observer.observe(element)
    return () => {
      media.removeEventListener('change', sync)
      observer.disconnect()
    }
  }, [])

  function choose(index: number) {
    setSeen(true)
    setActive(index)
    setAuto(false)
  }

  return (
    <section ref={ref} id="what-if" className="wrap landing-section wi ambient-host below-fold" data-seen={seen || undefined} aria-labelledby="what-if-title">
      <Ambient place="what-if" />
      <div className="wi-head">
        <p className="label-mono">
          / Live on {LIVE_PLACE} · Fund #{LIVE_PROGRAM.id} · snapshot block {formatAmount(LIVE_PROGRAM.snapshotHeight)}
        </p>
        <h2 id="what-if-title" className="text-title">What if a request doesn’t fit?</h2>
        <p className="wi-sub">
          Every hold is checked on-chain against earmarks, the reserve floor, the team’s item cap and its period
          budget. Pick a request from {LIVE_PROGRAM.title} to see what {LIVE_CHAIN} enforces before anything moves.
        </p>
      </div>

      <div className="wi-body">
        <div className="wi-pick">
          {GROUPS.map((group, groupIndex) => (
            <div key={group.kind} className="wi-group" role="group" aria-labelledby={`wi-${group.kind}`}>
              <p id={`wi-${group.kind}`} className="wi-group-title">{group.title}</p>
              <ul className="wi-list" role="list">
                {group.cases.map((item, caseIndex) => {
                  const index = STARTS[groupIndex] + caseIndex
                  const on = index === active
                  return (
                    <li key={item.title}>
                      <button
                        type="button"
                        className="wi-case"
                        data-kind={group.kind}
                        aria-pressed={on}
                        aria-controls="wi-stage"
                        onClick={() => choose(index)}
                      >
                        <span className="wi-case-mark" aria-hidden />
                        {item.title}
                        {on && auto && inView && !reduced && (
                          <span
                            key={`progress-${index}`}
                            className="wi-progress"
                            style={{ '--wi-duration': `${ADVANCE_MS}ms` } as CSSProperties}
                            onAnimationEnd={() => setActive((current) => (current + 1) % CASES.length)}
                            aria-hidden
                          />
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>

        <div id="wi-stage" className="wi-stage">
          <div className="wi-stage-art" aria-hidden />
          <div className="wi-stage-grain" aria-hidden />
          <div className="wi-scenes">
            {CASES.map((item, index) => {
              const on = index === active
              const laneSpec = LIVE_PROGRAM.lanes[item.lane]
              const info = policyInfo(item.lane, laneSpec.kind)
              const { check } = item
              return (
                <div
                  key={item.title}
                  className={`wi-scene${on ? ' is-on' : ''}`}
                  data-kind={item.kind}
                  aria-hidden={!on}
                  aria-live={on ? 'polite' : undefined}
                  inert={!on}
                >
                  <p className="wi-event glass-pane">
                    <span className="wi-event-icon"><PolicyTile lane={item.lane} kind={laneSpec.kind} /></span>
                    <span>
                      <strong>{item.actor}</strong> requests {formatGnot(item.amount)} ({formatAmount(item.amount)} ugnot) for {/^[aeiou]/i.test(item.request) ? 'an' : 'a'} {item.request}
                    </span>
                  </p>
                  <div className="wi-reply">
                    <div className="wi-from">
                      <span className="wi-avatar"><EarmarkedMark size={22} /></span>
                      <span className="wi-name">Earmarked</span>
                    </div>
                    <p className="wi-text glass-pane">{item.reply}</p>
                  </div>
                  <div className="wi-card glass-pane" style={{ '--tilt': index % 2 ? '1.1deg' : '-0.9deg' } as CSSProperties}>
                    <div className="wi-card-top">
                      <span className="wi-card-label">
                        {info.title} team{check.bindingConstraint ? ` · ${check.bindingConstraint}` : ''}
                      </span>
                      <span className="wi-badge" data-tone={check.allowed ? 'ok' : 'stop'}>
                        <Icon name={check.allowed ? 'check' : 'close'} size={12} strokeWidth={2} />
                        {check.allowed ? 'Passes' : 'Refused'}
                      </span>
                    </div>
                    <p className="wi-big">
                      <span className="wi-num">{formatAmount((check.allowed ? BigInt(item.amount) : check.shortfall).toString())}</span>
                      <span className="wi-unit">{check.allowed ? 'ugnot reserved' : 'ugnot short'}</span>
                    </p>
                    <ul className="wi-limits" role="list">
                      {check.limits.map(({ key, room }) => {
                        const over = BigInt(item.amount) > room
                        return (
                          <li key={key} data-over={over || undefined} data-first={key === check.highlight || undefined}>
                            <span>{SPEND_LIMITS[key].label}</span>
                            <span className="mono">{formatAmount(room.toString())}</span>
                            <Icon name={over ? 'close' : 'tick'} size={13} strokeWidth={2.2} />
                          </li>
                        )
                      })}
                    </ul>
                    <a
                      className="wi-open fx-arrow"
                      href={liveCheckURL(item.lane, item.amount)}
                      target="_blank"
                      rel="noreferrer"
                      tabIndex={on ? undefined : -1}
                    >
                      Verify on {LIVE_CHAIN} <Icon name="external" size={14} />
                    </a>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div className="wi-actions">
        <Link href={LIVE_SPENDING_CHECK_URL} className="button button-large button-pill fx-shine fx-arrow wi-try">
          Run a live spend check <Icon name="arrow" />
        </Link>
        <Link href={LIVE_PROGRAM_URL} className="quiet-link fx-arrow">
          Open live Fund #{LIVE_PROGRAM.id} <Icon name="arrow" size={16} />
        </Link>
      </div>
    </section>
  )
}
