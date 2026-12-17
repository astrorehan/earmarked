'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { CoinAmount } from '@/components/budget-card'
import { LoadingScreen } from '@/components/loading-screen'
import { BrandImage, Icon, PolicyTile, policyTile, Status } from '@/components/ui'
import { WorkspacePage } from '@/components/workspace/shell'
import { formatReadableAmount, formatReadableNumber, programAssetUnit, readableUnit } from '@/lib/assets'
import { submitItem } from '@/lib/actions'
import { compareRequests, formatBlocksDuration, hasOpenFunding, isOfficialFund, percentageOf, STATUS_LABELS, findPolicy, type Policy, type Program, type Reservation, type Workspace } from '@/lib/budget'
import { evaluatePolicySpend } from '@/lib/spending'
import { itemQuery, periodQuery } from '@/lib/treasury-queries'
import { isOpenGrantsFund, type Attention } from '../attention'
import { PolicyTags } from '../earmarks'
import { ItemStatus } from '../item-status'
import { readyOptions, requestOptions } from '../new-request'
import { prepareOnIntent } from '../read'
import { EmptyState, Skeleton } from '../states'
import { ProgramUnavailable, useTreasury, type Team } from '../workspace'

/** A workspace page about the open program. It shows the problem instead when no program can be read. */
export function ProgramPage({ eyebrow, title, description, meta, actions, loading = 'Reading the fund…', children }: {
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
      {failure ? <ProgramUnavailable /> : workspace ? children(workspace) : <LoadingScreen label={loading} />}
    </WorkspacePage>
  )
}

/** Roughly how long the current period still runs, or nothing when the height is unknown. */
export function periodTimeLeft(program: Program, height: string) {
  if (height === '0') return ''
  const end = BigInt(program.startHeight) + (BigInt(program.period) + 1n) * BigInt(program.periodBlocks)
  const left = end - BigInt(height)
  return left > 0n ? formatBlocksDuration(left.toString(), program.release) : ''
}

export function ProgramMeta() {
  const { program, sponsorRealm, openPeriod, failure, workspace } = useTreasury()
  if (failure) return null
  if (!program) return <Skeleton label="Reading Onyx…" variant="chip" />
  return (
    <>
      <Status tone={program.status === 'active' ? 'green' : program.status === 'draft' ? 'violet' : 'muted'}>
        {STATUS_LABELS[program.status]}
      </Status>
      {isOfficialFund(program.release, program.id)
        ? <span className="showcase-badge"><Icon name="badgeCheck" size={14} /> Earmarked showcase</span>
        : <Status tone="amber">Community fund</Status>}
      {program.pruned && <Status>Records cleared</Status>}
      {sponsorRealm && <Status>DAO treasurer</Status>}
      {program.status !== 'draft' && !program.pruned && (
        <button
          type="button"
          className="quiet-link period-shortcut label-mono"
          aria-haspopup="dialog"
          onClick={openPeriod}
          {...prepareOnIntent(periodQuery(program, program.period))}
        >
          {program.status === 'active' ? (() => {
            const left = workspace ? periodTimeLeft(program, workspace.height) : ''
            return left ? `This period · ${left} left` : 'This period'
          })() : 'Past periods'} <Icon name="chevron" size={13} />
        </button>
      )}
    </>
  )
}

/** The program's next steps as buttons. A page's own `main` action takes the filled button when it has one. */
export function ProgramActions({ extra, main }: { extra?: ReactNode; main?: ReactNode }) {
  const { programActions, signer, release, openSetup } = useTreasury()
  const [primary, ...rest] = programActions
  const outlined = main && primary ? programActions : rest
  const showGuestCreate = !signer && hasOpenFunding(release)
  return (
    <>
      {extra}
      {showGuestCreate && (
        <button
          type="button"
          className="button button-outline button-small"
          aria-haspopup="dialog"
          onClick={openSetup}
        >
          <Icon name="plus" size={16} /> Create a fund
        </button>
      )}
      {outlined.map((action) => (
        <button key={action.label} type="button" className="button button-outline button-small" aria-haspopup="dialog" onClick={action.onClick}>
          {action.icon === 'adena' ? <BrandImage brand="adena" size={17} /> : <Icon name={action.icon} size={16} />} {action.label}
        </button>
      ))}
      {main ?? (primary && (
        <button type="button" className="button button-small" aria-haspopup="dialog" onClick={primary.onClick}>
          {primary.icon === 'adena' ? <BrandImage brand="adena" size={17} /> : <Icon name={primary.icon} size={16} />} {primary.label}
        </button>
      ))}
    </>
  )
}

