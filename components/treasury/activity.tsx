'use client'

import { useState } from 'react'
import { Amount } from '@/components/budget-card'
import { Icon, PolicyTile, Status } from '@/components/ui'
import {
  isItemFilter,
  LANES,
  POLICIES,
  type ActivityPage,
  type ItemFilter,
  type Lane,
  type PolicyDetails,
  type Reservation,
  type Workspace,
} from '@/lib/budget'
import { ItemStatus } from './details'
import { useTreasuryRead } from './read'

const filterLabels: Record<ItemFilter, string> = {
  all: 'All reservations',
  pending: 'Awaiting decision',
  review: 'Awaiting my decision',
  expiring: 'Ready to expire',
  claimable: 'Claimable',
  mine: 'Payable to my wallet',
  paid: 'Paid',
  closed: 'Rejected or expired',
}

export function Activity({
  workspace,
  revision,
  address,
  onItem,
  onRefund,
  onPolicy,
}: {
  workspace: Workspace
  revision: number
  address?: string
  onItem: (item: Reservation) => void
  onRefund: () => void
  onPolicy: (lane: Lane) => void
}) {
  const { program, activity, refund } = workspace
  const [lane, setLane] = useState<Lane>('maintenance')
  const [filter, setFilter] = useState<ItemFilter>('all')
  const [pages, setPages] = useState([0])
  const offset = pages.at(-1)!
  const base = `program=${program.id}&release=${program.release}`
  const maintenance = useTreasuryRead<PolicyDetails>(
    address && program.policies.maintenance.registered
      ? `view=policy&${base}&lane=maintenance`
      : null,
    revision,
  )
  const reimbursements = useTreasuryRead<PolicyDetails>(
    address && program.policies.reimbursements.registered
      ? `view=policy&${base}&lane=reimbursements`
      : null,
    revision,
  )
  const policy = { maintenance: maintenance.data, reimbursements: reimbursements.data }
  const canReviewLane = Boolean(address && policy[lane]?.reviewers.includes(address))
  const constraint =
    (filter === 'mine' && !address) || (filter === 'review' && !canReviewLane) ? 'all' : filter
  const fromWorkspace = offset === 0 && constraint === 'all'
  const forWallet = constraint === 'mine' || constraint === 'review'
  const page = useTreasuryRead<ActivityPage>(
    fromWorkspace
      ? null
      : `view=activity&${base}&lane=${lane}&offset=${offset}&filter=${constraint}${forWallet ? `&address=${address}` : ''}`,
    revision,
  )
  const records = fromWorkspace ? activity[lane] : page.data
  const next = records?.next
  const availableRoles = LANES.flatMap((key) => {
    if (!address) return []
    const roles = policy[key]
    if (address === roles?.submitter && program.status === 'active')
      return [{ lane: key, review: false }]
    if (roles?.reviewers.includes(address) && program.activeReservations !== '0')
      return [{ lane: key, review: true }]
    return []
  })

  function select(nextLane: Lane, nextFilter: ItemFilter) {
    setLane(nextLane)
    setFilter(nextFilter)
    setPages([0])
  }

  return (
    <div className="activity-panel">
      {address &&
        (availableRoles.length > 0 || (address === refund?.recipient && !refund.paid)) && (
          <div className="task-shortcuts">
            <span className="label-mono">Your actions</span>
            {availableRoles.map(({ lane: key, review }) => (
              <button
                key={key}
                className="button button-small button-outline"
                type="button"
                onClick={() => (review ? select(key, 'review') : onPolicy(key))}
              >
                {review
                  ? `Review ${POLICIES[key].title.toLowerCase()}`
                  : `Submit ${POLICIES[key].item.toLowerCase()}`}
              </button>
            ))}
            {address === refund?.recipient && !refund.paid && (
              <button
                type="button"
                className="button button-small button-outline"
                onClick={onRefund}
              >
                Withdraw refund
              </button>
            )}
          </div>
        )}
      <div className="activity-controls">
        <div className="activity-tabs" role="group" aria-label="Spending policy">
          {LANES.map((key) => (
            <button
              type="button"
              aria-pressed={lane === key}
              key={key}
              onClick={() => select(key, constraint)}
            >
              {POLICIES[key].title}
            </button>
          ))}
        </div>
        <label className="filter-field">
          <span>Filter</span>
          <select
            value={constraint}
            onChange={(event) => {
              if (isItemFilter(event.target.value)) select(lane, event.target.value)
            }}
          >
            {Object.entries(filterLabels)
              .filter(([key]) => (key !== 'mine' || address) && (key !== 'review' || canReviewLane))
              .map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
          </select>
        </label>
      </div>
      {page.error && (
        <p className="form-error" role="alert">
          {page.error}
        </p>
      )}
      <div className="activity-list" aria-busy={page.loading}>
        {records?.items.map((item) => (
          <button
            type="button"
            className="activity-row"
            key={`${lane}:${item.id}`}
            aria-haspopup="dialog"
            onClick={() => onItem(item)}
          >
            <PolicyTile lane={lane} />
            <span className="activity-info">
              <strong>
                {POLICIES[lane].item} <span className="mono">#{item.id}</span>
              </strong>
              <small>
                Period <span className="mono">{item.period}</span>
                {address === item.recipient ? ' · Your payment' : ''}
              </small>
            </span>
            <span className="activity-state">
              <ItemStatus item={item} />
            </span>
            <span className="activity-amount">
              <Amount value={item.amount} />
              <small>ugnot</small>
            </span>
            <Icon name="arrow" size={17} className="activity-arrow" />
          </button>
        ))}
        {page.loading && !records && (
          <p className="activity-empty muted" role="status">
            Reading reservations…
          </p>
        )}
        {records?.items.length === 0 && (
          <p className="activity-empty muted">No matching reservations on this page.</p>
        )}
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
      {refund &&
        (constraint === 'all' ||
          (constraint === 'claimable' && !refund.paid) ||
          (constraint === 'paid' && refund.paid) ||
          (constraint === 'mine' && address === refund.recipient && !refund.paid)) && (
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
              <strong>Sponsor refund</strong>
            </span>
            <span className="activity-state">
              <Status tone={refund.paid ? 'green' : 'violet'}>
                {refund.paid ? 'Paid' : 'Claimable'}
              </Status>
            </span>
            <span className="activity-amount">
              <Amount value={refund.amount} />
              <small>ugnot</small>
            </span>
            <Icon name="arrow" size={17} className="activity-arrow" />
          </button>
        )}
    </div>
  )
}
