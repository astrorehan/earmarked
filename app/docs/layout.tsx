import type { Metadata } from 'next'
import './docs.css'

export const metadata: Metadata = {
  title: 'Docs',
  description:
    'How Earmarked works on Gno.land: follow a request through each policy realm, read the guide, the contract reference, the safety rules and the mainnet and Onyx evidence, all on one page.',
}

export default function DocsLayout({ children }: LayoutProps<'/docs'>) {
  return children
}
