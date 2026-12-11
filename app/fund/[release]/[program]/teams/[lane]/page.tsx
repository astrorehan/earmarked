import type { Metadata } from 'next'
import { TeamPage } from '@/components/treasury/pages/team'
import { policyInfo, programPolicies } from '@/lib/budget'
import { readFundSeed } from '@/lib/fund-seed'

/**
 * The teams of the showcase funds. Next only loads a page ahead of a click when at least one page like it was made at
 * build time, so there is always one, also when Onyx does not answer during the build.
 */
export async function generateStaticParams({ params }: { params: { release: string; program: string } }) {
  const fund = await readFundSeed(params.release, params.program)
  const teams = fund ? programPolicies(fund.program) : []
  return teams.length ? teams.map(({ lane }) => ({ lane })) : [{ lane: 'maintenance' }]
}

export async function generateMetadata({ params }: PageProps<'/fund/[release]/[program]/teams/[lane]'>): Promise<Metadata> {
  return { title: policyInfo(decodeURIComponent((await params).lane)).title }
}

export default async function Page({ params }: PageProps<'/fund/[release]/[program]/teams/[lane]'>) {
  const { lane } = await params
  return <TeamPage lane={decodeURIComponent(lane)} />
}
