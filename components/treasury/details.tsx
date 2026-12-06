'use client'

import { useRef, useState, type ReactNode } from 'react'
import { Amount, CoinAmount } from '@/components/budget-card'
import { Icon, PolicyTile, Status } from '@/components/ui'
import {
  addPolicy,
  canFundProgram,
  cancelItem,
  cancelPendingPolicyCaps,
  cancelPendingReserveFloor,
  configurePolicy,
  decideItem,
  executePolicyCaps,
  executeReserveFloor,
  fundProgram,
  pruneClosed,
  queuePolicyCaps,
  queueReserveFloor,
  rotateGuardian,
  rotateReviewer,
  rotateRoles,
  settleProposal,
  submitItem,
  treasuryAction,
  updateReserveFloor,
  vetoProposal,
  type Action,
} from '@/lib/actions'
import { formatProgramAmount, programDenom } from '@/lib/assets'
import {
  canOpenProgram,
  explorerPath,
  findPolicy,
  formatAmount,
  formatBlocksDuration,
  hasDynamicLanes,
  knownPolicyKind,
  MAX_POLICIES,
  percentageOf,
  policyInfo,
  programPolicies,
  programURL,
  realms,
  shortenAddress,
  STATUS_LABELS,
  type Claim,
  type ItemDetails,
  type PolicyDetails,
  type PolicyLane,
  type Program,
  type Reservation,
} from '@/lib/budget'
import { evaluatePolicySpend } from '@/lib/spending'
import { Address, Dialog } from './dialog'
import { EvidenceBanner, EvidenceInput } from './evidence'
import { QuorumStepper } from './quorum'
import { useTreasuryRead } from './read'
import { Skeleton } from './states'

type Context = {
  program: Program
  height: string
  address?: string
  sponsorRealm?: string
  onAction: (action: Action) => void
  onClose: () => void
  revision: number
}

function isGovernanceReady(height: string, eta?: string) {
  return Boolean(eta && eta !== '0' && height !== '0' && BigInt(height) >= BigInt(eta))
}

