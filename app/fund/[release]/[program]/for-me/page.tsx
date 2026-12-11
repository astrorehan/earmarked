import type { Metadata } from 'next'
import { ForMePage } from '@/components/treasury/pages/for-me'

export const metadata: Metadata = { title: 'For me' }

export default function Page() {
  return <ForMePage />
}
