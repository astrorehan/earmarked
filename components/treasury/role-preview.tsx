'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Icon } from '@/components/ui'
import { canTeamAcceptRequests } from '@/lib/actions'
import { canOpenProgram, explorerPath, hasDynamicLanes, hasEarmarks, hasMultiAsset, isExitWindowOpen, knownPolicyKind, policyInfo, programPolicies, programURL, shortenAddress, type PolicyKind, type ProgramRoles, type Reservation, type Workspace } from '@/lib/budget'
import { isAddress } from '@/lib/wallet'

const labels = {
  observer: 'Visitor',
  sponsor: 'Treasurer',
  coordinator: 'Requester · milestones',
  reviewer1: 'Approver 1',
  reviewer2: 'Approver 2',
  reviewer3: 'Approver 3',
  clerk: 'Requester · expenses',
  finance: 'Finance approver',
  proposer: 'Requester · proposals',
  guardian1: 'Guardian 1',
  guardian2: 'Guardian 2',
  escalationRequester: 'Requester · tiered',
  pettyApprover: 'Petty approver',
  escalationFinance: 'Finance approver · tiered',
  escalationReviewer1: 'Tier 3 reviewer 1',
  escalationReviewer2: 'Tier 3 reviewer 2',
  escalationReviewer3: 'Tier 3 reviewer 3',
  escalationReviewer4: 'Tier 3 reviewer 4',
  escalationReviewer5: 'Tier 3 reviewer 5',
  escalationReviewer6: 'Tier 3 reviewer 6',
  escalationReviewer7: 'Tier 3 reviewer 7',
  recipient: 'Payee',
} as const
const optimisticRoleKeys = new Set<Role>(['proposer', 'guardian1', 'guardian2'])
const escalationRoleKeys = new Set<Role>([
  'escalationRequester',
  'pettyApprover',
  'escalationFinance',
  'escalationReviewer1',
  'escalationReviewer2',
  'escalationReviewer3',
  'escalationReviewer4',
  'escalationReviewer5',
  'escalationReviewer6',
  'escalationReviewer7',
])
const extraEscalationReviewers = new Set<Role>([
  'escalationReviewer4',
  'escalationReviewer5',
  'escalationReviewer6',
  'escalationReviewer7',
])
type Role = keyof typeof labels
type ActionDestination = {
  label: string
  href?: string
  onClick?: () => void
}
type PreviewAction = {
  title: string
  visible?: boolean
  assigned: boolean
  ready: boolean
  reason: string
  destination?: ActionDestination
}

