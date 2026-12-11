import type { Metadata } from 'next'
import { PlanPage } from '@/components/treasury/pages/plan'

export const metadata: Metadata = { title: 'Plan' }

export default function Page() {
  return <PlanPage />
}
