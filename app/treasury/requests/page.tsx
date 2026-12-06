import type { Metadata } from 'next'
import { RequestsPage } from '@/components/treasury/pages/program'

export const metadata: Metadata = { title: 'Requests' }

export default function Page() {
  return <RequestsPage />
}