function ProgramAmount({ value, program }: { value: string; program: Program }) {
  return programDenom(program) === 'ugnot' ? <CoinAmount value={value} /> : <span>{formatProgramAmount(value, program)}</span>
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

/** A block as time from now; the block number stays in the tooltip, or shows when the height is unknown. */
function untilBlock(block: string, height: string, passed: string) {
  if (height === '0') return <>Block <Amount value={block} /></>
  const left = BigInt(block) - BigInt(height)
  return (
    <span title={`Block ${formatAmount(block)}`}>
      {left > 0n ? `In ${formatBlocksDuration(left.toString())}` : passed}
    </span>
  )
}

/** Where a request's money is, in the words the plan uses too. */
const ITEM_LABELS = {
  reserved: 'Waiting for approval',
  approved: 'Ready to collect',
  rejected: 'Not approved',
  expired: 'Ran out of time',
  canceled: 'Canceled',
} as const

export function ItemStatus({ item }: { item: Reservation }) {
  if (item.paid) return <Status tone="green">Paid</Status>
  if (item.canExpire) return <Status tone="amber">Out of time</Status>
  const tone = { reserved: 'violet', approved: 'amber', rejected: 'red', expired: 'amber', canceled: 'muted' } as const
  return <Status tone={tone[item.status]}>{ITEM_LABELS[item.status]}</Status>
}

export function ProgramDialog({
  program,
  height,
  address,
  sponsorRealm,
  onAction,
  onClose,
  onPolicy,
  onQuickAddPolicies,
  quickAddStatus,
}: Context & {
  onPolicy: (lane: PolicyLane) => void
  onQuickAddPolicies?: () => Promise<void>
  quickAddStatus?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const sponsor = address === program.sponsor && !sponsorRealm
  const v4 = program.release === '4'
  const laneRelease = hasDynamicLanes(program.release)
  const policies = programPolicies(program)
  const nextLane = policies.find((policy) => !policy.registered)?.lane
  const draftReady = canOpenProgram(program)
  const timelocked = v4 && program.govDelay !== '0'
  const pendingFloor = v4 && program.pendingFloorETA !== undefined && program.pendingFloorETA !== '0'
  const floorReady = pendingFloor && isGovernanceReady(height, program.pendingFloorETA)
  const canPrune = laneRelease && sponsor && program.status === 'closed' && !program.pruned &&
    program.balance.claimable === '0' && program.activeReservations === '0'

  async function quickAddPolicies() {
    if (!onQuickAddPolicies || pending.current || quickAddStatus) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      await onQuickAddPolicies()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The standard teams could not be added.')
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return (
    <Dialog title={program.title || `Fund #${program.id}`} onClose={onClose} busy={busy}>
      <Status tone={program.status === 'active' ? 'green' : 'muted'}>
        {STATUS_LABELS[program.status]}
      </Status>
      {program.pruned && <Status>Pruned</Status>}
      {sponsorRealm && (
        <p className="muted">
          A DAO acts as the treasurer here, through its realm.{' '}
          <a className="quiet-link" href={explorerPath(sponsorRealm)}>View the DAO realm <Icon name="external" size={15} /></a>
        </p>
      )}
      {program.status === 'draft' && (
        <div className="setup-steps">
          <h3>Set up this fund</h3>
          <ol>
            {policies.map(({ lane, registered: configured }, index) => {
              return (
                <li className="setup-step" key={lane} data-complete={configured || undefined} aria-current={lane === nextLane ? 'step' : undefined}>
                  <span className="setup-marker">{configured ? <Icon name="tick" size={15} /> : index + 1}</span>
                  <span>Choose people for {policyInfo(lane).title}</span>
                  {configured ? <Status tone="green">Done</Status>
                    : sponsor ? (
                      <button type="button" className="quiet-link" disabled={busy} onClick={() => onPolicy(lane)}>
                        Set up <Icon name="arrow" size={15} />
                      </button>
                    ) : <Status tone="amber">Pending</Status>}
                </li>
              )
            })}
            <li className="setup-step" aria-current={draftReady ? 'step' : undefined}>
              <span className="setup-marker">{policies.length + 1}</span>
              <span>Add money and open</span>
              <Status tone={draftReady ? 'green' : 'muted'}>{draftReady ? 'Ready' : 'Pending'}</Status>
            </li>
          </ol>
          {policies.length === 0 && <p className="muted">Add at least one team before opening the fund.</p>}
          <div className="dialog-shortcuts">
            {onQuickAddPolicies && (
              <button type="button" className="button button-outline button-small" disabled={busy || Boolean(quickAddStatus)} onClick={() => void quickAddPolicies()}>
                <Icon name="layers" size={16} /> {busy ? 'Waiting for Adena…' : 'Add the standard teams (1 transaction)'}
              </button>
            )}
            {laneRelease && sponsor && policies.length < MAX_POLICIES && (
              <button type="button" className="quiet-link" disabled={busy} onClick={() => onAction(addPolicy(program))}>
                <Icon name="plus" size={15} /> Add a team
              </button>
            )}
          </div>
          {quickAddStatus && <p role="status" className="muted">{quickAddStatus}</p>}
          {error && <p role="alert" className="form-error">{error}</p>}
        </div>
      )}
      <Facts
        rows={[
          { label: 'Treasurer', value: <Address address={program.sponsor} /> },
          ...(v4 ? [{ label: 'Currency', value: programDenom(program) === 'ugnot' ? 'GNOT' : programDenom(program) ?? 'Unknown' }] : []),
          ...(program.reserveFloor !== undefined ? [{ label: 'Emergency reserve', value: <ProgramAmount value={program.reserveFloor} program={program} /> }] : []),
          ...(pendingFloor ? [
            { label: 'Queued emergency reserve', value: <ProgramAmount value={program.pendingFloor ?? '0'} program={program} /> },
            { label: 'Can take effect at block', value: <Amount value={program.pendingFloorETA!} /> },
          ] : []),
          {
            label: 'Opened at block',
            value: program.startHeight === '0' ? '—' : <Amount value={program.startHeight} />,
          },
          {
            label: 'Takes requests until block',
            value: program.issueEndHeight === '0' ? 'No end date' : <Amount value={program.issueEndHeight} />,
          },
          { label: 'Each budget period', value: formatBlocksDuration(program.periodBlocks) },
          { label: 'Longest wait for a decision', value: formatBlocksDuration(program.maxHoldBlocks) },
          { label: 'Requests waiting', value: <Amount value={program.activeReservations} /> },
          ...(program.status === 'closed' && program.closedHeight && program.closedPeriod !== undefined ? [
            { label: 'Closed at block', value: <Amount value={program.closedHeight} /> },
            { label: 'Final period', value: <Amount value={program.closedPeriod} /> },
          ] : []),
        ]}
      />
      {canFundProgram(program, sponsorRealm && address === program.sponsor ? undefined : address) && (
        <button
          type="button"
          className="button button-wide"
          disabled={busy}
          onClick={() => onAction(fundProgram(program))}
        >
          {draftReady ? 'Add money and open' : 'Add money'}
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
                'Stop new requests',
                `Fund #${program.id} stops taking new requests. Requests already waiting can still be decided before their deadlines.`,
                'CloseIssuance',
                [program.id],
              ),
            )
          }
        >
          Stop new requests
        </button>
      )}
      {laneRelease && sponsor && program.status === 'active' && !timelocked && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(updateReserveFloor(program))}>
          Change emergency reserve
        </button>
      )}
      {laneRelease && sponsor && program.status === 'active' && timelocked && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(queueReserveFloor(program))}>
          Queue emergency reserve change
        </button>
      )}
      {pendingFloor && floorReady && program.status === 'active' && (
        <button type="button" className="button button-wide" onClick={() => onAction(executeReserveFloor(program))}>
          Apply emergency reserve change
        </button>
      )}
      {pendingFloor && sponsor && (
        <button type="button" className="quiet-link" onClick={() => onAction(cancelPendingReserveFloor(program))}>
          Cancel emergency reserve change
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
                'Close the fund',
                `Close Fund #${program.id}. What is left goes back to the treasurer, and approved payments can still be collected.`,
                'FinalizeClose',
                [program.id],
              ),
            )
          }
        >
          Close the fund
        </button>
      )}
      {program.status === 'issuance_closed' && program.activeReservations !== '0' && (
        <p className="muted">
          Once every waiting request is decided or runs out of time, the fund can close and the treasurer can collect what is left.
        </p>
      )}
      {canPrune && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(pruneClosed(program))}>
          Clear old request records
        </button>
      )}
      <a className="quiet-link" href={explorerPath(realms(program.release).treasury, program.id)}>
        View fund on Onyx <Icon name="external" size={15} />
      </a>
    </Dialog>
  )
}

