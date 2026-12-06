import type { Metadata } from 'next'
import { PlaygroundPage } from '@/components/treasury/pages/playground'

export const metadata: Metadata = {
  title: 'Demo · Watch a treasury run',
  description: 'Watch a shared team fund run through approvals, reserve protection, and emergency response in your browser, or switch to Free play.',
}

export default function Page() {
  return <PlaygroundPage />
}
