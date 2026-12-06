import type { Metadata } from 'next'
import { TeamsPage } from '@/components/treasury/pages/teams'

export const metadata: Metadata = { title: 'Teams' }

export default function Page() {
  return <TeamsPage />
}
