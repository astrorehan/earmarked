'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { CoinAmount } from '@/components/budget-card'
import { BrandImage, Icon, PolicyTile, policyTile, Status } from '@/components/ui'
import { WorkspacePage } from '@/components/workspace/shell'
import { formatReadableAmount, formatReadableNumber, programAssetUnit, readableUnit } from '@/lib/assets'
import { percentageOf, STATUS_LABELS, findPolicy, type Program, type Reservation, type Workspace } from '@/lib/budget'
import type { Attention } from '../attention'
import { ItemStatus } from '../details'
import { EmptyState, Skeleton } from '../states'
import { ProgramUnavailable, useTreasury, type Team } from '../workspace'

/** A workspace page about the open program. It shows the problem instead when no program can be read. */
export function ProgramPage({ eyebrow, title, description, meta, actions, loading = 'Reading the program…', children }: {
  eyebrow?: ReactNode
  title: ReactNode
  description?: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  loading?: string
  children: (workspace: Workspace) => ReactNode
}) {
  const { failure, workspace } = useTreasury()
  return (
    <WorkspacePage eyebrow={eyebrow} title={title} description={description} meta={meta} actions={failure ? undefined : actions}>
      {failure ? <ProgramUnavailable /> : workspace ? children(workspace) : <Skeleton label={loading} variant="ledger" />}
    </WorkspacePage>
  )
}

export function ProgramMeta() {
  const { program, sponsorRealm, openPeriod, failure } = useTreasury()
  if (failure) return null
  if (!program) return <Skeleton label="Reading Onyx…" variant="chip" />
  return (
    <>
      <Status tone={program.status === 'active' ? 'green' : program.status === 'draft' ? 'violet' : 'muted'}>
        {STATUS_LABELS[program.status]}
      </Status>
      {program.pruned && <Status>Pruned</Status>}
      {sponsorRealm && <Status>DAO sponsor</Status>}
      {program.status !== 'draft' && !program.pruned && (
        <button type="button" className="quiet-link period-shortcut label-mono" aria-haspopup="dialog" onClick={openPeriod}>
          Period {program.period} <Icon name="chevron" size={13} />
        </button>
      )}
    </>
  )
}

export function ProgramActions({ extra }: { extra?: ReactNode }) {
  const { programActions } = useTreasury()
  const [primary, ...rest] = programActions
  return (
    <>
      {extra}
      {rest.map((action) => (
        <button key={action.label} type="button" className="button button-outline button-small" aria-haspopup="dialog" onClick={action.onClick}>
          {action.icon === 'adena' ? <BrandImage brand="adena" size={17} /> : <Icon name={action.icon} size={16} />} {action.label}
        </button>
      ))}
      {primary && (
        <button type="button" className="button button-small" aria-haspopup="dialog" onClick={primary.onClick}>
          {primary.icon === 'adena' ? <BrandImage brand="adena" size={17} /> : <Icon name={primary.icon} size={16} />} {primary.label}
        </button>
      )}
    </>
  )
}

/** What one team can still commit this period, with its share of the cap already used. Only an active program
 *  can still commit anything; pruning a closed program also clears its period usage, so neither has room left. */
export function teamBudget(program: Program, team: Team) {
  const policy = findPolicy(program, team.lane)
  const cap = BigInt(policy?.periodCap ?? '0')
  const used = BigInt(policy?.used ?? '0')
  const open = program.status === 'active'
  const left = open && cap > used ? cap - used : 0n
  return {
    policy,
    open,
    cap: cap.toString(),
    used: used.toString(),
    left: left.toString(),
    share: policy ? percentageOf(policy.used, policy.periodCap) : 0,
  }
}

/** Why a team cannot commit anything, when the program no longer takes requests. */
export function closedBudgetNote(program: Program) {
  if (program.status === 'draft') return 'Opens when the sponsor funds the program'
  if (program.pruned) return 'Program closed · period usage pruned'
  return program.status === 'issuance_closed' ? 'Issuance closed · no new requests' : 'Program closed · no new requests'
}

