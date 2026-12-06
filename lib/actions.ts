import {
  canOpenProgram,
  findPolicy,
  formatAmount,
  hasDynamicLanes,
  isNonNegativeInt64,
  isPolicyLane,
  isPolicyRealmPath,
  isPositiveInt64,
  isRealmPath,
  knownPolicyKind,
  MAX_POLICIES,
  MAX_SCHEDULE_BLOCKS,
  policyInfo,
  programPolicies,
  realms,
  type DynamicRelease,
  type PolicyDetails,
  type PolicyKind,
  type PolicyLane,
  type Program,
  type Release,
  type Reservation,
} from './budget'
import { formatProgramAmount, isProgramAsset, isTokenAsset, programDenom } from './assets'
import { evaluatePolicySpend } from './spending'
import { isAddress, type Call } from './wallet'

export const MAX_MEMO_BYTES = 80

const policyPresets = [
  { id: 'maintenance', label: 'Maintenance · 2 of 3 approvers', lane: 'maintenance', kind: 'maintenance', periodCap: '800000', itemCap: '600000', canBreachFloor: false },
  { id: 'reimbursements', label: 'Reimbursements · Finance approver decides', lane: 'reimbursements', kind: 'reimbursements', periodCap: '500000', itemCap: '300000', canBreachFloor: false },
  { id: 'emergency', label: 'Emergency · Guardians may block · Uses the reserve', lane: 'emergency', kind: 'optimistic', periodCap: '400000', itemCap: '250000', canBreachFloor: true },
] as const

export function standardPolicyPresets(release: DynamicRelease) {
  const paths = realms(release)
  return policyPresets.map(({ kind, ...preset }) => ({
    ...preset,
    label: release === '4' && kind === 'maintenance' ? 'Maintenance · Quorum' : preset.label,
    path: paths[kind],
  }))
}

export const V3_POLICY_PRESETS = standardPolicyPresets('3')

export type Field = {
  name: string
  label: string
  kind: 'amount' | 'blocks' | 'id' | 'address' | 'addresses' | 'asset' | 'digest' | 'realm' | 'policyRealm' | 'lane' | 'text' | 'boolean'
  unit?: string
  allowZero?: boolean
  optional?: boolean
  min?: string
  max?: string
  example?: string
  defaultValue?: string
}

export type Action = {
  title: string
  storageDepositEstimate?: { range: string; sampleUgnot: string; sampleTx: string }
  description: string
  fields?: Field[]
  presets?: ReturnType<typeof standardPolicyPresets>
  tokenFunding?: { asset: string; program: string }
  evidence?: { program: string; lane: PolicyLane; item?: string; commitment?: string }
  prepare: (values: string[]) => Call
}

export function readFields(form: FormData, fields: Field[]) {
  return fields.map(({ name, label, kind, optional, allowZero, min, max }) => {
    const raw = String(form.get(name) ?? '')
    if (kind === 'text') {
      if (new TextEncoder().encode(raw).length > MAX_MEMO_BYTES)
        throw new Error(`${label} can be at most ${MAX_MEMO_BYTES} UTF-8 bytes.`)
      if (/[^\p{L}\p{M}\p{N}\p{P}\p{S} ]|[|\[\]<>]/u.test(raw))
        throw new Error(`${label} must be a single line of printable text without |, [, ], <, or >.`)
      return raw
    }
    const value = raw.trim()
    if (kind === 'boolean') return String(value === 'true' || value === 'on')
    if (optional && !value) return ''
    if (kind === 'addresses') {
      const addresses = value.split(',').map((address) => address.trim())
      if (addresses.length < 2 || addresses.length > 7 || !addresses.every(isAddress))
        throw new Error('Enter 2 to 7 reviewer addresses separated by commas.')
      return addresses.join(',')
    }
    const validate = {
      address: isAddress,
      asset: isProgramAsset,
      realm: isRealmPath,
      policyRealm: isPolicyRealmPath,
      lane: isPolicyLane,
      digest: (digest: string) => /^[a-f0-9]{64}$/.test(digest),
      amount: allowZero ? isNonNegativeInt64 : isPositiveInt64,
      blocks: allowZero ? isNonNegativeInt64 : isPositiveInt64,
      id: allowZero ? isNonNegativeInt64 : isPositiveInt64,
    }[kind]
    if (!validate(value)) throw new Error(`Enter a valid ${label.toLowerCase()}.`)
    if (min && BigInt(value) < BigInt(min))
      throw new Error(`${label} must be at least ${formatAmount(min)}.`)
    if (max && BigInt(value) > BigInt(max))
      throw new Error(`${label} can be at most ${formatAmount(max)}.`)
    return value
  })
}

