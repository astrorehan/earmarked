import type { Metadata } from 'next'
import { PlaygroundPage } from '@/components/treasury/pages/playground'

export const metadata: Metadata = {
  title: 'Guided demo · Run a community fund',
  description: 'Follow a donation, check what each team can spend and return the leftovers in a five-step simulation. No wallet needed.',
}

export default function Page() {
  return <PlaygroundPage />
}
