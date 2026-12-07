import type { Metadata } from 'next'
import { parseRecordedCheck } from '@/components/check/recorded'
import { CheckSnapshots } from '@/components/check/snapshots'
import { CheckWorkbench } from '@/components/check/workbench'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { BrandImage, Icon } from '@/components/ui'
import { DEMO, formatAmount } from '@/lib/budget'
import './check.css'

export const metadata: Metadata = {
  title: 'Spending check',
  description:
    'Replay a real Earmarked fund as it stood on Onyx at block 1,468,630: propose a request, see whether the treasury would accept it and which rule decides, and inspect the on-chain receipts below.',
}

export default async function CheckPage({ searchParams }: PageProps<'/check'>) {
  const check = parseRecordedCheck(await searchParams)

  return (
    <>
      <Header />
      <main id="main" className="check-page">
        <section id="live" aria-labelledby="check-title">
          <header className="check-hero wrap">
            <div className="check-hero-glow" aria-hidden />
            <p className="check-chip label-mono">
              <span className="check-chip-brand" aria-hidden><BrandImage brand="gno-land" size={14} /></span>
              Replay of a real fund · Fund #{DEMO.program} (v{DEMO.release}) · Onyx block {formatAmount(DEMO.block)}
            </p>
            <h1 id="check-title" className="text-display check-title">Can the fund cover this expense?</h1>
            <p className="check-lede">
              This is a replay of a real fund at a recorded block. Propose a request below to see whether the treasury
              would accept it and which rule decides — nothing is sent anywhere, and the on-chain receipts below prove
              every number.
            </p>
            <ul className="check-facts" role="list">
              <li><Icon name="coins" size={16} /> {formatAmount(DEMO.balance.funded)} ugnot funded</li>
              <li><Icon name="layers" size={16} /> {formatAmount(DEMO.balance.reserved)} reserved by two teams</li>
              <li><Icon name="shield" size={16} /> {formatAmount(DEMO.balance.available)} free to reserve</li>
            </ul>
          </header>
          <CheckWorkbench initial={check} />
        </section>
        <CheckSnapshots />
      </main>
      <Footer scene />
    </>
  )
}