const scheduleFields: Field[] = [
  { name: 'periodBlocks', label: 'Budget period (blocks)', kind: 'blocks', max: MAX_SCHEDULE_BLOCKS, example: '300' },
  { name: 'issueBlocks', label: 'Takes requests for (blocks)', kind: 'blocks', max: MAX_SCHEDULE_BLOCKS, example: '1800' },
  { name: 'holdBlocks', label: 'Longest wait for a decision (blocks)', kind: 'blocks', max: MAX_SCHEDULE_BLOCKS, example: '300' },
]

export function createProgram(release: Release): Action {
  const paths = realms(release)
  if (hasDynamicLanes(release)) {
    const v4 = release === '4'
    return {
      title: 'Create a fund',
      description: 'Name the fund and set its emergency reserve and timing. Add teams before you open it.',
      fields: [
        { name: 'title', label: 'Fund name', kind: 'text', optional: true, example: 'Community budget' },
        ...(v4 ? [{ name: 'asset', label: 'Currency (bank denom or grc20:key)', kind: 'asset', defaultValue: 'ugnot' } as const] : []),
        { name: 'reserveFloor', label: `Emergency reserve (${v4 ? 'asset units' : 'ugnot'})`, kind: 'amount', allowZero: true, example: '100000', defaultValue: '0' },
        ...scheduleFields,
        ...(v4 ? [{ name: 'govDelay', label: 'Safety delay on changes (blocks)', kind: 'blocks', allowZero: true, max: MAX_SCHEDULE_BLOCKS, defaultValue: '0' } as const] : []),
      ],
      prepare: (args) => ({ realm: paths.treasury, method: 'CreateProgram', args, release }),
    }
  }
  return {
    title: 'Create a fund',
    description:
      'Choose each team’s budget and the timing. Requests open when you first add money.',
    fields: [
      {
        name: 'maintenancePeriod',
        label: 'Maintenance budget per period (ugnot)',
        kind: 'amount',
        example: '800000',
      },
      {
        name: 'maintenanceItem',
        label: 'Maintenance limit per request (ugnot)',
        kind: 'amount',
        example: '600000',
      },
      {
        name: 'expensePeriod',
        label: 'Reimbursements budget per period (ugnot)',
        kind: 'amount',
        example: '500000',
      },
      {
        name: 'expenseItem',
        label: 'Reimbursements limit per request (ugnot)',
        kind: 'amount',
        example: '300000',
      },
      ...scheduleFields,
      {
        name: 'maintenancePath',
        label: 'Maintenance rules realm',
        kind: 'realm',
        defaultValue: paths.maintenance,
      },
      {
        name: 'expensePath',
        label: 'Reimbursements rules realm',
        kind: 'realm',
        defaultValue: paths.reimbursements,
      },
    ],
    prepare: (values) => {
      const [maintenancePeriod, maintenanceItem, expensePeriod, expenseItem] = values
      if (
        BigInt(maintenanceItem) > BigInt(maintenancePeriod) ||
        BigInt(expenseItem) > BigInt(expensePeriod)
      ) {
        throw new Error('Each limit per request must fit within its budget per period.')
      }
      if (values[7] === values[8]) throw new Error('Pick a different rules realm for each team.')
      return {
        realm: paths.treasury,
        method: 'CreateProgram',
        args: [values[7], values[8], ...values.slice(0, 7)],
        release,
      }
    },
  }
}