/**
 * What the New request / Apply for a grant button does on an open fund: go straight to the form when
 * exactly one team is available, otherwise open the team picker. Undefined when the fund takes no requests.
 */
export function useNewRequest() {
  const { program, teams, roles, signer, rolesLoading, openNewRequest, requestAction } = useTreasury()
  if (!program || program.status !== 'active' || teams.length === 0) return undefined
  const allOpenGrants = isOpenGrantsFund(teams)
  const options = requestOptions(program, teams, roles, signer, rolesLoading)
  const ready = readyOptions(options)
  const openGrantReady = allOpenGrants ? options.filter((option) => !option.closed) : []
  const targets = signer ? ready : openGrantReady
  const only = targets.length === 1 ? targets[0] : undefined
  const primary = allOpenGrants ? openGrantReady.length > 0 : ready.length > 0
  return {
    canAsk: ready.length > 0,
    primary,
    allOpenGrants,
    label: allOpenGrants ? 'Apply for a grant' : 'New request',
    open: () => (only?.details ? requestAction(submitItem(program, only.team.lane, only.details)) : openNewRequest()),
  }
}

export function NewRequestButton({ request }: { request: NonNullable<ReturnType<typeof useNewRequest>> }) {
  return (
    <button
      type="button"
      className={request.primary ? 'button button-small' : 'button button-outline button-small'}
      aria-haspopup="dialog"
      onClick={request.open}
    >
      <Icon name="plus" size={16} /> {request.label}
    </button>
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

const roomNotes = {
  item_cap: 'The most a single request may ask for',
  period_cap: "All that's left of this period's budget",
  shared_balance: 'All the shared fund has left',
  reserve_floor: 'The rest of the fund is the emergency reserve',
  earmarked_elsewhere: 'The rest of the fund is earmarked for other teams',
  lane_frozen: 'This team is frozen right now',
  lane_retired: 'This team is retired',
  exit_window: 'This team is paused until its queued limit change is applied or canceled',
} as const

/** The largest request a team could make right now, and the limit that sets it. A team's budget can be larger
 *  than the shared fund, so its own "left this period" alone would overstate what it can spend. */
export function teamRoom(program: Program, policy: Policy) {
  const check = evaluatePolicySpend(program, policy, 0n)
  return { max: check.maxAllowed.toString(), limit: check.highlight, note: roomNotes[check.highlight] }
}

/** Why a team cannot commit anything, when the program no longer takes requests. */
export function closedBudgetNote(program: Program) {
  if (program.status === 'draft') return 'Opens when the treasurer funds it'
  if (program.pruned) return 'Fund closed · records cleared'
  return program.status === 'issuance_closed' ? 'Closed to new requests' : 'Fund closed · no new requests'
}

export function TeamCard({ team, workspace, href }: { team: Team; workspace: Workspace; href: string }) {
  const { roles } = useTreasury()
  const { program, activity, height } = workspace
  const unit = programAssetUnit(program)
  const { policy, open, cap, used, share } = teamBudget(program, team)
  const room = policy ? teamRoom(program, policy) : { max: '0', limit: 'period_cap' as const, note: '' }
  const page = activity[team.lane]
  const pending = page?.items.filter((item) => item.status === 'reserved').length ?? 0
  const capLabel = `${formatReadableNumber(cap, unit)} ${readableUnit(unit)}`
  const committee = team.kind === 'open_grants' ? roles[team.lane] : undefined
  const openAppsCount = committee?.openApplications?.length ?? pending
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
      {policy && <PolicyTags policy={policy} height={height} status={program.status} release={program.release} />}
      {policy?.registered && open ? (
        <>
          <span className="dash-team-left">
            <span className="label-mono">Can ask for now</span>
            <CoinAmount value={room.max} unit={unit} />
            <small className="dash-team-why" data-limited={room.limit !== 'period_cap' || undefined}>{room.note}</small>
          </span>
          <progress className="policy-meter" value={share} max={100} aria-label={`${team.title} budget used this period`} />
          <span className="dash-team-facts">
            <span><span className="mono">{formatReadableNumber(used, unit)}</span> of <span className="mono">{capLabel}</span> used this period</span>
            <span>
              {pending > 0
                ? <Status tone="violet">{pending}{page?.next != null ? '+' : ''} pending</Status>
                : <span className="muted">Nothing pending</span>}
            </span>
          </span>
          {committee && (
            <span className="dash-team-note">
              <Icon name="users" size={14} /> {committee.quorum ?? 1} of {committee.reviewers.length} reviewers
              {committee.maxOpen !== undefined && ` · ${openAppsCount}/${committee.maxOpen} open`}
              {committee.maxHoldBlocks && ` · ${formatBlocksDuration(committee.maxHoldBlocks, program.release)} window`}
            </span>
          )}
          {policy.earmark && (
            <span className="dash-team-note">
              <Icon name="wallet" size={14} />
              <span>
                Earmarked free: <span className="mono">{formatReadableAmount(policy.earmark.balance.available, unit)}</span>
                {' · '}{policy.earmark.donors} {policy.earmark.donors === 1 ? 'donor' : 'donors'}
              </span>
            </span>
          )}
          {policy.canBreachFloor && <span className="dash-team-note"><Icon name="shield" size={14} /> May use the emergency reserve</span>}
        </>
      ) : policy?.registered ? (
        <>
          <span className="dash-team-left">
            <span className="label-mono">Budget per period</span>
            <span className="dash-team-cap mono">{formatReadableAmount(cap, unit)}</span>
          </span>
          <span className="dash-team-facts">
            <span className="dash-team-note"><Icon name="lock" size={14} /> {closedBudgetNote(program)}</span>
            {pending > 0 && <Status tone="violet">{pending}{page?.next != null ? '+' : ''} pending</Status>}
          </span>
          {committee && (
            <span className="dash-team-note">
              <Icon name="users" size={14} /> {committee.quorum ?? 1} of {committee.reviewers.length} reviewers
              {committee.maxOpen !== undefined && ` · ${openAppsCount}/${committee.maxOpen} open`}
              {committee.maxHoldBlocks && ` · ${formatBlocksDuration(committee.maxHoldBlocks, program.release)} window`}
            </span>
          )}
          {policy.earmark && (
            <span className="dash-team-note">
              <Icon name="wallet" size={14} />
              <span>
                Earmarked free: <span className="mono">{formatReadableAmount(policy.earmark.balance.available, unit)}</span>
                {' · '}{policy.earmark.donors} {policy.earmark.donors === 1 ? 'donor' : 'donors'}
              </span>
            </span>
          )}
        </>
      ) : (
        <span className="dash-team-setup">
          <Icon name="settings" size={15} /> {program.status === 'active' ? 'Needs setting up before taking requests' : 'Needs setting up before the fund opens'}
        </span>
      )}
    </Link>
  )
}

export function AttentionList({ items, empty, limit }: { items: Attention[]; empty: ReactNode; limit?: number }) {
  const { openItem, openRefund, openProgram, openPolicy, id, release } = useTreasury()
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
            <button
              type="button"
              className="dash-attention-row"
              data-tone={entry.tone}
              aria-haspopup="dialog"
              onClick={open}
              {...entry.open === 'item' && entry.item && prepareOnIntent(itemQuery({ id, release }, entry.item))}
            >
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

/** The first page of every team's reservations, newest decisions first. */
export function recentRequests(workspace: Workspace, teams: Team[]) {
  return teams
    .flatMap((team) => (workspace.activity[team.lane]?.items ?? []).map((item) => ({ item, team })))
    .sort((a, b) => compareRequests(a.item, b.item))
}

export function RequestRows({ rows, unit, empty }: {
  rows: { item: Reservation; team: Team }[]
  unit: string
  empty: ReactNode
}) {
  const { openItem, address, program, workspace, id, release } = useTreasury()
  if (rows.length === 0) return <>{empty}</>
  return (
    <div className="activity-list dash-request-list">
      {rows.map(({ item, team }) => (
        <button
          type="button"
          className="activity-row"
          key={`${team.lane}:${item.id}`}
          aria-haspopup="dialog"
          onClick={() => openItem(item)}
          {...prepareOnIntent(itemQuery({ id, release }, item))}
        >
          <PolicyTile lane={team.lane} kind={team.kind} />
          <span className="activity-info">
            {/* The memo is what people called the request, so it leads; the on-chain name follows. */}
            <strong>{item.memo || <>{team.item} <span className="mono">#{item.id}</span></>}</strong>
            <small>
              {team.title} · {item.memo ? <>{team.item} <span className="mono">#{item.id}</span> · </> : null}
              {item.period === program?.period ? 'this period' : <>period <span className="mono">{item.period}</span></>}
              {address === item.recipient ? ' · Your payment' : ''}
            </small>
          </span>
          <span className="activity-state"><ItemStatus item={item} height={workspace?.height} frozen={Boolean(program && findPolicy(program, team.lane)?.frozen)} /></span>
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
      <p>The treasurer adds teams while the fund is being set up.</p>
    </EmptyState>
  )
}

/** The eyebrow on a program sub-page: the open program, since the title already names the page. */
export function useProgramEyebrow() {
  const { program, id } = useTreasury()
  return program?.title || `Fund #${id}`
}
