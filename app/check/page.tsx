import type { Metadata } from 'next'
import Link from 'next/link'
import { parseRecordedCheck } from '@/components/check/recorded'
import { CheckSnapshots } from '@/components/check/snapshots'
import { CheckWorkbench } from '@/components/check/workbench'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { LIVE_PROGRAM, LIVE_PROGRAM_URL } from '@/components/landing/live-program'
import { BrandImage, Icon } from '@/components/ui'
import { DEMO, formatAmount } from '@/lib/budget'
import './check.css'

export const metadata: Metadata = {
  title: 'Recorded v2 spend check',
  description:
    'Replay a recorded v2 Earmarked fund on Onyx at block 1,468,630: test a request, see whether the chain would accept it and which limit decides, and inspect the on-chain receipts below.',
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
              Recorded v2 example · Fund #{DEMO.program} (v{DEMO.release}) · Onyx block {formatAmount(DEMO.block)}
            </p>
            <h1 id="check-title" className="text-display check-title">Would the chain accept this request?</h1>
            <p className="check-lede">
              This is a recorded v2 example from an earlier Onyx block. Test a request below to see whether the
              treasury realm would accept it and which on-chain limit decides—nothing is sent anywhere, and the
              receipts below prove every number. Want the current fund?{' '}
              <Link href={LIVE_PROGRAM_URL}>Open live Fund #{LIVE_PROGRAM.id} (v{LIVE_PROGRAM.release})</Link>.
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