function programCall(program: Program, realm: string, method: string, args: string[]): Call {
  return { realm, method, args: [program.id, ...args], release: program.release, program: program.id }
}

function requireLaneRelease(release: Release): asserts release is DynamicRelease {
  if (!hasDynamicLanes(release)) throw new Error('This needs a v3 or newer fund.')
}

function policyCall(program: Program, path: string, method: string, lane: PolicyLane, args: string[]): Call {
  return programCall(program, path, method, program.release === '4' ? [lane, ...args] : args)
}

export function addPolicy(program: Program): Action {
  const { release } = program
  requireLaneRelease(release)
  const paths = realms(release)
  const unit = programDenom(program) ?? 'asset units'
  const policies = programPolicies(program)
  const canConfigureOptimistic = release === '3' || BigInt(program.maxHoldBlocks) >= 4n
  const presets = standardPolicyPresets(release).filter(({ id }) => canConfigureOptimistic || id !== 'emergency')
  const available = presets.find(({ lane, path }) => policies.every((policy) =>
    policy.lane !== lane && (release === '4' || policy.path !== path)))
  return {
    title: 'Add a team',
    description: `Pick the rules a new team in Fund #${program.id} follows, and set its budget.`,
    presets,
    fields: [
      { name: 'lane', label: 'Team name', kind: 'lane', defaultValue: available?.lane },
      { name: 'policyPath', label: 'Rules realm', kind: 'policyRealm', defaultValue: available?.path },
      { name: 'periodCap', label: `Budget per period (${unit})`, kind: 'amount', unit, example: '500000' },
      { name: 'itemCap', label: `Limit per request (${unit})`, kind: 'amount', unit, example: '300000' },
      { name: 'canBreachFloor', label: 'May use the emergency reserve', kind: 'boolean' },
    ],
    prepare: ([lane, path, periodCap, itemCap, canBreachFloor]) => {
      if (findPolicy(program, lane)) throw new Error('Pick a team name that is not used yet.')
      if (path === paths.treasury || (release === '3' && policies.some((policy) => policy.path === path)))
        throw new Error('Pick a rules realm that is not used yet.')
      if (path === paths.optimistic && !canConfigureOptimistic)
        throw new Error('Guardian-checked teams need a longest wait of at least 4 blocks.')
      if (BigInt(itemCap) > BigInt(periodCap)) throw new Error('The limit per request must fit within the budget per period.')
      return programCall(program, paths.treasury, 'AddPolicy', [lane, path, periodCap, itemCap, canBreachFloor])
    },
  }
}

export function standardPoliciesBatch(program: Program): Call[] {
  const { release } = program
  if (!hasDynamicLanes(release) || program.status !== 'draft') return []
  const policies = programPolicies(program)
  const { prepare, presets = [] } = addPolicy(program)
  return presets
    .filter(({ lane, path }) => !policies.some((policy) => policy.lane === lane || (release === '3' && policy.path === path)))
    .slice(0, Math.max(0, MAX_POLICIES - policies.length))
    .map(({ lane, path, periodCap, itemCap, canBreachFloor }) =>
      prepare([lane, path, periodCap, itemCap, String(canBreachFloor)]),
    )
}

export function updateReserveFloor(program: Program): Action {
  requireLaneRelease(program.release)
  const unit = programDenom(program) ?? 'asset units'
  return {
    title: 'Change emergency reserve',
    description: 'Set how much money stays protected. Only teams allowed to use the emergency reserve can spend it.',
    fields: [{ name: 'reserveFloor', label: `Emergency reserve (${unit})`, kind: 'amount', unit, allowZero: true, defaultValue: program.reserveFloor }],
    prepare: ([floor]) => programCall(program, realms(program.release).treasury, 'UpdateReserveFloor', [floor]),
  }
}

