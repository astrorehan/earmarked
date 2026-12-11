import type { Metadata } from 'next'
import { SettingsPage } from '@/components/treasury/pages/settings'

export const metadata: Metadata = { title: 'Settings' }

export default function Page() {
  return <SettingsPage />
}
