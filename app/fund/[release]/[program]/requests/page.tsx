import type { Metadata } from 'next'
import { RequestsPage } from '@/components/treasury/pages/requests'

export const metadata: Metadata = { title: 'Requests' }

export default function Page() {
  return <RequestsPage />
}
