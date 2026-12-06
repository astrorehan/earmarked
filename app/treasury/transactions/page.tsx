import type { Metadata } from 'next'
import { TransactionsPage } from '@/components/treasury/pages/program'

export const metadata: Metadata = { title: 'Transactions' }

export default function Page() {
  return <TransactionsPage />
}
