'use client'

import { useRef, useState, type ReactNode } from 'react'
import { Amount, CoinAmount } from '@/components/budget-card'
import { Icon, PolicyTile, Status } from '@/components/ui'
import {
  acceptSponsorTransfer,
  addPolicy,
  canFundProgram,
  cancelItem,
  cancelPendingEscalationLimits,
  cancelPendingPolicy,
  cancelPendingPolicyCaps,
  cancelPendingReserveFloor,
  configurePolicy,
  decideItem,
  decidePartialItem,
  executeAddPolicy,
  executeEscalationLimits,
  executePolicyCaps,
  executeReserveFloor,
  executeUnfreezeLane,
  freezeLane,
  fundProgram,
  hasOpenEarmarkHolds,
  payDueSchedule,
  policyExplorerSuffix,
  proposeSponsorTransfer,
  pruneClosed,
  pruneOpenGrantsClosed,
  pruneStipendsClosed,
  queueAddPolicy,
  queueEscalationLimits,
  queuePolicyCaps,
  queueReserveFloor,
  queueUnfreezeLane,
  registerFromRegistry,
  resolveDeadlock,
  retirePolicy,
  rotateEscalationRoles,
  rotateGuardian,
  rotateReviewer,
  rotateRoles,
  settleProposal,
  stopSchedule,
  submitItem,
  treasuryAction,
  updateReserveFloor,
  vetoProposal,
  voteSchedule,
  type Action,
} from '@/lib/actions'
import { formatReadableAmount, programAssetUnit, programDenom } from '@/lib/assets'
import {
  canOpenProgram,
  explorerPath,
  findPolicy,
  formatAmount,
  formatBlocksDuration,
  hasDynamicLanes,
  hasEarmarks,
  hasMultiAsset,
  hasOpenFunding,
  isExitWindowOpen,
  isSettleReady,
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
  type StipendSchedule,
} from '@/lib/budget'
import { publicLinkFromMemo } from '@/lib/evidence'
import { evaluateReviewEligibility, hasEscalationVoted } from '@/lib/review-eligibility'
import { evaluatePolicySpend } from '@/lib/spending'
import { Address, Dialog } from './dialog'
import { PolicyTags } from './earmarks'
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

function readableAmount(value: string, program: Program) {
  return formatReadableAmount(value, programAssetUnit(program))
}