export function queueReserveFloor(program: Program): Action {
  requireLaneRelease(program.release)
  const unit = programDenom(program) ?? 'asset units'
  return {
    title: 'Queue emergency reserve change',
    description: 'The new emergency reserve takes effect after the safety delay.',
    fields: [{ name: 'reserveFloor', label: `Emergency reserve (${unit})`, kind: 'amount', unit, allowZero: true, defaultValue: program.reserveFloor }],
    prepare: ([floor]) => programCall(program, realms(program.release).treasury, 'QueueReserveFloor', [floor]),
  }
}

export function executeReserveFloor(program: Program): Action {
  requireLaneRelease(program.release)
  return treasuryAction(
    program,
    'Apply emergency reserve change',
    'Apply the queued emergency reserve now that the safety delay has passed.',
    'ExecuteReserveFloor',
    [program.id],
  )
}

export function cancelPendingReserveFloor(program: Program): Action {
  requireLaneRelease(program.release)
  return treasuryAction(
    program,
    'Cancel emergency reserve change',
    'Cancel the queued emergency reserve before it takes effect.',
    'CancelPendingReserveFloor',
    [program.id],
  )
}

export function queuePolicyCaps(program: Program, lane: PolicyLane): Action {
  requireLaneRelease(program.release)
  const policy = findPolicy(program, lane)
  if (!policy) throw new Error('This team does not exist.')
  const unit = programDenom(program) ?? 'asset units'
  return {
    title: program.govDelay === '0' ? 'Change team budget' : 'Queue team budget change',
    description: program.govDelay === '0'
      ? 'Change this team’s budget per period and limit per request.'
      : 'The new budget takes effect after the safety delay.',
    fields: [
      { name: 'periodCap', label: `Budget per period (${unit})`, kind: 'amount', unit, example: policy.periodCap, defaultValue: policy.periodCap },
      { name: 'itemCap', label: `Limit per request (${unit})`, kind: 'amount', unit, example: policy.itemCap, defaultValue: policy.itemCap },
    ],
    prepare: ([periodCap, itemCap]) => {
      if (BigInt(itemCap) > BigInt(periodCap)) throw new Error('The limit per request must fit within the budget per period.')
      return programCall(program, realms(program.release).treasury, 'QueuePolicyCaps', [lane, periodCap, itemCap])
    },
  }
}

export function executePolicyCaps(program: Program, lane: PolicyLane): Action {
  requireLaneRelease(program.release)
  if (!findPolicy(program, lane)) throw new Error('This spending policy does not exist.')
  return treasuryAction(
    program,
    'Apply team budget change',
    'Apply the queued team budget now that the safety delay has passed.',
    'ExecutePolicyCaps',
    [program.id, lane],
  )
}

export function cancelPendingPolicyCaps(program: Program, lane: PolicyLane): Action {
  requireLaneRelease(program.release)
  if (!findPolicy(program, lane)) throw new Error('This spending policy does not exist.')
  return treasuryAction(
    program,
    'Cancel team budget change',
    'Cancel the queued team budget before it takes effect.',
    'CancelPendingPolicyCaps',
    [program.id, lane],
  )
}

export function pruneClosed(program: Program): Action {
  requireLaneRelease(program.release)
  return treasuryAction(
    program,
    'Clear old request records',
    'Permanently clear request and period records once everything is paid. Every transaction stays in Onyx history.',
    'PruneClosed',
    [program.id],
  )
}

const reimbursementRoles: Field[] = [
  { name: 'clerk', label: 'Requester address', kind: 'address' },
  { name: 'officer', label: 'Finance approver address', kind: 'address' },
]
const maintenanceRoles: Field[] = [
  { name: 'coordinator', label: 'Requester address', kind: 'address' },
  { name: 'reviewer1', label: 'First approver address', kind: 'address' },
  { name: 'reviewer2', label: 'Second approver address', kind: 'address' },
  { name: 'reviewer3', label: 'Third approver address', kind: 'address' },
]

function requireDistinctRoles(addresses: string[]) {
  if (new Set(addresses).size !== addresses.length)
    throw new Error('Use a different address for each person on this team.')
}

