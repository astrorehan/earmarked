'use client'

import Link from 'next/link'
import { useLayoutEffect, useRef, useState } from 'react'
import { Avatar } from '@/components/avatar'
import { Scene } from '@/components/landing/use-case-scene'
import { Icon } from '@/components/ui'
import { formatGnot } from '@/lib/budget'
import { aggregateLedger, checkLaneSpend, type EarmarkFundState } from '@/lib/earmark-model'
import { buildGuidedDemo } from '@/lib/guided-demo'
import { Medallion } from '../medallion'
import { useTreasury } from '../workspace'
import '@/components/landing/use-cases.css'
import styles from './guided-demo.module.css'

const demo = buildGuidedDemo()
const money = (amount: bigint) => formatGnot(String(amount))
const gift = demo.funded.policies.reimbursements.earmark.ledger.funded
const remaining = demo.paid.policies.reimbursements.earmark.ledger.available
const screens = [
  { name: 'open', step: 1, title: 'You’re the treasurer', fund: demo.opening, action: 'Meet the donor' },
  { name: 'donation', step: 2, title: `Nora adds ${money(gift)}`, fund: demo.funded, action: 'Review a request' },
  { name: 'question', step: 3, title: `Can Maintenance spend ${money(demo.request.amount)}?`, fund: demo.funded, action: null },
  { name: 'result', step: 3, title: 'The fund blocks the request', fund: demo.funded, action: 'Review a bill' },
  { name: 'bill', step: 4, title: 'A bill for Reimbursements', fund: demo.funded, action: `Approve ${money(demo.bill.amount)}` },
  { name: 'payment', step: 4, title: 'CloudHost got paid', fund: demo.paid, action: 'Close the fund' },
  { name: 'close', step: 5, title: 'The leftovers go back', fund: demo.settled, action: null },
] as const

const topics = [
  { chapter: 'agent', title: 'AI spending limits', mark: 'agent' },
  { chapter: 'matrix', title: 'Approval rules', mark: 'escalation' },
  { chapter: 'freeze', title: 'Freezing a team', mark: 'custom' },
] as const

