import type { Metadata } from 'next'
import { CheckPage } from '@/components/treasury/pages/check'

export const metadata: Metadata = { title: 'Spending check' }

export default function Page() {
  return <CheckPage />
}
