'use client'

import { useEffect, useState } from 'react'
import { CoinAmount } from '@/components/budget-card'
import { Icon, PolicyTile, Status } from '@/components/ui'
import { programAssetUnit } from '@/lib/assets'
import {
  hasDynamicLanes,
  hasEarmarks,
  isExitWindowOpen,
  isItemFilter,
  knownPolicyKind,
  policyApprovers,
  policyInfo,
  programPolicies,
  type ActivityPage,
  type ItemFilter,
  type Policy,
  type PolicyKind,
  type PolicyLane,
  type Program,
  type ProgramRoles,
  type Reservation,
  type Workspace,
} from '@/lib/budget'
import { ItemStatus } from './details'
import { useTreasuryRead } from './read'
import { EmptyState, Skeleton } from './states'

const statusOrder: Record<Reservation['status'], number> = { reserved: 0, approved: 1, rejected: 2, expired: 3, canceled: 4 }

const filterLabels: Record<ItemFilter, string> = {
  all: 'All requests',
  pending: 'Waiting for approval',
  review: 'Waiting for my decision',
  expiring: 'Ran out of time',
  claimable: 'Ready to collect',
  mine: 'Ready for me to collect',
  paid: 'Paid',
  closed: 'Not approved or out of time',
}

export function canSubmitShortcut(
  program: Pick<Program, 'status' | 'release'>,
  policy: Policy,
  kind: PolicyKind,
) {
  return (
    program.status === 'active' &&
    policy.registered &&
    !policy.frozen &&
    !policy.retired &&
    kind !== 'custom' &&
    !(hasEarmarks(program.release) && isExitWindowOpen(policy, program.status))
  )
}

