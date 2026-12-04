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
  { id: 'maintenance', label: 'Maintenance · 2-of-3 Quorum', lane: 'maintenance', kind: 'maintenance', periodCap: '800000', itemCap: '600000', canBreachFloor: false },
  { id: 'reimbursements', label: 'Reimbursements · Dual-Control', lane: 'reimbursements', kind: 'reimbursements', periodCap: '500000', itemCap: '300000', canBreachFloor: false },
  { id: 'emergency', label: 'Emergency · Challenge-Veto (Floor Breach)', lane: 'emergency', kind: 'optimistic', periodCap: '400000', itemCap: '250000', canBreachFloor: true },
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
  { name: 'periodBlocks', label: 'Period length (blocks)', kind: 'blocks', max: MAX_SCHEDULE_BLOCKS, example: '300' },
  { name: 'issueBlocks', label: 'Issuance window (blocks)', kind: 'blocks', max: MAX_SCHEDULE_BLOCKS, example: '1800' },
  { name: 'holdBlocks', label: 'Maximum hold (blocks)', kind: 'blocks', max: MAX_SCHEDULE_BLOCKS, example: '300' },
]

export function createProgram(release: Release): Action {
  const paths = realms(release)
  if (hasDynamicLanes(release)) {
    const v4 = release === '4'
    return {
      title: 'Create a program',
      description: 'Set the reserve floor and block windows. Add policies to the draft before opening it.',
      fields: [
        { name: 'title', label: 'Program title', kind: 'text', optional: true, example: 'Community budget' },
        ...(v4 ? [{ name: 'asset', label: 'Asset (bank denom or grc20:key)', kind: 'asset', defaultValue: 'ugnot' } as const] : []),
        { name: 'reserveFloor', label: `Protected reserve floor (${v4 ? 'asset units' : 'ugnot'})`, kind: 'amount', allowZero: true, example: '100000', defaultValue: '0' },
        ...scheduleFields,
        ...(v4 ? [{ name: 'govDelay', label: 'Governance delay (blocks)', kind: 'blocks', allowZero: true, max: MAX_SCHEDULE_BLOCKS, defaultValue: '0' } as const] : []),
      ],
      prepare: (args) => ({ realm: paths.treasury, method: 'CreateProgram', args, release }),
    }
  }
  return {
    title: 'Create a program',
    description:
      'Choose caps and block windows. 1 GNOT equals 1,000,000 ugnot. The issuance window starts when you first fund the program.',
    fields: [
      {
        name: 'maintenancePeriod',
        label: 'Maintenance period cap (ugnot)',
        kind: 'amount',
        example: '800000',
      },
      {
        name: 'maintenanceItem',
        label: 'Maintenance item cap (ugnot)',
        kind: 'amount',
        example: '600000',
      },
      {
        name: 'expensePeriod',
        label: 'Reimbursements period cap (ugnot)',
        kind: 'amount',
        example: '500000',
      },
      {
        name: 'expenseItem',
        label: 'Reimbursements item cap (ugnot)',
        kind: 'amount',
        example: '300000',
      },
      ...scheduleFields,
      {
        name: 'maintenancePath',
        label: 'Maintenance realm',
        kind: 'realm',
        defaultValue: paths.maintenance,
      },
      {
        name: 'expensePath',
        label: 'Reimbursements realm',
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
        throw new Error('Each item cap must fit within its period cap.')
      }
      if (values[7] === values[8]) throw new Error('Choose a different realm for each policy.')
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
  if (!hasDynamicLanes(release)) throw new Error('This action requires a v3 or newer program.')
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
    title: 'Add a policy',
    description: `Pin a versioned policy realm and set spending caps for Program #${program.id}.`,
    presets,
    fields: [
      { name: 'lane', label: 'Lane name', kind: 'lane', defaultValue: available?.lane },
      { name: 'policyPath', label: 'Policy realm', kind: 'policyRealm', defaultValue: available?.path },
      { name: 'periodCap', label: `Period cap (${unit})`, kind: 'amount', unit, example: '500000' },
      { name: 'itemCap', label: `Item cap (${unit})`, kind: 'amount', unit, example: '300000' },
      { name: 'canBreachFloor', label: 'Can breach floor', kind: 'boolean' },
    ],
    prepare: ([lane, path, periodCap, itemCap, canBreachFloor]) => {
      if (findPolicy(program, lane)) throw new Error('Choose an unused lane name.')
      if (path === paths.treasury || (release === '3' && policies.some((policy) => policy.path === path)))
        throw new Error('Choose an unused policy realm.')
      if (path === paths.optimistic && !canConfigureOptimistic)
        throw new Error('The optimistic policy needs a maximum hold of at least 4 blocks.')
      if (BigInt(itemCap) > BigInt(periodCap)) throw new Error('The item cap must fit within the period cap.')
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
    title: 'Update reserve floor',
    description: 'Set how much of the available balance is protected from ordinary spending lanes.',
    fields: [{ name: 'reserveFloor', label: `Protected reserve floor (${unit})`, kind: 'amount', unit, allowZero: true, defaultValue: program.reserveFloor }],
    prepare: ([floor]) => programCall(program, realms(program.release).treasury, 'UpdateReserveFloor', [floor]),
  }
}

export function queueReserveFloor(program: Program): Action {
  requireLaneRelease(program.release)
  const unit = programDenom(program) ?? 'asset units'
  return {
    title: 'Queue reserve floor',
    description: 'Queue a protected reserve floor change for execution after the governance delay.',
    fields: [{ name: 'reserveFloor', label: `Protected reserve floor (${unit})`, kind: 'amount', unit, allowZero: true, defaultValue: program.reserveFloor }],
    prepare: ([floor]) => programCall(program, realms(program.release).treasury, 'QueueReserveFloor', [floor]),
  }
}

export function executeReserveFloor(program: Program): Action {
  requireLaneRelease(program.release)
  return treasuryAction(
    program,
    'Execute reserve floor',
    'Apply the queued protected reserve floor after its governance delay has elapsed.',
    'ExecuteReserveFloor',
    [program.id],
  )
}

export function cancelPendingReserveFloor(program: Program): Action {
  requireLaneRelease(program.release)
  return treasuryAction(
    program,
    'Cancel reserve floor',
    'Cancel the queued protected reserve floor before it is executed.',
    'CancelPendingReserveFloor',
    [program.id],
  )
}

export function queuePolicyCaps(program: Program, lane: PolicyLane): Action {
  requireLaneRelease(program.release)
  const policy = findPolicy(program, lane)
  if (!policy) throw new Error('This spending policy does not exist.')
  const unit = programDenom(program) ?? 'asset units'
  return {
    title: program.govDelay === '0' ? 'Update policy caps' : 'Queue policy caps',
    description: program.govDelay === '0'
      ? 'Update the period and item spending caps for this active lane.'
      : 'Queue new period and item spending caps for execution after the governance delay.',
    fields: [
      { name: 'periodCap', label: `Period cap (${unit})`, kind: 'amount', unit, example: policy.periodCap, defaultValue: policy.periodCap },
      { name: 'itemCap', label: `Item cap (${unit})`, kind: 'amount', unit, example: policy.itemCap, defaultValue: policy.itemCap },
    ],
    prepare: ([periodCap, itemCap]) => {
      if (BigInt(itemCap) > BigInt(periodCap)) throw new Error('The item cap must fit within the period cap.')
      return programCall(program, realms(program.release).treasury, 'QueuePolicyCaps', [lane, periodCap, itemCap])
    },
  }
}

export function executePolicyCaps(program: Program, lane: PolicyLane): Action {
  requireLaneRelease(program.release)
  if (!findPolicy(program, lane)) throw new Error('This spending policy does not exist.')
  return treasuryAction(
    program,
    'Execute policy caps',
    'Apply the queued period and item caps after their governance delay has elapsed.',
    'ExecutePolicyCaps',
    [program.id, lane],
  )
}

export function cancelPendingPolicyCaps(program: Program, lane: PolicyLane): Action {
  requireLaneRelease(program.release)
  if (!findPolicy(program, lane)) throw new Error('This spending policy does not exist.')
  return treasuryAction(
    program,
    'Cancel policy caps',
    'Cancel the queued period and item caps before they are executed.',
    'CancelPendingPolicyCaps',
    [program.id, lane],
  )
}

export function pruneClosed(program: Program): Action {
  requireLaneRelease(program.release)
  return treasuryAction(
    program,
    'Prune closed program',
    'Permanently clear reservation and period usage records after all payments are settled. Transactions remain in Onyx history.',
    'PruneClosed',
    [program.id],
  )
}

const reimbursementRoles: Field[] = [
  { name: 'clerk', label: 'Expense clerk address', kind: 'address' },
  { name: 'officer', label: 'Finance officer address', kind: 'address' },
]
const maintenanceRoles: Field[] = [
  { name: 'coordinator', label: 'Coordinator address', kind: 'address' },
  { name: 'reviewer1', label: 'First reviewer address', kind: 'address' },
  { name: 'reviewer2', label: 'Second reviewer address', kind: 'address' },
  { name: 'reviewer3', label: 'Third reviewer address', kind: 'address' },
]

function requireDistinctRoles(addresses: string[]) {
  if (new Set(addresses).size !== addresses.length)
    throw new Error('Enter a distinct address for each role in this policy.')
}

function actionPolicy(program: Program, lane: PolicyLane, override?: PolicyKind) {
  const policy = findPolicy(program, lane)
  if (!policy) throw new Error('This spending policy does not exist.')
  const kind = override ?? knownPolicyKind(program.release, lane, policy.path)
  if (kind === 'custom') throw new Error('Use the policy’s Onyx interface to manage this lane.')
  return { policy, kind }
}

export function configurePolicy(lane: PolicyLane, program: Program, kindOverride?: PolicyKind): Action {
  const { id, release } = program
  const { policy, kind } = actionPolicy(program, lane, kindOverride)
  const v4 = release === '4'
  const quorumFields: Field[] = [
    maintenanceRoles[0],
    { name: 'reviewers', label: 'Reviewer addresses (comma-separated)', kind: 'addresses' },
    { name: 'quorum', label: 'Votes required', kind: 'id', min: '2', max: '7', defaultValue: '2' },
  ]
  const fields: Field[] = kind === 'maintenance'
    ? v4 ? quorumFields : maintenanceRoles
    : kind === 'reimbursements'
      ? reimbursementRoles
      : [
          { name: 'proposer', label: 'Proposer address', kind: 'address' },
          { name: 'guardian1', label: 'First guardian address', kind: 'address' },
          { name: 'guardian2', label: 'Second guardian address', kind: 'address' },
          { name: 'challengeBlocks', label: 'Challenge window (blocks)', kind: 'blocks', min: v4 ? '2' : undefined, max: (BigInt(program.maxHoldBlocks) - (v4 ? 2n : 1n)).toString() },
        ]
  return {
    title: `Configure ${policyInfo(lane, kind).title}`,
    description: hasDynamicLanes(release)
      ? `Set the roles for Program #${id} and register this lane with its treasury.`
      : `Set the addresses for Program #${id}. The role assignments become permanent when the transaction succeeds.`,
    fields,
    prepare: (values) => {
      if (kind === 'maintenance' && v4) {
        const [coordinator, reviewers, quorum] = values
        const addresses = reviewers.split(',')
        requireDistinctRoles([coordinator, ...addresses])
        if (Number(quorum) > addresses.length) throw new Error('The quorum cannot exceed the reviewer count.')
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
    title: opening ? 'Open and fund program' : 'Add funds',
    description: opening
      ? `Fund Program #${program.id} and start its issuance window.`
      : activeV4
        ? `Add ${unit} to Program #${program.id}'s shared pool. The current sponsor is ${program.sponsor}. This top-up creates no personal withdrawal claim. It does not create a personal refund. Any available balance when the program is closed goes to the sponsor at finalization. The existing policy caps still apply.`
        : `Add ${unit} to Program #${program.id}. The existing policy caps still apply.`,
    fields: [{ name: 'amount', label: `Amount (${unit})`, kind: 'amount', unit, example: unit === 'ugnot' ? '1000000' : '1000' }],
    ...(token && { tokenFunding: { asset: token, program: program.id } }),
    prepare: ([amount]) => {
      if (!asset || !isProgramAsset(asset)) throw new Error('Refresh the program to read its funding asset.')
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
    description: `This will reserve funds from Program #${program.id}. Share the proof and nonce privately.`,
    evidence: { program: program.id, lane },
    fields: [
      ...(legacy ? [{ name: 'id', label: 'Unused item ID', kind: 'id' } as const] : []),
      { name: 'recipient', label: 'Recipient address', kind: 'address' },
      { name: 'amount', label: `Amount (${unit})`, kind: 'amount', unit, max: maxAllowed.toString() },
      {
        name: 'hold', label: 'Hold length (blocks)', kind: 'blocks', max: program.maxHoldBlocks,
        min: details?.challengeBlocks ? (BigInt(details.challengeBlocks) + (v4 ? 2n : 1n)).toString() : undefined,
      },
      { name: 'digest', label: 'Proof digest', kind: 'digest' },
      ...(legacy ? [] : [{ name: 'memo', label: 'Public memo', kind: 'text', optional: true } as const]),
    ],
    prepare: (values) => {
      const recipient = values[legacy ? 1 : 0]
      if (recipient === financeOfficer)
        throw new Error('Choose a recipient other than the finance officer.')
      if (v4 && kind === 'optimistic' && details?.submitter === recipient)
        throw new Error('Choose a recipient other than the proposer.')
      if (v4 && kind === 'maintenance' && details?.quorum !== undefined &&
        details.reviewers.filter((reviewer) => reviewer !== recipient).length < details.quorum)
        throw new Error('Choose a recipient who leaves enough eligible reviewers for quorum.')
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
  if (kind === 'optimistic') throw new Error('Use veto or settlement to resolve this proposal.')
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
    description: `Verify the original proof for ${policyInfo(item.lane, kind).item.toLowerCase()} #${item.id} before signing your decision.`,
    evidence: { program: id, lane: item.lane, item: item.id, commitment: evidence },
    fields: [{ name: 'evidence', label: 'Evidence commitment', kind: 'digest' }],
    prepare: ([value]) => {
      if (value !== evidence) throw new Error('The commitment must match the item on Onyx.')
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
    description: `Release ${formatProgramAmount(item.amount, program)} from ${name} #${item.id} back to the program balance.`,
    prepare: () => policyCall(program, policy.path, methods[kind], item.lane, [item.id]),
  }
}

export function vetoProposal(program: Program, item: Reservation): Action {
  requireLaneRelease(program.release)
  const policy = findPolicy(program, item.lane)
  if (!policy) throw new Error('This spending policy does not exist.')
  return {
    title: 'Veto proposal',
    description: `Reject proposal #${item.id} during its challenge window and release its reservation.`,
    fields: [{ name: 'reason', label: 'Public veto reason', kind: 'text', optional: true }],
    prepare: ([reason]) => policyCall(program, policy.path, 'Veto', item.lane, [item.id, reason]),
  }
}

export function settleProposal(program: Program, item: Reservation): Action {
  requireLaneRelease(program.release)
  const policy = findPolicy(program, item.lane)
  if (!policy) throw new Error('This spending policy does not exist.')
  return {
    title: 'Settle proposal',
    description: `Approve proposal #${item.id} for payment after its challenge window ends.`,
    prepare: () => policyCall(program, policy.path, 'Settle', item.lane, [item.id]),
  }
}

export function rotateReviewer(program: Program, lane: PolicyLane, reviewerCount = 3): Action {
  requireLaneRelease(program.release)
  const { policy } = actionPolicy(program, lane, 'maintenance')
  const lastSeat = String(reviewerCount - 1)
  return {
    title: 'Rotate reviewer',
    description: 'Reassign a reviewer seat. Votes already signed for that seat are preserved.',
    fields: [
      { name: 'index', label: `Reviewer seat (0–${lastSeat})`, kind: 'id', allowZero: true, max: lastSeat },
      { name: 'reviewer', label: 'New reviewer address', kind: 'address' },
    ],
    prepare: (values) => policyCall(program, policy.path, 'RotateReviewer', lane, values),
  }
}

export function rotateRoles(program: Program, lane: PolicyLane): Action {
  requireLaneRelease(program.release)
  const { policy } = actionPolicy(program, lane, 'reimbursements')
  return {
    title: 'Rotate reimbursement roles',
    description: 'Assign the expense clerk and finance officer for this lane.',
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
    title: 'Rotate guardian',
    description: 'Assign a new guardian to this optimistic policy.',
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
