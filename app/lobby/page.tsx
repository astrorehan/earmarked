import type { Metadata } from 'next'
import { TreasuryLobby } from '@/components/treasury/lobby'
import { TreasuryWorkspace } from '@/components/treasury/workspace'
import '@/components/treasury/styles'
import '@/components/treasury/lobby.css'

export const metadata: Metadata = {
  title: 'Treasury',
  description: 'Run Earmarked funds on Gno.land mainnet or the Onyx testnet: team budgets, approvals, requests and payouts from one shared fund.',
}

export const dynamic = 'force-static'

/** What /treasury shows without a fund. It has its own path, or the router would expect every /treasury link to be it. */
export default function LobbyPage() {
  return (
    <TreasuryWorkspace>
      <TreasuryLobby />
    </TreasuryWorkspace>
  )
}
