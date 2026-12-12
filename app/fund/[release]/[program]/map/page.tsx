import type { Metadata } from 'next'
import { TreasuryMapPage } from '@/components/treasury/pages/map'

export const metadata: Metadata = { title: 'Treasury Map' }

export default function Page() {
  return <TreasuryMapPage />
}
