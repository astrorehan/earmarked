'use client'

// One ledger, taken apart: the live showcase fund as a single bar with numbered pins, and a key beside it. Pointing at
// a key row (or tapping it) lights its part of the bar and its pin; pointing at a part of the bar lights its row.
import { useState, type CSSProperties } from 'react'
import { LIVE_CHAIN, LIVE_LABEL, LIVE_PLACE, LIVE_PROGRAM } from '@/components/landing/live-program'
import { formatAmount } from '@/lib/budget'
import { RichText } from './rich-text'

type PartId = 'funded' | 'available' | 'floor' | 'reserved' | 'claimable' | 'paid'

const { funded, available, reserved, paid } = LIVE_PROGRAM.balance
const claimable = '0'
const floor = LIVE_PROGRAM.reserveFloor
const free = (BigInt(available) - BigInt(floor)).toString()

const PARTS: { id: PartId; title: string; amount: string; text: string }[] = [
  {
    id: 'funded',
    title: 'Funded',
    amount: funded,
    text: 'Everything paid in: the opening deposit and every `Fund` top-up, general or earmarked. It never shrinks.',
  },
  {
    id: 'available',
    title: 'Available',
    amount: available,
    text: 'Free to reserve within each lane’s caps. Here 330,000 of it is earmarked for Reimbursements and the AI agent, so only those lanes can use it. A hold takes from it; a rejection, cancellation or expiry gives back.',
  },
  {
    id: 'floor',
    title: 'Reserve floor',
    amount: floor,
    text: 'The part of Available that only a `canBreachFloor` lane may use. Here it is kept for Emergency.',
  },
  {
    id: 'reserved',
    title: 'Reserved',
    amount: reserved,
    text: 'Held for items awaiting their decision, such as Milestone #1 with one of two votes in. Approval moves it on.',
  },
  {
    id: 'claimable',
    title: 'Claimable',
    amount: claimable,
    text: 'Approved and owed. It leaves when the recipient calls `Withdraw`, even after the program closes.',
  },
  {
    id: 'paid',
    title: 'Paid',
    amount: paid,
    text: 'Gone from the treasury in a withdrawal: the AI agent’s proposal #1, collected by its payee. Final.',
  },
]

const share = (value: string) => `${(Number(value) / Number(funded)) * 100}%`

/** The bar, left to right: what has left, what is held, what is free, and the protected floor at the end. */
const SEGMENTS: { id: PartId; value: string; pin: number }[] = [
  { id: 'paid', value: paid, pin: 6 },
  { id: 'reserved', value: reserved, pin: 4 },
  { id: 'available', value: free, pin: 2 },
  { id: 'floor', value: floor, pin: 3 },
]

const number = (id: PartId) => PARTS.findIndex((part) => part.id === id) + 1

export function LedgerAnatomy() {
  const [hovered, setHovered] = useState<PartId | null>(null)
  const [pinned, setPinned] = useState<PartId | null>(null)
  const lit = hovered ?? pinned
  const on = (id: PartId) => lit === id || (lit === 'available' && id === 'floor') || lit === 'funded' || undefined

  return (
    <section className="docs-anatomy below-fold" aria-labelledby="anatomy-title">
      <div className="docs-anatomy-head">
        <p className="docs-kicker">/ One ledger</p>
        <h2 className="docs-heading" id="anatomy-title">Every ugnot sits in exactly one place.</h2>
        <p>
          Fund #{LIVE_PROGRAM.id} on {LIVE_PLACE}, as it stood at block {formatAmount(LIVE_PROGRAM.snapshotHeight)}. Point at a part to see
          what moves money in and out of it.
        </p>
      </div>

      <div className="la-grid">
        <figure className="la-figure">
          <div className="la-stage" data-lit={lit ?? undefined}>
            <div className="la-card">
              <div className="la-card-top">
                <span>
                  <span className="la-card-title">{LIVE_PROGRAM.title}</span>
                  <span className="la-card-sub mono">{LIVE_LABEL} Fund #{LIVE_PROGRAM.id} · {LIVE_CHAIN}</span>
                </span>
                <span className="la-pin" data-on={on('funded')} aria-hidden>1</span>
              </div>
              <p className="la-total">
                <span className="text-amount">{formatAmount(funded)}</span>
                <span className="mono">ugnot funded</span>
              </p>

              <div className="la-bar" aria-hidden>
                {SEGMENTS.map((segment) => (
                  <span
                    key={segment.id}
                    className={`la-seg la-seg-${segment.id}`}
                    data-on={on(segment.id)}
                    style={{ '--w': share(segment.value) } as CSSProperties}
                    onPointerEnter={() => setHovered(segment.id === 'floor' ? 'floor' : segment.id)}
                    onPointerLeave={() => setHovered(null)}
                  >
                    <span className="la-pin" data-on={on(segment.id)}>{segment.pin}</span>
                  </span>
                ))}
              </div>

              <dl className="la-legend">
                {(['available', 'reserved', 'claimable', 'paid'] as const).map((id) => {
                  const part = PARTS.find((item) => item.id === id)!
                  return (
                    <div key={id} data-on={on(id)} className={`la-legend-${id}`}>
                      <dt>
                        <span className="la-dot" aria-hidden />
                        {part.title}
                        {id === 'claimable' && <span className="la-pin la-pin-inline" data-on={on(id)} aria-hidden>5</span>}
                      </dt>
                      <dd className="text-amount">{formatAmount(part.amount)}</dd>
                    </div>
                  )
                })}
              </dl>

              <p className="la-equation mono" data-on={lit === 'funded' || undefined}>
                <span>{formatAmount(funded)}</span> = <span>{formatAmount(available)}</span> + <span>{formatAmount(reserved)}</span> +{' '}
                <span>{claimable}</span> + <span>{formatAmount(paid)}</span>
              </p>
            </div>
          </div>
          <figcaption className="la-caption mono">Funded = Available + Reserved + Claimable + Paid, checked after every call</figcaption>
        </figure>

        <ol className="la-key">
          {PARTS.map((part) => (
            <li key={part.id}>
              <button
                type="button"
                className="la-row"
                data-on={lit === part.id || undefined}
                aria-pressed={pinned === part.id}
                onPointerEnter={() => setHovered(part.id)}
                onPointerLeave={() => setHovered(null)}
                onFocus={() => setHovered(part.id)}
                onBlur={() => setHovered(null)}
                onClick={() => setPinned(pinned === part.id ? null : part.id)}
              >
                <span className="la-row-num">{String(number(part.id)).padStart(2, '0')}</span>
                <span className="la-row-body">
                  <span className="la-row-title">
                    {part.title}
                    <span className="la-row-amount mono">{formatAmount(part.amount)}</span>
                  </span>
                  <span className="la-row-text"><RichText text={part.text} /></span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
