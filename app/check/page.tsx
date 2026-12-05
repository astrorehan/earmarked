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
    'Test any expense against Earmarked v2 Program 1 as it stood on Onyx: the lane’s item cap, its period budget and the shared balance, with every receipt one click away.',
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
              Recorded on Onyx · v2 Program #{DEMO.program} · Block {formatAmount(DEMO.block)}
            </p>
            <h1 id="check-title" className="text-display check-title">Can the fund cover this expense?</h1>
            <p className="check-lede">
              Propose a request and Earmarked runs the limits the treasury ran at this block: the lane’s item cap, its
              period budget and the shared balance. No wallet needed.
            </p>
            <ul className="check-facts" role="list">
              <li><Icon name="coins" size={16} /> {formatAmount(DEMO.balance.funded)} ugnot funded</li>
              <li><Icon name="layers" size={16} /> {formatAmount(DEMO.balance.reserved)} reserved in two lanes</li>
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
