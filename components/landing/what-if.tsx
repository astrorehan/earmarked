'use client'

// "What if a request doesn't fit?": requests against v2 Program 1 as it stood on Onyx, on one stage. Pick a case:
// the request lands on the water as a notice, Earmarked answers with the rule the treasury enforces, and the lane card
// shows the three limits it was checked against. Every case shares one grid cell, so the stage keeps its height.
import Link from 'next/link'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { EarmarkedMark } from '@/components/brand-mark'
import { evaluateRecorded, RECORDED_LANES } from '@/components/check/recorded'
import { Icon, PolicyTile } from '@/components/ui'
import { DEMO, formatAmount, POLICIES, spendingCheckURL, type Lane } from '@/lib/budget'
import { SPEND_LIMITS } from '@/lib/spending'
import { Ambient } from './ambient'
import { LIVE_PROGRAM, LIVE_PROGRAM_URL } from './live-program'

const ADVANCE_MS = 5600

type Case = { title: string; amount: string; lane: Lane; protect?: boolean; reply: string }

const GROUPS: { title: string; kind: 'fits' | 'refused'; cases: Case[] }[] = [
  {
    title: 'Requests that fit',
    kind: 'fits',
    cases: [
      {
        title: 'A 100,000 ugnot expense',
        amount: '100000',
        lane: 'reimbursements',
        reply: 'It fits the 300,000 item cap, the 200,000 left in this period and the 100,000 left in the pool. The funds stay reserved until the finance officer decides.',
      },
      {
        title: 'A 60,000 ugnot milestone',
        amount: '60000',
        lane: 'maintenance',
        reply: 'The milestone fits every limit. The funds stay reserved until two of the three reviewers approve it.',
      },
    ],
  },
  {
    title: 'Requests the treasury refuses',
    kind: 'refused',
    cases: [
      {
        title: 'An expense bigger than the pool',
        amount: '200000',
        lane: 'reimbursements',
        reply: 'The bill fits both reimbursement limits, but only 100,000 ugnot is left in the shared pool, so the treasury refuses the hold.',
      },
      {
        title: 'An expense over the item cap',
        amount: '350000',
        lane: 'reimbursements',
        reply: 'One reimbursement can’t exceed 300,000 ugnot in this lane. The treasury refuses the hold and nothing moves.',
      },
      {
        title: 'A milestone over its period budget',
        amount: '250000',
        lane: 'maintenance',
        reply: 'Maintenance already reserved 600,000 of its 800,000 period budget, so only 200,000 can be reserved this period.',
      },
      {
        title: 'A milestone that would touch the reserve',
        amount: '100000',
        lane: 'maintenance',
        protect: true,
        reply: 'With the reserve floor on, the last 100,000 ugnot stays set aside for the Emergency lane. Routine lanes can’t reserve it.',
      },
    ],
  },
]

const CASES = GROUPS.flatMap((group) => group.cases.map((item) => {
  const check = evaluateRecorded(BigInt(item.amount), item.lane, item.protect ?? false)
  return { ...item, kind: group.kind, check }
}))
// Where each group's cases start in CASES.
const STARTS = GROUPS.map((_, index) => GROUPS.slice(0, index).reduce((sum, group) => sum + group.cases.length, 0))
const FIRST_REFUSAL = STARTS[1]

export function WhatIfSection() {
  const ref = useRef<HTMLElement>(null)
  const [seen, setSeen] = useState(false)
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
    const observer = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), { threshold: 0.25 })
    observer.observe(element)
    return () => {
      media.removeEventListener('change', sync)
      observer.disconnect()
    }
  }, [])

  function choose(index: number) {
    setActive(index)
    setAuto(false)
  }

  return (
    <section ref={ref} id="what-if" className="wrap landing-section wi ambient-host" data-seen={seen || undefined} aria-labelledby="what-if-title">
      <Ambient place="what-if" />
      <div className="wi-head">
        <p className="label-mono">/ Recorded on Onyx · v2 Program #{DEMO.program} · Block {formatAmount(DEMO.block)}</p>
        <h2 id="what-if-title" className="text-title">What if a request doesn’t fit?</h2>
        <p className="wi-sub">
          Every hold is checked against its lane’s item cap, its period budget and the shared balance. Pick a request to
          see what the treasury did with the fund as it stood on Onyx.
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
                        {on && auto && seen && !reduced && (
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
              const lane = RECORDED_LANES[item.lane]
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
                    <span className="wi-event-icon"><PolicyTile lane={item.lane} /></span>
                    <span>
                      <strong>{lane.submitter}</strong> requests {formatAmount(item.amount)} ugnot for a {lane.request}
                      {item.protect ? ' · reserve floor on' : ''}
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
                      <span className="wi-card-label">{POLICIES[item.lane].title} lane</span>
                      <span className="wi-badge" data-tone={check.allowed ? 'ok' : 'stop'}>
                        <Icon name={check.allowed ? 'check' : 'close'} size={12} strokeWidth={2} />
                        {check.allowed ? 'Reserved' : 'Refused'}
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
                    <Link className="wi-open fx-arrow" href={spendingCheckURL(item.amount, item.lane, item.protect ?? false)} tabIndex={on ? undefined : -1}>
                      Open this check <Icon name="arrow" size={14} />
                    </Link>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div className="wi-actions">
        <Link href={spendingCheckURL('200000')} className="button button-large button-pill fx-shine fx-arrow wi-try">
          Try your own amount <Icon name="arrow" />
        </Link>
        <Link href={LIVE_PROGRAM_URL} className="quiet-link fx-arrow">
          Open live Fund #{LIVE_PROGRAM.id} <Icon name="arrow" size={16} />
        </Link>
      </div>
    </section>
  )
}