export function RolePreview({ workspace, roles, loading, error, connectedAddress, onProgram, onRefund, itemHref: requestHref }: {
  workspace: Workspace
  roles: ProgramRoles
  loading: boolean
  error?: string
  connectedAddress?: string
  onProgram?: () => void
  onRefund?: () => void
  /** Where a request link goes. Defaults to the program overview with the request open. */
  itemHref?: (item: Reservation) => string
}) {
  const [role, setRole] = useState<Role>('observer')
  const [recipient, setRecipient] = useState('')
  const { program, activity, refund } = workspace
  const policies = programPolicies(program)
  const policiesByKind = policies.map((policy) => ({
    policy,
    kind: roles[policy.lane]?.kind ?? knownPolicyKind(program.release, policy.lane, policy.path),
  }))
  const policyLane = (kind: PolicyKind) => policiesByKind.find((entry) => entry.kind === kind)?.policy.lane
  const customPolicies = policiesByKind.filter(({ kind }) => kind === 'custom')
  const maintenanceLane = policyLane('maintenance')
  const reimbursementLane = policyLane('reimbursements')
  const optimisticLane = policyLane('optimistic')
  const escalationLane = policyLane('escalation')
  const openGrantsLane = policyLane('open_grants')
  const maintenanceRoles = maintenanceLane ? roles[maintenanceLane] : undefined
  const reimbursementRoles = reimbursementLane ? roles[reimbursementLane] : undefined
  const optimisticRoles = optimisticLane ? roles[optimisticLane] : undefined
  const escalationRoles = escalationLane ? roles[escalationLane] : undefined
  const openGrantsRoles = openGrantsLane ? roles[openGrantsLane] : undefined
  const reservations = (lane: string | undefined) => lane ? activity[lane]?.items ?? [] : []
  const items = policies.flatMap(({ lane }) => reservations(lane))
  const recipients = [...new Set(items.map((item) => item.recipient))]
  const addresses: Partial<Record<Role, string>> = {
    sponsor: program.sponsor,
    coordinator: maintenanceRoles?.submitter,
    reviewer1: maintenanceRoles?.reviewers[0],
    reviewer2: maintenanceRoles?.reviewers[1],
    reviewer3: maintenanceRoles?.reviewers[2],
    clerk: reimbursementRoles?.submitter,
    finance: reimbursementRoles?.reviewers[0],
    proposer: optimisticRoles?.submitter,
    guardian1: optimisticRoles?.guardians?.[0],
    guardian2: optimisticRoles?.guardians?.[1],
    escalationRequester: escalationRoles?.submitter,
    pettyApprover: escalationRoles?.pettyApprover,
    escalationFinance: escalationRoles?.financeOfficer,
    escalationReviewer1: escalationRoles?.reviewers[0],
    escalationReviewer2: escalationRoles?.reviewers[1],
    escalationReviewer3: escalationRoles?.reviewers[2],
    escalationReviewer4: escalationRoles?.reviewers[3],
    escalationReviewer5: escalationRoles?.reviewers[4],
    escalationReviewer6: escalationRoles?.reviewers[5],
    escalationReviewer7: escalationRoles?.reviewers[6],
    recipient: recipients.includes(recipient) ? recipient : recipients[0],
  }
  const selectedAddress = connectedAddress ?? addresses[role]
  const address = selectedAddress && isAddress(selectedAddress) ? selectedAddress : undefined
  const hasSigner = Boolean(address)
  const canIssue = program.status === 'active'
  const policyOf = (lane: string | undefined) => lane ? policies.find((entry) => entry.lane === lane) : undefined
  const laneCanSubmit = (lane: string | undefined, kind: PolicyKind) =>
    canTeamAcceptRequests(program, policyOf(lane), kind)
  const submitReason = (lane: string | undefined, readyReason: string) => {
    if (program.status === 'draft') return 'The fund opens for requests once it is funded.'
    if (!canIssue) return 'The fund no longer takes requests.'
    const policy = policyOf(lane)
    if (!policy?.registered) return 'This team needs setting up first.'
    if (policy.retired) return 'This team is retired.'
    if (policy.frozen) return 'This team is frozen.'
    if (hasEarmarks(program.release) && isExitWindowOpen(policy, program.status)) return 'This team is paused while a limit change is queued.'
    return readyReason
  }
  const sponsor = hasSigner && address === program.sponsor
  const submitsMilestone = Boolean(address && address === addresses.coordinator)
  const submitsExpense = Boolean(address && address === addresses.clerk)
  const reviewer = Boolean(address && maintenanceRoles?.reviewers.includes(address))
  const finance = Boolean(address && address === addresses.finance)
  const proposer = Boolean(address && address === addresses.proposer)
  const guardian = Boolean(address && optimisticRoles?.guardians?.includes(address))
  const submitsEscalation = Boolean(address && address === addresses.escalationRequester)
  const escalationPetty = Boolean(address && address === addresses.pettyApprover)
  const escalationFinance = Boolean(address && address === addresses.escalationFinance)
  const escalationReviewer = Boolean(address && escalationRoles?.reviewers.includes(address))
  const openGrantsReviewer = Boolean(address && openGrantsRoles?.reviewers.includes(address))
  const openGrantsItems = reservations(openGrantsLane).filter((item) => item.status === 'reserved' && !item.canExpire)
  const openGrantsReviewItem = openGrantsItems.find((item) => item.recipient !== address)
  const openGrantsReviewReady = Boolean(openGrantsReviewItem)
  const maintenance = reservations(maintenanceLane)
  const pendingMilestones = maintenance.filter((item) => item.status === 'reserved' && !item.canExpire)
  const ownMilestone = maintenance.some((item) => item.recipient === address)
  const reviewReady = pendingMilestones.some((item) => item.recipient !== address)
  const decideReady = reservations(reimbursementLane).some((item) =>
    item.status === 'reserved' && !item.canExpire && item.recipient !== address)
  const challengeReady = reservations(optimisticLane).some((item) => item.status === 'reserved' && !item.canExpire)
  const pendingEscalation = reservations(escalationLane).filter((item) => item.status === 'reserved' && !item.canExpire)
  const escalationReviewItem = pendingEscalation.find((item) => item.recipient !== address)
  const escalationReviewReady = Boolean(escalationReviewItem)
  const reviewItem = pendingMilestones.find((item) => item.recipient !== address)
  const decideItem = reservations(reimbursementLane).find((item) =>
    item.status === 'reserved' && !item.canExpire && item.recipient !== address)
  const challengeItem = reservations(optimisticLane).find((item) => item.status === 'reserved' && !item.canExpire)
  const claimItem = address && items.find((item) => item.recipient === address && item.status === 'approved' && !item.paid)
  const expiringItem = items.find((item) => item.canExpire)
  const claim = Boolean(claimItem)
  const sponsorRefund = Boolean(address && refund && address === refund.recipient && !refund.paid)
  const hasHolds = program.activeReservations !== '0'
  const setupReady = canOpenProgram(program)
  const draft = program.status === 'draft'
  const active = program.status === 'active'
  const v4TopUp = active && hasMultiAsset(program.release)
  const topUpSigner = sponsor || (v4TopUp && hasSigner)
  const laneHref = (lane: string | undefined) => lane
    ? `/treasury/teams/${encodeURIComponent(lane)}?${new URLSearchParams({ program: program.id, release: program.release })}`
    : undefined
  const itemHref = (item: Reservation | undefined) => item
    ? requestHref?.(item) ?? programURL(program.release, program.id, item)
    : undefined
  const openTeam = (lane: string | undefined, kind: PolicyKind) => `Open ${lane ? policyInfo(lane, kind).title : ''} team`
  const laneDestination = (lane: string | undefined, label: string): ActionDestination | undefined => {
    const href = laneHref(lane)
    return href ? { href, label } : undefined
  }
  const itemDestination = (item: Reservation | undefined, lane: string | undefined, label: string): ActionDestination | undefined => {
    const href = itemHref(item) ?? laneHref(lane)
    return href ? { href, label } : undefined
  }
  const topUp: PreviewAction = {
    title: 'Add money to the fund',
    visible: active,
    assigned: topUpSigner,
    ready: topUpSigner,
    destination: onProgram ? { label: 'Open fund details', onClick: onProgram } : undefined,
    reason: v4TopUp
      ? topUpSigner ? 'Anyone with a wallet can add money to an open fund.'
        : 'Connect a wallet to add money to this fund.'
      : sponsor
        ? 'The treasurer can add money to this fund.'
        : 'Only the treasurer can add money to older funds.',
  }
  const actions: PreviewAction[] = [
    {
      title: 'Set up and open the fund',
      visible: draft,
      assigned: sponsor,
      ready: sponsor,
      destination: sponsor && onProgram ? { label: 'Open fund setup', onClick: onProgram } : undefined,
      reason: !sponsor ? 'Only the treasurer can set up and open this fund.'
        : !setupReady ? (hasDynamicLanes(program.release)
          ? 'Add teams and choose their people before opening.' : 'Choose the people for both teams before opening.')
          : 'The treasurer can open this fund now.',
    },
    {
      title: 'Ask for a milestone payment',
      visible: Boolean(maintenanceLane),
      assigned: submitsMilestone,
      ready: submitsMilestone && laneCanSubmit(maintenanceLane, 'maintenance'),
      destination: laneDestination(maintenanceLane, openTeam(maintenanceLane, 'maintenance')),
      reason: !submitsMilestone ? 'Only the requester can ask for milestone payments.'
        : submitReason(maintenanceLane, 'The fund and the team budget must both cover it.'),
    },
    {
      title: 'Approve a milestone',
      visible: Boolean(maintenanceLane),
      assigned: reviewer,
      ready: reviewer && reviewReady,
      destination: itemDestination(reviewItem, maintenanceLane, reviewItem ? `Open Milestone #${reviewItem.id}` : openTeam(maintenanceLane, 'maintenance')),
      reason: !reviewer ? 'Only the approvers can vote on milestones.'
        : ownMilestone && !reviewReady ? 'Approvers cannot vote on a milestone that pays them.'
          : reviewReady ? 'Each approver gets one vote before the deadline.' : 'No milestones are waiting for approval.',
    },
    {
      title: 'Ask for an expense',
      visible: Boolean(reimbursementLane),
      assigned: submitsExpense,
      ready: submitsExpense && laneCanSubmit(reimbursementLane, 'reimbursements'),
      destination: laneDestination(reimbursementLane, openTeam(reimbursementLane, 'reimbursements')),
      reason: !submitsExpense ? 'Only the requester can ask for expenses.'
        : submitReason(reimbursementLane, 'The finance approver cannot be paid from an expense.'),
    },
    {
      title: 'Approve or reject an expense',
      visible: Boolean(reimbursementLane),
      assigned: finance,
      ready: finance && decideReady,
      destination: itemDestination(decideItem, reimbursementLane, decideItem ? `Open Expense #${decideItem.id}` : openTeam(reimbursementLane, 'reimbursements')),
      reason: !finance ? 'Only the finance approver can decide expenses.'
        : decideReady ? 'The finance approver cannot be paid from an expense.' : 'No expenses are waiting.',
    },
    {
      title: 'Propose spending',
      visible: Boolean(optimisticLane),
      assigned: proposer,
      ready: proposer && laneCanSubmit(optimisticLane, 'optimistic'),
      destination: laneDestination(optimisticLane, openTeam(optimisticLane, 'optimistic')),
      reason: !proposer ? 'Only the requester can propose spending.'
        : submitReason(optimisticLane, 'The request must stay open longer than its review window.'),
    },
    {
      title: 'Block a proposal',
      visible: Boolean(optimisticLane),
      assigned: guardian,
      ready: guardian && challengeReady,
      destination: itemDestination(challengeItem, optimisticLane, challengeItem ? `Open Proposal #${challengeItem.id}` : openTeam(optimisticLane, 'optimistic')),
      reason: !guardian ? 'Either guardian can block a proposal during its review window.'
        : challengeReady ? 'Open a waiting proposal to see how long its review window has left.' : 'No proposals are waiting.',
    },
    {
      title: 'Submit a tiered request',
      visible: Boolean(escalationLane),
      assigned: submitsEscalation,
      ready: submitsEscalation && laneCanSubmit(escalationLane, 'escalation'),
      destination: laneDestination(escalationLane, openTeam(escalationLane, 'escalation')),
      reason: !submitsEscalation ? 'Only the requester can submit tiered requests.'
        : submitReason(escalationLane, 'Period exposure for the same payee sets which approval tier applies.'),
    },
    {
      title: 'Approve a Tier 1 request',
      visible: Boolean(escalationLane),
      assigned: escalationPetty,
      ready: escalationPetty && escalationReviewReady,
      destination: itemDestination(escalationReviewItem, escalationLane, escalationReviewItem ? `Open Request #${escalationReviewItem.id}` : openTeam(escalationLane, 'escalation')),
      reason: !escalationPetty ? 'Only the petty approver can decide Tier 1 requests.'
        : escalationReviewReady ? 'Decides Tier 1 requests up to the petty limit; cannot review their own.' : 'No tiered requests are waiting.',
    },
    {
      title: 'Approve a Tier 2 or Tier 3 request',
      visible: Boolean(escalationLane),
      assigned: escalationFinance,
      ready: escalationFinance && escalationReviewReady,
      destination: itemDestination(escalationReviewItem, escalationLane, escalationReviewItem ? `Open Request #${escalationReviewItem.id}` : openTeam(escalationLane, 'escalation')),
      reason: !escalationFinance ? 'Only the finance approver can decide Tier 2 requests and co-approve Tier 3.'
        : escalationReviewReady ? 'Decides Tier 2 requests and co-approves Tier 3; cannot review their own.' : 'No tiered requests are waiting.',
    },
    {
      title: 'Vote on a Tier 3 request',
      visible: Boolean(escalationLane),
      assigned: escalationReviewer,
      ready: escalationReviewer && escalationReviewReady,
      destination: itemDestination(escalationReviewItem, escalationLane, escalationReviewItem ? `Open Request #${escalationReviewItem.id}` : openTeam(escalationLane, 'escalation')),
      reason: !escalationReviewer ? 'Only Tier 3 reviewers can vote on major requests.'
        : escalationReviewReady ? 'Votes alongside the finance approver to reach Tier 3 quorum; cannot review their own.' : 'No tiered requests are waiting.',
    },
    {
      title: 'Apply for an open grant',
      visible: Boolean(openGrantsLane),
      assigned: hasSigner,
      ready: hasSigner && laneCanSubmit(openGrantsLane, 'open_grants'),
      destination: laneDestination(openGrantsLane, openTeam(openGrantsLane, 'open_grants')),
      reason: !hasSigner ? 'Any wallet on Gno.land can apply for an open grant.'
        : submitReason(openGrantsLane, 'One open application per wallet at a time; nobody reviews their own.'),
    },
    {
      title: 'Review an open grant application',
      visible: Boolean(openGrantsLane),
      assigned: openGrantsReviewer,
      ready: openGrantsReviewer && openGrantsReviewReady,
      destination: itemDestination(openGrantsReviewItem, openGrantsLane, openGrantsReviewItem ? `Open Application #${openGrantsReviewItem.id}` : openTeam(openGrantsLane, 'open_grants')),
      reason: !openGrantsReviewer ? 'Only committee reviewers can vote on open grant applications.'
        : openGrantsReviewReady ? 'Committee approves in full or part, or rejects; nobody reviews their own.' : 'No open grant applications are waiting.',
    },
    {
      title: 'Collect payment',
      assigned: claim || sponsorRefund || role === 'recipient',
      ready: claim || sponsorRefund,
      destination: (claimItem
        ? itemDestination(claimItem, claimItem.lane, `Open ${policyInfo(claimItem.lane, policiesByKind.find(({ policy }) => policy.lane === claimItem.lane)?.kind).item} #${claimItem.id}`)
        : undefined)
        ?? (sponsorRefund && onRefund ? { label: 'Open leftover money', onClick: onRefund } : undefined),
      reason: claim || sponsorRefund ? 'The payee collects an approved payment once.'
        : 'Only the payee of an approved payment can collect it.',
    },
    {
      title: 'Release an expired request',
      assigned: false,
      ready: hasSigner && items.some((item) => item.canExpire),
      destination: expiringItem
        ? itemDestination(expiringItem, expiringItem.lane, `Open ${policyInfo(expiringItem.lane, policiesByKind.find(({ policy }) => policy.lane === expiringItem.lane)?.kind).item} #${expiringItem.id}`)
        : undefined,
      reason: 'Anyone with a wallet can release a request that ran out of time.',
    },
    {
      title: 'Close the fund',
      assigned: false,
      ready: hasSigner && program.status === 'issuance_closed' && !hasHolds,
      destination: hasSigner && onProgram ? { label: 'Open fund details', onClick: onProgram } : undefined,
      reason: 'Anyone with a wallet can close the fund once it stops taking requests and nothing is waiting.',
    },
    topUp,
  ]
  // Once issuance ends most of these rules can no longer be used. Say what can still move before listing them.
  const stage = program.status === 'closed'
    ? program.pruned
      ? 'This fund is closed and its old records were cleared. Every approved payment was collected, so the rules below are kept for the record.'
      : hasEarmarks(program.release)
        ? 'This fund is closed. No new requests or decisions; approved payments can still be collected and funders can redeem unspent shares.'
        : 'This fund is closed. No new requests or decisions; approved payments and the treasurer’s leftover can still be collected.'
    : program.status === 'issuance_closed'
      ? 'This fund no longer takes requests. Requests already waiting can still be decided or run out of time before the fund closes.'
      : undefined
  const visibleActions = actions.filter((action) => action.visible !== false)
  // The rules above name the first team of each kind. Others of the same kind follow them with their own members.
  const sameRules = policiesByKind.filter(({ kind, policy }) => kind !== 'custom' && policyLane(kind) !== policy.lane)
  const readyCount = visibleActions.filter(({ ready }) => ready).length
  const guardrailCount = visibleActions.length - readyCount
  const assignedRoles = Object.entries(labels)
    .filter(([key]) => addresses[key as Role] === address)
    .map(([, label]) => label)
  let primaryReady = false
  const renderedActions = visibleActions.map((action) => {
    const primary = action.ready && !primaryReady
    if (primary) primaryReady = true
    return { ...action, primary }
  })

  return (
    <section className="dashboard-panel role-preview" aria-labelledby="role-preview-title">
      <div className="dashboard-heading">
        <h2 id="role-preview-title">Who can do what</h2>
        {!connectedAddress && <Link className="quiet-link" href="/treasury/playground">Try every role in the demo <Icon name="arrow" size={15} /></Link>}
      </div>
      <div className="role-preview-controls">
        {!connectedAddress && (
          <label className="form-field">
            <span>View as</span>
            <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
              {Object.entries(labels)
                .filter(([key]) => {
                  const roleKey = key as Role
                  if (optimisticRoleKeys.has(roleKey)) return Boolean(optimisticLane)
                  if (escalationRoleKeys.has(roleKey)) {
                    if (!escalationLane) return false
                    if (extraEscalationReviewers.has(roleKey)) return Boolean(addresses[roleKey])
                  }
                  return true
                })
                .map(([key, label]) => (
                  <option key={key} value={key} disabled={key !== 'observer' && !addresses[key as Role]}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
        )}
        {!connectedAddress && role === 'recipient' && recipients.length > 1 && (
          <label className="form-field">
            <span>Payee</span>
            <select value={address} onChange={(event) => setRecipient(event.target.value)}>
              {recipients.map((value) => <option key={value} value={value}>{shortenAddress(value)}</option>)}
            </select>
          </label>
        )}
        {address && (
          <p className="role-preview-address" title={address}>
            {connectedAddress && <><span>Connected wallet</span> · </>}
            <span className="mono">{shortenAddress(address)}</span>
          </p>
        )}
        {connectedAddress && (
          <p className="role-preview-assignment">
            {assignedRoles.length > 0 ? `Your roles: ${assignedRoles.join(', ')}` : 'Visitor · no role in this fund'}
          </p>
        )}
        <span className="role-preview-count" role="status">
          {readyCount} ready to do
          {!connectedAddress && ` · ${guardrailCount} locked`}
        </span>
        {!connectedAddress && loading && <span role="status" className="muted">Reading who does what…</span>}
        {!connectedAddress && error && <span className="muted" role="status">Some roles could not be read.</span>}
      </div>
      {stage && (
        <p className="role-preview-stage">
          <Icon name="clock" size={16} />
          <span>{stage}</span>
        </p>
      )}
      <ul className="role-preview-actions" aria-label="What each role can do">
        {renderedActions.map(({ title, assigned, ready, reason, destination, primary }) => (
          <li key={title} data-assigned={assigned || undefined} data-ready={ready || undefined} data-primary={primary || undefined}>
            <Icon name={ready ? 'check' : 'lock'} size={17} />
            <div>
              <strong>{title}</strong>{assigned && <span className="role-chip">{connectedAddress ? 'Assigned' : 'Assigned role'}</span>}
              <p>{reason}</p>
              {destination?.href && <Link className="quiet-link role-action-link" href={destination.href} scroll={false}>{destination.label} <Icon name="arrow" size={14} /></Link>}
              {destination?.onClick && <button type="button" className="quiet-link role-action-link" onClick={destination.onClick}>{destination.label} <Icon name="arrow" size={14} /></button>}
            </div>
          </li>
        ))}
      </ul>
      {sameRules.length > 0 && (
        <p className="role-guardrail muted">
          {sameRules.map(({ kind, policy }, index) => (
            <span key={policy.lane}>
              {index > 0 && ' '}
              <Link className="quiet-link" href={laneHref(policy.lane) ?? '#'}>{policyInfo(policy.lane, kind).title}</Link> follows the{' '}
              {policyInfo(policyLane(kind) ?? policy.lane, kind).title} rules with its own members.
            </span>
          ))}
        </p>
      )}
      {!connectedAddress && finance && !decideReady && <p className="role-guardrail muted">The finance approver cannot be paid from an expense.</p>}
      {!connectedAddress && reviewer && (!ownMilestone || reviewReady) && (
        <p className="role-guardrail muted">Approvers cannot vote on a milestone that pays them.</p>
      )}
      {customPolicies.length > 0 && (
        <section className="role-custom-policies" aria-labelledby="custom-role-policies-title">
          <h3 id="custom-role-policies-title">Teams with custom rules</h3>
          <ul className="role-preview-actions">
            {customPolicies.map(({ policy }) => {
              const { title } = policyInfo(policy.lane, 'custom')
              return (
                <li key={policy.lane}>
                  <Icon name="shield" size={17} />
                  <div>
                    <strong>{title}</strong>
                    <p>{policy.registered ? 'Its own rules decide who asks and who approves.' : 'Needs setting up in its rules realm.'}</p>
                    <a className="quiet-link" href={explorerPath(program.release, policy.path, program.id)}>
                      View {title} on Onyx <Icon name="external" size={14} />
                    </a>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </section>
  )
}