function ProgramAmount({ value, program }: { value: string; program: Program }) {
  return programDenom(program) === 'ugnot' ? <CoinAmount value={value} /> : <span>{readableAmount(value, program)}</span>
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

// Keeps a shortened address on one line, so a narrow row wraps before it rather than at its ellipsis.
function VoterAddress({ address }: { address: string }) {
  return <span className="voter-address" title={address}>{shortenAddress(address)}</span>
}

export function ItemStatus({ item, height = '0', frozen = false }: { item: Reservation; height?: string; frozen?: boolean }) {
  if (item.paid) return <Status tone="green">Paid</Status>
  if (item.canExpire) return <Status tone="amber">Out of time</Status>
  // A frozen team cannot finalize anything, so a settle-ready proposal waits for the unfreeze.
  if (isSettleReady(item, height)) return frozen ? <Status tone="muted">Team frozen</Status> : <Status tone="amber">Ready to finalize</Status>
  // Only optimistic items carry a review window end: they pay out unless a guardian vetoes, so nobody approves them.
  if (item.status === 'reserved' && item.challengeEnd) return <Status tone="violet">In review window</Status>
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
  const isPendingSponsor = Boolean(hasEarmarks(program.release) && address && program.pendingSponsor === address)
  const multiAsset = hasMultiAsset(program.release)
  const v5 = hasEarmarks(program.release)
  const laneRelease = hasDynamicLanes(program.release)
  const policies = programPolicies(program)
  const pendingPolicies = program.pendingPolicies ?? []
  const nextLane = policies.find((policy) => !policy.registered)?.lane
  const draftReady = canOpenProgram(program)
  const timelocked = multiAsset && program.govDelay !== '0'
  const pendingFloor = multiAsset && program.pendingFloorETA !== undefined && program.pendingFloorETA !== '0'
  const floorReady = pendingFloor && isGovernanceReady(height, program.pendingFloorETA)
  const canPrune = laneRelease && sponsor && program.status === 'closed' && !program.pruned &&
    (v5 ? (program.unpaidClaims ?? '0') === '0' : program.balance.claimable === '0') &&
    program.activeReservations === '0'
  const canQueueAdd = v5 && sponsor && program.status === 'active' &&
    policies.length + pendingPolicies.length < MAX_POLICIES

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
      {program.pruned && <Status>Records cleared</Status>}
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
          ...(program.pendingSponsor ? [{ label: 'Pending treasurer', value: <Address address={program.pendingSponsor} /> }] : []),
          ...(multiAsset ? [{ label: 'Currency', value: programDenom(program) === 'ugnot' ? 'GNOT' : programDenom(program) ?? 'Unknown' }] : []),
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
            value: program.issueEndHeight === '0'
              ? program.status === 'draft' ? 'Starts when the fund opens' : 'No end date'
              : <Amount value={program.issueEndHeight} />,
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
      {canQueueAdd && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(queueAddPolicy(program))}>
          {program.govDelay === '0' ? 'Add a team' : 'Queue adding a team'}
        </button>
      )}
      {pendingPolicies.length > 0 && (
        <div className="setup-steps">
          <h3>Queued teams</h3>
          {pendingPolicies.map((entry) => {
            const ready = isGovernanceReady(height, entry.eta)
            return (
              <div key={entry.lane} className="stake-row">
                <div className="stake-head">
                  <strong>{policyInfo(entry.lane).title}</strong>
                  <Status tone={ready ? 'green' : 'amber'}>
                    {ready ? 'Ready' : `Block ${formatAmount(entry.eta)}`}
                  </Status>
                </div>
                <div className="dialog-shortcuts">
                  {ready && program.status === 'active' && (
                    <button type="button" className="button button-small" onClick={() => onAction(executeAddPolicy(program, entry.lane))}>
                      Add team now
                    </button>
                  )}
                  {sponsor && (
                    <button type="button" className="quiet-link" onClick={() => onAction(cancelPendingPolicy(program, entry.lane))}>
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
      {program.status === 'issuance_closed' && program.activeReservations === '0' && (
        <button
          type="button"
          className="button button-wide"
          onClick={() =>
            onAction(
              treasuryAction(
                program,
                'Close the fund',
                v5
                  ? `Close Fund #${program.id}. Unspent money unlocks for funders to redeem pro rata, and approved payments can still be collected.`
                  : `Close Fund #${program.id}. What is left goes back to the treasurer, and approved payments can still be collected.`,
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
          {v5
            ? 'Once every waiting request is decided or runs out of time, the fund can close and funders can redeem what is left.'
            : 'Once every waiting request is decided or runs out of time, the fund can close and the treasurer can collect what is left.'}
        </p>
      )}
      {canPrune && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(pruneClosed(program))}>
          Clear old request records
        </button>
      )}
      {isPendingSponsor && (
        <button type="button" className="button button-wide" onClick={() => onAction(acceptSponsorTransfer(program))}>
          Accept treasurer role
        </button>
      )}
      {v5 && sponsor && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(proposeSponsorTransfer(program))}>
          Transfer treasurer role
        </button>
      )}
      {hasOpenFunding(program.release) && address && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(registerFromRegistry(program.release))}>
          Register grc20reg token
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
  const multiAsset = hasMultiAsset(program.release)
  const v5 = hasEarmarks(program.release)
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
  const explorerSuffix = policyExplorerSuffix(program, policy, lane)
  const sponsor = address === program.sponsor && !sponsorRealm
  const canConfigure =
    !policy.registered && (program.status === 'draft' || (v5 && program.status === 'active' && !policy.retired)) && sponsor
  const canSubmit = Boolean(
    policy.registered && !policy.frozen && !policy.retired && kind !== 'custom' && address && !details.loading &&
    (kind === 'open_grants' || details.data?.submitter === address ||
      (kind === 'stipends' && details.data?.reviewers.includes(address))) &&
    program.status === 'active' && !details.data?.schedulesPruned,
  )
  // A schedule only promises future payments; each one is checked against the limits when it runs.
  const canReserve = kind === 'stipends' || evaluatePolicySpend(program, policy, 0n).maxAllowed > 0n
  const pendingCaps = multiAsset && program.status === 'active' && policy.pendingCapsETA !== undefined && policy.pendingCapsETA !== '0'
  const capsReady = pendingCaps && isGovernanceReady(height, policy.pendingCapsETA)
  const exitOpen = v5 && isExitWindowOpen(policy, program.status)
  const unfreezeQueued = Boolean(v5 && policy.frozen && policy.pendingUnfreezeETA && policy.pendingUnfreezeETA !== '0')
  const unfreezeReady = unfreezeQueued && isGovernanceReady(height, policy.pendingUnfreezeETA)
  const canManageStatus = v5 && (program.status === 'active' || program.status === 'issuance_closed')
  const percent = percentageOf(policy.used, policy.periodCap)
  const earmarkHasOpenHolds = hasOpenEarmarkHolds(program, policy)
  const detailsData = details.data
  const limits = detailsData?.limits
  const pendingLimits = Boolean(v5 && kind === 'escalation' && limits && limits.pendingETA !== '0')
  const limitsStale = Boolean(pendingLimits && limits?.pendingBy && limits.pendingBy !== program.sponsor)
  const limitsReady = pendingLimits && !limitsStale && isGovernanceReady(height, limits?.pendingETA)
  const rule = multiAsset && kind === 'maintenance'
    ? detailsData?.quorum ? `${detailsData.quorum} of ${detailsData.reviewers.length} approvers say yes` : 'Approvers vote'
    : kind === 'open_grants' && detailsData?.quorum
      ? `${detailsData.quorum} of ${detailsData.reviewers.length} reviewers decide`
      : kind === 'stipends' && detailsData?.quorum
        ? `${detailsData.quorum} of ${detailsData.reviewers.length} approvers agree to each schedule`
        : info.rule
  const missingSettlementWindow = multiAsset && kind === 'optimistic' && BigInt(program.maxHoldBlocks) < 4n
  const roleNames: Record<typeof kind, string> = {
    maintenance: 'Requester',
    reimbursements: 'Requester',
    optimistic: 'Requester',
    escalation: 'Requester',
    open_grants: 'Applicant',
    stipends: 'Proposer',
    custom: 'Requester',
  }
  const rotateAction = () => {
    if (kind === 'maintenance' || kind === 'open_grants') return rotateReviewer(program, lane, detailsData?.reviewers.length, kind)
    if (kind === 'reimbursements') return rotateRoles(program, lane)
    if (kind === 'optimistic') return rotateGuardian(program, lane)
    return rotateEscalationRoles(program, lane, detailsData)
  }
  const rotateLabels = {
    maintenance: 'Replace an approver',
    reimbursements: 'Replace people',
    optimistic: 'Replace a guardian',
    escalation: 'Replace people',
    open_grants: 'Replace a reviewer',
    stipends: '',
  }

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
      <PolicyTags policy={policy} height={height} status={program.status} release={program.release} />
      {policy.canBreachFloor && <Status tone="amber">May use the emergency reserve</Status>}
      {!program.pruned && <div className="policy-cap" data-lane={kind}>
        <p className="label-mono">Used this period</p>
        <div className="period-cap-values">
          <ProgramAmount value={policy.used} program={program} />
          <small className="muted">of {readableAmount(policy.periodCap, program)}</small>
        </div>
        <progress className="policy-meter" value={percent} max={100} aria-label="Share of this period's budget used" />
        <p className="muted">
          Limit per request {readableAmount(policy.itemCap, program)}
        </p>
      </div>}
      {pendingCaps && (
        <Facts
          rows={[
            { label: 'New budget per period', value: <ProgramAmount value={policy.pendingPeriodCap ?? '0'} program={program} /> },
            { label: 'New limit per request', value: <ProgramAmount value={policy.pendingItemCap ?? '0'} program={program} /> },
            { label: capsReady ? 'Ready since block' : 'Can take effect at block', value: <Amount value={policy.pendingCapsETA!} /> },
            ...(exitOpen
              ? [{
                  label: 'Exit window',
                  value: capsReady
                    ? 'Team is paused. Earmark donors can take their share back until someone applies or cancels the change.'
                    : `Team is paused. Earmark donors can take their share back until the change is applied (from block ${formatAmount(policy.pendingCapsETA!)}) or canceled.`,
                }]
              : []),
          ]}
        />
      )}
      {details.loading && <Skeleton label="Reading who does what…" />}
      {details.error && (
        <p className="form-error" role="alert">
          {details.error}
        </p>
      )}
      {detailsData && (detailsData.submitter || kind === 'open_grants' || kind === 'stipends') && (
        <Facts
          rows={[
            ...(detailsData.submitter ? [{
              label: roleNames[kind],
              value: <Address address={detailsData.submitter} />,
            }] : []),
            ...(kind === 'open_grants' ? [{
              label: 'Applicants',
              value: 'Anyone on Gno.land (one open application at a time)',
            }] : []),
            ...(kind === 'stipends' ? [{
              label: 'Who runs payments',
              value: 'Anyone, once a payment is due',
            }] : []),
            ...(kind === 'escalation' && detailsData.pettyApprover ? [{
              label: 'Petty approver (Tier 1)',
              value: <Address address={detailsData.pettyApprover} />,
            }] : []),
            ...(kind === 'escalation' && detailsData.financeOfficer ? [{
              label: 'Finance approver (Tiers 2–3)',
              value: <Address address={detailsData.financeOfficer} />,
            }] : []),
            ...detailsData.reviewers.map((reviewer, index) => ({
              label: kind === 'maintenance' || kind === 'stipends'
                ? `Approver ${index + 1}`
                : kind === 'escalation'
                  ? `Tier 3 reviewer ${index + 1}`
                  : kind === 'open_grants'
                    ? `Reviewer ${index + 1}`
                    : 'Finance approver',
              value: <Address address={reviewer} />,
            })),
            ...(detailsData.guardians ?? []).map((guardian, index) => ({
              label: `Guardian ${index + 1}`,
              value: <Address address={guardian} />,
            })),
            ...(detailsData.challengeBlocks ? [{
              label: 'Review window', value: formatBlocksDuration(detailsData.challengeBlocks),
            }] : []),
            ...(kind === 'open_grants' ? [
              ...(detailsData.quorum !== undefined ? [{ label: 'Quorum', value: `${detailsData.quorum} of ${detailsData.reviewers.length} reviewers` }] : []),
              ...(detailsData.maxOpen !== undefined ? [{
                label: 'Open applications',
                value: `${detailsData.openApplications?.length ?? 0} of ${detailsData.maxOpen} max`,
              }] : []),
              ...(detailsData.maxHoldBlocks ? [{ label: 'Review window', value: formatBlocksDuration(detailsData.maxHoldBlocks) }] : []),
            ] : []),
            ...(kind === 'stipends' && detailsData.quorum !== undefined ? [
              { label: 'Quorum', value: `${detailsData.quorum} of ${detailsData.reviewers.length} approvers` },
            ] : []),
            ...(kind === 'escalation' && detailsData.limits ? [
              { label: 'Tier 1 limit (petty)', value: <ProgramAmount value={detailsData.limits.pettyLimit} program={program} /> },
              { label: 'Tier 2 limit (standard)', value: <ProgramAmount value={detailsData.limits.standardLimit} program={program} /> },
              { label: 'Tier 3 quorum', value: `${detailsData.quorum ?? 2} of ${detailsData.reviewers.length} reviewers + finance` },
            ] : []),
          ]}
        />
      )}
      {pendingLimits && detailsData?.limits && (
        <Facts
          rows={[
            { label: 'Queued Tier 1 limit', value: <ProgramAmount value={detailsData.limits.pendingPetty} program={program} /> },
            { label: 'Queued Tier 2 limit', value: <ProgramAmount value={detailsData.limits.pendingStandard} program={program} /> },
            { label: 'Can take effect at block', value: <Amount value={detailsData.limits.pendingETA} /> },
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
            {kind === 'optimistic' ? 'Propose spending' : kind === 'open_grants' ? 'Apply for a grant'
              : kind === 'stipends' ? 'Propose a recurring payment' : `Submit ${info.item.toLowerCase()}`}
          </button>
        ) : (
          <p className="muted">
            {exitOpen
              ? 'This team is paused until its queued limit change is applied or canceled.'
              : 'This team has nothing left to ask for right now.'}
          </p>
        ))}
      {multiAsset && sponsor && policy.registered && !policy.retired && !program.pruned && program.status === 'active' && kind !== 'custom' && (
        <>
          <button
            type="button"
            className="button button-outline button-wide"
            disabled={earmarkHasOpenHolds}
            onClick={() => onAction(queuePolicyCaps(program, lane))}
          >
            {program.govDelay === '0' ? 'Change team budget' : 'Queue team budget change'}
          </button>
          {earmarkHasOpenHolds && (
            <p className="muted">Open holds on this team&apos;s earmark must finish first.</p>
          )}
        </>
      )}
      {capsReady && program.status === 'active' && (
        <button type="button" className="button button-wide" onClick={() => onAction(executePolicyCaps(program, lane))}>
          {v5 ? 'Apply new limits and unpause team' : 'Apply team budget change'}
        </button>
      )}
      {pendingCaps && sponsor && (
        <button type="button" className="quiet-link" onClick={() => onAction(cancelPendingPolicyCaps(program, lane))}>
          Cancel team budget change
        </button>
      )}
      {v5 && kind === 'escalation' && sponsor && policy.registered && !policy.retired && !program.pruned && program.status === 'active' && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(queueEscalationLimits(program, lane, detailsData?.limits))}>
          {program.govDelay === '0' ? 'Change tier limits' : 'Queue tier limits change'}
        </button>
      )}
      {limitsReady && program.status === 'active' && (
        <button type="button" className="button button-wide" onClick={() => onAction(executeEscalationLimits(program, lane))}>
          Apply tier limits
        </button>
      )}
      {limitsStale && (
        <p className="muted">Queued by a previous treasurer, so it can&apos;t take effect. Cancel it or queue new limits.</p>
      )}
      {pendingLimits && sponsor && (
        <button type="button" className="quiet-link" onClick={() => onAction(cancelPendingEscalationLimits(program, lane))}>
          Cancel tier limits change
        </button>
      )}
      {canManageStatus && sponsor && !policy.frozen && !policy.retired && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(freezeLane(program, lane))}>
          Freeze team
        </button>
      )}
      {canManageStatus && sponsor && policy.frozen && !unfreezeQueued && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(queueUnfreezeLane(program, lane))}>
          {program.govDelay === '0' ? 'Unfreeze team' : 'Queue unfreeze'}
        </button>
      )}
      {canManageStatus && unfreezeReady && (
        <button type="button" className="button button-wide" onClick={() => onAction(executeUnfreezeLane(program, lane))}>
          Apply unfreeze
        </button>
      )}
      {canManageStatus && sponsor && !policy.retired && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(retirePolicy(program, lane))}>
          Retire team
        </button>
      )}
      {kind === 'stipends' && detailsData && policy.registered && (
        <StipendSchedules
          program={program}
          lane={lane}
          details={detailsData}
          height={height}
          address={address}
          sponsor={sponsor}
          onAction={onAction}
        />
      )}
      {laneRelease && sponsor && policy.registered && !program.pruned && kind !== 'custom' && kind !== 'stipends' &&
        (!multiAsset || (detailsData && !details.loading)) && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(rotateAction())}>
          {rotateLabels[kind]}
        </button>
      )}
      {hasOpenFunding(program.release) && sponsor && kind === 'open_grants' && program.status === 'closed' && policy.registered &&
        (program.unpaidClaims ?? '0') === '0' && program.activeReservations === '0' && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(pruneOpenGrantsClosed(program, lane))}>
          Clear open grants records
        </button>
      )}
      {hasOpenFunding(program.release) && sponsor && kind === 'stipends' && program.status === 'closed' && policy.registered &&
        !detailsData?.schedulesPruned && (program.unpaidClaims ?? '0') === '0' && program.activeReservations === '0' && (
        <button type="button" className="button button-outline button-wide" onClick={() => onAction(pruneStipendsClosed(program, lane))}>
          Clear stipend records
        </button>
      )}
      <a className="quiet-link" href={explorerPath(policy.path, explorerSuffix)}>
        View {info.title} rules on Onyx <Icon name="external" size={15} />
      </a>
    </Dialog>
  )
}

