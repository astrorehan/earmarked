'use client'

import { useState, type ReactNode } from 'react'
import { Amount } from '@/components/budget-card'
import { Icon, PolicyTile, Status } from '@/components/ui'
import {
  configurePolicy,
  decideItem,
  fundProgram,
  submitItem,
  treasuryAction,
  type Action,
} from '@/lib/actions'
import {
  explorerPath,
  formatAmount,
  LANES,
  percentageOf,
  POLICIES,
  programURL,
  realms,
  shortenAddress,
  STATUS_LABELS,
  type Claim,
  type ItemDetails,
  type Lane,
  type PolicyDetails,
  type Program,
  type Reservation,
} from '@/lib/budget'
import { Address, Dialog } from './dialogs'
import { useTreasuryRead } from './read'

type Context = {
  program: Program
  address?: string
  onAction: (action: Action) => void
  onClose: () => void
}

function Facts({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="fact-list">
      {rows.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function ItemStatus({ item }: { item: Reservation }) {
  if (item.paid) return <Status tone="green">Paid</Status>
  if (item.canExpire) return <Status tone="amber">Ready to expire</Status>
  const tone = { reserved: 'violet', approved: 'green', rejected: 'red', expired: 'amber' } as const
  return <Status tone={tone[item.status]}>{STATUS_LABELS[item.status]}</Status>
}

export function ProgramDialog({
  program,
  address,
  onAction,
  onClose,
  onPolicy,
}: Context & { onPolicy: (lane: Lane) => void }) {
  const sponsor = address === program.sponsor
  const draftReady =
    program.status === 'draft' &&
    Object.values(program.policies).every((policy) => policy.registered)
  return (
    <Dialog title={`Program #${program.id}`} onClose={onClose}>
      <Status tone={program.status === 'active' ? 'green' : 'muted'}>
        {STATUS_LABELS[program.status]}
      </Status>
      {program.status === 'draft' && (
        <div className="setup-steps">
          <h3>Set up this program</h3>
          {LANES.map((lane) => (
            <div className="setup-step" key={lane}>
              <span>{POLICIES[lane].title} roles</span>
              {program.policies[lane].registered ? (
                <Status tone="green">Configured</Status>
              ) : sponsor ? (
                <button type="button" className="quiet-link" onClick={() => onPolicy(lane)}>
                  Configure <Icon name="arrow" size={15} />
                </button>
              ) : (
                <Status tone="amber">Pending</Status>
              )}
            </div>
          ))}
          <div className="setup-step">
            <span>Open with a deposit</span>
            <Status tone={draftReady ? 'green' : 'muted'}>
              {draftReady ? 'Ready' : 'Configure both policies'}
            </Status>
          </div>
        </div>
      )}
      <Facts
        rows={[
          { label: 'Sponsor', value: <Address address={program.sponsor} /> },
          {
            label: 'Opening block',
            value: program.startHeight === '0' ? '—' : <Amount value={program.startHeight} />,
          },
          {
            label: 'Issuance ends at block',
            value: program.issueEndHeight === '0' ? '—' : <Amount value={program.issueEndHeight} />,
          },
          {
            label: 'Period length',
            value: (
              <>
                <Amount value={program.periodBlocks} /> blocks
              </>
            ),
          },
          {
            label: 'Maximum hold',
            value: (
              <>
                <Amount value={program.maxHoldBlocks} /> blocks
              </>
            ),
          },
          { label: 'Active reservations', value: <Amount value={program.activeReservations} /> },
        ]}
      />
      {sponsor && (draftReady || program.status === 'active') && (
        <button
          type="button"
          className="button button-wide"
          onClick={() => onAction(fundProgram(program))}
        >
          {draftReady ? 'Open and fund program' : 'Add funds'}
        </button>
      )}
      {sponsor && program.status === 'active' && (
        <button
          type="button"
          className="button button-outline button-wide"
          onClick={() =>
            onAction(
              treasuryAction(
                program,
                'Close issuance',
                `Stop new reservations in Program #${program.id}. Existing reservations can still be resolved before their deadlines.`,
                'CloseIssuance',
                [program.id],
              ),
            )
          }
        >
          Close issuance
        </button>
      )}
      {address && program.status === 'issuance_closed' && program.activeReservations === '0' && (
        <button
          type="button"
          className="button button-wide"
          onClick={() =>
            onAction(
              treasuryAction(
                program,
                'Finalize program',
                `Close Program #${program.id}. The remaining balance becomes the sponsor’s refund and approved claims remain payable.`,
                'FinalizeClose',
                [program.id],
              ),
            )
          }
        >
          Finalize program
        </button>
      )}
      {program.status === 'issuance_closed' && program.activeReservations !== '0' && (
        <p className="muted">
          Resolve or expire the remaining reservations to unlock the sponsor refund.
        </p>
      )}
      <a className="quiet-link" href={explorerPath(realms(program.release).treasury, program.id)}>
        View program on Onyx <Icon name="external" size={15} />
      </a>
    </Dialog>
  )
}

export function PolicyDialog({
  program,
  lane,
  address,
  onAction,
  onClose,
}: Context & { lane: Lane }) {
  const policy = program.policies[lane]
  const details = useTreasuryRead<PolicyDetails>(
    policy.registered
      ? `view=policy&release=${program.release}&program=${program.id}&lane=${lane}`
      : null,
  )
  const canConfigure =
    !policy.registered && program.status === 'draft' && address === program.sponsor
  const canSubmit = Boolean(
    address && details.data?.submitter === address && program.status === 'active',
  )
  const canReserve =
    program.balance.available !== '0' && BigInt(policy.used) < BigInt(policy.periodCap)
  const percent = percentageOf(policy.used, policy.periodCap)

  return (
    <Dialog title={POLICIES[lane].title} onClose={onClose}>
      <div className="wallet-tile">
        <PolicyTile lane={lane} />
        <span>
          <strong>{POLICIES[lane].rule}</strong>
          <small>Program #{program.id}</small>
        </span>
        <Status tone={policy.registered ? 'green' : 'amber'}>
          {policy.registered ? 'Configured' : 'Setup needed'}
        </Status>
      </div>
      <div className="policy-cap">
        <p className="label-mono">Period {program.period} usage</p>
        <p>
          <Amount value={policy.used} />{' '}
          <span className="muted">
            / <Amount value={policy.periodCap} /> ugnot
          </span>
        </p>
        <progress className="policy-meter" value={percent} max={100} aria-label="Period cap used" />
        <p className="muted">
          Item cap <Amount value={policy.itemCap} /> ugnot
        </p>
      </div>
      {details.loading && (
        <p className="muted" role="status">
          Reading policy roles…
        </p>
      )}
      {details.error && (
        <p className="form-error" role="alert">
          {details.error}
        </p>
      )}
      {details.data && (
        <Facts
          rows={[
            {
              label: lane === 'maintenance' ? 'Coordinator' : 'Expense clerk',
              value: <Address address={details.data.submitter} />,
            },
            ...details.data.reviewers.map((reviewer, index) => ({
              label: lane === 'maintenance' ? `Reviewer ${index + 1}` : 'Finance officer',
              value: <Address address={reviewer} />,
            })),
          ]}
        />
      )}
      {canConfigure && (
        <button
          type="button"
          className="button button-wide"
          onClick={() => onAction(configurePolicy(lane, program))}
        >
          Configure policy
        </button>
      )}
      {canSubmit &&
        (canReserve ? (
          <button
            type="button"
            className="button button-wide"
            onClick={() =>
              onAction(
                submitItem(
                  program,
                  lane,
                  lane === 'reimbursements' ? details.data?.reviewers[0] : undefined,
                ),
              )
            }
          >
            Submit {lane === 'maintenance' ? 'milestone' : 'expense'}
          </button>
        ) : (
          <p className="muted">The shared balance or this period’s allocation has been used.</p>
        ))}
      <a className="quiet-link" href={explorerPath(policy.path, program.id)}>
        View policy on Onyx <Icon name="external" size={15} />
      </a>
    </Dialog>
  )
}

export function ItemDialog({
  program,
  lane,
  itemId,
  height,
  address,
  onAction,
  onClose,
  onWallet,
}: Context & { lane: Lane; itemId: string; height: string; onWallet: () => void }) {
  const [copied, setCopied] = useState(false)
  const details = useTreasuryRead<ItemDetails & { reservation: Reservation }>(
    `view=item&release=${program.release}&program=${program.id}&lane=${lane}&item=${itemId}`,
  )
  const roles = useTreasuryRead<PolicyDetails>(
    details.data
      ? `view=policy&release=${program.release}&program=${program.id}&lane=${lane}`
      : null,
  )
  const title = `${POLICIES[lane].item} #${itemId}`
  const onyxItem = explorerPath(realms(program.release).treasury, `${program.id}/${lane}/${itemId}`)
  const item = details.data?.reservation
  if (!item) {
    return (
      <Dialog title={title} onClose={onClose}>
        {details.error ? (
          <p role="alert" className="form-error">
            {details.error}
          </p>
        ) : (
          <p role="status" className="muted">
            Reading reservation…
          </p>
        )}
        <a href={onyxItem} className="quiet-link">
          View item on Onyx <Icon name="external" size={15} />
        </a>
      </Dialog>
    )
  }
  const reviewerIndex = address ? (roles.data?.reviewers.indexOf(address) ?? -1) : -1
  const canReview =
    item.status === 'reserved' &&
    !item.canExpire &&
    address !== item.recipient &&
    reviewerIndex >= 0 &&
    details.data?.votes[reviewerIndex] === ''
  const canWithdraw = item.status === 'approved' && !item.paid && address === item.recipient
  const blocksLeft = BigInt(item.deadline) - BigInt(height)

  return (
    <Dialog title={title} onClose={onClose}>
      <div className="wallet-tile">
        <PolicyTile lane={lane} />
        <span>
          <strong>{POLICIES[lane].title}</strong>
          <small>Program #{program.id}</small>
        </span>
        <ItemStatus item={item} />
      </div>
      <Facts
        rows={[
          { label: 'Recipient', value: <Address address={item.recipient} /> },
          {
            label: 'Amount',
            value: (
              <>
                <Amount value={item.amount} /> ugnot
              </>
            ),
          },
          { label: 'Origin period', value: <Amount value={item.period} /> },
          { label: 'Deadline block', value: <Amount value={item.deadline} /> },
          ...(height !== '0' && item.status === 'reserved' && !item.canExpire
            ? [
                {
                  label: 'Blocks remaining',
                  value: <Amount value={(blocksLeft > 0n ? blocksLeft : 0n).toString()} />,
                },
              ]
            : []),
          ...(details.data
            ? [{ label: 'Evidence commitment', value: <Address address={details.data.evidence} /> }]
            : []),
        ]}
      />
      {roles.error && (
        <p role="alert" className="form-error">
          {roles.error}
        </p>
      )}
      {details.data && (
        <div className="decision-row">
          <p className="label-mono">
            {lane === 'maintenance' ? 'Reviewer votes' : 'Finance decision'}
          </p>
          <ul className="decision-votes">
            {details.data.votes.map((vote, index) => (
              <li key={index}>
                <span>
                  {roles.data?.reviewers[index]
                    ? shortenAddress(roles.data.reviewers[index])
                    : lane === 'maintenance'
                      ? `Reviewer ${index + 1}`
                      : 'Finance officer'}
                  {roles.data?.reviewers[index] === address && address ? ' · You' : ''}
                </span>
                <Status
                  tone={vote === 'approved' ? 'green' : vote === 'rejected' ? 'red' : 'muted'}
                >
                  {vote === 'approved'
                    ? 'Approved'
                    : vote === 'rejected'
                      ? 'Rejected'
                      : item.status === 'reserved'
                        ? 'Pending'
                        : 'No decision'}
                </Status>
              </li>
            ))}
          </ul>
        </div>
      )}
      {canReview && details.data && (
        <div className="dialog-shortcuts">
          {[true, false].map((approve) => (
            <button
              className={`button ${approve ? '' : 'button-outline'}`}
              type="button"
              key={String(approve)}
              onClick={() => onAction(decideItem(program, item, details.data!.evidence, approve))}
            >
              {lane === 'maintenance'
                ? `Vote to ${approve ? 'approve' : 'reject'}`
                : approve
                  ? 'Approve'
                  : 'Reject'}
            </button>
          ))}
        </div>
      )}
      {address && item.canExpire && (
        <button
          type="button"
          className="button button-wide"
          onClick={() =>
            onAction(
              treasuryAction(
                program,
                'Expire reservation',
                `Return ${formatAmount(item.amount)} ugnot to the program’s available balance.`,
                'Expire',
                [program.id, lane, item.id],
              ),
            )
          }
        >
          Expire reservation
        </button>
      )}
      {canWithdraw && (
        <button
          type="button"
          className="button button-wide"
          onClick={() =>
            onAction(
              treasuryAction(
                program,
                'Withdraw payment',
                `Withdraw ${formatAmount(item.amount)} ugnot to the approved recipient address.`,
                'Withdraw',
                [program.id, lane, item.id],
              ),
            )
          }
        >
          Withdraw payment
        </button>
      )}
      {!address && (item.status === 'reserved' || (item.status === 'approved' && !item.paid)) && (
        <button type="button" className="button button-outline button-wide" onClick={onWallet}>
          <Icon name="wallet" size={17} /> Connect wallet to act
        </button>
      )}
      <div className="dialog-shortcuts">
        <a className="quiet-link" href={onyxItem}>
          View item on Onyx <Icon name="external" size={15} />
        </a>
        <button
          type="button"
          className="quiet-link"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(
                new URL(programURL(program.release, program.id, item), location.origin).href,
              )
              setCopied(true)
            } catch {
              setCopied(false)
            }
          }}
        >
          <Icon name="copy" size={15} /> {copied ? 'Link copied' : 'Copy item link'}
        </button>
      </div>
    </Dialog>
  )
}

export function RefundDialog({
  program,
  refund,
  address,
  onAction,
  onClose,
}: Context & { refund: Claim }) {
  return (
    <Dialog title="Sponsor refund" onClose={onClose}>
      <Status tone={refund.paid ? 'green' : 'violet'}>{refund.paid ? 'Paid' : 'Claimable'}</Status>
      <Facts
        rows={[
          { label: 'Recipient', value: <Address address={refund.recipient} /> },
          {
            label: 'Amount',
            value: (
              <>
                <Amount value={refund.amount} /> ugnot
              </>
            ),
          },
        ]}
      />
      {!refund.paid && address === refund.recipient && (
        <button
          type="button"
          className="button button-wide"
          onClick={() =>
            onAction(
              treasuryAction(
                program,
                'Withdraw refund',
                `Withdraw ${formatAmount(refund.amount)} ugnot to the program sponsor.`,
                'Withdraw',
                [program.id, 'refund', '0'],
              ),
            )
          }
        >
          Withdraw refund
        </button>
      )}
      <a
        className="quiet-link"
        href={explorerPath(realms(program.release).treasury, `${program.id}/refund/0`)}
      >
        View refund on Onyx <Icon name="external" size={15} />
      </a>
    </Dialog>
  )
}