function FundBalance({ fund }: { fund: EarmarkFundState }) {
  const closed = fund.status === 'closed'
  const ledger = aggregateLedger(fund)
  const earmark = fund.policies.reimbursements.earmark.ledger.available
  const amounts = closed ? [
    { label: 'Returned to you', amount: demo.sponsorRefund, color: 'mint' },
    { label: 'Returned to Nora', amount: demo.donorRefund, color: 'violet' },
    { label: 'Paid to CloudHost', amount: demo.bill.amount, color: 'gold' },
  ] : [
    { label: 'Shared by both teams', amount: fund.general.ledger.available - fund.reserveFloor, color: 'mint' },
    { label: 'Emergency reserve', amount: fund.reserveFloor, color: 'gold' },
    ...(earmark ? [{ label: 'Reimbursements only', amount: earmark, color: 'violet' }] : []),
  ]
  const total = closed ? ledger.paid : ledger.available

  return (
    <div className={styles.balance} role="region" aria-label="Community fund">
      <div className={styles.art}>
        <Scene name="team" lit={closed ? 2 : 3} payout={fund === demo.paid ? 1 : 0} />
        <div className={styles.figure} aria-live="polite" aria-atomic="true">
          <span>{closed ? 'Total distributed' : 'Fund balance'}</span>
          <strong key={String(total)}>{money(total).split(' ')[0]} <small>GNOT</small></strong>
        </div>
      </div>
      <div className={styles.breakdown}>
        <div className={styles.bar} aria-hidden>
          {amounts.map(({ color, amount }) => (
            <span key={color} data-color={color} style={{ flexGrow: Number(amount) }} />
          ))}
        </div>
        <dl>
          {amounts.map(({ label, color, amount }) => (
            <div key={color} data-color={color}>
              <dt>{label}</dt>
              <dd>{money(amount)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}

/** Only a spending check. Moving the slider never reserves money or changes the next step. */
function TryAmount() {
  const [amount, setAmount] = useState(demo.request.amount)
  const check = checkLaneSpend(demo.funded, 'maintenance', amount)
  return (
    <div className={styles.trial}>
      <label>
        <span>Try another amount <strong>{money(amount)}</strong></span>
        <input
          type="range"
          aria-label="Maintenance request"
          min={10_000}
          max={Number(demo.request.itemRoom)}
          step={10_000}
          value={Number(amount)}
          aria-valuetext={money(amount)}
          onChange={(event) => setAmount(BigInt(event.target.value))}
        />
      </label>
      <p role="status" data-allowed={check.allowed}>
        <Icon name={check.allowed ? 'check' : 'shieldAlert'} size={17} />
        {check.allowed
          ? 'Fits the budget. Two reviewers still need to agree.'
          : `Over the limit by ${money(check.shortfall)}.`}
      </p>
    </div>
  )
}

export function GuidedDemo({ onExplore }: { onExplore: (chapter: string) => void }) {
  const { href, id } = useTreasury()
  const [index, setIndex] = useState(0)
  const [predictedYes, setPredictedYes] = useState(false)
  const { name, step, title, fund, action } = screens[index]
  const heading = useRef<HTMLHeadingElement>(null)
  const card = useRef<HTMLElement>(null)
  const navigated = useRef(false)

  function go(next: number) {
    navigated.current = true
    setIndex(next)
  }

  useLayoutEffect(() => {
    if (!navigated.current) return
    heading.current?.focus({ preventScroll: true })
    const panel = card.current
    if (!panel) return
    const bounds = panel.getBoundingClientRect()
    const bottom = document.querySelector('.ws-dock')?.getBoundingClientRect().top || window.innerHeight
    if (bounds.top < 60 || bounds.bottom > bottom) panel.scrollIntoView({ behavior: 'instant' })
  }, [index])

  return (
    <div className={styles.guide}>
      <section className={styles.card} aria-label="Guided demo" ref={card}>
        <FundBalance fund={fund} />
        <div className={styles.lesson}>
          <div className={styles.progress}>
            <span aria-live="polite">Step {step} of 5</span>
            <div aria-hidden>
              {[1, 2, 3, 4, 5].map((n) => <i key={n} data-active={n <= step} />)}
            </div>
            {index > 0 && (
              <button type="button" onClick={() => go(0)} aria-label="Restart demo" title="Restart demo">
                <Icon name="refresh" size={17} />
              </button>
            )}
          </div>
          <div className={styles.content} key={index}>
            <h2 ref={heading} tabIndex={-1}>{title}</h2>
            {name === 'open' && (
              <>
                <p>You put <strong>{money(fund.general.ledger.funded)}</strong> into the fund and keep {money(fund.reserveFloor)} for emergencies. Two teams share the rest.</p>
                <div className={styles.teams}>
                  <div>
                    <Medallion mark="maintenance" />
                    <div><strong>Maintenance</strong><span>Two reviewers must agree.</span></div>
                  </div>
                  <div>
                    <Medallion mark="reimbursements" />
                    <div><strong>Reimbursements</strong><span>Finance checks the receipt.</span></div>
                  </div>
                </div>
              </>
            )}
            {name === 'donation' && (
              <>
                <blockquote className={styles.quote}>
                  <Avatar address="Nora" size={44} />
                  <div><strong>Nora · Donor</strong>“Please use my donation for reimbursements only.”</div>
                </blockquote>
                <p>This is an <strong>earmark</strong>. The money joins the same fund, but only the Reimbursements team can use it.</p>
              </>
            )}
            {name === 'question' && (
              <>
                <p>The team needs a server upgrade. The fund holds <strong>{money(aggregateLedger(fund).available)}</strong>, including Nora’s donation.</p>
                <p>Can the team submit this request for review?</p>
              </>
            )}
            {name === 'result' && (
              <>
                <p>{predictedYes ? 'The balance looks high enough, but' : 'You got it.'} Maintenance can use only <strong>{money(demo.request.maxAllowed)}</strong>. Nora set aside {money(gift)} for Reimbursements and {money(fund.reserveFloor)} stays in reserve.</p>
                <TryAmount />
              </>
            )}
            {name === 'bill' && (
              <>
                <p>Now you’re the finance officer. The team’s hosting request matches the receipt. Nora’s donation covers the entire bill.</p>
                <div className={styles.receipt}>
                  <Icon name="receipt" size={26} />
                  <div><strong>{demo.bill.recipient}</strong><span>Monthly hosting</span></div>
                  <strong>{money(demo.bill.amount)}</strong>
                </div>
              </>
            )}
            {name === 'payment' && (
              <>
                <p>After your approval, CloudHost collected <strong>{money(demo.bill.amount)}</strong> from Nora’s donation. The team used its earmark first, so the shared money is untouched.</p>
                <p>There’s still <strong>{money(remaining)}</strong> of Nora’s gift left. What happens to it when the project ends?</p>
              </>
            )}
            {name === 'close' && (
              <>
                <p>Nora reclaimed the remaining <strong>{money(demo.donorRefund)}</strong>. You got back your full <strong>{money(demo.sponsorRefund)}</strong>, including the emergency reserve.</p>
                <p>The fund is now empty. Both teams shared one balance and Nora’s donation paid only for the hosting bill.</p>
              </>
            )}
          </div>
          <div className={styles.actions}>
            {index > 0 && (
              <button type="button" className={styles.back} onClick={() => go(index - 1)}>
                <Icon name="arrow" size={16} /> Back
              </button>
            )}
            {name === 'question' ? (
              <div className={styles.answers}>
                <button type="button" className="button button-outline" onClick={() => { setPredictedYes(true); go(index + 1) }}>Yes, allow it</button>
                <button type="button" className="button button-outline" onClick={() => { setPredictedYes(false); go(index + 1) }}>No, block it</button>
              </div>
            ) : action ? (
              <button type="button" className="button" onClick={() => go(index + 1)}>
                {action} <Icon name="arrow" size={17} />
              </button>
            ) : (
              <Link className="button" href={href()} prefetch={false}>Open live Fund #{id} <Icon name="arrow" size={17} /></Link>
            )}
          </div>
        </div>
      </section>
      <section className={styles.topics} aria-label="Advanced chapters">
        <h2>Explore more rules</h2>
        <div>
          {topics.map(({ chapter, title, mark }) => (
            <button key={chapter} type="button" onClick={() => onExplore(chapter)}>
              <Medallion mark={mark} /> {title} <Icon name="chevronRight" size={18} />
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
