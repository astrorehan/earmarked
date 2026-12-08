import {
  findPolicy,
  knownPolicyKind,
  policyInfo,
  type HistoryEvent,
  type Program,
  type ProgramRoles,
} from './budget'

const eventLabels: Record<string, string> = {
  ProgramCreated: 'Fund created',
  DraftCanceled: 'Draft canceled',
  PolicyQueued: 'New team queued',
  PolicyAddCanceled: 'New team canceled',
  PolicyAdded: 'Team added',
  PolicyRemoved: 'Team removed',
  PolicyRegistered: 'Team set up',
  PolicyRetired: 'Team retired',
  PolicyCapsQueued: 'Budget limits queued',
  PolicyCapsUpdated: 'Budget limits updated',
  PolicyCapsCanceled: 'Budget limits canceled',
  LaneFrozen: 'Team frozen',
  LaneUnfreezeQueued: 'Team unfreeze queued',
  LaneUnfrozen: 'Team unfrozen',
  SponsorTransferProposed: 'Treasurer transfer proposed',
  SponsorTransferred: 'Treasurer changed',
  ReserveFloorQueued: 'Emergency reserve change queued',
  ReserveFloorUpdated: 'Emergency reserve changed',
  ReserveFloorCanceled: 'Emergency reserve change canceled',
  MaintenanceConfigured: 'People assigned',
  ReimbursementsConfigured: 'People assigned',
  OptimisticConfigured: 'People assigned',
  EscalationConfigured: 'People and tier limits set',
  ProgramOpened: 'Fund opened with money',
  ProgramFunded: 'Money added',
  Redeemed: 'Contribution redeemed',
  EarmarkLapsed: 'Earmark lapsed to general fund',
  Reserved: 'Money set aside for a request',
  Approved: 'Payment approved',
  Rejected: 'Request turned down',
  Expired: 'Request ran out of time',
  Canceled: 'Request canceled',
  MilestoneSubmitted: 'Milestone receipt filed',
  ExpenseSubmitted: 'Expense receipt filed',
  RequestSubmitted: 'Escalation request filed',
  MilestoneDeadlocked: 'Milestone vote is stuck',
  RequestReviewed: 'Escalation review recorded',
  RequestDeadlocked: 'Escalation vote is stuck',
  LimitsQueued: 'Tier limits change queued',
  LimitsUpdated: 'Tier limits updated',
  LimitsCanceled: 'Tier limits change canceled',
  EscalationRolesRotated: 'People replaced',
  ReviewerRotated: 'Approver replaced',
  CoordinatorRotated: 'Requester replaced',
  ExpenseDecided: 'Finance decision recorded',
  RolesRotated: 'People replaced',
  OptimisticProposed: 'Proposal filed',
  OptimisticVetoed: 'Proposal blocked',
  OptimisticSettled: 'Proposal finalized',
  GuardianRotated: 'Guardian replaced',
  ProposerRotated: 'Requester replaced',
  IssuanceClosed: 'Fund stopped taking requests',
  ProgramClosed: 'Fund finalized',
  ProgramPruned: 'Fund records cleared',
  MaintenancePruned: 'Records cleared',
  ReimbursementsPruned: 'Records cleared',
  OptimisticPruned: 'Records cleared',
  EscalationPruned: 'Records cleared',
  OpenGrantsConfigured: 'Review committee configured',
  GrantApplied: 'Grant application filed',
  GrantVote: 'Committee vote recorded',
  GrantDecided: 'Grant decided',
  GrantDeadlocked: 'Grant vote is stuck',
  GrantCanceled: 'Grant application canceled',
  OpenGrantsPruned: 'Records cleared',
  StipendsConfigured: 'Approvers assigned',
  ScheduleProposed: 'Recurring payment proposed',
  ScheduleApproved: 'Recurring payment approved',
  ScheduleRejected: 'Recurring payment turned down',
  SchedulePaid: 'Scheduled payment run',
  ScheduleStopped: 'Recurring payment stopped',
  StipendsPruned: 'Records cleared',
  DepositSwept: 'Deposit address swept into fund',
  DepositRefunded: 'Deposit address returned coins',
  DepositReturned: 'Deposit share returned to refund address',
  DepositRescued: 'Wrong coin rescued from deposit address',
  TokenRegistered: 'Token registered',
  Withdrawn: 'Payment collected',
}

/** Events a policy realm emits for whichever team uses it, so the team's own name says which one. */
const teamEvents = new Set([
  'MaintenanceConfigured', 'ReimbursementsConfigured', 'OptimisticConfigured', 'EscalationConfigured', 'OpenGrantsConfigured',
  'StipendsConfigured', 'StipendsPruned',
  'RolesRotated', 'EscalationRolesRotated', 'ReviewerRotated', 'CoordinatorRotated', 'GuardianRotated', 'ProposerRotated',
  'PolicyQueued', 'PolicyAddCanceled', 'PolicyAdded', 'PolicyRemoved', 'PolicyRegistered', 'PolicyRetired',
  'PolicyCapsQueued', 'PolicyCapsUpdated', 'PolicyCapsCanceled',
  'LimitsQueued', 'LimitsUpdated', 'LimitsCanceled',
  'LaneFrozen', 'LaneUnfreezeQueued', 'LaneUnfrozen', 'EarmarkLapsed',
  'MaintenancePruned', 'ReimbursementsPruned', 'OptimisticPruned', 'EscalationPruned', 'OpenGrantsPruned',
])

const redeemReasons: Record<string, string> = {
  closed: 'fund closed',
  retired: 'team retired',
  exit_window: 'exit window',
}

function humanizeEventType(type: string) {
  const words = type
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 0) return type
  return words
    .map((word, index) => {
      const lower = word.toLowerCase()
      return index === 0 ? lower[0].toUpperCase() + lower.slice(1) : lower
    })
    .join(' ')
}

