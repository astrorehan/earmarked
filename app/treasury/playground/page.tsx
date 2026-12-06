import type { Metadata } from 'next'
import { PlaygroundPage } from '@/components/treasury/pages/program'

export const metadata: Metadata = {
  title: 'Playground',
  description: 'Try all three Earmarked approval workflows in your browser, with no wallet and nothing sent to Onyx.',
}

export default function Page() {
  return <PlaygroundPage />
}
