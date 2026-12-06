import type { Metadata } from 'next'
import { ForMePage } from '@/components/treasury/pages/program'

export const metadata: Metadata = { title: 'For me' }

export default function Page() {
  return <ForMePage />
}