export function Activity({
  workspace,
  revision,
  address,
  policy,
  initialLane,
  lockLane = false,
  onItem,
  onRefund,
  onPolicy,
}: {
  workspace: Workspace
  revision: number
  address?: string
  policy: ProgramRoles
  initialLane?: PolicyLane
  /** Show one team's reservations only, without the team tabs. */
  lockLane?: boolean
  onItem: (item: Reservation) => void
  onRefund: () => void
  onPolicy: (lane: PolicyLane) => void
}) {
  const { program, activity, refund } = workspace
  const unit = programAssetUnit(program)
  const lanes = programPolicies(program).map((rule) => {
    const kind = policy[rule.lane]?.kind ?? knownPolicyKind(program.release, rule.lane, rule.path)
    return { lane: rule.lane, kind, policy: rule, info: policyInfo(rule.lane, kind) }
  })
  const laneKeys = lanes.map(({ lane }) => lane).join('\u0000')
  const [selectedLane, setLane] = useState<PolicyLane | undefined>(initialLane)
  // Without a team picked, the page opens on the latest requests of every team together.
  const [allTeams, setAllTeams] = useState(!lockLane && !initialLane)
  const [filter, setFilter] = useState<ItemFilter>('all')
  const [pages, setPages] = useState([0])
  const [retry, setRetry] = useState(0)
  const selected = lanes.find((entry) => entry.lane === selectedLane) ?? lanes[0]
  const lane = selected?.lane
  const offset = pages.at(-1)!
  const base = `program=${program.id}&release=${program.release}`
  const roles = lane === undefined ? undefined : policy[lane]
  const canReviewLane = Boolean(address && policyApprovers(roles).includes(address))
  const constraint =
    (filter === 'mine' && !address) || (filter === 'review' && !canReviewLane) ? 'all' : filter
  const fromWorkspace = offset === 0 && constraint === 'all'
  const forWallet = constraint === 'mine' || constraint === 'review'
  const page = useTreasuryRead<ActivityPage>(
    fromWorkspace || !lane || program.pruned
      ? null
      : `view=activity&${base}&lane=${lane}&offset=${offset}&filter=${constraint}${forWallet ? `&address=${address}` : ''}`,
    revision + retry,
  )
  const records = fromWorkspace && lane ? activity[lane] : page.data
  const next = records?.next
  // A team page names its own submit action in the page header, so a locked lane only offers its review shortcut.
  const availableRoles = lanes.flatMap((entry) => {
    if (!address || (lockLane && entry.lane !== lane)) return []
    const roles = policy[entry.lane]
    const actions: ((typeof entry) & { review: boolean })[] = []
    if ((entry.kind === 'open_grants' || address === roles?.submitter) && canSubmitShortcut(program, entry.policy, entry.kind)) {
      if (!lockLane) actions.push({ ...entry, review: false })
    }
    if (policyApprovers(roles).includes(address) && program.activeReservations !== '0') {
      actions.push({ ...entry, review: true })
    }
    return actions
  })

  useEffect(() => {
    if (!initialLane || !lanes.some((entry) => entry.lane === initialLane)) return
    setLane(initialLane)
    setAllTeams(false)
    setFilter('all')
    setPages([0])
  }, [initialLane, laneKeys])

  function select(nextLane: PolicyLane, nextFilter: ItemFilter) {
    setAllTeams(false)
    setLane(nextLane)
    setFilter(nextFilter)
    setPages([0])
  }

  if (!selected) return <EmptyState icon="layers" title="Add a spending team to start recording requests." />
  const { info } = selected
  const merged = allTeams
    ? lanes
      .flatMap((entry) => (activity[entry.lane]?.items ?? []).map((item) => ({ item, entry })))
      .sort((a, b) =>
        statusOrder[a.item.status] - statusOrder[b.item.status] ||
        Number(a.item.paid) - Number(b.item.paid) ||
        Number(BigInt(b.item.id) - BigInt(a.item.id)))
    : []
  const moreInTeams = allTeams && lanes.some((entry) => activity[entry.lane]?.next != null)
  const showRefund = allTeams || constraint === 'all' ||
    (constraint === 'claimable' && !refund?.paid) ||
    (constraint === 'paid' && refund?.paid) ||
    (constraint === 'mine' && address === refund?.recipient && !refund?.paid)
  const row = (item: Reservation, entry: (typeof lanes)[number], withTeam: boolean) => (
    <button
      type="button"
      className="activity-row"
      key={`${entry.lane}:${item.id}`}
      aria-haspopup="dialog"
      onClick={() => onItem(item)}
    >
      <PolicyTile lane={entry.lane} kind={entry.kind} />
      <span className="activity-info">
        {/* The memo is what people called the request, so it leads, as on the overview; the on-chain name follows. */}
        <strong>{item.memo || <>{entry.info.item} <span className="mono">#{item.id}</span></>}</strong>
        <small>
          {withTeam ? `${entry.info.title} · ` : ''}
          {item.memo ? <>{entry.info.item} <span className="mono">#{item.id}</span> · </> : null}
          {item.period === program.period ? 'this period' : <>period <span className="mono">{item.period}</span></>}
          {address === item.recipient ? ' · Your payment' : ''}
        </small>
      </span>
      <span className="activity-state">
        <ItemStatus item={item} height={workspace.height} frozen={Boolean(entry.policy.frozen)} />
      </span>
      <CoinAmount className="activity-amount" value={item.amount} unit={unit} />
      <Icon name="arrow" size={17} className="activity-arrow" />
    </button>
  )

  return (
    <div className="activity-panel">
      {address &&
        (availableRoles.length > 0 || (!lockLane && address === refund?.recipient && !refund.paid)) && (
          <div className="task-shortcuts">
            <span className="label-mono">Your actions</span>
            {availableRoles.map(({ lane: key, kind, info, review }) => (
              <button
                key={`${key}:${review ? 'review' : 'submit'}`}
                className="button button-small button-outline"
                type="button"
                onClick={() => (review ? select(key, 'review') : onPolicy(key))}
              >
                {kind === 'optimistic'
                  ? review ? `Review ${info.title.toLowerCase()} proposals` : 'Propose spending'
                  : kind === 'open_grants'
                    ? review ? `Review ${info.title.toLowerCase()}` : `Apply to ${info.title.toLowerCase()}`
                    : review ? `Review ${info.title.toLowerCase()}` : `Submit ${info.item.toLowerCase()}`}
              </button>
            ))}
            {!lockLane && address === refund?.recipient && !refund.paid && (
              <button
                type="button"
                className="button button-small button-outline"
                onClick={onRefund}
              >
                Collect leftover
              </button>
            )}
          </div>
        )}
      {program.pruned ? <EmptyState icon="receipt" title="Old request records were cleared."><p>The final ledger stays on Onyx, and Transactions still lists every payout.</p></EmptyState> : <>
      <div className="activity-controls">
        {!lockLane && <div className="activity-tabs policy-tabs" role="group" aria-label="Team">
          {lanes.length > 1 && (
            <button type="button" aria-pressed={allTeams} onClick={() => { setAllTeams(true); setFilter('all'); setPages([0]) }}>
              All teams
            </button>
          )}
          {lanes.map(({ lane: key, info }) => (
            <button
              type="button"
              aria-pressed={!allTeams && lane === key}
              key={key}
              onClick={() => select(key, constraint)}
            >
              {info.title}
            </button>
          ))}
        </div>}
        {!allTeams && <label className="filter-field">
          <span>Filter</span>
          <select
            value={constraint}
            onChange={(event) => {
              if (isItemFilter(event.target.value)) select(selected.lane, event.target.value)
            }}
          >
            {Object.entries(filterLabels)
              .filter(([key]) => (key !== 'mine' || address) && (key !== 'review' || canReviewLane))
              .map(([value, label]) => (
                <option key={value} value={value}>
                  {value === 'closed' && hasDynamicLanes(program.release) ? 'Rejected, expired, or canceled' : label}
                </option>
              ))}
          </select>
        </label>}
      </div>
      {allTeams ? (
        <div className="activity-list">
          {merged.map(({ item, entry }) => row(item, entry, true))}
          {merged.length === 0 && (
            <EmptyState icon="layers" title="No requests yet.">
              <p>Requests appear here once a team reserves funds.</p>
            </EmptyState>
          )}
          {moreInTeams && (
            <p className="activity-more muted">Showing the latest page of each team. Pick a team to filter or see older requests.</p>
          )}
        </div>
      ) : <>
      {page.error && (
        <p className="form-error" role="alert">
          {page.error}{' '}
          <button
            type="button"
            className="quiet-link"
            disabled={page.loading}
            onClick={() => setRetry((current) => current + 1)}
          >
            Retry
          </button>
        </p>
      )}
      <div className="activity-list" aria-busy={page.loading}>
        {records?.items.map((item) => row(item, selected, false))}
        {page.loading && !records && <Skeleton label="Reading reservations…" />}
        {records?.items.length === 0 && (constraint !== 'all' || offset > 0 ? (
          <EmptyState icon="layers" title="No requests match this filter.">
            <button type="button" className="quiet-link" onClick={() => select(selected.lane, 'all')}>Show all requests</button>
          </EmptyState>
        ) : (
          <EmptyState icon="layers" title="No requests yet.">
            <p>{info.title} requests appear here once the team reserves funds.</p>
            {!lockLane && (
              <button type="button" className="quiet-link" onClick={() => onPolicy(selected.lane)}>View {info.title} policy <Icon name="arrow" size={15} /></button>
            )}
          </EmptyState>
        ))}
      </div>
      {(offset > 0 || next != null) && (
        <div className="pagination">
          <button
            type="button"
            className="button button-small button-outline"
            disabled={pages.length === 1 || page.loading}
            onClick={() => setPages((current) => current.slice(0, -1))}
          >
            Previous
          </button>
          <span className="label-mono">Page {pages.length}</span>
          <button
            type="button"
            className="button button-small button-outline"
            disabled={next == null || page.loading}
            onClick={() => {
              if (next != null) setPages((current) => [...current, next])
            }}
          >
            Next
          </button>
        </div>
      )}
      </>}
      </>}
      {refund && !lockLane && showRefund && (
          <button
            type="button"
            className="activity-row activity-refund"
            aria-haspopup="dialog"
            onClick={onRefund}
          >
            <span className="candy-tile candy-green">
              <Icon name="wallet" />
            </span>
            <span className="activity-info">
              <strong>Leftover money</strong>
            </span>
            <span className="activity-state">
              <Status tone={refund.paid ? 'green' : 'violet'}>
                {refund.paid ? 'Collected' : 'Ready to collect'}
              </Status>
            </span>
            <CoinAmount className="activity-amount" value={refund.amount} unit={unit} />
            <Icon name="arrow" size={17} className="activity-arrow" />
          </button>
        )}
    </div>
  )
}
