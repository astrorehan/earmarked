'use client'

import { Status } from '@/components/ui'
import { payDueSchedule, stopSchedule, voteSchedule, type Action } from '@/lib/actions'
import {
  type Release,
  explorerPath,
  formatAmount,
  formatBlocksDuration,
  realms,
  type PolicyDetails,
  type PolicyLane,
  type Program,
  type StipendSchedule,
} from '@/lib/budget'
import { Address } from './dialog'
import { Facts, ProgramAmount } from './facts'

const SCHEDULE_STATUS: Record<StipendSchedule['status'], { label: string; tone: 'muted' | 'green' | 'violet' | 'amber' | 'red' }> = {
  pending: { label: 'Waiting for approvers', tone: 'amber' },
  active: { label: 'Active', tone: 'green' },
  completed: { label: 'Completed', tone: 'violet' },
  stopped: { label: 'Stopped', tone: 'red' },
  rejected: { label: 'Rejected', tone: 'muted' },
}

function nextPaymentText(schedule: StipendSchedule, height: string, release: Release): string {
  if (schedule.status !== 'active') return ''
  if (schedule.dueNow) return 'Due now'
  if (height === '0') return `At block ${formatAmount(schedule.nextDueHeight)}`
  const wait = BigInt(schedule.nextDueHeight) - BigInt(height)
  return wait <= 0n
    ? 'Due now'
    : `At block ${formatAmount(schedule.nextDueHeight)} (${formatBlocksDuration(wait.toString(), release)} from now)`
}

export function StipendSchedules({
  program,
  lane,
  details,
  height,
  address,
  sponsor,
  onAction,
  heading = true,
}: {
  program: Program
  lane: PolicyLane
  details: PolicyDetails
  height: string
  address?: string
  sponsor: boolean
  onAction: (action: Action) => void
  /** The team page already titles its panel, so it hides this label. */
  heading?: boolean
}) {
  const schedules = details.schedules ?? []
  const quorum = details.quorum ?? 1
  const seat = address ? details.reviewers.indexOf(address) : -1
  const approver = seat >= 0
  const active = program.status === 'active'
  if (details.schedulesPruned) {
    return <p className="muted">Schedule records for this team were cleared after the fund closed.</p>
  }
  const count = Number(details.scheduleCount ?? schedules.length)
  return (
    <section className="schedule-section" aria-label={heading ? 'Recurring payments' : undefined}>
      <div className="schedule-section-head">
        {heading ? <p className="label-mono">Recurring payments</p> : <span />}
        <small className="muted">
          {count === 0 ? 'None yet' : count > schedules.length ? `Newest ${schedules.length} of ${count}` : `${count} in total`}
        </small>
      </div>
      {count === 0 && (
        <p className="muted">
          {approver
            ? 'Propose a schedule below. Once approved, each payment comes due on its own.'
            : 'An approver proposes a schedule; once approved, each payment comes due on its own.'}
        </p>
      )}
      <ul className="schedule-list">
        {schedules.map((schedule) => {
          const status = SCHEDULE_STATUS[schedule.status]
          const approvals = schedule.votes.filter((vote) => vote === 'approved').length
          const rejections = schedule.votes.filter((vote) => vote === 'rejected').length
          const canVote = Boolean(
            active && approver && address && schedule.status === 'pending' && address !== schedule.recipient &&
            schedule.votes[seat] === '' && !schedule.voters.includes(address),
          )
          const canStop = (approver || sponsor) && (schedule.status === 'pending' || schedule.status === 'active')
          const canPay = Boolean(address && active && schedule.status === 'active' && schedule.dueNow)
          const next = nextPaymentText(schedule, height, program.release)
          return (
            <li key={schedule.id} className="schedule-card">
              <div className="schedule-card-head">
                <strong>Schedule #{schedule.id}</strong>
                <Status tone={schedule.dueNow ? 'amber' : status.tone}>{schedule.dueNow ? 'Payment due' : status.label}</Status>
              </div>
              {schedule.memo && <p className="schedule-memo">{schedule.memo}</p>}
              <Facts
                rows={[
                  { label: 'Payee', value: <Address address={schedule.recipient} short /> },
                  { label: 'Each payment', value: <ProgramAmount value={schedule.amount} program={program} /> },
                  { label: 'Every', value: `${formatAmount(schedule.everyBlocks)} blocks (${formatBlocksDuration(schedule.everyBlocks, program.release)})` },
                  { label: 'Paid', value: `${schedule.paidCount} of ${schedule.totalPayments}` },
                  ...(next ? [{ label: 'Next payment', value: next }] : []),
                  ...(schedule.status === 'pending'
                    ? [{ label: 'Votes', value: `${approvals} of ${quorum} approvals${rejections ? ` · ${rejections} against` : ''}` }]
                    : []),
                  ...(schedule.status === 'stopped'
                    ? [{ label: 'Stopped', value: schedule.stopReason || 'No reason given' }]
                    : []),
                  ...(schedule.paidItems.length
                    ? [{
                        label: 'Payments made',
                        value: (
                          <span className="schedule-items">
                            {schedule.paidItems.map((item) => (
                              <a key={item} href={explorerPath(program.release, realms(program.release).treasury, `${program.id}/${lane}/${item}`)}>
                                #{item}
                              </a>
                            ))}
                          </span>
                        ),
                      }]
                    : []),
                ]}
              />
              {(canPay || canVote || canStop) && (
                <div className="schedule-actions">
                  {canPay && (
                    <button type="button" className="button button-small" onClick={() => onAction(payDueSchedule(program, lane, schedule))}>
                      Run payment
                    </button>
                  )}
                  {canVote && (
                    <>
                      <button type="button" className="button button-small" onClick={() => onAction(voteSchedule(program, lane, schedule, true))}>
                        Approve
                      </button>
                      <button type="button" className="button button-small button-outline" onClick={() => onAction(voteSchedule(program, lane, schedule, false))}>
                        Reject
                      </button>
                    </>
                  )}
                  {canStop && (
                    <button type="button" className="button button-small button-outline" onClick={() => onAction(stopSchedule(program, lane, schedule))}>
                      Stop
                    </button>
                  )}
                </div>
              )}
              {schedule.dueNow && !address && (
                <p className="muted">Connect any wallet to run this payment.</p>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
