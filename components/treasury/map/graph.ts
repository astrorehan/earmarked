import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import type { DonorEntry, DonorListPage, ProgramRoles, Reservation, Workspace } from '@/lib/budget'
import { fundPeople } from '../attention'
import type { Team } from '../workspace'

export type MapMode = 'network' | 'money' | 'governance'
export type PaymentFilter = 'all' | 'reserved' | 'claimable' | 'paid'

export type MapNode = { id: string; label: string } & (
  | { kind: 'fund' }
  | { kind: 'team'; team: Team }
  | { kind: 'wallet'; address: string; amounts?: string[] }
)

export type MapLink = { from: string; to: string } & (
  | { kind: 'team' }
  | { kind: 'role'; role: string }
  | { kind: 'donation'; entry: DonorEntry; earmark: string }
  | { kind: 'paid' | 'pending'; item: Reservation }
)

export type FundGraph = { nodes: MapNode[]; links: MapLink[] }

export function teamId(lane: string) {
  return `team:${lane}`
}

function paymentState(item: Reservation) {
  if (item.status === 'reserved') return 'reserved'
  if (item.status === 'approved') return item.paid ? 'paid' : 'claimable'
}

export function fundGraph(
  workspace: Workspace, teams: Team[], roles: ProgramRoles, donors: DonorListPage[],
  mode: MapMode, lane = '', filter: PaymentFilter = 'all',
): FundGraph {
  const visible = teams.filter((team) => !lane || team.lane === lane)
  const nodes: MapNode[] = [{ id: 'fund', kind: 'fund', label: `Fund #${workspace.program.id}` }]
  const links: MapLink[] = []
  const wallets = new Map<string, { labels: Set<string>; totals: Map<string, bigint> }>()
  function wallet(address: string, label: string, amount?: string, state = 'Given') {
    const entry = wallets.get(address) ?? { labels: new Set<string>(), totals: new Map<string, bigint>() }
    entry.labels.add(label)
    if (mode === 'money' && amount) entry.totals.set(state, (entry.totals.get(state) ?? 0n) + BigInt(amount))
    wallets.set(address, entry)
    return `wallet:${address}`
  }

  for (const team of visible) {
    const id = teamId(team.lane)
    nodes.push({ id, label: team.title, kind: 'team', team })
    links.push({ kind: 'team', from: 'fund', to: id })
  }
  if (mode !== 'money') {
    for (const person of fundPeople(workspace, visible, roles)) {
      for (const { role, team } of person.roles) {
        links.push({ kind: 'role', from: team ? teamId(team.lane) : 'fund', to: wallet(person.address, role), role })
      }
    }
  }
  if (mode !== 'governance') {
    for (const page of donors) {
      const { earmark } = page
      if (earmark && !visible.some((team) => team.lane === earmark)) continue
      for (const entry of page.donors) {
        const from = wallet(entry.donor, 'Donor', entry.contributed)
        links.push({ kind: 'donation', from, to: earmark ? teamId(earmark) : 'fund', entry, earmark })
      }
    }
    for (const team of visible) {
      for (const item of workspace.activity[team.lane]?.items ?? []) {
        const state = paymentState(item)
        if (!state || !item.recipient || (mode === 'money' && filter !== 'all' && state !== filter)) continue
        const to = wallet(item.recipient, 'Payee', item.amount, item.paid ? 'Paid' : 'Unpaid')
        links.push({ kind: item.paid ? 'paid' : 'pending', from: teamId(team.lane), to, item })
      }
    }
  }
  const unit = programAssetUnit(workspace.program)
  for (const [address, { labels, totals }] of wallets) {
    const label = [...labels][0] + (labels.size > 1 ? ` +${labels.size - 1}` : '')
    const amounts = [...totals].map(([name, value]) => `${name} ${formatReadableAmount(String(value), unit)}`)
    nodes.push({ id: `wallet:${address}`, label, kind: 'wallet', address, amounts })
  }
  return { nodes, links }
}
