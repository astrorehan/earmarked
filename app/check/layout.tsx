import type { Metadata } from 'next'
import './check.css'

export const metadata: Metadata = {
  title: 'Recorded v2 spend check',
  description:
    'Replay a recorded v2 Earmarked fund on Onyx at block 1,468,630: test a request, see whether the chain would accept it and which limit decides, and inspect the on-chain receipts below.',
}

export default function CheckLayout({ children }: LayoutProps<'/check'>) {
  return children
}
