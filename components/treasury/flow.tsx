'use client'

import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { Avatar } from '@/components/avatar'
import { GnotCoin } from '@/components/coin'
import { Icon, type IconName } from '@/components/ui'
import { shortenAddress } from '@/lib/budget'

export type FlowStep = {
  key: string
  icon: IconName
  title: string
  /** Who does this step, in a few words. */
  who: string
  people: string[]
  metric: ReactNode
  href?: string
  linkLabel?: string
}

/** A row of overlapping gnomes for the people behind a step; the rest are counted. */
export function People({ addresses, max = 4, size = 26 }: { addresses: string[]; max?: number; size?: number }) {
  const unique = [...new Set(addresses.filter(Boolean))]
  if (unique.length === 0) return null
  const shown = unique.slice(0, max)
  return (
    <span className="people" aria-label={`${unique.length} ${unique.length === 1 ? 'person' : 'people'}`} role="img">
      {shown.map((address) => (
        <span key={address} className="people-face" title={shortenAddress(address)}>
          <Avatar address={address} size={size} />
        </span>
      ))}
      {unique.length > shown.length && <span className="people-more">+{unique.length - shown.length}</span>}
    </span>
  )
}

/**
 * The fund's loop in four steps: plan, ask, approve, collect. Each step names who does it, shows their faces and a
 * live figure, and a coin walks the line between them so the direction of money reads at a glance.
 */
export function MoneyFlow({ steps, note }: { steps: FlowStep[]; note?: ReactNode }) {
  return (
    <section className="flow dashboard-panel" aria-labelledby="flow-title">
      <div className="dashboard-heading">
        <h2 id="flow-title">How money moves here</h2>
        {note && <span className="flow-note muted">{note}</span>}
      </div>
      <div className="flow-track">
        <ol className="flow-steps">
          {steps.map((step, index) => (
            <li key={step.key} className="flow-step" style={{ '--step': index } as CSSProperties}>
              <span className="flow-icon" aria-hidden><Icon name={step.icon} size={20} /></span>
              <span className="flow-text">
                <span className="flow-title"><span className="flow-number">{index + 1}</span>{step.title}</span>
                <span className="flow-who">{step.who}</span>
              </span>
              <People addresses={step.people} />
              <span className="flow-metric">{step.metric}</span>
              {step.href && (
                <Link href={step.href} className="quiet-link fx-arrow flow-link">
                  {step.linkLabel ?? 'Open'} <Icon name="arrow" size={14} />
                </Link>
              )}
            </li>
          ))}
        </ol>
        <span className="flow-coin" aria-hidden><GnotCoin /></span>
      </div>
    </section>
  )
}
