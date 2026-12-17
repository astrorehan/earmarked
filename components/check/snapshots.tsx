'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Amount } from '@/components/budget-card'
import { LIVE_PLACE, LIVE_PROGRAM, LIVE_PROGRAM_URL } from '@/components/landing/live-program'
import { ProofDrawer, ProofLink } from '@/components/treasury/proof-drawer'
import { Icon, type IconName } from '@/components/ui'
import { DEMO, formatAmount, programURL } from '@/lib/budget'
import { SmoothHeight } from './workbench'

type StageKey = 'snapshot' | 'settled'

type StatCard = {
  key: 'available' | 'reserved' | 'claimable' | 'paid'
  label: string
  value: string
  foot: string
  candy: string
  icon: IconName
}

const STAGES: Record<StageKey, { tabLabel: string; block: string; summary: string; tx: string; txLabel: string; cards: StatCard[] }> = {
  snapshot: {
    tabLabel: `Block ${formatAmount(DEMO.block)} · Active holds`,
    block: DEMO.block,
    summary: 'A milestone and an expense held 900,000 of the fund’s 1,000,000 ugnot.',
    tx: DEMO.reserveTx,
    txLabel: 'View reservation transaction',
    cards: [
      { key: 'available', label: 'Available to reserve', value: DEMO.balance.available, foot: 'ugnot · 10% left in shared pool', candy: 'candy-green', icon: 'coins' },
      { key: 'reserved', label: 'Reserved across teams', value: DEMO.balance.reserved, foot: 'ugnot · 600k maintenance · 300k expense', candy: 'candy-violet', icon: 'layers' },
      { key: 'claimable', label: 'Approved to withdraw', value: DEMO.balance.claimable, foot: 'ugnot · moves here once quorum matches', candy: 'candy-amber', icon: 'receipt' },
      { key: 'paid', label: 'Settled payouts', value: DEMO.balance.paid, foot: 'ugnot · 1,000,000 paid by block 1,468,696', candy: 'candy-ink', icon: 'check' },
    ],
  },
  settled: {
    tabLabel: 'Block 1,468,696 · Final settlement',
    block: '1468696',
    summary:
      'Both recipients withdrew their approved claims. An observer expired the second milestone, and the sponsor withdrew the remaining 100,000 ugnot after finalization.',
    tx: DEMO.payoutTx,
    txLabel: 'View final payout transaction',
    cards: [
      { key: 'available', label: 'Available to reserve', value: '0', foot: 'ugnot · fund issuance closed', candy: 'candy-green', icon: 'coins' },
      { key: 'reserved', label: 'Active reservations', value: '0', foot: 'ugnot · all holds resolved before close', candy: 'candy-violet', icon: 'layers' },
      { key: 'claimable', label: 'Unclaimed payouts', value: '0', foot: 'ugnot · every claim withdrawn once', candy: 'candy-amber', icon: 'receipt' },
      { key: 'paid', label: 'Total settled on Onyx', value: '1000000', foot: 'ugnot · 600k + 300k + 100k refund', candy: 'candy-ink', icon: 'check' },
    ],
  },
}

const demoURL = programURL(DEMO.release, DEMO.program)

export function CheckSnapshots() {
  const [stage, setStage] = useState<StageKey>('snapshot')
  const [proof, setProof] = useState<string>()
  const current = STAGES[stage]

  return (
    <section className="wrap check-snapshots" aria-labelledby="snapshots-title">
      <div className="check-snapshots-head">
        <div className="check-section-heading">
          <p className="label-mono">/ Fund #{DEMO.program} on Onyx</p>
          <h2 id="snapshots-title" className="text-title">The same fund, before and after settlement.</h2>
        </div>
        <div className="check-tabs" role="tablist" aria-label={`Choose a Fund #${DEMO.program} (v${DEMO.release}) block snapshot`}>
          {(['snapshot', 'settled'] as StageKey[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={stage === key}
              className="check-tab"
              onClick={() => setStage(key)}
            >
              {STAGES[key].tabLabel}
            </button>
          ))}
        </div>
      </div>

      <div className="stat-grid" key={stage}>
        {current.cards.map((card, index) => (
          <article className={`stat-card ${card.candy}`} key={card.key} style={{ animationDelay: `${index * 45}ms` }}>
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

      <div className="check-snapshots-foot">
        <SmoothHeight className="check-snapshots-caption-wrap">
          <p key={stage} className="check-snapshots-caption check-swap">
            Fund #{DEMO.program} (v{DEMO.release}) at block <span className="mono">{formatAmount(current.block)}</span>.{' '}
            {current.summary}
          </p>
        </SmoothHeight>
        <div className="check-actions">
          <Link href={demoURL} className="button button-outline button-pill">
            Explore Fund #{DEMO.program} (v{DEMO.release}) <Icon name="arrow" size={16} />
          </Link>
          <Link href={LIVE_PROGRAM_URL} className="button button-outline button-pill">
            Inspect live Fund #{LIVE_PROGRAM.id} on {LIVE_PLACE} <Icon name="arrow" size={16} />
          </Link>
          <ProofLink release={DEMO.release} hash={current.tx} onInspect={setProof} className="quiet-link">
            {current.txLabel} <Icon name="receipt" size={15} />
          </ProofLink>
        </div>
      </div>
      {proof && <ProofDrawer hash={proof} release={DEMO.release} onClose={() => setProof(undefined)} />}
    </section>
  )
}