function actionPolicy(program: Program, lane: PolicyLane, override?: PolicyKind) {
  const policy = findPolicy(program, lane)
  if (!policy) throw new Error('This team does not exist.')
  const kind = override ?? knownPolicyKind(program.release, lane, policy.path)
  if (kind === 'custom') throw new Error('Manage this team in its own rules realm on Onyx.')
  return { policy, kind }
}

export function configurePolicy(lane: PolicyLane, program: Program, kindOverride?: PolicyKind): Action {
  const { id, release } = program
  const { policy, kind } = actionPolicy(program, lane, kindOverride)
  const v4 = release === '4'
  const quorumFields: Field[] = [
    maintenanceRoles[0],
    { name: 'reviewers', label: 'Approver addresses (comma-separated)', kind: 'addresses' },
    { name: 'quorum', label: 'Approvals needed', kind: 'id', min: '2', max: '7', defaultValue: '2' },
  ]
  const fields: Field[] = kind === 'maintenance'
    ? v4 ? quorumFields : maintenanceRoles
    : kind === 'reimbursements'
      ? reimbursementRoles
      : [
          { name: 'proposer', label: 'Requester address', kind: 'address' },
          { name: 'guardian1', label: 'First guardian address', kind: 'address' },
          { name: 'guardian2', label: 'Second guardian address', kind: 'address' },
          { name: 'challengeBlocks', label: 'Review window (blocks)', kind: 'blocks', min: v4 ? '2' : undefined, max: (BigInt(program.maxHoldBlocks) - (v4 ? 2n : 1n)).toString() },
        ]
  return {
    title: `Set up ${policyInfo(lane, kind).title}`,
    description: hasDynamicLanes(release)
      ? `Choose who asks and who approves for this team in Fund #${id}.`
      : `Choose the people for Fund #${id}. These choices are permanent once the transaction succeeds.`,
    fields,
    prepare: (values) => {
      if (kind === 'maintenance' && v4) {
        const [coordinator, reviewers, quorum] = values
        const addresses = reviewers.split(',')
        requireDistinctRoles([coordinator, ...addresses])
        if (Number(quorum) > addresses.length) throw new Error('Approvals needed cannot be more than the number of approvers.')
      } else {
        requireDistinctRoles(kind === 'optimistic' ? values.slice(0, 3) : values)
      }
      return programCall(program, policy.path, 'Configure', hasDynamicLanes(release) ? [lane, ...values] : values)
    },
  }
}

export function canFundProgram(program: Program, address?: string) {
  if (!address || !programDenom(program)) return false
  if (program.status === 'active') return program.release === '4' || address === program.sponsor
  return address === program.sponsor && canOpenProgram(program)
}

export function fundProgram(program: Program): Action {
  const opening = program.status === 'draft'
  const asset = programDenom(program)
  const unit = asset ?? 'asset units'
  const token = asset && isTokenAsset(asset) ? asset : undefined
  const activeV4 = !opening && program.release === '4'
  return {
    title: opening ? 'Add money and open' : 'Add money',
    description: opening
      ? `Add money to Fund #${program.id} and start taking requests.`
      : activeV4
        ? `Add ${unit === 'ugnot' ? 'GNOT' : unit} to Fund #${program.id}. It joins the shared pot and cannot be taken back. Whatever is left when the fund closes goes to the treasurer, ${program.sponsor}. Team budgets still apply.`
        : `Add ${unit === 'ugnot' ? 'GNOT' : unit} to Fund #${program.id}. Team budgets still apply.`,
    fields: [{ name: 'amount', label: `Amount (${unit})`, kind: 'amount', unit, example: unit === 'ugnot' ? '1000000' : '1000' }],
    ...(token && { tokenFunding: { asset: token, program: program.id } }),
    prepare: ([amount]) => {
      if (!asset || !isProgramAsset(asset)) throw new Error('Refresh the fund to read its currency.')
      return {
        realm: realms(program.release).treasury,
        method: opening ? token ? 'OpenToken' : 'Open' : token ? 'FundToken' : 'Fund',
        args: token ? [program.id, amount] : [program.id],
        ...(!token && { amount, denom: asset }),
        release: program.release,
        program: program.id,
      }
    },
  }
}

