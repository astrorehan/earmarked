'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Icon } from '@/components/ui'
import { canOpenProgram, explorerPath, hasDynamicLanes, knownPolicyKind, policyInfo, programPolicies, programURL, shortenAddress, type PolicyKind, type ProgramRoles, type Reservation, type Workspace } from '@/lib/budget'
import { isAddress } from '@/lib/wallet'

const labels = {
  observer: 'Observer',
  sponsor: 'Sponsor',
  coordinator: 'Coordinator',
  reviewer1: 'Reviewer 1',
  reviewer2: 'Reviewer 2',
  reviewer3: 'Reviewer 3',
  clerk: 'Clerk',
  finance: 'Finance officer',
  proposer: 'Proposer',
  guardian1: 'Guardian 1',
  guardian2: 'Guardian 2',
  recipient: 'Recipient',
} as const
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
  const maintenanceRoles = maintenanceLane ? roles[maintenanceLane] : undefined
  const reimbursementRoles = reimbursementLane ? roles[reimbursementLane] : undefined
  const optimisticRoles = optimisticLane ? roles[optimisticLane] : undefined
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
    recipient: recipients.includes(recipient) ? recipient : recipients[0],
  }
  const selectedAddress = connectedAddress ?? addresses[role]
  const address = selectedAddress && isAddress(selectedAddress) ? selectedAddress : undefined
  const hasSigner = Boolean(address)
  const canIssue = program.status === 'active'
  const sponsor = hasSigner && address === program.sponsor
  const submitsMilestone = Boolean(address && address === addresses.coordinator)
  const submitsExpense = Boolean(address && address === addresses.clerk)
  const reviewer = Boolean(address && maintenanceRoles?.reviewers.includes(address))
  const finance = Boolean(address && address === addresses.finance)
  const proposer = Boolean(address && address === addresses.proposer)
  const guardian = Boolean(address && optimisticRoles?.guardians?.includes(address))
  const maintenance = reservations(maintenanceLane)
  const pendingMilestones = maintenance.filter((item) => item.status === 'reserved' && !item.canExpire)
  const ownMilestone = maintenance.some((item) => item.recipient === address)
  const reviewReady = pendingMilestones.some((item) => item.recipient !== address)
  const decideReady = reservations(reimbursementLane).some((item) =>
    item.status === 'reserved' && !item.canExpire && item.recipient !== address)
  const challengeReady = reservations(optimisticLane).some((item) => item.status === 'reserved' && !item.canExpire)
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
  const v4TopUp = active && program.release === '4'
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
    title: 'Top up active program',
    visible: active,
    assigned: topUpSigner,
    ready: topUpSigner,
    destination: onProgram ? { label: 'Open funding dialog', onClick: onProgram } : undefined,
    reason: v4TopUp
      ? topUpSigner ? 'Any connected address can top up an active v4 program.'
        : 'Connect a wallet to top up an active v4 program.'
      : sponsor
        ? 'The sponsor can top up this program.'
        : 'Only the sponsor can top up v1–v3 programs.',
  }
  const actions: PreviewAction[] = [
    {
      title: 'Configure and open',
      visible: draft,
      assigned: sponsor,
      ready: sponsor,
      destination: sponsor && onProgram ? { label: 'Open program setup', onClick: onProgram } : undefined,
      reason: !sponsor ? 'Only the sponsor can configure and open this program.'
        : !setupReady ? (hasDynamicLanes(program.release)
          ? 'Add and configure spending policies before opening.' : 'Configure both policies before opening.')
          : 'The sponsor can configure and open this program.',
    },
    {
      title: 'Submit milestone',
      visible: Boolean(maintenanceLane),
      assigned: submitsMilestone,
      ready: submitsMilestone && canIssue,
      destination: laneDestination(maintenanceLane, openTeam(maintenanceLane, 'maintenance')),
      reason: !submitsMilestone ? 'Only the coordinator can submit milestones.'
        : canIssue ? 'Available funds and both Maintenance caps must cover the hold.' : 'Issuance is closed to new milestones.',
    },
    {
      title: 'Vote on milestone',
      visible: Boolean(maintenanceLane),
      assigned: reviewer,
      ready: reviewer && reviewReady,
      destination: itemDestination(reviewItem, maintenanceLane, reviewItem ? `Open Milestone #${reviewItem.id}` : openTeam(maintenanceLane, 'maintenance')),
      reason: !reviewer ? 'Only the assigned reviewers can vote on milestones.'
        : ownMilestone && !reviewReady ? 'Self-review blocked. A recipient cannot vote on their own milestone.'
          : reviewReady ? 'Each eligible reviewer gets one vote before the deadline.' : 'No pending milestones in the loaded reservations.',
    },
    {
      title: 'Submit expense',
      visible: Boolean(reimbursementLane),
      assigned: submitsExpense,
      ready: submitsExpense && canIssue,
      destination: laneDestination(reimbursementLane, openTeam(reimbursementLane, 'reimbursements')),
      reason: !submitsExpense ? 'Only the clerk can submit expenses.'
        : canIssue ? 'The finance officer cannot be an expense recipient.' : 'Issuance is closed to new expenses.',
    },
    {
      title: 'Decide expense',
      visible: Boolean(reimbursementLane),
      assigned: finance,
      ready: finance && decideReady,
      destination: itemDestination(decideItem, reimbursementLane, decideItem ? `Open Expense #${decideItem.id}` : openTeam(reimbursementLane, 'reimbursements')),
      reason: !finance ? 'Only the finance officer can decide expenses.'
        : decideReady ? 'The finance officer cannot be an expense recipient.' : 'No pending expenses in the loaded reservations.',
    },
    {
      title: 'Propose spending',
      visible: Boolean(optimisticLane),
      assigned: proposer,
      ready: proposer && canIssue,
      destination: laneDestination(optimisticLane, openTeam(optimisticLane, 'optimistic')),
      reason: !proposer ? 'Only the assigned proposer can submit proposals.'
        : canIssue ? 'The reservation must outlast the challenge window.' : 'Issuance is closed to new proposals.',
    },
    {
      title: 'Review proposals',
      visible: Boolean(optimisticLane),
      assigned: guardian,
      ready: guardian && challengeReady,
      destination: itemDestination(challengeItem, optimisticLane, challengeItem ? `Open Proposal #${challengeItem.id}` : openTeam(optimisticLane, 'optimistic')),
      reason: !guardian ? 'Either guardian can veto a proposal during its challenge window.'
        : challengeReady ? 'Open a pending proposal to check its challenge window.' : 'No pending proposals in the loaded reservations.',
    },
    {
      title: 'Withdraw payment',
      assigned: claim || sponsorRefund || role === 'recipient',
      ready: claim || sponsorRefund,
      destination: (claimItem
        ? itemDestination(claimItem, claimItem.lane, `Open ${policyInfo(claimItem.lane, policiesByKind.find(({ policy }) => policy.lane === claimItem.lane)?.kind).item} #${claimItem.id}`)
        : undefined)
        ?? (sponsorRefund && onRefund ? { label: 'Open sponsor refund', onClick: onRefund } : undefined),
      reason: claim || sponsorRefund ? 'The approved recipient can withdraw their claim once.'
        : 'Only the recipient of an unpaid claim can withdraw it.',
    },
    {
      title: 'Expire hold',
      assigned: false,
      ready: hasSigner && items.some((item) => item.canExpire),
      destination: expiringItem
        ? itemDestination(expiringItem, expiringItem.lane, `Open ${policyInfo(expiringItem.lane, policiesByKind.find(({ policy }) => policy.lane === expiringItem.lane)?.kind).item} #${expiringItem.id}`)
        : undefined,
      reason: 'Any connected wallet can release a pending hold at its deadline.',
    },
    {
      title: 'Finalize issuance',
      assigned: false,
      ready: hasSigner && program.status === 'issuance_closed' && !hasHolds,
      destination: hasSigner && onProgram ? { label: 'Open finalization dialog', onClick: onProgram } : undefined,
      reason: 'Any connected wallet can finalize after issuance closes and all holds resolve.',
    },
    topUp,
  ]
  // Once issuance ends most of these rules can no longer be used. Say what can still move before listing them.
  const stage = program.status === 'closed'
    ? program.pruned
      ? 'This program is closed and pruned. Every hold, claim and refund is settled, so the rules below are kept for the record.'
      : 'This program is closed. Nothing new can be reserved or decided; only unpaid claims and the sponsor refund can still be withdrawn.'
    : program.status === 'issuance_closed'
      ? 'Issuance is closed. Nothing new can be reserved, but pending holds can still be decided or expired before the program is finalized.'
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
        <h2 id="role-preview-title">Permissions by role</h2>
        {!connectedAddress && <Link className="quiet-link" href="/treasury/playground">Try the roles in the playground <Icon name="arrow" size={15} /></Link>}
      </div>
      <div className="role-preview-controls">
        {!connectedAddress && (
          <label className="form-field">
            <span>Preview as role</span>
            <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
              {Object.entries(labels).filter(([key]) => optimisticLane || !['proposer', 'guardian1', 'guardian2'].includes(key)).map(([key, label]) => (
                <option key={key} value={key} disabled={key !== 'observer' && !addresses[key as Role]}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {!connectedAddress && role === 'recipient' && recipients.length > 1 && (
          <label className="form-field">
            <span>Program recipient</span>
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
            {assignedRoles.length > 0 ? `Assigned roles: ${assignedRoles.join(', ')}` : 'Observer · no assigned program role'}
          </p>
        )}
        <span className="role-preview-count" role="status">
          {readyCount} {readyCount === 1 ? 'action' : 'actions'} ready
          {!connectedAddress && ` · ${guardrailCount} ${guardrailCount === 1 ? 'guardrail' : 'guardrails'} active`}
        </span>
        {!connectedAddress && loading && <span role="status" className="muted">Reading role assignments…</span>}
        {!connectedAddress && error && <span className="muted" role="status">Some role assignments are unavailable.</span>}
      </div>
      {stage && (
        <p className="role-preview-stage">
          <Icon name="clock" size={16} />
          <span>{stage}</span>
        </p>
      )}
      <ul className="role-preview-actions" aria-label="On-chain action rules">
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
      {!connectedAddress && finance && !decideReady && <p className="role-guardrail muted">Finance officer cannot be an expense recipient.</p>}
      {!connectedAddress && reviewer && (!ownMilestone || reviewReady) && (
        <p className="role-guardrail muted">Self-review blocked. A recipient cannot vote on their own milestone.</p>
      )}
      {customPolicies.length > 0 && (
        <section className="role-custom-policies" aria-labelledby="custom-role-policies-title">
          <h3 id="custom-role-policies-title">Custom policies</h3>
          <ul className="role-preview-actions">
            {customPolicies.map(({ policy }) => {
              const { title } = policyInfo(policy.lane, 'custom')
              return (
                <li key={policy.lane}>
                  <Icon name="shield" size={17} />
                  <div>
                    <strong>{title}</strong>
                    <p>{policy.registered ? 'Roles and approvals are managed by this policy.' : 'Setup needed in this policy realm.'}</p>
                    <a className="quiet-link" href={explorerPath(policy.path, program.id)}>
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
