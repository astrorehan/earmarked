import type { Metadata } from 'next'
import { TreasuryWorkspace } from '@/components/treasury/workspace'
import { isPositiveInt64, SHOWCASES } from '@/lib/budget'
import { readFundSeed, readRequestSeeds } from '@/lib/fund-seed'
import '@/components/treasury/styles'

/**
 * A fund's pages, stored on the edge with the fund already in them. Visitors only ever see /treasury addresses:
 * next.config.ts maps /treasury/requests?program=3&release=6 to /fund/6/3/requests.
 */
export const dynamic = 'force-static'
export const revalidate = 30

export function generateStaticParams() {
  return Object.values(SHOWCASES).map(({ release, program }) => ({ release, program }))
}

export async function generateMetadata({ params }: LayoutProps<'/fund/[release]/[program]'>): Promise<Metadata> {
  const { release, program } = await params
  const fund = await readFundSeed(release, program)
  const name = fund?.program.title || (isPositiveInt64(program) ? `Fund #${program}` : 'Fund not found')
  return {
    title: { default: `Overview · ${name}`, template: `%s · ${name} · Earmarked` },
    description: 'A shared fund on Onyx testnet: team budgets, approvals, requests and payouts, enforced by the chain.',
  }
}

export default async function FundLayout({ children, params }: LayoutProps<'/fund/[release]/[program]'>) {
  const { release, program } = await params
  return (
    <TreasuryWorkspace
      fund={{ release, id: program }}
      seed={await readFundSeed(release, program)}
      requests={await readRequestSeeds(release, program)}
    >
      {children}
    </TreasuryWorkspace>
  )
}