export function PolicyDialog({
  program,
  height,
  lane,
  address,
  sponsorRealm,
  onAction,
  onClose,
  revision,
}: Context & { lane: PolicyLane }) {
  const policy = findPolicy(program, lane)
  const v4 = program.release === '4'
  const laneRelease = hasDynamicLanes(program.release)
  const knownKind = policy ? knownPolicyKind(program.release, lane, policy.path) : 'custom'
  const details = useTreasuryRead<PolicyDetails>(
    policy && (policy.registered || (laneRelease && knownKind === 'custom'))
      ? `view=policy&release=${program.release}&program=${program.id}&lane=${lane}`
      : null,
    revision,
  )
  const kind = details.data?.kind ?? knownKind
  const info = policyInfo(lane, kind)
  if (!policy) return <Dialog title={info.title} onClose={onClose}><p>This team could not be found.</p></Dialog>
  const explorerSuffix = v4 && policy.registered && knownKind !== 'custom' ? `${program.id}/${lane}` : program.id
  const sponsor = address === program.sponsor && !sponsorRealm
  const canConfigure =
    !policy.registered && program.status === 'draft' && sponsor
  const canSubmit = Boolean(
    policy.registered && kind !== 'custom' && address && !details.loading && details.data?.submitter === address && program.status === 'active',
  )
  const canReserve = evaluatePolicySpend(program, policy, 0n).maxAllowed > 0n
  const pendingCaps = v4 && policy.pendingCapsETA !== undefined && policy.pendingCapsETA !== '0'
  const capsReady = pendingCaps && isGovernanceReady(height, policy.pendingCapsETA)
  const percent = percentageOf(policy.used, policy.periodCap)
  const detailsData = details.data
  const rule = v4 && kind === 'maintenance'
    ? detailsData?.quorum ? `${detailsData.quorum} of ${detailsData.reviewers.length} approvers say yes` : 'Approvers vote'
    : info.rule
  const missingSettlementWindow = v4 && kind === 'optimistic' && BigInt(program.maxHoldBlocks) < 4n
  const roleNames = { maintenance: 'Requester', reimbursements: 'Requester', optimistic: 'Requester', custom: 'Requester' }
  const rotations = { maintenance: rotateReviewer, reimbursements: rotateRoles, optimistic: rotateGuardian }
  const rotateLabels = { maintenance: 'Replace an approver', reimbursements: 'Replace people', optimistic: 'Replace a guardian' }

  return (
    <Dialog title={info.title} onClose={onClose}>
      <div className="wallet-tile">
        <PolicyTile lane={lane} kind={kind} />
        <span>
          <strong>{rule}</strong>
          <small>Fund #{program.id}</small>
        </span>
        <Status tone={policy.registered ? 'green' : 'amber'}>
          {policy.registered ? 'Set up' : 'Needs setting up'}
        </Status>
      </div>
      {policy.canBreachFloor && <Status tone="amber">May use the emergency reserve</Status>}
      {!program.pruned && <div className="policy-cap" data-lane={kind}>
        <p className="label-mono">Used this period</p>
        <div className="period-cap-values">
          <ProgramAmount value={policy.used} program={program} />
          <small className="muted">of {formatProgramAmount(policy.periodCap, program)}</small>
        </div>
        <progress className="policy-meter" value={percent} max={100} aria-label="Share of this period's budget used" />
        <p className="muted">
          Limit per request {formatProgramAmount(policy.itemCap, program)}
        </p>
      </div>}
      {pendingCaps && (
        <Facts
          rows={[
            { label: 'New budget per period', value: <ProgramAmount value={policy.pendingPeriodCap ?? '0'} program={program} /> },
            { label: 'New limit per request', value: <ProgramAmount value={policy.pendingItemCap ?? '0'} program={program} /> },
            { label: 'Can take effect at block', value: <Amount value={policy.pendingCapsETA!} /> },
          ]}
        />
      )}
      {details.loading && <Skeleton label="Reading who does what…" />}
      {details.error && (
        <p className="form-error" role="alert">
          {details.error}
        </p>
      )}
      {detailsData?.submitter && (
        <Facts
          rows={[
            {
              label: roleNames[kind],
              value: <Address address={detailsData.submitter} />,
            },
            ...detailsData.reviewers.map((reviewer, index) => ({
              label: kind === 'maintenance' ? `Approver ${index + 1}` : 'Finance approver',
              value: <Address address={reviewer} />,
            })),
            ...(detailsData.guardians ?? []).map((guardian, index) => ({
              label: `Guardian ${index + 1}`,
              value: <Address address={guardian} />,
            })),
            ...(detailsData.challengeBlocks ? [{
              label: 'Review window', value: formatBlocksDuration(detailsData.challengeBlocks),
            }] : []),
          ]}
        />
      )}
      {canConfigure && kind !== 'custom' && !missingSettlementWindow && (
        <button
          type="button"
          className="button button-wide"
          onClick={() => onAction(configurePolicy(lane, program, kind))}
        >
          Choose the people
        </button>
      )}
      {canConfigure && missingSettlementWindow && <p className="muted">This team needs a longest wait of at least 4 blocks.</p>}
      {canConfigure && kind === 'custom' && !details.loading && (
        <p className="muted">Set up this team in its own rules realm on Onyx.</p>
      )}
      {canSubmit &&
        (canReserve ? (
          <button
            type="button"
            className="button button-wide"
            onClick={() => onAction(submitItem(program, lane, detailsData))}
          >
            {kind === 'optimistic' ? 'Propose spending' : `Submit ${info.item.toLowerCase()}`}
          </button>
        ) : (
          <p className="muted">This team has nothing left to ask for right now.</p>
        ))}
      {v4 && sponsor && policy.registered && !program.pruned && program.status === 'active' && kind !== 'custom' && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(queuePolicyCaps(program, lane))}>
          {program.govDelay === '0' ? 'Change team budget' : 'Queue team budget change'}
        </button>
      )}
      {capsReady && program.status === 'active' && (
        <button type="button" className="button button-wide" onClick={() => onAction(executePolicyCaps(program, lane))}>
          Apply team budget change
        </button>
      )}
      {pendingCaps && sponsor && (
        <button type="button" className="quiet-link" onClick={() => onAction(cancelPendingPolicyCaps(program, lane))}>
          Cancel team budget change
        </button>
      )}
      {laneRelease && sponsor && policy.registered && !program.pruned && kind !== 'custom' &&
        (!v4 || (detailsData && !details.loading)) && (
        <button type="button" className="button button-outline button-wide" onClick={() =>
          onAction(rotations[kind](program, lane, detailsData?.reviewers.length))}>
          {rotateLabels[kind]}
        </button>
      )}
      <a className="quiet-link" href={explorerPath(policy.path, explorerSuffix)}>
        View {info.title} rules on Onyx <Icon name="external" size={15} />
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
  sponsorRealm,
  onAction,
  onClose,
  onWallet,
  revision,
}: Context & { lane: PolicyLane; itemId: string; height: string; onWallet: () => void }) {
  const [copied, setCopied] = useState(false)
  const details = useTreasuryRead<ItemDetails & { reservation: Reservation }>(
    `view=item&release=${program.release}&program=${program.id}&lane=${lane}&item=${itemId}`,
    revision,
  )
  const roles = useTreasuryRead<PolicyDetails>(
    details.data
      ? `view=policy&release=${program.release}&program=${program.id}&lane=${lane}`
      : null,
    revision,
  )
  const policy = findPolicy(program, lane)
  const kind = roles.data?.kind ?? (policy ? knownPolicyKind(program.release, lane, policy.path) : 'custom')
  const info = policyInfo(lane, kind)
  const title = `${info.item} #${itemId}`
  const onyxItem = explorerPath(realms(program.release).treasury, `${program.id}/${lane}/${itemId}`)
  const data = details.data
  if (!data) {
    return (
      <Dialog title={title} onClose={onClose}>
        {details.error ? (
          <p role="alert" className="form-error">
            {details.error}
          </p>
        ) : (
          <Skeleton label="Reading the request…" />
        )}
        <a href={onyxItem} className="quiet-link">
          View on Onyx <Icon name="external" size={15} />
        </a>
      </Dialog>
    )
  }
  const item = data.reservation
  const v4 = program.release === '4'
  const daoRecipient = sponsorRealm && item.recipient === program.sponsor
  const openHold = item.status === 'reserved' && !item.canExpire
  const pending = openHold && !details.loading && !details.error
  const reviewerIndex = address ? (roles.data?.reviewers.indexOf(address) ?? -1) : -1
  const reimbursementV5 = v4 && policy?.path === realms('4').reimbursements.replace(/\/v4$/, '/v5')
  const blockedClerk = kind === 'reimbursements' && Boolean(address && data.submittedBy === address)
  const canReview =
    pending && !roles.loading && (kind === 'maintenance' || kind === 'reimbursements') &&
    (!reimbursementV5 || Boolean(data.submittedBy)) && !blockedClerk &&
    address !== item.recipient &&
    reviewerIndex >= 0 &&
    data.votes[reviewerIndex] === '' &&
    !data.voters?.includes(address ?? '')
  const canCancel = hasDynamicLanes(program.release) && pending && !roles.loading && kind !== 'custom' &&
    Boolean(address && roles.data?.submitter === address) && data.votes.every((vote) => !vote)
  const challengeOpen = data.challengeEnd !== undefined && height !== '0' && BigInt(height) < BigInt(data.challengeEnd)
  const canVeto = pending && !roles.loading && challengeOpen && Boolean(address && roles.data?.guardians?.includes(address))
  const canSettle = pending && kind === 'optimistic' && data.challengeEnd !== undefined && height !== '0' &&
    !challengeOpen && !data.settled && !data.vetoedBy && Boolean(address)
  const claimable = item.status === 'approved' && !item.paid
  const canWithdraw = claimable && address === item.recipient && !daoRecipient

  return (
    <Dialog title={title} onClose={onClose}>
      <div className="wallet-tile">
        <PolicyTile lane={lane} kind={kind} />
        <span>
          <strong>{info.title}</strong>
          <small>Fund #{program.id}</small>
        </span>
        <ItemStatus item={item} />
      </div>
      <Facts
        rows={[
          ...(item.memo ? [{ label: 'What it is for', value: item.memo }] : []),
          { label: 'Payee', value: <Address address={item.recipient} /> },
          {
            label: 'Amount',
            value: <ProgramAmount value={item.amount} program={program} />,
          },
          { label: 'Counts against', value: item.period === program.period ? "This period's budget" : <>The budget of period <Amount value={item.period} /></> },
          ...(data.challengeEnd !== undefined ? [{ label: 'Review window', value: untilBlock(data.challengeEnd, height, 'Ended') }] : []),
          ...(data.vetoedBy ? [{ label: 'Blocked by', value: <Address address={data.vetoedBy} /> }] : []),
          ...(data.vetoReason ? [{ label: 'Why it was blocked', value: data.vetoReason }] : []),
          ...(data.settled ? [{ label: 'Outcome', value: 'Finalized' }] : []),
          ...(item.status === 'reserved' ? [{ label: 'Decide by', value: untilBlock(item.deadline, height, 'Time is up') }] : []),
        ]}
      />
      {data.evidence && <EvidenceBanner label="Receipt fingerprint on Onyx" value={data.evidence} />}
      {kind === 'optimistic' && openHold && data.evidence && (
        <details className="advanced-settings proposal-evidence">
          <summary>Check the receipt before blocking</summary>
          <EvidenceInput key={data.evidence} context={{ program: program.id, lane, item: item.id, commitment: data.evidence }} />
        </details>
      )}
      {details.error && <p role="alert" className="form-error">{details.error}</p>}
      {roles.error && (
        <p role="alert" className="form-error">
          {roles.error}
        </p>
      )}
      {kind === 'maintenance' && (
        <QuorumStepper
          quorum={v4 ? roles.data?.quorum ?? null : 2}
          resolved={item.status !== 'reserved' || item.canExpire}
          slots={Array.from({ length: v4 ? roles.data?.reviewers.length ?? data.votes.length : 3 }, (_, index) => {
            const reviewer = roles.data?.reviewers[index]
            return {
              address: reviewer,
              vote: data.votes[index],
              signer: data.voters?.[index],
              blocked: !data.votes[index] && reviewer === item.recipient,
              alreadyVoted: Boolean(!data.votes[index] && reviewer && data.voters?.includes(reviewer)),
              current: Boolean(address && reviewer === address),
            }
          })}
        />
      )}
      {kind === 'reimbursements' && (
        <div className="decision-row">
          <p className="label-mono">Finance decision</p>
          <ul className="decision-votes">
            {data.votes.map((vote, index) => (
              <li key={index}>
                <span>
                  Finance approver{roles.data?.reviewers[index] && ` · ${shortenAddress(roles.data.reviewers[index])}`}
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
      {canReview && (
        <div className="dialog-shortcuts">
          {[true, false].map((approve) => (
            <button
              className={`button ${approve ? '' : 'button-outline'}`}
              type="button"
              key={String(approve)}
              onClick={() => onAction(decideItem(program, item, data.evidence, approve, kind))}
            >
              {kind === 'maintenance'
                ? `Vote to ${approve ? 'approve' : 'reject'}`
                : approve
                  ? 'Approve'
                  : 'Reject'}
            </button>
          ))}
        </div>
      )}
      {canVeto && (
        <button type="button" className="button button-wide" onClick={() => onAction(vetoProposal(program, item))}>
          Block proposal
        </button>
      )}
      {canSettle && (
        <button type="button" className="button button-wide" onClick={() => onAction(settleProposal(program, item))}>
          Finalize proposal
        </button>
      )}
      {canCancel && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(cancelItem(program, item, kind))}>
          Cancel {info.item.toLowerCase()}
        </button>
      )}
      {address && item.canExpire && (
        <button
          type="button"
          className="button button-wide"
          onClick={() =>
            onAction(
              treasuryAction(
                program,
                'Release expired request',
                `Return ${formatProgramAmount(item.amount, program)} to the fund. Anyone can do this once a request runs out of time.`,
                'Expire',
                [program.id, lane, item.id],
              ),
            )
          }
        >
          Release expired request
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
                'Collect payment',
                `Send ${formatProgramAmount(item.amount, program)} to the payee.`,
                'Withdraw',
                [program.id, lane, item.id],
              ),
            )
          }
        >
          Collect payment
        </button>
      )}
      {claimable && daoRecipient && (
        <a className="quiet-link" href={explorerPath(sponsorRealm)}>Collect through the DAO realm <Icon name="external" size={15} /></a>
      )}
      {!address && (item.status === 'reserved' || (claimable && !daoRecipient)) && (
        <button type="button" className="button button-outline button-wide" onClick={onWallet}>
          <Icon name="wallet" size={17} /> Connect wallet to act
        </button>
      )}
      <div className="dialog-shortcuts">
        <a className="quiet-link" href={onyxItem}>
          View on Onyx <Icon name="external" size={15} />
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
          <Icon name="copy" size={15} /> {copied ? 'Link copied' : 'Copy link'}
        </button>
      </div>
    </Dialog>
  )
}

