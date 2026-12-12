import Link from 'next/link'
import { CoinAmount } from '@/components/budget-card'
import { Icon } from '@/components/ui'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import { findPolicy, shortenAddress, type Program, type Workspace } from '@/lib/budget'
import { Address } from '../dialog'
import { ItemStatus } from '../item-status'
import { useTreasury, type Team } from '../workspace'
import { NodeCoin } from './canvas'
import type { FundGraph, MapLink, MapMode, MapNode } from './graph'
import { MapSpend, type useMapSpend } from './spend'

function TeamDetails({ program, team }: { program: Program; team: Team }) {
  const { href, roles } = useTreasury()
  const policy = findPolicy(program, team.lane)
  const details = roles[team.lane]
  const unit = programAssetUnit(program)
  if (!policy) return null
  const rule = details?.quorum && ['maintenance', 'open_grants', 'stipends'].includes(team.kind)
    ? `${details.quorum} of ${details.reviewers.length} approvers required`
    : team.rule
  return (
    <>
      <p>{!policy.registered ? 'Not set up yet' : policy.retired ? 'Retired' : policy.frozen ? 'Frozen' : rule}</p>
      <dl className="tmap-facts">
        <div><dt>Limit per request</dt><dd>{formatReadableAmount(policy.itemCap, unit)}</dd></div>
        <div><dt>Period budget</dt><dd>{formatReadableAmount(policy.periodCap, unit)}</dd></div>
        {policy.earmark && <div><dt>Earmark left</dt><dd>{formatReadableAmount(policy.earmark.balance.available, unit)}</dd></div>}
      </dl>
      <Link className="quiet-link" href={href(`/treasury/teams/${encodeURIComponent(team.lane)}`)}>
        Open team <Icon name="arrow" size={14} />
      </Link>
    </>
  )
}

function FundDetails({ program }: { program: Program }) {
  const unit = programAssetUnit(program)
  return (
    <div className="tmap-balance">
      <span>Available now</span>
      <CoinAmount value={program.balance.available} unit={unit} />
      <dl className="tmap-facts">
        <div><dt>Total funded</dt><dd>{formatReadableAmount(program.balance.funded, unit)}</dd></div>
        <div><dt>Reserved</dt><dd>{formatReadableAmount(program.balance.reserved, unit)}</dd></div>
        <div><dt>Ready to collect</dt><dd>{formatReadableAmount(program.balance.claimable, unit)}</dd></div>
        <div><dt>Paid</dt><dd>{formatReadableAmount(program.balance.paid, unit)}</dd></div>
      </dl>
    </div>
  )
}

function connectionLabel(link: MapLink, node: MapNode, unit: string) {
  if (link.kind === 'role') return link.role
  if (link.kind === 'donation') return `${link.earmark ? 'Earmarked' : 'Contributed'} ${formatReadableAmount(link.entry.contributed, unit)}`
  if (node.kind === 'team') return node.team.rule
  return 'Shared fund'
}

export function MapInspector({ workspace, graph, mode, selected, onSelect, check }: {
  workspace: Workspace
  graph: FundGraph
  mode: MapMode
  selected: MapNode
  onSelect: (node: MapNode) => void
  check: ReturnType<typeof useMapSpend>
}) {
  const { href, openItem } = useTreasury()
  const { program } = workspace
  const unit = programAssetUnit(program)
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]))
  const related = graph.links.filter((link) => link.from === selected.id || link.to === selected.id)
  const connections = related.filter((link) => !('item' in link))
  const payments = (selected.kind === 'fund' && mode === 'money' ? graph.links : related).filter((link) => 'item' in link)
  const wallet = selected.kind === 'wallet'
  return (
    <aside id="map-details" className="tmap-inspector" aria-label="Map details" tabIndex={-1}>
      <div className="tmap-identity">
        <NodeCoin node={selected} />
        <div>
          <span className="label-mono">{wallet ? 'Wallet' : selected.kind === 'fund' ? 'Shared fund' : 'Team'}</span>
          <h2 aria-live="polite">{selected.label}</h2>
        </div>
        {selected.kind !== 'fund' && (
          <button className="icon-button" type="button" aria-label="Back to fund" onClick={() => onSelect(graph.nodes[0])}>
            <Icon name="close" size={16} />
          </button>
        )}
      </div>
      {selected.kind === 'fund' && <FundDetails program={program} />}
      {selected.kind === 'team' && <TeamDetails program={program} team={selected.team} />}
      {check && <MapSpend check={check} />}
      {wallet && <Address address={selected.address} copyLabel="Copy wallet address" />}
      {wallet && related.some((link) => link.kind === 'donation') && (
        <Link href={href('/treasury/members', { by: 'donors', donor: selected.address })} className="quiet-link">
          Donor receipt <Icon name="arrow" size={14} />
        </Link>
      )}
      {(payments.length > 0 || mode === 'money') && (
        <section className="tmap-list">
          <h3>Recent requests</h3>
          {payments.length === 0 && <p>{program.pruned ? 'Request records were cleared.' : 'No matching requests.'}</p>}
          {payments.map(({ item, from }) => (
            <button type="button" key={`${item.lane}:${item.id}`} onClick={() => openItem(item)} aria-haspopup="dialog">
              <span>
                <strong>{nodes.get(from)?.label} #{item.id} · {formatReadableAmount(item.amount, unit)}</strong>
                <ItemStatus item={item} height={workspace.height} frozen={findPolicy(program, item.lane)?.frozen} />
              </span>
              <Icon name="arrow" size={14} />
            </button>
          ))}
        </section>
      )}
      {connections.length > 0 && (
        <section className="tmap-list">
          <h3>Connections</h3>
          {connections.map((link) => {
            const target = nodes.get(link.from === selected.id ? link.to : link.from)!
            const detail = connectionLabel(link, target, unit)
            return (
              <button type="button" key={`${target.id}:${link.kind}:${detail}`} onClick={() => onSelect(target)}>
                <NodeCoin node={target} />
                <span>
                  <strong>{target.kind === 'wallet' ? shortenAddress(target.address) : target.label}</strong>
                  <small>{detail}</small>
                </span>
                <Icon name="arrow" size={14} />
              </button>
            )
          })}
        </section>
      )}
      {mode !== 'governance' && (
        <Link className="quiet-link" href={href('/treasury/transactions')}>All transactions <Icon name="arrow" size={14} /></Link>
      )}
    </aside>
  )
}