export function TeamCard({ team, workspace, href }: { team: Team; workspace: Workspace; href: string }) {
  const { program, activity } = workspace
  const unit = programAssetUnit(program)
  const { policy, open, cap, used, left, share } = teamBudget(program, team)
  const page = activity[team.lane]
  const pending = page?.items.filter((item) => item.status === 'reserved').length ?? 0
  const capLabel = `${formatReadableNumber(cap, unit)} ${readableUnit(unit)}`
  return (
    <Link href={href} className="dash-team-card" data-lane={team.kind} data-tile={policyTile(team.lane, team.kind).color}>
      <span className="dash-team-head">
        <PolicyTile lane={team.lane} kind={team.kind} />
        <span className="dash-team-name">
          <strong>{team.title}</strong>
          <small>{team.rule}</small>
        </span>
        <Icon name="arrow" size={16} className="dash-team-arrow" />
      </span>
      {policy?.registered && open ? (
        <>
          <span className="dash-team-left">
            <span className="label-mono">Left this period</span>
            <CoinAmount value={left} unit={unit} />
          </span>
          <progress className="policy-meter" value={share} max={100} aria-label={`${team.title} period cap used`} />
          <span className="dash-team-facts">
            <span><span className="mono">{formatReadableNumber(used, unit)}</span> of <span className="mono">{capLabel}</span> used</span>
            <span>
              {pending > 0
                ? <Status tone="violet">{pending}{page?.next != null ? '+' : ''} pending</Status>
                : <span className="muted">Nothing pending</span>}
            </span>
          </span>
          {policy.canBreachFloor && <span className="dash-team-note"><Icon name="shield" size={14} /> Can draw on the reserve floor</span>}
        </>
      ) : policy?.registered ? (
        <>
          <span className="dash-team-left">
            <span className="label-mono">Period cap</span>
            <span className="dash-team-cap mono">{formatReadableAmount(cap, unit)}</span>
          </span>
          <span className="dash-team-facts">
            <span className="dash-team-note"><Icon name="lock" size={14} /> {closedBudgetNote(program)}</span>
            {pending > 0 && <Status tone="violet">{pending}{page?.next != null ? '+' : ''} pending</Status>}
          </span>
        </>
      ) : (
        <span className="dash-team-setup"><Icon name="settings" size={15} /> Setup needed before the program opens</span>
      )}
    </Link>
  )
}

export function AttentionList({ items, empty, limit }: { items: Attention[]; empty: ReactNode; limit?: number }) {
  const { openItem, openRefund, openProgram, openPolicy } = useTreasury()
  if (items.length === 0) return <>{empty}</>
  const shown = limit ? items.slice(0, limit) : items
  return (
    <ul className="dash-attention-list">
      {shown.map((entry) => {
        const open = () => {
          if (entry.open === 'item' && entry.item) openItem(entry.item)
          else if (entry.open === 'refund') openRefund()
          else if (entry.open === 'policy' && entry.team) openPolicy(entry.team.lane)
          else openProgram()
        }
        return (
          <li key={entry.key}>
            <button type="button" className="dash-attention-row" data-tone={entry.tone} aria-haspopup="dialog" onClick={open}>
              <span className="dash-attention-dot" aria-hidden />
              <span className="dash-attention-copy">
                <strong>{entry.title}</strong>
                <small>{entry.detail}</small>
              </span>
              {entry.yours && <span className="dash-yours">You</span>}
              <Icon name="arrow" size={15} className="dash-attention-arrow" />
            </button>
          </li>
        )
      })}
      {limit && items.length > limit && (
        <li className="dash-attention-more muted">{items.length - limit} more</li>
      )}
    </ul>
  )
}

const statusOrder: Record<Reservation['status'], number> = { reserved: 0, approved: 1, rejected: 2, expired: 3, canceled: 4 }

/** The first page of every team's reservations, newest decisions first. */
export function recentRequests(workspace: Workspace, teams: Team[]) {
  return teams
    .flatMap((team) => (workspace.activity[team.lane]?.items ?? []).map((item) => ({ item, team })))
    .sort((a, b) =>
      statusOrder[a.item.status] - statusOrder[b.item.status] ||
      Number(a.item.paid) - Number(b.item.paid) ||
      Number(BigInt(b.item.id) - BigInt(a.item.id)))
}

export function RequestRows({ rows, unit, empty }: {
  rows: { item: Reservation; team: Team }[]
  unit: string
  empty: ReactNode
}) {
  const { openItem, address } = useTreasury()
  if (rows.length === 0) return <>{empty}</>
  return (
    <div className="activity-list dash-request-list">
      {rows.map(({ item, team }) => (
        <button type="button" className="activity-row" key={`${team.lane}:${item.id}`} aria-haspopup="dialog" onClick={() => openItem(item)}>
          <PolicyTile lane={team.lane} kind={team.kind} />
          <span className="activity-info">
            <strong>{team.item} <span className="mono">#{item.id}</span></strong>
            <small>
              {team.title} · Period <span className="mono">{item.period}</span>
              {address === item.recipient ? ' · Your payment' : ''}
            </small>
            {item.memo && <small className="reservation-memo">{item.memo}</small>}
          </span>
          <span className="activity-state"><ItemStatus item={item} /></span>
          <CoinAmount className="activity-amount" value={item.amount} unit={unit} />
          <Icon name="arrow" size={17} className="activity-arrow" />
        </button>
      ))}
    </div>
  )
}

export function PanelHeading({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="dashboard-heading">
      <h2 id={id}>{title}</h2>
      {children}
    </div>
  )
}

export function NoTeams() {
  return (
    <EmptyState icon="shield" title="No teams yet.">
      <p>The sponsor adds spending teams while the program is a draft.</p>
    </EmptyState>
  )
}