export function RefundDialog({
  program,
  refund,
  address,
  sponsorRealm,
  onAction,
  onClose,
}: Context & { refund: Claim }) {
  const daoRecipient = sponsorRealm && refund.recipient === program.sponsor
  return (
    <Dialog title="Leftover money" onClose={onClose}>
      <Status tone={refund.paid ? 'green' : 'violet'}>{refund.paid ? 'Collected' : 'Ready to collect'}</Status>
      <Facts
        rows={[
          { label: 'Goes to', value: <Address address={refund.recipient} /> },
          {
            label: 'Amount',
            value: <ProgramAmount value={refund.amount} program={program} />,
          },
        ]}
      />
      {!refund.paid && daoRecipient && (
        <a className="quiet-link" href={explorerPath(sponsorRealm)}>Collect through the DAO realm <Icon name="external" size={15} /></a>
      )}
      {!refund.paid && address === refund.recipient && !daoRecipient && (
        <button
          type="button"
          className="button button-wide"
          onClick={() =>
            onAction(
              treasuryAction(
                program,
                'Collect leftover',
                `Send ${formatProgramAmount(refund.amount, program)} back to the treasurer.`,
                'Withdraw',
                [program.id, 'refund', '0'],
              ),
            )
          }
        >
          Collect leftover
        </button>
      )}
      <a
        className="quiet-link"
        href={explorerPath(realms(program.release).treasury, `${program.id}/refund/0`)}
      >
        View on Onyx <Icon name="external" size={15} />
      </a>
    </Dialog>
  )
}
