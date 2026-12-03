import {
  findPolicy,
  formatAmount,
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
  type PolicyDetails,
  type PolicyKind,
  type PolicyLane,
  type Program,
  type Release,
  type Reservation,
} from './budget'
import { evaluatePolicySpend } from './spending'
import { isAddress, type Call } from './wallet'

export const MAX_MEMO_BYTES = 80

const v3Paths = realms('3')
export const V3_POLICY_PRESETS = [
  { id: 'maintenance', label: 'Maintenance · 2-of-3 Quorum', lane: 'maintenance', path: v3Paths.maintenance, periodCap: '800000', itemCap: '600000', canBreachFloor: false },
  { id: 'reimbursements', label: 'Reimbursements · Dual-Control', lane: 'reimbursements', path: v3Paths.reimbursements, periodCap: '500000', itemCap: '300000', canBreachFloor: false },
  { id: 'emergency', label: 'Emergency · Challenge-Veto (Floor Breach)', lane: 'emergency', path: v3Paths.optimistic, periodCap: '400000', itemCap: '250000', canBreachFloor: true },
] as const

export type Field = {
  name: string
  label: string
  kind: 'amount' | 'blocks' | 'id' | 'address' | 'digest' | 'realm' | 'policyRealm' | 'lane' | 'text' | 'boolean'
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
    const validate = {
      address: isAddress,
      realm: isRealmPath,
      policyRealm: isPolicyRealmPath,
      lane: isPolicyLane,
      digest: (digest: string) => /^[a-f0-9]{64}$/.test(digest),
      amount: allowZero ? isNonNegativeInt64 : isPositiveInt64,
      blocks: isPositiveInt64,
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
  if (release === '3') {
    return {
      title: 'Create a program',
      description: 'Set the reserve floor and block windows. Add policies to the draft before opening it.',
      fields: [
        { name: 'title', label: 'Program title', kind: 'text', optional: true, example: 'Community budget' },
        { name: 'reserveFloor', label: 'Protected reserve floor (ugnot)', kind: 'amount', allowZero: true, example: '100000', defaultValue: '0' },
        ...scheduleFields,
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

function requireV3(program: Program) {
  if (program.release !== '3') throw new Error('This action requires a v3 program.')
}

export function addPolicy(program: Program): Action {
  requireV3(program)
  const paths = v3Paths
  const policies = programPolicies(program)
  const available = (['maintenance', 'reimbursements', 'optimistic'] as const).find((kind) =>
    policies.every((policy) => policy.path !== paths[kind]))
  return {
    title: 'Add a policy',
    description: `Pin a versioned policy realm and set spending caps for Program #${program.id}.`,
    fields: [
      { name: 'lane', label: 'Lane name', kind: 'lane', defaultValue: available && !findPolicy(program, available) ? available : undefined },
      { name: 'policyPath', label: 'Policy realm', kind: 'policyRealm', defaultValue: available ? paths[available] : undefined },
      { name: 'periodCap', label: 'Period cap (ugnot)', kind: 'amount', example: '500000' },
      { name: 'itemCap', label: 'Item cap (ugnot)', kind: 'amount', example: '300000' },
      { name: 'canBreachFloor', label: 'Can breach floor', kind: 'boolean' },
    ],
    prepare: ([lane, path, periodCap, itemCap, canBreachFloor]) => {
      if (findPolicy(program, lane)) throw new Error('Choose an unused lane name.')
      if (path === paths.treasury || policies.some((policy) => policy.path === path))
        throw new Error('Choose an unused policy realm.')
      if (BigInt(itemCap) > BigInt(periodCap)) throw new Error('The item cap must fit within the period cap.')
      return programCall(program, paths.treasury, 'AddPolicy', [lane, path, periodCap, itemCap, canBreachFloor])
    },
  }
}

export function standardPoliciesBatch(program: Program): Call[] {
  if (program.release !== '3' || program.status !== 'draft') return []
  const policies = programPolicies(program)
  const { prepare } = addPolicy(program)
  return V3_POLICY_PRESETS
    .filter(({ lane, path }) => !policies.some((policy) => policy.lane === lane || policy.path === path))
    .slice(0, Math.max(0, MAX_POLICIES - policies.length))
    .map(({ lane, path, periodCap, itemCap, canBreachFloor }) =>
      prepare([lane, path, periodCap, itemCap, String(canBreachFloor)]),
    )
}

export function updateReserveFloor(program: Program): Action {
  requireV3(program)
  return {
    title: 'Update reserve floor',
    description: 'Set how much of the available balance is protected from ordinary spending lanes.',
    fields: [{ name: 'reserveFloor', label: 'Protected reserve floor (ugnot)', kind: 'amount', allowZero: true, defaultValue: program.reserveFloor }],
    prepare: ([floor]) => programCall(program, realms(program.release).treasury, 'UpdateReserveFloor', [floor]),
  }
}

export function pruneClosed(program: Program): Action {
  requireV3(program)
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
  const fields: Field[] = kind === 'maintenance'
    ? maintenanceRoles
    : kind === 'reimbursements'
      ? reimbursementRoles
      : [
          { name: 'proposer', label: 'Proposer address', kind: 'address' },
          { name: 'guardian1', label: 'First guardian address', kind: 'address' },
          { name: 'guardian2', label: 'Second guardian address', kind: 'address' },
          { name: 'challengeBlocks', label: 'Challenge window (blocks)', kind: 'blocks', max: (BigInt(program.maxHoldBlocks) - 1n).toString() },
        ]
  return {
    title: `Configure ${policyInfo(lane, kind).title}`,
    description: release === '3'
      ? `Set the roles for Program #${id} and register this lane with its treasury.`
      : `Set the addresses for Program #${id}. The role assignments become permanent when the transaction succeeds.`,
    fields,
    prepare: (values) => {
      requireDistinctRoles(kind === 'optimistic' ? values.slice(0, 3) : values)
      return programCall(program, policy.path, 'Configure', release === '3' ? [lane, ...values] : values)
    },
  }
}

export function fundProgram(program: Program): Action {
  const opening = program.status === 'draft'
  return {
    title: opening ? 'Open and fund program' : 'Add funds',
    description: opening
      ? `Fund Program #${program.id} and start its issuance window.`
      : `Add test GNOT to Program #${program.id}. The existing policy caps still apply.`,
    fields: [{ name: 'amount', label: 'Amount (ugnot)', kind: 'amount', example: '1000000' }],
    prepare: ([amount]) => ({
      realm: realms(program.release).treasury,
      method: opening ? 'Open' : 'Fund',
      args: [program.id],
      amount,
      release: program.release,
      program: program.id,
    }),
  }
}

const submitMethods = { maintenance: 'SubmitMilestone', reimbursements: 'SubmitExpense', optimistic: 'Propose' }

const onyxV4Reimbursements = 'gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v4'

export function submitItem(program: Program, lane: PolicyLane, role?: string | PolicyDetails): Action {
  const details = typeof role === 'object' ? role : undefined
  const { policy, kind } = actionPolicy(program, lane, details?.kind)
  const legacy = program.release !== '3'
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
      { name: 'amount', label: 'Amount (ugnot)', kind: 'amount', max: maxAllowed.toString() },
      {
        name: 'hold', label: 'Hold length (blocks)', kind: 'blocks', max: program.maxHoldBlocks,
        min: details?.challengeBlocks ? (BigInt(details.challengeBlocks) + 1n).toString() : undefined,
      },
      { name: 'digest', label: 'Proof digest', kind: 'digest' },
      ...(legacy ? [] : [{ name: 'memo', label: 'Public memo', kind: 'text', optional: true } as const]),
    ],
    prepare: (values) => {
      if (values[legacy ? 1 : 0] === financeOfficer)
        throw new Error('Choose a recipient other than the finance officer.')
      return programCall(program, policy.path, submitMethods[kind], values)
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
      return programCall(program, policy.path, vote ? 'Vote' : 'Decide', [item.id, value, String(approve)])
    },
  }
}

export function cancelItem(program: Program, item: Reservation, kindOverride?: PolicyKind): Action {
  requireV3(program)
  const { policy, kind } = actionPolicy(program, item.lane, kindOverride)
  const name = policyInfo(item.lane, kind).item.toLowerCase()
  const methods = { maintenance: 'CancelMilestone', reimbursements: 'CancelExpense', optimistic: 'CancelProposal' }
  return {
    title: `Cancel ${name}`,
    description: `Release ${formatAmount(item.amount)} ugnot from ${name} #${item.id} back to the program balance.`,
    prepare: () => programCall(program, policy.path, methods[kind], [item.id]),
  }
}

export function vetoProposal(program: Program, item: Reservation): Action {
  requireV3(program)
  const policy = findPolicy(program, item.lane)
  if (!policy) throw new Error('This spending policy does not exist.')
  return {
    title: 'Veto proposal',
    description: `Reject proposal #${item.id} during its challenge window and release its reservation.`,
    fields: [{ name: 'reason', label: 'Public veto reason', kind: 'text', optional: true }],
    prepare: ([reason]) => programCall(program, policy.path, 'Veto', [item.id, reason]),
  }
}

export function settleProposal(program: Program, item: Reservation): Action {
  requireV3(program)
  const policy = findPolicy(program, item.lane)
  if (!policy) throw new Error('This spending policy does not exist.')
  return {
    title: 'Settle proposal',
    description: `Approve proposal #${item.id} for payment after its challenge window ends.`,
    prepare: () => programCall(program, policy.path, 'Settle', [item.id]),
  }
}

export function rotateReviewer(program: Program, lane: PolicyLane): Action {
  requireV3(program)
  const { policy } = actionPolicy(program, lane, 'maintenance')
  return {
    title: 'Rotate reviewer',
    description: 'Reassign a reviewer seat. Votes already signed for that seat are preserved.',
    fields: [
      { name: 'index', label: 'Reviewer seat (0–2)', kind: 'id', allowZero: true, max: '2' },
      { name: 'reviewer', label: 'New reviewer address', kind: 'address' },
    ],
    prepare: (values) => programCall(program, policy.path, 'RotateReviewer', values),
  }
}

export function rotateRoles(program: Program, lane: PolicyLane): Action {
  requireV3(program)
  const { policy } = actionPolicy(program, lane, 'reimbursements')
  return {
    title: 'Rotate reimbursement roles',
    description: 'Assign the expense clerk and finance officer for this lane.',
    fields: reimbursementRoles,
    prepare: (values) => {
      requireDistinctRoles(values)
      return programCall(program, policy.path, 'RotateRoles', values)
    },
  }
}

export function rotateGuardian(program: Program, lane: PolicyLane): Action {
  requireV3(program)
  const { policy } = actionPolicy(program, lane, 'optimistic')
  return {
    title: 'Rotate guardian',
    description: 'Assign a new guardian to this optimistic policy.',
    fields: [
      { name: 'index', label: 'Guardian seat (0–1)', kind: 'id', allowZero: true, max: '1' },
      { name: 'guardian', label: 'New guardian address', kind: 'address' },
    ],
    prepare: (values) => programCall(program, policy.path, 'RotateGuardian', values),
  }
}

export function treasuryAction(
  program: Program,
  title: string,
  description: string,
  method: 'Expire' | 'FinalizeClose' | 'CloseIssuance' | 'Withdraw' | 'PruneClosed',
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