const SCHEDULE_STATUS: Record<StipendSchedule['status'], { label: string; tone: 'muted' | 'green' | 'violet' | 'amber' | 'red' }> = {
  pending: { label: 'Waiting for approvers', tone: 'amber' },
  active: { label: 'Active', tone: 'green' },
  completed: { label: 'Completed', tone: 'violet' },
  stopped: { label: 'Stopped', tone: 'red' },
  rejected: { label: 'Rejected', tone: 'muted' },
}

function nextPaymentText(schedule: StipendSchedule, height: string): string {
  if (schedule.status !== 'active') return ''
  if (schedule.dueNow) return 'Due now'
  if (height === '0') return `At block ${formatAmount(schedule.nextDueHeight)}`
  const wait = BigInt(schedule.nextDueHeight) - BigInt(height)
  return wait <= 0n
    ? 'Due now'
    : `At block ${formatAmount(schedule.nextDueHeight)} (${formatBlocksDuration(wait.toString())} from now)`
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
          const next = nextPaymentText(schedule, height)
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
                  { label: 'Every', value: `${formatAmount(schedule.everyBlocks)} blocks (${formatBlocksDuration(schedule.everyBlocks)})` },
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
                              <a key={item} href={explorerPath(realms(program.release).treasury, `${program.id}/${lane}/${item}`)}>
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
  const memoLink = publicLinkFromMemo(item.memo)
  const multiAsset = hasMultiAsset(program.release)
  const v5 = hasEarmarks(program.release)
  const laneFrozen = Boolean(policy?.frozen)
  const daoRecipient = sponsorRealm && item.recipient === program.sponsor
  const openHold = item.status === 'reserved' && !item.canExpire
  const pending = openHold && !details.loading && !details.error
  const tier = data.tier
  const {
    applicantAddress,
    canPartialReimbursement,
    canPartialOpenGrant,
    canEscalateReviewer,
    canEscalatePartial,
    deadlocked,
    canReview,
    challengeOpen,
    canVeto,
  } = evaluateReviewEligibility({
    release: program.release,
    kind,
    policy,
    roles: roles.data,
    item,
    details: data,
    address,
    height,
    ready: pending && !roles.loading,
  })
  const escalationVoted = (addr?: string) => hasEscalationVoted(data, addr)

  const canCancel = hasDynamicLanes(program.release) && pending && !roles.loading && kind !== 'custom' &&
    Boolean(address && (kind === 'open_grants' ? applicantAddress === address : roles.data?.submitter === address)) &&
    !data.financeVote && data.votes.every((vote) => !vote)
  const canSettle = pending && kind === 'optimistic' && !laneFrozen && data.challengeEnd !== undefined && height !== '0' &&
    !challengeOpen && !data.settled && !data.vetoedBy && Boolean(address)
  const claimable = item.status === 'approved' && !item.paid
  const canWithdraw = claimable && address === item.recipient && !daoRecipient

  const isPartial = Boolean(item.requested && item.requested !== '0' && item.requested !== item.amount)
  const decisionNote = item.note || data.reason
  const hasFundingSplit = Boolean(v5 && ((item.fromEarmark && item.fromEarmark !== '0') || (item.fromGeneral && item.fromGeneral !== '0')))
  const tierNames: Record<number, string> = { 1: 'Tier 1 · Petty', 2: 'Tier 2 · Standard', 3: 'Tier 3 · Major' }
  const requestedAmount = BigInt(item.requested && item.requested !== '0' ? item.requested : item.amount)
  const exposureAmount = data.exposure ? BigInt(data.exposure) : undefined
  const priorExposure = exposureAmount !== undefined && exposureAmount > requestedAmount
    ? exposureAmount - requestedAmount
    : 0n

  return (
    <Dialog title={title} onClose={onClose}>
      <div className="wallet-tile">
        <PolicyTile lane={lane} kind={kind} />
        <span>
          <strong>{info.title}</strong>
          <small>Fund #{program.id}</small>
        </span>
        <ItemStatus item={data.challengeEnd ? { ...item, challengeEnd: data.challengeEnd } : item} height={height} frozen={laneFrozen} />
      </div>
      {laneFrozen && pending && (
        <p className="muted">
          This team is frozen. Approvals are paused; rejections, cancellations, expiries, and withdrawals still work.
        </p>
      )}
      <Facts
        rows={[
          ...(item.memo ? [{ label: 'What it is for', value: memoLink ? (
            <a className="quiet-link evidence-link" href={memoLink} target="_blank" rel="noopener noreferrer">
              {memoLink.replace(/^https:\/\//, '')} <Icon name="external" size={14} />
            </a>
          ) : item.memo }] : []),
          { label: kind === 'open_grants' ? 'Applicant (payee)' : 'Payee', value: <Address address={applicantAddress || item.recipient} /> },
          ...(isPartial ? [
            { label: 'Requested', value: <ProgramAmount value={item.requested!} program={program} /> },
            { label: 'Approved', value: <ProgramAmount value={item.amount} program={program} /> },
          ] : [
            { label: 'Amount', value: <ProgramAmount value={item.amount} program={program} /> },
          ]),
          ...(!isPartial && data.approvedAmount && data.approvedAmount !== '0' ? [
            { label: 'Proposed partial amount', value: <ProgramAmount value={data.approvedAmount} program={program} /> },
          ] : []),
          ...(decisionNote ? [{ label: 'Decision note', value: decisionNote }] : []),
          ...(hasFundingSplit ? [{
            label: 'Funding source',
            value: `${readableAmount(item.fromEarmark ?? '0', program)} from earmark · ${readableAmount(item.fromGeneral ?? '0', program)} from general`,
          }] : []),
          ...(tier ? [{ label: 'Approval tier', value: tierNames[tier] ?? `Tier ${tier}` }] : []),
          ...(data.exposure ? [{
            label: 'Period exposure',
            value: (
              <>
                <ProgramAmount value={data.exposure} program={program} />
                <small className="muted">
                  {' '}
                  {priorExposure > 0n
                    ? `(${tierNames[tier ?? 1] ?? `Tier ${tier}`} because this payee already had ${readableAmount(priorExposure.toString(), program)} filed this period — anti-splitting rule)`
                    : '(total filed for this payee this period — splitting requests adds to the same exposure)'}
                </small>
              </>
            ),
          }] : []),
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
          <summary>{challengeOpen ? 'Check the receipt before blocking' : 'Check the receipt'}</summary>
          <EvidenceInput key={data.evidence} context={{ program: program.id, lane, item: item.id, commitment: data.evidence, memo: item.memo }} />
        </details>
      )}
      {details.error && <p role="alert" className="form-error">{details.error}</p>}
      {pending && address && roles.loading && <Skeleton label="Checking your role on this team…" variant="chip" />}
      {roles.error && (
        <p role="alert" className="form-error">
          {roles.error}
        </p>
      )}
      {kind === 'open_grants' && (
        <QuorumStepper
          seat="Reviewer"
          label="Committee review"
          quorum={roles.data?.quorum ?? null}
          resolved={item.status !== 'reserved' || item.canExpire}
          slots={Array.from({ length: roles.data?.reviewers.length ?? data.votes.length }, (_, index) => {
            const reviewer = roles.data?.reviewers[index]
            const agreedAmount = data.amounts?.[index]
            const seatReason = data.reasons?.[index]
            return {
              address: reviewer,
              vote: data.votes[index],
              signer: data.voters?.[index],
              amountLabel: data.votes[index] === 'approved' && agreedAmount && agreedAmount !== '0'
                ? readableAmount(agreedAmount, program)
                : undefined,
              reason: seatReason || undefined,
              blocked: !data.votes[index] && reviewer === applicantAddress,
              alreadyVoted: Boolean(!data.votes[index] && reviewer && data.voters?.includes(reviewer)),
              current: Boolean(address && reviewer === address),
            }
          })}
        />
      )}
      {kind === 'maintenance' && (
        <QuorumStepper
          quorum={multiAsset ? roles.data?.quorum ?? null : 2}
          resolved={item.status !== 'reserved' || item.canExpire}
          slots={Array.from({ length: multiAsset ? roles.data?.reviewers.length ?? data.votes.length : 3 }, (_, index) => {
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
      {kind === 'escalation' && (
        <>
          <div className="decision-row">
            <p className="label-mono">{tier === 1 ? 'Petty approver decision' : 'Finance approver decision'}</p>
            <ul className="decision-votes">
              <li>
                <span>
                  {tier === 1 ? 'Petty approver' : 'Finance approver'}
                  {tier === 1 && roles.data?.pettyApprover && <> · <VoterAddress address={roles.data.pettyApprover} /></>}
                  {tier !== 1 && roles.data?.financeOfficer && <> · <VoterAddress address={roles.data.financeOfficer} /></>}
                  {(tier === 1 ? roles.data?.pettyApprover === address : roles.data?.financeOfficer === address) && address ? ' · You' : ''}
                </span>
                <Status
                  tone={
                    (data.financeVote === 'approved' || (tier !== 3 && item.status === 'approved'))
                      ? 'green'
                      : (data.financeVote === 'rejected' || (tier !== 3 && item.status === 'rejected'))
                        ? 'red'
                        : 'muted'
                  }
                >
                  {data.financeVote === 'approved' || (tier !== 3 && item.status === 'approved')
                    ? 'Approved'
                    : data.financeVote === 'rejected' || (tier !== 3 && item.status === 'rejected')
                      ? 'Rejected'
                      : item.status === 'reserved'
                        ? 'Pending'
                        : 'No decision'}
                </Status>
              </li>
            </ul>
          </div>
          {tier === 3 && (
            <QuorumStepper
              seat="Reviewer"
              quorum={roles.data?.quorum ?? null}
              resolved={item.status !== 'reserved' || item.canExpire}
              slots={Array.from({ length: roles.data?.reviewers.length ?? data.votes.length }, (_, index) => {
                const reviewer = roles.data?.reviewers[index]
                return {
                  address: reviewer,
                  vote: data.votes[index],
                  signer: data.voters?.[index],
                  blocked: !data.votes[index] && Boolean(reviewer && (reviewer === item.recipient || reviewer === data.submittedBy)),
                  alreadyVoted: Boolean(!data.votes[index] && reviewer && escalationVoted(reviewer)),
                  current: Boolean(address && reviewer === address),
                }
              })}
            />
          )}
        </>
      )}
      {kind === 'reimbursements' && (
        <div className="decision-row">
          <p className="label-mono">Finance decision</p>
          <ul className="decision-votes">
            {data.votes.map((vote, index) => (
              <li key={index}>
                <span>
                  Finance approver{roles.data?.reviewers[index] && <> · <VoterAddress address={roles.data.reviewers[index]} /></>}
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
          {!laneFrozen && (
            <button
              className="button"
              type="button"
              onClick={() => onAction(decideItem(program, item, data.evidence, true, kind))}
            >
              {kind === 'maintenance' || kind === 'open_grants' || canEscalateReviewer
                ? 'Vote to approve'
                : 'Approve'}
            </button>
          )}
          {(canPartialReimbursement || canEscalatePartial || canPartialOpenGrant) && (
            <button
              className="button button-outline"
              type="button"
              onClick={() => onAction(decidePartialItem(program, item, data.evidence, kind))}
            >
              Approve partial
            </button>
          )}
          <button
            className="button button-outline"
            type="button"
            onClick={() => onAction(decideItem(program, item, data.evidence, false, kind))}
          >
            {kind === 'maintenance' || kind === 'open_grants' || canEscalateReviewer
              ? 'Vote to reject'
              : 'Reject'}
          </button>
        </div>
      )}
      {deadlocked && address && (
        <button type="button" className="button button-wide" onClick={() => onAction(resolveDeadlock(program, item, kind))}>
          Release deadlocked request
        </button>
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
                `Return ${readableAmount(item.amount, program)} to the fund. Anyone can do this once a request runs out of time.`,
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
                `Send ${readableAmount(item.amount, program)} to the payee.`,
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
                `Send ${readableAmount(refund.amount, program)} back to the treasurer.`,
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
