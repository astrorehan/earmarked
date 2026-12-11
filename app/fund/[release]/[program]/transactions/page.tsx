import type { Metadata } from 'next'
import { TransactionsPage } from '@/components/treasury/pages/transactions'
import { readHistorySeed } from '@/lib/fund-seed'

export const metadata: Metadata = { title: 'Transactions' }

export default async function Page({ params }: PageProps<'/fund/[release]/[program]/transactions'>) {
  const { release, program } = await params
  return <TransactionsPage newest={await readHistorySeed(release, program)} />
}