export function eventLabel(event: HistoryEvent) {
  if (event.type === 'Withdrawn' && event.lane === 'refund') return 'Leftover collected by the treasurer'
  if (event.type === 'MilestoneVote') {
    if (event.decision === 'rejected') return 'Approver said no'
    if (event.decision === 'approved') return 'Approver said yes'
    return 'Milestone vote recorded'
  }
  if (event.type === 'ScheduleVote') {
    if (event.decision === 'rejected') return 'Approver turned down a schedule'
    if (event.decision === 'approved') return 'Approver agreed to a schedule'
    return 'Schedule vote recorded'
  }
  if (event.type === 'ProgramFunded' && event.earmark !== undefined) {
    return event.earmark ? `Money earmarked for ${policyInfo(event.earmark).title}` : 'Money added to general fund'
  }
  if (event.type === 'Redeemed') {
    const bucket = event.earmark ? policyInfo(event.earmark).title : 'general fund'
    const why = event.reason ? ` (${redeemReasons[event.reason] ?? event.reason})` : ''
    return `Redeemed from ${bucket}${why}`
  }
  if (event.type === 'Approved' && event.released && event.released !== '0') {
    return 'Partial payment approved'
  }
  const label = eventLabels[event.type] ?? humanizeEventType(event.type)
  return teamEvents.has(event.type) && event.lane && event.lane !== 'refund' ? `${policyInfo(event.lane).title}: ${label.toLowerCase()}` : label
}

export function actorRole(event: HistoryEvent, program: Program, roles: ProgramRoles) {
  const { actor, type, lane } = event
  if (!actor) return
  const policy = lane && findPolicy(program, lane)
  const laneRoles = lane ? roles[lane] : undefined
  const kind = laneRoles?.kind ?? (lane && policy && knownPolicyKind(program.release, lane, policy.path))
  const maintenance = kind === 'maintenance' ? laneRoles : roles.maintenance
  const reimbursements = kind === 'reimbursements' ? laneRoles : roles.reimbursements
  const escalation = kind === 'escalation' ? laneRoles : undefined
  const openGrants = kind === 'open_grants' ? laneRoles : undefined
  const stipends = kind === 'stipends' ? laneRoles : undefined
  const stipendsApprover = stipends?.reviewers.indexOf(actor) ?? -1
  if (type === 'ScheduleVote' || type === 'ScheduleProposed') {
    return stipendsApprover >= 0 ? `Approver ${stipendsApprover + 1}` : 'Approver'
  }
  if (type === 'SchedulePaid') {
    if (stipendsApprover >= 0) return `Approver ${stipendsApprover + 1}`
    return actor === program.sponsor ? 'Treasurer' : 'Keeper'
  }
  const reviewer = maintenance?.reviewers.indexOf(actor) ?? -1
  const escalationReviewer = escalation?.reviewers.indexOf(actor) ?? -1
  const openGrantsReviewer = openGrants?.reviewers.indexOf(actor) ?? -1
  const finance = actor === reimbursements?.reviewers[0] || actor === escalation?.financeOfficer
  if (type === 'MilestoneVote' && reviewer >= 0) return `Approver ${reviewer + 1}`
  if (type === 'GrantVote') return openGrantsReviewer >= 0 ? `Reviewer ${openGrantsReviewer + 1}` : 'Reviewer'
  if (type === 'GrantApplied') return 'Applicant'
  if (type === 'ExpenseDecided' && finance) return 'Finance approver'
  if (type === 'RequestReviewed') {
    if (actor === escalation?.financeOfficer) return 'Finance approver'
    if (event.tier === '3' && escalationReviewer >= 0) return `Reviewer ${escalationReviewer + 1}`
    if (actor === escalation?.pettyApprover) return 'Petty approver'
    if (escalationReviewer >= 0) return `Reviewer ${escalationReviewer + 1}`
  }
  if (type === 'OptimisticVetoed' || type === 'GuardianRotated') return 'Guardian'
  if (
    type === 'OptimisticProposed' ||
    type === 'OptimisticConfigured' ||
    type === 'ProposerRotated' ||
    type === 'CoordinatorRotated' ||
    type === 'RequestSubmitted' ||
    type === 'EscalationConfigured' ||
    type === 'EscalationRolesRotated'
  ) {
    return 'Requester'
  }
  if (type === 'ReviewerRotated') {
    if (kind === 'open_grants') return openGrantsReviewer >= 0 ? `Reviewer ${openGrantsReviewer + 1}` : 'Reviewer'
    return reviewer >= 0 ? `Approver ${reviewer + 1}` : 'Approver'
  }
  if (type === 'SponsorTransferProposed' || type === 'SponsorTransferred') return 'Treasurer'
  // Treasury item events carry only the recipient, so the address shown is the payee, not whoever signed.
  if (['Withdrawn', 'Reserved', 'Approved', 'Rejected', 'Canceled', 'Expired'].includes(type)) {
    return lane === 'refund' ? 'Treasurer' : 'Payee'
  }
  if (type === 'Redeemed') return 'Donor'
  if (actor === program.sponsor) return 'Treasurer'
  if (actor === laneRoles?.submitter || actor === maintenance?.submitter || actor === reimbursements?.submitter) return 'Requester'
  if (actor === escalation?.pettyApprover) return 'Petty approver'
  if (actor === escalation?.financeOfficer) return 'Finance approver'
  if (escalationReviewer >= 0) return `Reviewer ${escalationReviewer + 1}`
  if (openGrantsReviewer >= 0) return `Reviewer ${openGrantsReviewer + 1}`
  if (reviewer >= 0) return `Approver ${reviewer + 1}`
  if (finance) return 'Finance approver'
}