const submitMethods = { maintenance: 'SubmitMilestone', reimbursements: 'SubmitExpense', optimistic: 'Propose' }

const onyxV4Reimbursements = 'gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v4'

export function submitItem(program: Program, lane: PolicyLane, role?: string | PolicyDetails): Action {
  const details = typeof role === 'object' ? role : undefined
  const { policy, kind } = actionPolicy(program, lane, details?.kind)
  const legacy = !hasDynamicLanes(program.release)
  const v4 = program.release === '4'
  const unit = programDenom(program) ?? 'asset units'
  const financeOfficer = kind === 'reimbursements' ? (typeof role === 'string' ? role : role?.reviewers[0]) : undefined
  const { maxAllowed } = evaluatePolicySpend(program, policy, 0n)
  const title = { maintenance: 'Submit a milestone', reimbursements: 'Submit an expense', optimistic: 'Propose spending' }
  return {
    title: title[kind],
    storageDepositEstimate: kind === 'reimbursements' && policy.path === onyxV4Reimbursements ? {
      range: '0.6–0.8 GNOT',
      sampleUgnot: '575800',
      sampleTx: '0cf6e45394124876e8d90683bef2bf27a72dd62300161b6f455dc9781e017148',
    } : undefined,
    description: `The amount is set aside in Fund #${program.id} until it is approved or runs out of time. Share the receipt file and its code only with the approvers.`,
    evidence: { program: program.id, lane },
    fields: [
      ...(legacy ? [{ name: 'id', label: 'Unused item ID', kind: 'id' } as const] : []),
      { name: 'recipient', label: 'Payee address', kind: 'address' },
      { name: 'amount', label: `Amount (${unit})`, kind: 'amount', unit, max: maxAllowed.toString() },
      {
        name: 'hold', label: 'Time to decide (blocks)', kind: 'blocks', max: program.maxHoldBlocks,
        min: details?.challengeBlocks ? (BigInt(details.challengeBlocks) + (v4 ? 2n : 1n)).toString() : undefined,
      },
      { name: 'digest', label: 'Receipt fingerprint', kind: 'digest' },
      ...(legacy ? [] : [{ name: 'memo', label: 'What it is for (public memo)', kind: 'text', optional: true } as const]),
    ],
    prepare: (values) => {
      const recipient = values[legacy ? 1 : 0]
      if (recipient === financeOfficer)
        throw new Error('Choose a payee other than the finance approver.')
      if (v4 && kind === 'optimistic' && details?.submitter === recipient)
        throw new Error('Choose a payee other than the requester.')
      if (v4 && kind === 'maintenance' && details?.quorum !== undefined &&
        details.reviewers.filter((reviewer) => reviewer !== recipient).length < details.quorum)
        throw new Error('Choose a payee who leaves enough other approvers to reach the votes needed.')
      return policyCall(program, policy.path, submitMethods[kind], lane, values)
    },
  }
}

export function decideItem(
  program: Program,
  item: Reservation,
  evidence: string,
  approve: boolean,
  kindOverride?: PolicyKind,
): Action {
  const { policy, kind } = actionPolicy(program, item.lane, kindOverride)
  if (kind === 'optimistic') throw new Error('Block or finalize this proposal instead.')
  const vote = kind === 'maintenance'
  const { id } = program
  return {
    title: approve
      ? vote
        ? 'Vote to approve'
        : 'Approve expense'
      : vote
        ? 'Vote to reject'
        : 'Reject expense',
    description: `Check the receipt for ${policyInfo(item.lane, kind).item.toLowerCase()} #${item.id} before you sign your decision.`,
    evidence: { program: id, lane: item.lane, item: item.id, commitment: evidence },
    fields: [{ name: 'evidence', label: 'Receipt fingerprint', kind: 'digest' }],
    prepare: ([value]) => {
      if (value !== evidence) throw new Error('The fingerprint must match the one on Onyx.')
      return policyCall(program, policy.path, vote ? 'Vote' : 'Decide', item.lane, [item.id, value, String(approve)])
    },
  }
}

