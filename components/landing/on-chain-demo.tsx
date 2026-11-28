'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Amount } from '@/components/budget-card'
import { BrandImage, Icon, type IconName } from '@/components/ui'
import { DEMO, formatAmount, programURL, transactionLink } from '@/lib/budget'

type StageKey = 'snapshot' | 'settled'

type StatCard = {
  key: 'available' | 'reserved' | 'claimable' | 'paid'
  label: string
  value: string
  foot: string
  candy: string
  tilt: string
  icon: IconName
}

const STAGES: Record<
  StageKey,
  {
    tabLabel: string
    block: string
    summary: string
    tx: string
    txLabel: string
    cards: StatCard[]
  }
> = {
  snapshot: {
    tabLabel: `Block ${formatAmount(DEMO.block)} · Active holds`,
    block: DEMO.block,
    summary:
      'Two reservations committed 900,000 of Program 1’s 1,000,000 ugnot across both spending lanes. A third 200,000 ugnot request failed the shared-balance check.',
    tx: DEMO.reserveTx,
    txLabel: 'View reservation transaction',
    cards: [
      {
        key: 'available',
        label: 'Available to reserve',
        value: DEMO.balance.available,
        foot: 'ugnot · 10% left in shared pool',
        candy: 'candy-green',
        tilt: 'tilt-a',
        icon: 'coins',
      },
      {
        key: 'reserved',
        label: 'Reserved across lanes',
        value: DEMO.balance.reserved,
        foot: 'ugnot · 600k maintenance · 300k expense',
        candy: 'candy-violet',
        tilt: 'tilt-b',
        icon: 'layers',
      },
      {
        key: 'claimable',
        label: 'Approved to withdraw',
        value: DEMO.balance.claimable,
        foot: 'ugnot · moves here once quorum matches',
        candy: 'candy-amber',
        tilt: 'tilt-c',
        icon: 'receipt',
      },
      {
        key: 'paid',
        label: 'Settled payouts',
        value: DEMO.balance.paid,
        foot: 'ugnot · 1,000,000 paid by block 1,468,696',
        candy: 'candy-ink',
        tilt: 'tilt-d',
        icon: 'check',
      },
    ],
  },
  settled: {
    tabLabel: 'Block 1,468,696 · Final settlement',
    block: '1468696',
    summary:
      'Both approved recipients withdrew their claims directly from Treasury, the second milestone expired, and the remaining 100,000 ugnot refunded to the sponsor.',
    tx: '86eee10acbef572a56eccbe2c26b25aa6d98c4786bb515b762a231df6b90744f',
    txLabel: 'View final payout transaction',
    cards: [
      {
        key: 'available',
        label: 'Available to reserve',
        value: '0',
        foot: 'ugnot · program issuance closed',
        candy: 'candy-green',
        tilt: 'tilt-a',
        icon: 'coins',
      },
      {
        key: 'reserved',
        label: 'Active reservations',
        value: '0',
        foot: 'ugnot · all holds resolved before close',
        candy: 'candy-violet',
        tilt: 'tilt-b',
        icon: 'layers',
      },
      {
        key: 'claimable',
        label: 'Unclaimed payouts',
        value: '0',
        foot: 'ugnot · every claim withdrawn once',
        candy: 'candy-amber',
        tilt: 'tilt-c',
        icon: 'receipt',
      },
      {
        key: 'paid',
        label: 'Total settled on Onyx',
        value: '1000000',
        foot: 'ugnot · 600k + 300k + 100k refund',
        candy: 'candy-ink',
        tilt: 'tilt-d',
        icon: 'check',
      },
    ],
  },
}

const demoURL = programURL(DEMO.release, DEMO.program)

export function OnChainDemo() {
  const [stage, setStage] = useState<StageKey>('snapshot')
  const current = STAGES[stage]

  return (
    <section id="live" className="wrap landing-section">
      <div className="live-header">
        <div className="section-heading">
          <p className="label-mono">/ On-chain demo</p>
          <h2 className="text-title">Real balance. Real blocks. Verified on Onyx.</h2>
        </div>

        <div className="live-pills">
          <span className="status-pill candy-green">
            <span className="pill-brand">
              <BrandImage brand="gno-land" size={14} />
            </span>
            Onyx testnet live
          </span>
          <span className="status-pill candy-violet">
            <Icon name="layers" size={14} />
            Program #{DEMO.program} · v{DEMO.release}
          </span>
          <span className="status-pill candy-ink">
            <Icon name="shield" size={14} />
            1,000,000 ugnot conserved
          </span>
        </div>
      </div>

      <div className="live-toolbar">
        <div className="stage-toggle" role="tablist" aria-label="Choose Program 1 block snapshot">
          {(['snapshot', 'settled'] as StageKey[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={stage === key}
              className="stage-tab"
              onClick={() => setStage(key)}
            >
              {STAGES[key].tabLabel}
            </button>
          ))}
        </div>
      </div>

      <div className="stat-grid">
        {current.cards.map((card) => (
          <article className={`stat-card ${card.candy} ${card.tilt}`} key={card.key}>
            <div className="stat-card-top">
              <p className="stat-card-label">{card.label}</p>
              <span className="stat-medallion" aria-hidden>
                <Icon name={card.icon} size={18} />
              </span>
            </div>
            <div className="stat-card-bottom">
              <Amount value={card.value} />
              <p className="stat-card-foot">{card.foot}</p>
            </div>
          </article>
        ))}
      </div>

      <div className="live-footer">
        <p className="live-caption">
          Block <span className="mono">{formatAmount(current.block)}</span> — {current.summary}
        </p>
        <div className="section-actions">
          <Link href={demoURL} className="button button-outline button-pill">
            Explore Program 1 <Icon name="arrow" size={16} />
          </Link>
          <a href={transactionLink(current.tx)} className="quiet-link">
            {current.txLabel} <Icon name="external" size={15} />
          </a>
        </div>
      </div>
    </section>
  )
}