export function cancelItem(program: Program, item: Reservation, kindOverride?: PolicyKind): Action {
  requireLaneRelease(program.release)
  const { policy, kind } = actionPolicy(program, item.lane, kindOverride)
  const name = policyInfo(item.lane, kind).item.toLowerCase()
  const methods = { maintenance: 'CancelMilestone', reimbursements: 'CancelExpense', optimistic: 'CancelProposal' }
  return {
    title: `Cancel ${name}`,
    description: `Return ${formatProgramAmount(item.amount, program)} from ${name} #${item.id} to the fund.`,
    prepare: () => policyCall(program, policy.path, methods[kind], item.lane, [item.id]),
  }
}

export function vetoProposal(program: Program, item: Reservation): Action {
  requireLaneRelease(program.release)
  const policy = findPolicy(program, item.lane)
  if (!policy) throw new Error('This team does not exist.')
  return {
    title: 'Block proposal',
    description: `Block proposal #${item.id} during its review window. Its money goes back to the fund.`,
    fields: [{ name: 'reason', label: 'Why it is blocked (public)', kind: 'text', optional: true }],
    prepare: ([reason]) => policyCall(program, policy.path, 'Veto', item.lane, [item.id, reason]),
  }
}

export function settleProposal(program: Program, item: Reservation): Action {
  requireLaneRelease(program.release)
  const policy = findPolicy(program, item.lane)
  if (!policy) throw new Error('This team does not exist.')
  return {
    title: 'Finalize proposal',
    description: `Approve proposal #${item.id} for payment now that its review window has ended.`,
    prepare: () => policyCall(program, policy.path, 'Settle', item.lane, [item.id]),
  }
}

export function rotateReviewer(program: Program, lane: PolicyLane, reviewerCount = 3): Action {
  requireLaneRelease(program.release)
  const { policy } = actionPolicy(program, lane, 'maintenance')
  const lastSeat = String(reviewerCount - 1)
  return {
    title: 'Replace an approver',
    description: 'Give an approver seat to someone else. Votes already cast for that seat still count.',
    fields: [
      { name: 'index', label: `Approver seat (0–${lastSeat})`, kind: 'id', allowZero: true, max: lastSeat },
      { name: 'reviewer', label: 'New approver address', kind: 'address' },
    ],
    prepare: (values) => policyCall(program, policy.path, 'RotateReviewer', lane, values),
  }
}

export function rotateRoles(program: Program, lane: PolicyLane): Action {
  requireLaneRelease(program.release)
  const { policy } = actionPolicy(program, lane, 'reimbursements')
  return {
    title: 'Replace people',
    description: 'Choose a new requester and finance approver for this team.',
    fields: reimbursementRoles,
    prepare: (values) => {
      requireDistinctRoles(values)
      return policyCall(program, policy.path, 'RotateRoles', lane, values)
    },
  }
}

export function rotateGuardian(program: Program, lane: PolicyLane): Action {
  requireLaneRelease(program.release)
  const { policy } = actionPolicy(program, lane, 'optimistic')
  return {
    title: 'Replace a guardian',
    description: 'Give a guardian seat to someone else.',
    fields: [
      { name: 'index', label: 'Guardian seat (0–1)', kind: 'id', allowZero: true, max: '1' },
      { name: 'guardian', label: 'New guardian address', kind: 'address' },
    ],
    prepare: (values) => policyCall(program, policy.path, 'RotateGuardian', lane, values),
  }
}

export function treasuryAction(
  program: Program,
  title: string,
  description: string,
  method:
    | 'Expire'
    | 'FinalizeClose'
    | 'CloseIssuance'
    | 'Withdraw'
    | 'PruneClosed'
    | 'ExecuteReserveFloor'
    | 'CancelPendingReserveFloor'
    | 'ExecutePolicyCaps'
    | 'CancelPendingPolicyCaps',
  args: string[],
): Action {
  return {
    title,
    description,
    prepare: () => ({
      realm: realms(program.release).treasury,
      method,
      args,
      release: program.release,
      program: program.id,
    }),
  }
}
