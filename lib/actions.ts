import {
  canOpenProgram,
  findPolicy,
  formatAmount,
  formatGnot,
  hasDynamicLanes,
  hasEarmarks,
  hasMultiAsset,
  hasOpenFunding,
  isExitWindowOpen,
  isNonNegativeInt64,
  isOfficialFund,
  isPolicyLane,
  isPolicyRealmPath,
  isPositiveInt64,
  isRealmPath,
  knownPolicyKind,
  MAX_POLICIES,
  MAX_SCHEDULE_BLOCKS,
  parseGnotToUgnot,
  compactAmount,
  policyInfo,
  programPolicies,
  realms,
  type DynamicRelease,
  type EscalationLimits,
  type ItemDetails,
  type MultiAssetRelease,
  type OpenRelease,
  type Policy,
  type PolicyDetails,
  type PolicyKind,
  type PolicyLane,
  type Program,
  type Release,
  type Reservation,
  type StipendSchedule,
  blocksForSeconds,
  formatBlocksDuration,
  secondsPerBlock,
} from './budget'
import { formatReadableAmount, isBankDenom, isProgramAsset, isTokenAsset, programAssetUnit, programDenom } from './assets'
import { packageAddress, validateRefundAddress } from './deposit'
import { evaluatePolicySpend } from './spending'
import { isAddress, type Call } from './wallet'

export const MAX_MEMO_BYTES = 80

const policyPresets = [
  { id: 'maintenance', label: 'Maintenance · 2 of 3 approvers', lane: 'maintenance', kind: 'maintenance', periodCap: '800000', itemCap: '600000', canBreachFloor: false },
  { id: 'reimbursements', label: 'Reimbursements · Finance approver decides', lane: 'reimbursements', kind: 'reimbursements', periodCap: '500000', itemCap: '300000', canBreachFloor: false },
  { id: 'emergency', label: 'Emergency · Guardians may block · Uses the reserve', lane: 'emergency', kind: 'optimistic', periodCap: '400000', itemCap: '250000', canBreachFloor: true },
] as const

const escalationPreset = {
  id: 'escalation',
  label: 'Escalation · 3 tiers by amount',
  lane: 'escalation',
  kind: 'escalation',
  periodCap: '1000000',
  itemCap: '600000',
  canBreachFloor: false,
} as const

const openGrantsPreset = {
  id: 'open_grants',
  label: 'Open grants · Anyone applies, committee decides',
  lane: 'open_grants',
  kind: 'open_grants',
  periodCap: '1000000',
  itemCap: '250000',
  canBreachFloor: false,
} as const

const stipendsPreset = {
  id: 'stipends',
  label: 'Stipends · Approved once, paid on a schedule',
  lane: 'stipends',
  kind: 'stipends',
  periodCap: '300000',
  itemCap: '100000',
  canBreachFloor: false,
} as const

export function standardPolicyPresets(release: DynamicRelease) {
  const paths = realms(release)
  const base = policyPresets.map(({ kind, ...preset }) => ({
    ...preset,
    label: hasMultiAsset(release) && kind === 'maintenance' ? 'Maintenance · Quorum' : preset.label,
    path: paths[kind],
  }))
  if (hasOpenFunding(release)) {
    const { kind: _escKind, ...esc } = escalationPreset
    const { kind: _ogKind, ...og } = openGrantsPreset
    const { kind: _stKind, ...st } = stipendsPreset
    const v6Paths = realms(release)
    return [...base, { ...esc, path: v6Paths.escalation }, { ...og, path: v6Paths.openGrants }, { ...st, path: v6Paths.stipends }]
  }
  if (hasEarmarks(release)) {
    const { kind: _, ...esc } = escalationPreset
    return [...base, { ...esc, path: realms(release).escalation }]
  }
  return base
}

export const V3_POLICY_PRESETS = standardPolicyPresets('3')

export type Field = {
  name: string
  label: string
  kind: 'amount' | 'blocks' | 'id' | 'address' | 'addresses' | 'asset' | 'digest' | 'realm' | 'policyRealm' | 'lane' | 'text' | 'boolean' | 'select'
  unit?: string
  allowZero?: boolean
  optional?: boolean
  min?: string
  max?: string
  maxBytes?: number
  example?: string
  defaultValue?: string
  hint?: string
  options?: { value: string; label: string }[]
}

export type Action = {
  title: string
  storageDepositEstimate?: { range: string; sampleUgnot: string; sampleTx: string }
  description: string
  fields?: Field[]
  presets?: ReturnType<typeof standardPolicyPresets>
  /** When set, ActionDialog hands off to the multi-step atomic setup wizard, starting on this release's network. */
  setupWizard?: OpenRelease
  tokenFunding?: { asset: string; program: string; release: MultiAssetRelease }
  fundContext?: { program: Program; unit: string }
  /** The treasurer of a community fund this action sends money to. Official funds leave it unset. */
  communityTreasurer?: string
  evidence?: { program: string; lane: PolicyLane; item?: string; commitment?: string; preferLink?: boolean; memo?: string }
  prepare: (values: string[]) => Call
}

export function hasOpenEarmarkHolds(
  program: Pick<Program, 'release'>,
  policy: Pick<Policy, 'earmark'> | undefined,
): boolean {
  return hasEarmarks(program.release) && BigInt(policy?.earmark?.balance.reserved ?? '0') > 0n
}

export function canTeamAcceptRequests(
  program: Pick<Program, 'release' | 'status'>,
  policy: Pick<Policy, 'registered' | 'frozen' | 'retired' | 'pendingCapsETA'> | undefined,
  kind: PolicyKind,
): boolean {
  return Boolean(
    program.status === 'active' &&
    policy?.registered &&
    !policy.frozen &&
    !policy.retired &&
    !(hasEarmarks(program.release) && isExitWindowOpen(policy, program.status)) &&
    kind !== 'custom',
  )
}

export function policyExplorerSuffix(
  program: Pick<Program, 'id' | 'release'>,
  policy: Pick<Policy, 'path' | 'registered'>,
  lane: PolicyLane,
): string {
  const knownKind = knownPolicyKind(program.release, lane, policy.path)
  return hasMultiAsset(program.release) && policy.registered && knownKind !== 'custom'
    ? `${program.id}/${lane}`
    : program.id
}

export function formatPlanInput(value: string, unit: string): string {
  return unit === 'ugnot' ? formatGnot(value).replace(/ GNOT$/, '').replace(/,/g, '') : value
}

export function parsePlanAmount(input: string, unit: string): string | null {
  const trimmed = compactAmount(input)
  if (trimmed === null) return null
  if (unit === 'ugnot') {
    const text = trimmed.replace(/gnot$/i, '')
    if (text === '') return '0'
    const ugnot = parseGnotToUgnot(text)
    return ugnot !== null && isNonNegativeInt64(ugnot) ? ugnot : null
  }
  const suffix = unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const text = trimmed.replace(new RegExp(`${suffix}$`, 'i'), '')
  if (text === '') return '0'
  const normalized = text.replace(/^0+(?=\d)/, '')
  return isNonNegativeInt64(normalized) ? normalized : null
}

/**
 * Computes how much of the plan fits within available funds.
 * On release 5, the reserve floor protects only the general bucket's available balance,
 * and earmarked funds can only cover their own team's planned lines.
 */
export function planFundFit(
  program: Program,
  matches: { line: { team: PolicyLane; amount: string }; status: string }[],
) {
  const v5 = hasEarmarks(program.release)
  const floor = BigInt(program.reserveFloor ?? '0')
  const generalAvailable = v5
    ? BigInt(program.general?.balance.available ?? program.balance.available)
    : BigInt(program.balance.available)
  const protectedReserve = generalAvailable < floor ? generalAvailable : floor
  const free = generalAvailable > floor ? generalAvailable - floor : 0n
  const earmarked = v5
    ? programPolicies(program).reduce((total, policy) => total + BigInt(policy.earmark?.balance.available ?? '0'), 0n)
    : 0n
  let toAskGeneral = 0n
  if (v5) {
    const toAskByTeam = new Map<string, bigint>()
    for (const { line, status } of matches) {
      if (status === 'planned' || status === 'declined') {
        toAskByTeam.set(line.team, (toAskByTeam.get(line.team) ?? 0n) + BigInt(line.amount))
      }
    }
    for (const [lane, amount] of toAskByTeam) {
      const policy = findPolicy(program, lane)
      const teamEarmark = BigInt(policy?.earmark?.balance.available ?? '0')
      if (amount > teamEarmark) toAskGeneral += amount - teamEarmark
    }
  } else {
    for (const { line, status } of matches) {
      if (status === 'planned' || status === 'declined') toAskGeneral += BigInt(line.amount)
    }
  }
  return { free, protectedReserve, earmarked, toAskGeneral, short: toAskGeneral > free }
}

/** Exact deadlock check matching contracts/maintenance/maintenance.gno and contracts/escalation/escalation.gno. */
export function isRequestDeadlocked(
  kind: PolicyKind,
  roles: PolicyDetails | undefined,
  details: ItemDetails,
  recipient: string,
): boolean {
  if (!roles || roles.reviewers.length === 0) return false
  const voters = new Set([
    ...(details.voters ?? []),
    ...(kind === 'escalation' && details.financeVoter ? [details.financeVoter] : []),
  ].filter(Boolean))
  if (kind === 'maintenance' || kind === 'open_grants') {
    const quorum = roles.quorum ?? (kind === 'open_grants' ? 1 : 2)
    const applicant = kind === 'open_grants' ? (details.applicant || recipient) : recipient
    let approvals = 0
    let rejections = 0
    let remaining = 0
    for (let i = 0; i < roles.reviewers.length; i++) {
      const vote = details.votes[i] ?? ''
      if (vote === 'approved') approvals++
      else if (vote === 'rejected') rejections++
      else if (roles.reviewers[i] !== applicant && !voters.has(roles.reviewers[i])) {
        remaining++
      }
    }
    return approvals + remaining < quorum && rejections + remaining < quorum
  }
  if (kind === 'escalation') {
    if (details.tier !== 3) return false
    const quorum = roles.quorum ?? 2
    let approvals = 0
    let rejections = 0
    let remaining = 0
    for (const vote of details.votes) {
      if (vote === 'approved') approvals++
      else if (vote === 'rejected') rejections++
    }
    for (let i = 0; i < roles.reviewers.length; i++) {
      if (i < details.votes.length && details.votes[i]) continue
      const reviewer = roles.reviewers[i]
      if (reviewer !== recipient && reviewer !== details.submittedBy && !voters.has(reviewer)) {
        remaining++
      }
    }
    const financeVote = details.financeVote ?? ''
    const financeOfficer = roles.financeOfficer ?? ''
    const financeCanApprove =
      financeVote === 'approved' ||
      (financeVote === '' &&
        financeOfficer !== '' &&
        financeOfficer !== recipient &&
        financeOfficer !== details.submittedBy &&
        !voters.has(financeOfficer))
    const approvalPossible = financeCanApprove && approvals + remaining >= quorum
    return !approvalPossible && rejections + remaining < quorum
  }
  return false
}

export function readFields(form: FormData, fields: Field[]) {
  const assetField = fields.find((field) => field.kind === 'asset')
  const selectedAsset = assetField
    ? String(form.get(assetField.name) ?? assetField.defaultValue ?? '').trim()
    : undefined
  return fields.map(({ name, label, kind, unit, optional, allowZero, min, max, maxBytes, options }) => {
    const raw = String(form.get(name) ?? '')
    if (kind === 'text') {
      const limit = maxBytes ?? MAX_MEMO_BYTES
      if (new TextEncoder().encode(raw).length > limit)
        throw new Error(`${label} can be at most ${limit} UTF-8 bytes.`)
      if (/[^\p{L}\p{M}\p{N}\p{P}\p{S} ]|[|\[\]<>]/u.test(raw))
        throw new Error(`${label} must be a single line of printable text without |, [, ], <, or >.`)
      return raw
    }
    const value = raw.trim()
    if (kind === 'boolean') return String(value === 'true' || value === 'on')
    if (kind === 'select') {
      if (options && !options.some((opt) => opt.value === value)) {
        throw new Error(`Choose a valid ${label.toLowerCase()}.`)
      }
      if (!optional && !value) throw new Error(`Choose a ${label.toLowerCase()}.`)
      return value
    }
    if (optional && !value) return ''
    if (kind === 'addresses') {
      const minCount = min ? Number(min) : 2
      const maxCount = max ? Number(max) : 7
      const addresses = value.split(',').map((address) => address.trim())
      if (addresses.length < minCount || addresses.length > maxCount || !addresses.every(isAddress))
        throw new Error(`Enter ${minCount} to ${maxCount} reviewer addresses separated by commas.`)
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
    const fieldUnit = assetField ? selectedAsset : unit ?? 'ugnot'
    const isGnot = kind === 'amount' && fieldUnit === 'ugnot'
    const displayLabel = isGnot ? label.replace(/\((?:ugnot|asset units)\)/, '(GNOT)') : label
    const lowerLabel = displayLabel.toLowerCase().replace(/\(gnot\)/g, '(GNOT)')
    if (!validate(value)) throw new Error(`Enter a valid ${lowerLabel}.`)
    if (min && BigInt(value) < BigInt(min))
      throw new Error(`${displayLabel} must be at least ${formatAmount(min)}.`)
    if (max && BigInt(value) > BigInt(max))
      throw new Error(`${displayLabel} can be at most ${formatAmount(max)}.`)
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
    const multiAsset = hasMultiAsset(release)
    return {
      title: 'Create a fund',
      description: 'Name the fund and set its emergency reserve and timing. Add teams before you open it.',
      ...(hasOpenFunding(release) && { setupWizard: release }),
      fields: [
        { name: 'title', label: 'Fund name', kind: 'text', optional: true, example: 'Community budget' },
        ...(multiAsset ? [{ name: 'asset', label: 'Currency (bank denom or grc20:key)', kind: 'asset', defaultValue: 'ugnot' } as const] : []),
        { name: 'reserveFloor', label: `Emergency reserve (${multiAsset ? 'asset units' : 'ugnot'})`, kind: 'amount', allowZero: true, example: '100000', defaultValue: '0' },
        ...scheduleFields,
        ...(multiAsset ? [{ name: 'govDelay', label: 'Safety delay on changes (blocks)', kind: 'blocks', allowZero: true, max: MAX_SCHEDULE_BLOCKS, defaultValue: '0' } as const] : []),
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
  return programCall(program, path, method, hasMultiAsset(program.release) ? [lane, ...args] : args)
}

export function addPolicy(program: Program): Action {
  const { release } = program
  requireLaneRelease(release)
  const paths = realms(release)
  const multiAsset = hasMultiAsset(release)
  const unit = programDenom(program) ?? 'asset units'
  const policies = programPolicies(program)
  const canConfigureOptimistic = release === '3' || BigInt(program.maxHoldBlocks) >= 4n
  const presets = standardPolicyPresets(release).filter(({ id }) => canConfigureOptimistic || id !== 'emergency')
  const available = presets.find(({ lane, path }) => policies.every((policy) =>
    policy.lane !== lane && (multiAsset || policy.path !== path)))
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
      if (!isPolicyLane(lane, release)) throw new Error('Pick a team name that is not reserved.')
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

export function queueAddPolicy(program: Program): Action {
  if (!hasEarmarks(program.release)) throw new Error('Adding a team after opening requires a v5 or newer fund.')
  const paths = realms(program.release)
  const unit = programDenom(program) ?? 'asset units'
  const policies = programPolicies(program)
  const pending = program.pendingPolicies ?? []
  const canConfigureOptimistic = BigInt(program.maxHoldBlocks) >= 4n
  const presets = standardPolicyPresets(program.release).filter(({ id }) => canConfigureOptimistic || id !== 'emergency')
  const usedNames = new Set([...policies.map((p) => p.lane), ...pending.map((p) => p.lane)])
  const available = presets.find(({ lane }) => !usedNames.has(lane))
  const immediate = program.govDelay === '0'
  return {
    title: immediate ? 'Add a team' : 'Queue adding a team',
    description: immediate
      ? `Add a new team to active Fund #${program.id}. Set up its people before it can take requests.`
      : `Queue a new team for Fund #${program.id}. It can be added after the safety delay, then set up.`,
    presets,
    fields: [
      { name: 'lane', label: 'Team name', kind: 'lane', defaultValue: available?.lane },
      { name: 'policyPath', label: 'Rules realm', kind: 'policyRealm', defaultValue: available?.path },
      { name: 'periodCap', label: `Budget per period (${unit})`, kind: 'amount', unit, example: '500000' },
      { name: 'itemCap', label: `Limit per request (${unit})`, kind: 'amount', unit, example: '300000' },
      { name: 'canBreachFloor', label: 'May use the emergency reserve', kind: 'boolean' },
    ],
    prepare: ([lane, path, periodCap, itemCap, canBreachFloor]) => {
      if (!isPolicyLane(lane, program.release)) throw new Error('Pick a team name that is not reserved.')
      if (usedNames.has(lane)) throw new Error('Pick a team name that is not used or queued yet.')
      if (policies.length + pending.length >= MAX_POLICIES) throw new Error(`A fund can have at most ${MAX_POLICIES} teams.`)
      if (path === paths.treasury) throw new Error('Pick a rules realm other than the treasury.')
      if (path === paths.optimistic && !canConfigureOptimistic)
        throw new Error('Guardian-checked teams need a longest wait of at least 4 blocks.')
      if (BigInt(itemCap) > BigInt(periodCap)) throw new Error('The limit per request must fit within the budget per period.')
      return programCall(program, paths.treasury, 'QueueAddPolicy', [lane, path, periodCap, itemCap, canBreachFloor])
    },
  }
}

export function executeAddPolicy(program: Program, lane: PolicyLane): Action {
  if (!hasEarmarks(program.release)) throw new Error('This needs a v5 or newer fund.')
  return treasuryAction(
    program,
    `Add ${policyInfo(lane).title} now`,
    `Finish adding ${policyInfo(lane).title} to Fund #${program.id} now that the safety delay has passed.`,
    'ExecuteAddPolicy',
    [program.id, lane],
  )
}

export function cancelPendingPolicy(program: Program, lane: PolicyLane): Action {
  if (!hasEarmarks(program.release)) throw new Error('This needs a v5 or newer fund.')
  return treasuryAction(
    program,
    `Cancel adding ${policyInfo(lane).title}`,
    `Cancel the queued addition of ${policyInfo(lane).title} before it takes effect.`,
    'CancelPendingPolicy',
    [program.id, lane],
  )
}

export function freezeLane(program: Program, lane: PolicyLane): Action {
  if (!hasEarmarks(program.release)) throw new Error('Freezing a team needs a v5 or newer fund.')
  if (!findPolicy(program, lane)) throw new Error('This team does not exist.')
  return treasuryAction(
    program,
    `Freeze ${policyInfo(lane).title}`,
    `Pause new requests and approvals for ${policyInfo(lane).title} immediately. Rejections, cancellations, expiries, withdrawals, and redemptions still work. Unfreezing waits out the safety delay.`,
    'FreezeLane',
    [program.id, lane],
  )
}

export function queueUnfreezeLane(program: Program, lane: PolicyLane): Action {
  if (!hasEarmarks(program.release)) throw new Error('Unfreezing a team needs a v5 or newer fund.')
  if (!findPolicy(program, lane)) throw new Error('This team does not exist.')
  const immediate = program.govDelay === '0'
  return treasuryAction(
    program,
    immediate ? `Unfreeze ${policyInfo(lane).title}` : `Queue unfreeze for ${policyInfo(lane).title}`,
    immediate
      ? `Allow ${policyInfo(lane).title} to take requests and approvals again.`
      : `Start the safety delay to unfreeze ${policyInfo(lane).title}. Anyone can complete it once the delay passes.`,
    'QueueUnfreezeLane',
    [program.id, lane],
  )
}

export function executeUnfreezeLane(program: Program, lane: PolicyLane): Action {
  if (!hasEarmarks(program.release)) throw new Error('Unfreezing a team needs a v5 or newer fund.')
  if (!findPolicy(program, lane)) throw new Error('This team does not exist.')
  return treasuryAction(
    program,
    `Unfreeze ${policyInfo(lane).title}`,
    `Finish unfreezing ${policyInfo(lane).title} now that the safety delay has passed.`,
    'ExecuteUnfreezeLane',
    [program.id, lane],
  )
}

export function retirePolicy(program: Program, lane: PolicyLane): Action {
  if (!hasEarmarks(program.release)) throw new Error('Retiring a team needs a v5 or newer fund.')
  if (!findPolicy(program, lane)) throw new Error('This team does not exist.')
  return treasuryAction(
    program,
    `Retire ${policyInfo(lane).title}`,
    `Permanently stop new requests and earmarked funding for ${policyInfo(lane).title}. Pending requests can still be decided. Anyone who earmarked money for this team can redeem their share once its open holds finish.`,
    'RetirePolicy',
    [program.id, lane],
  )
}

export function redeemStake(program: Program, earmark: string, estimate?: string): Action {
  if (!hasEarmarks(program.release)) throw new Error('Redeeming contributions needs a v5 or newer fund.')
  const target = earmark ? policyInfo(earmark).title : 'the general fund'
  const expected = estimate ? ` Estimated payout: ${formatReadableAmount(estimate, programAssetUnit(program))}.` : ''
  return treasuryAction(
    program,
    earmark ? `Redeem from ${policyInfo(earmark).title}` : 'Redeem from general fund',
    `Withdraw your pro-rata share of unspent money from ${target} in Fund #${program.id}.${expected}`,
    'Redeem',
    [program.id, earmark],
  )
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
    description: 'Anyone can apply the new emergency reserve after the safety delay.',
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
    'Cancel the queued emergency reserve before it is applied.',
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
      : hasEarmarks(program.release)
        ? 'Queue this only when nothing on this team’s earmark is on hold. Until the change is applied or canceled, the team takes no new requests or earmarked deposits, and its earmark donors can redeem. Anyone can apply it after the safety delay.'
        : 'Anyone can apply the new budget after the safety delay.',
    fields: [
      { name: 'periodCap', label: `Budget per period (${unit})`, kind: 'amount', unit, example: policy.periodCap, defaultValue: policy.periodCap },
      { name: 'itemCap', label: `Limit per request (${unit})`, kind: 'amount', unit, example: policy.itemCap, defaultValue: policy.itemCap },
    ],
    prepare: ([periodCap, itemCap]) => {
      if (hasOpenEarmarkHolds(program, policy)) {
        throw new Error("Open holds on this team's earmark must finish first.")
      }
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

export const V5_TREASURY_ADDRESS = 'g1ekfepkg284sjp00deqej92uvqzgmj50u5s27dx'

export function proposeSponsorTransfer(program: Program): Action {
  if (!hasEarmarks(program.release)) throw new Error('Transferring the treasurer role needs a v5 or newer fund.')
  const treasuryPath = realms(program.release).treasury
  const treasuryAddr = packageAddress(treasuryPath)
  return {
    title: 'Transfer treasurer role',
    description: `Propose a new treasurer for Fund #${program.id}. They must accept before the role moves, and accepting clears any queued changes.`,
    fields: [
      {
        name: 'nextSponsor',
        label: 'New treasurer address',
        kind: 'address',
        defaultValue: program.pendingSponsor || undefined,
      },
    ],
    prepare: ([nextSponsor]) => {
      if (!isAddress(nextSponsor)) throw new Error('Enter a valid new treasurer address.')
      if (nextSponsor === program.sponsor) {
        throw new Error('Choose a different address than the current treasurer.')
      }
      if (nextSponsor === treasuryAddr) {
        throw new Error('Choose a different treasurer outside the treasury.')
      }
      return programCall(program, treasuryPath, 'ProposeSponsorTransfer', [nextSponsor])
    },
  }
}

export function acceptSponsorTransfer(program: Program): Action {
  if (!hasEarmarks(program.release)) throw new Error('Accepting the treasurer role needs a v5 or newer fund.')
  if (!program.pendingSponsor) throw new Error('No treasurer transfer is pending.')
  return treasuryAction(
    program,
    'Accept treasurer role',
    `Take over as treasurer for Fund #${program.id}. Any queued fund or team changes will be cleared.`,
    'AcceptSponsorTransfer',
    [program.id],
  )
}

/** Release 6 only: bind a token listed in gno.land/r/nt/grc20reg/v0 under its canonical TokenKey. */
export function registerFromRegistry(release: Release): Action {
  if (!hasOpenFunding(release)) throw new Error('Registering a grc20reg token requires release 6.')
  const treasuryPath = realms(release).treasury
  return {
    title: 'Register a grc20reg token',
    description: 'Bind a token listed in gno.land/r/nt/grc20reg/v0 (such as gno.land/r/gnoland/wugnot.wugnot) under its canonical key so funds can hold it as grc20:<key>. Anyone may call; calling again returns the same key.',
    fields: [
      {
        name: 'regKey',
        label: 'grc20reg token key',
        kind: 'text',
        maxBytes: 256,
        example: 'gno.land/r/gnoland/wugnot.wugnot',
        hint: 'Exact registry key in gno.land/r/nt/grc20reg/v0',
      },
    ],
    prepare: ([rawKey]) => {
      const regKey = rawKey.trim()
      if (!regKey || regKey.length > 256 || !/^[a-zA-Z0-9_./:-]+$/.test(regKey) || !regKey.includes('.')) {
        throw new Error('Enter a valid grc20reg token key, like gno.land/r/gnoland/wugnot.wugnot.')
      }
      return { realm: treasuryPath, method: 'RegisterFromRegistry', args: [regKey], release }
    },
  }
}

/** Release 6 only: sweep coins waiting at a plain-transfer deposit address into the treasury (or refund them if closed). */
export function sweepDeposit(program: Program, earmark: string, refundTo: string): Action {
  const release = program.release
  if (!hasOpenFunding(release)) throw new Error('Deposit addresses require a release 6 fund.')
  const asset = programDenom(program)
  if (asset && isTokenAsset(asset)) {
    throw new Error('this fund holds a GRC20 token; deposit addresses accept native coins only')
  }
  const err = validateRefundAddress(refundTo, release)
  if (err) throw new Error(err)
  const depositRealm = realms(release).deposit
  const target = earmark ? policyInfo(earmark).title : 'the general fund'
  return {
    title: 'Sweep deposit into fund',
    description: `Move coins waiting at the deposit address into ${target} of Fund #${program.id}. If the fund or team no longer takes deposits, the coins go back to ${refundTo} instead.`,
    prepare: () => programCall(program, depositRealm, 'Sweep', [earmark, refundTo]),
  }
}

/** Release 6 only: redeem a deposit address's pro-rata share and forward it to the refund address. */
export function returnDeposit(program: Program, earmark: string, refundTo: string): Action {
  const release = program.release
  if (!hasOpenFunding(release)) throw new Error('Deposit addresses require a release 6 fund.')
  const asset = programDenom(program)
  if (asset && isTokenAsset(asset)) {
    throw new Error('this fund holds a GRC20 token; deposit addresses accept native coins only')
  }
  const err = validateRefundAddress(refundTo, release)
  if (err) throw new Error(err)
  const depositRealm = realms(release).deposit
  const target = earmark ? policyInfo(earmark).title : 'the general fund'
  return {
    title: 'Return deposit share',
    description: `Redeem the deposit address's pro-rata share from ${target} of Fund #${program.id} and forward it to ${refundTo}.`,
    prepare: () => programCall(program, depositRealm, 'Return', [earmark, refundTo]),
  }
}

/** Release 6 only: forward a wrong native coin denomination sent to a deposit address back to the refund address. */
export function rescueDeposit(program: Program, earmark: string, refundTo: string): Action {
  const release = program.release
  if (!hasOpenFunding(release)) throw new Error('Deposit addresses require a release 6 fund.')
  const err = validateRefundAddress(refundTo, release)
  if (err) throw new Error(err)
  const depositRealm = realms(release).deposit
  const programAsset = programDenom(program)
  return {
    title: 'Rescue wrong coin',
    description: `Forward a different native coin denomination sent to this deposit address by mistake back to ${refundTo}.`,
    fields: [
      {
        name: 'denom',
        label: 'Coin denomination to rescue',
        kind: 'asset',
        example: 'uother',
        hint: 'Must be a native coin other than the fund’s own asset',
      },
    ],
    prepare: ([denom]) => {
      if (denom === programAsset) {
        throw new Error("use Sweep or Return for the fund's own asset")
      }
      if (!isBankDenom(denom) || isTokenAsset(denom)) {
        throw new Error('Only native coins can be rescued.')
      }
      return programCall(program, depositRealm, 'Rescue', [earmark, refundTo, denom])
    },
  }
}

export function pruneClosed(program: Program): Action {
  requireLaneRelease(program.release)
  return treasuryAction(
    program,
    'Clear old request records',
    'Permanently clear request and period records once everything is paid. Every transaction stays in the chain\'s history.',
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
  if (kind === 'custom') throw new Error('Manage this team in its own rules realm on chain.')
  return { policy, kind }
}

function validateEscalationRoles(requester: string, pettyApprover: string, financeOfficer: string, reviewersCSV: string, quorum: string) {
  const reviewers = reviewersCSV.split(',')
  if (new Set(reviewers).size !== reviewers.length) {
    throw new Error('Use a different address for each reviewer.')
  }
  if (requester === pettyApprover || requester === financeOfficer || reviewers.includes(requester)) {
    throw new Error('The requester cannot also be an approver.')
  }
  if (pettyApprover === financeOfficer) {
    throw new Error('Use different addresses for the petty approver and the finance approver.')
  }
  if (reviewers.includes(financeOfficer)) {
    throw new Error('The finance approver cannot also be a Tier 3 reviewer.')
  }
  if (Number(quorum) > reviewers.length) {
    throw new Error('Approvals needed cannot be more than the number of reviewers.')
  }
}

export function configurePolicy(lane: PolicyLane, program: Program, kindOverride?: PolicyKind): Action {
  const { id, release } = program
  const { policy, kind } = actionPolicy(program, lane, kindOverride)
  const multiAsset = hasMultiAsset(release)
  const unit = programDenom(program) ?? 'asset units'
  const quorumFields: Field[] = [
    maintenanceRoles[0],
    { name: 'reviewers', label: 'Approver addresses (comma-separated)', kind: 'addresses' },
    { name: 'quorum', label: 'Approvals needed', kind: 'id', min: '2', max: '7', defaultValue: '2' },
  ]
  const escalationFields: Field[] = [
    { name: 'requester', label: 'Requester address', kind: 'address' },
    { name: 'pettyApprover', label: 'Petty approver address (Tier 1)', kind: 'address' },
    { name: 'financeOfficer', label: 'Finance approver address (Tiers 2–3)', kind: 'address' },
    { name: 'reviewers', label: 'Tier 3 reviewer addresses (comma-separated)', kind: 'addresses' },
    { name: 'quorum', label: 'Tier 3 approvals needed', kind: 'id', min: '2', max: '7', defaultValue: '2' },
    { name: 'pettyLimit', label: `Tier 1 limit (${unit})`, kind: 'amount', unit, example: '100000' },
    { name: 'standardLimit', label: `Tier 2 limit (${unit})`, kind: 'amount', unit, example: '400000' },
  ]
  const openGrantsFields: Field[] = [
    { name: 'reviewers', label: 'Reviewer addresses (1–7, comma-separated)', kind: 'addresses', min: '1', max: '7' },
    { name: 'quorum', label: 'Approvals needed (quorum)', kind: 'id', min: '1', max: '7', defaultValue: '1' },
    { name: 'maxOpen', label: 'Maximum open applications', kind: 'id', min: '1', max: '50', defaultValue: '10' },
    { name: 'maxHoldBlocks', label: 'Maximum review window (blocks)', kind: 'blocks', min: '1', max: program.maxHoldBlocks, defaultValue: program.maxHoldBlocks },
  ]
  const stipendsFields: Field[] = [
    { name: 'approvers', label: 'Approver addresses (1–7, comma-separated)', kind: 'addresses', min: '1', max: '7' },
    { name: 'quorum', label: 'Approvals needed (quorum)', kind: 'id', min: '1', max: '7', defaultValue: '1' },
  ]
  const fields: Field[] = kind === 'stipends' ? stipendsFields : kind === 'maintenance'
    ? multiAsset ? quorumFields : maintenanceRoles
    : kind === 'reimbursements'
      ? reimbursementRoles
      : kind === 'escalation'
        ? escalationFields
        : kind === 'open_grants'
          ? openGrantsFields
          : [
              { name: 'proposer', label: 'Requester address', kind: 'address' },
              { name: 'guardian1', label: 'First guardian address', kind: 'address' },
              { name: 'guardian2', label: 'Second guardian address', kind: 'address' },
              { name: 'challengeBlocks', label: 'Review window (blocks)', kind: 'blocks', min: multiAsset ? '2' : undefined, max: (BigInt(program.maxHoldBlocks) - (multiAsset ? 2n : 1n)).toString() },
            ]
  return {
    title: `Set up ${policyInfo(lane, kind).title}`,
    description: kind === 'escalation'
      ? `Choose the roles and tier limits for ${policyInfo(lane, kind).title} in Fund #${id}. Requests to the same payee in one period add together to set the tier.`
      : kind === 'open_grants'
        ? `Choose the review committee, quorum, open-application cap, and review window for ${policyInfo(lane, kind).title} in Fund #${id}. Anyone on Gno.land can apply; nobody reviews their own application.`
        : kind === 'stipends'
          ? `Choose who agrees to recurring payments for ${policyInfo(lane, kind).title} in Fund #${id}. Approvers propose schedules and vote once per schedule; nobody votes on a schedule that pays them.`
          : hasDynamicLanes(release)
          ? `Choose who asks and who approves for this team in Fund #${id}.`
          : `Choose the people for Fund #${id}. These choices are permanent once the transaction succeeds.`,
    fields,
    prepare: (values) => {
      if (kind === 'stipends') {
        if (!hasOpenFunding(release)) throw new Error('Stipends teams require a release 6 fund.')
        const [approvers, quorum] = values
        const addresses = approvers.split(',')
        if (new Set(addresses).size !== addresses.length) throw new Error('Use a different address for each approver.')
        if (Number(quorum) > addresses.length) throw new Error('Approvals needed cannot be more than the number of approvers.')
      } else if (kind === 'open_grants') {
        if (!hasOpenFunding(release)) throw new Error('Open grants teams require a release 6 fund.')
        const [reviewers, quorum, maxOpen, maxHoldBlocks] = values
        const addresses = reviewers.split(',')
        if (new Set(addresses).size !== addresses.length) {
          throw new Error('reviewers must be distinct')
        }
        if (addresses.length < 1 || addresses.length > 7 || Number(quorum) < 1 || Number(quorum) > addresses.length) {
          throw new Error('open grants needs 1 to 7 reviewers and a quorum of 1 to the reviewer count')
        }
        if (Number(maxOpen) < 1 || Number(maxOpen) > 50) {
          throw new Error('max open applications must be 1 to 50')
        }
        if (BigInt(maxHoldBlocks) < 1n || BigInt(maxHoldBlocks) > BigInt(program.maxHoldBlocks)) {
          throw new Error('Review window must be between 1 and the fund’s longest hold.')
        }
      } else if (kind === 'escalation') {
        const [requester, pettyApprover, financeOfficer, reviewers, quorum, pettyLimit, standardLimit] = values
        validateEscalationRoles(requester, pettyApprover, financeOfficer, reviewers, quorum)
        if (BigInt(pettyLimit) >= BigInt(standardLimit)) {
          throw new Error('Tier 2 limit must be larger than Tier 1 limit.')
        }
      } else if (kind === 'maintenance' && multiAsset) {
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
  if (program.status === 'active') return hasMultiAsset(program.release) || address === program.sponsor
  return address === program.sponsor && canOpenProgram(program)
}

export function fundProgram(program: Program, defaultEarmark = ''): Action {
  const opening = program.status === 'draft'
  const asset = programDenom(program)
  const unit = asset ?? 'asset units'
  const token = asset && isTokenAsset(asset) ? asset : undefined
  const activeV4 = !opening && program.release === '4'
  const activeEarmarks = !opening && hasEarmarks(program.release)
  const liveLanes = activeEarmarks
    ? programPolicies(program)
        .filter((policy) => !policy.retired)
        .map((policy) => ({
          value: policy.lane,
          label: `${policyInfo(policy.lane, knownPolicyKind(program.release, policy.lane, policy.path)).title} (earmarked)`,
        }))
    : []
  const initialEarmark = liveLanes.some((option) => option.value === defaultEarmark) ? defaultEarmark : ''
  const fields: Field[] = activeEarmarks
    ? [
        {
          name: 'earmark',
          label: 'Direct money to',
          kind: 'select',
          optional: true,
          defaultValue: initialEarmark,
          options: [{ value: '', label: 'General fund' }, ...liveLanes],
        },
        { name: 'amount', label: `Amount (${unit})`, kind: 'amount', unit, example: unit === 'ugnot' ? '1000000' : '1000' },
      ]
    : [{ name: 'amount', label: `Amount (${unit})`, kind: 'amount', unit, example: unit === 'ugnot' ? '1000000' : '1000' }]
  return {
    title: opening ? 'Add money and open' : 'Add money',
    description: opening
      ? `Add money to Fund #${program.id} and start taking requests.`
      : activeEarmarks
        ? `Add ${unit === 'ugnot' ? 'GNOT' : unit} to Fund #${program.id}. Money earmarked for a team can only be spent by that team, and whatever is left is returned pro rata to the people who gave it.`
        : activeV4
          ? `Add ${unit === 'ugnot' ? 'GNOT' : unit} to Fund #${program.id}. It joins the shared pot and cannot be taken back. Whatever is left when the fund closes goes to the treasurer, ${program.sponsor}. Team budgets still apply.`
          : `Add ${unit === 'ugnot' ? 'GNOT' : unit} to Fund #${program.id}. Team budgets still apply.`,
    fields,
    ...(token && hasMultiAsset(program.release) && { tokenFunding: { asset: token, program: program.id, release: program.release } }),
    ...(activeEarmarks && { fundContext: { program, unit } }),
    ...(!isOfficialFund(program.release, program.id) && { communityTreasurer: program.sponsor }),
    prepare: (values) => {
      if (!asset || !isProgramAsset(asset)) throw new Error('Refresh the fund to read its currency.')
      if (activeEarmarks) {
        const [earmark, amount] = values
        if (earmark && !liveLanes.some((option) => option.value === earmark)) {
          throw new Error('Choose the general fund or an active, non-retired team.')
        }
        if (earmark) {
          const policy = findPolicy(program, earmark)
          if (policy && isExitWindowOpen(policy, program.status)) {
            throw new Error(
              `This team has a queued limit change (executable from block ${formatAmount(policy.pendingCapsETA!)}). Deposit after it is applied or canceled.`,
            )
          }
        }
        return {
          realm: realms(program.release).treasury,
          method: token ? 'FundToken' : 'Fund',
          args: token ? [program.id, earmark, amount] : [program.id, earmark],
          ...(!token && { amount, denom: asset }),
          release: program.release,
          program: program.id,
        }
      }
      const [amount] = values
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

const submitMethods = {
  maintenance: 'SubmitMilestone',
  reimbursements: 'SubmitExpense',
  optimistic: 'Propose',
  escalation: 'Submit',
  open_grants: 'Apply',
} as const

const onyxV4Reimbursements = 'gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v4'

export function submitItem(program: Program, lane: PolicyLane, role?: string | PolicyDetails): Action {
  const details = typeof role === 'object' ? role : undefined
  const { policy, kind } = actionPolicy(program, lane, details?.kind)
  if (kind === 'stipends') return proposeSchedule(program, lane, details)
  if (kind === 'open_grants') {
    if (!hasOpenFunding(program.release)) throw new Error('Open grants require a release 6 fund.')
    const unit = programDenom(program) ?? 'asset units'
    const { maxAllowed } = evaluatePolicySpend(program, policy, 0n)
    const maxHold = details?.maxHoldBlocks && BigInt(details.maxHoldBlocks) < BigInt(program.maxHoldBlocks)
      ? details.maxHoldBlocks
      : program.maxHoldBlocks
    return {
      title: 'Apply for a grant',
      description: `Apply to ${policyInfo(lane, kind).title} in Fund #${program.id}. Your connected wallet is the applicant and payee. One open application per applicant at a time.`,
      // Applications are public, so the evidence is a public link by default; it also goes in the memo.
      evidence: { program: program.id, lane, preferLink: true },
      fields: [
        { name: 'amount', label: `Amount (${unit})`, kind: 'amount', unit, max: maxAllowed.toString() },
        { name: 'hold', label: 'Review window (blocks)', kind: 'blocks', min: '1', max: maxHold, defaultValue: maxHold },
        { name: 'digest', label: 'Receipt fingerprint', kind: 'digest' },
        { name: 'memo', label: 'What it is for (public memo)', kind: 'text', optional: true },
      ],
      prepare: (values) => {
        const [, holdBlocks] = values
        if (BigInt(holdBlocks) > BigInt(maxHold)) {
          throw new Error("hold exceeds this lane's review window")
        }
        return policyCall(program, policy.path, 'Apply', lane, values)
      },
    }
  }
  const legacy = !hasDynamicLanes(program.release)
  const multiAsset = hasMultiAsset(program.release)
  const unit = programDenom(program) ?? 'asset units'
  const financeOfficer = kind === 'reimbursements' ? (typeof role === 'string' ? role : role?.reviewers[0]) : undefined
  const { maxAllowed } = evaluatePolicySpend(program, policy, 0n)
  const title = { maintenance: 'Submit a milestone', reimbursements: 'Submit an expense', optimistic: 'Propose spending', escalation: 'Submit a request' }
  return {
    title: title[kind],
    storageDepositEstimate: kind === 'reimbursements' && policy.path === onyxV4Reimbursements ? {
      range: '0.6–0.8 GNOT',
      sampleUgnot: '575800',
      sampleTx: '0cf6e45394124876e8d90683bef2bf27a72dd62300161b6f455dc9781e017148',
    } : undefined,
    description: kind === 'escalation'
      ? `The amount is set aside in Fund #${program.id}. Open and approved requests to the same payee in one period add up to one exposure total, which picks the approval tier (anti-splitting rule).`
      : `The amount is set aside in Fund #${program.id} until it is approved or runs out of time. Share the receipt file and its code only with the approvers.`,
    evidence: { program: program.id, lane },
    fields: [
      ...(legacy ? [{ name: 'id', label: 'Unused item ID', kind: 'id' } as const] : []),
      { name: 'recipient', label: 'Payee address', kind: 'address' },
      { name: 'amount', label: `Amount (${unit})`, kind: 'amount', unit, max: maxAllowed.toString() },
      {
        name: 'hold', label: 'Time to decide (blocks)', kind: 'blocks', max: program.maxHoldBlocks,
        min: details?.challengeBlocks ? (BigInt(details.challengeBlocks) + (multiAsset ? 2n : 1n)).toString() : undefined,
      },
      { name: 'digest', label: 'Receipt fingerprint', kind: 'digest' },
      ...(legacy ? [] : [{ name: 'memo', label: 'What it is for (public memo)', kind: 'text', optional: true } as const]),
    ],
    prepare: (values) => {
      const recipient = values[legacy ? 1 : 0]
      const amount = BigInt(values[legacy ? 2 : 1])
      if (recipient === financeOfficer)
        throw new Error('Choose a payee other than the finance approver.')
      if (multiAsset && kind === 'optimistic' && details?.submitter === recipient)
        throw new Error('Choose a payee other than the requester.')
      if (multiAsset && kind === 'maintenance' && details?.quorum !== undefined &&
        details.reviewers.filter((reviewer) => reviewer !== recipient).length < details.quorum)
        throw new Error('Choose a payee who leaves enough other approvers to reach the votes needed.')
      if (kind === 'escalation' && details?.limits) {
        const pettyLimit = BigInt(details.limits.pettyLimit)
        const standardLimit = BigInt(details.limits.standardLimit)
        if (amount > pettyLimit && recipient === details.financeOfficer) {
          throw new Error('Choose a payee other than the finance approver.')
        }
        if (amount > standardLimit && details.quorum !== undefined &&
          details.reviewers.filter((reviewer) => reviewer !== recipient).length < details.quorum) {
          throw new Error('Choose a payee who leaves enough other reviewers to reach quorum.')
        }
      }
      return policyCall(program, policy.path, submitMethods[kind], lane, values)
    },
  }
}

export function applyOpenGrant(program: Program, lane: PolicyLane, details?: PolicyDetails): Action {
  return submitItem(program, lane, details ?? { kind: 'open_grants', submitter: '', reviewers: [] })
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
  if (kind === 'open_grants') {
    if (!hasOpenFunding(program.release)) throw new Error('Open grants require a release 6 fund.')
    return {
      title: approve ? 'Vote to approve' : 'Vote to reject',
      description: `Check the evidence for application #${item.id} before signing your committee vote.`,
      evidence: { program: program.id, lane: item.lane, item: item.id, commitment: evidence, memo: item.memo },
      fields: approve
        ? [{ name: 'evidence', label: 'Receipt fingerprint', kind: 'digest' }]
        : [
            { name: 'evidence', label: 'Receipt fingerprint', kind: 'digest' },
            { name: 'reason', label: 'Reason for rejection (public)', kind: 'text', optional: true },
          ],
      prepare: (values) => {
        const [value, reason = ''] = values
        if (value !== evidence) throw new Error('The fingerprint must match the one on chain.')
        return approve
          ? policyCall(program, policy.path, 'Approve', item.lane, [item.id, value])
          : policyCall(program, policy.path, 'Reject', item.lane, [item.id, value, reason])
      },
    }
  }
  const vote = kind === 'maintenance'
  const escalate = kind === 'escalation'
  const { id } = program
  return {
    title: approve
      ? vote
        ? 'Vote to approve'
        : escalate
          ? 'Approve request'
          : 'Approve expense'
      : vote
        ? 'Vote to reject'
        : escalate
          ? 'Reject request'
          : 'Reject expense',
    description: `Check the receipt for ${policyInfo(item.lane, kind).item.toLowerCase()} #${item.id} before you sign your decision.`,
    evidence: { program: id, lane: item.lane, item: item.id, commitment: evidence, memo: item.memo },
    fields: [{ name: 'evidence', label: 'Receipt fingerprint', kind: 'digest' }],
    prepare: ([value]) => {
      if (value !== evidence) throw new Error('The fingerprint must match the one on chain.')
      const method = vote ? 'Vote' : escalate ? 'Review' : 'Decide'
      return policyCall(program, policy.path, method, item.lane, [item.id, value, String(approve)])
    },
  }
}

export function decidePartialItem(
  program: Program,
  item: Reservation,
  evidence: string,
  kindOverride?: PolicyKind,
): Action {
  if (!hasEarmarks(program.release)) throw new Error('Partial approval requires a v5 or newer fund.')
  const { policy, kind } = actionPolicy(program, item.lane, kindOverride)
  if (kind === 'open_grants' && !hasOpenFunding(program.release)) {
    throw new Error('Open grants partial approval requires a release 6 fund.')
  }
  if (kind !== 'reimbursements' && kind !== 'escalation' && kind !== 'open_grants') {
    throw new Error('Partial approval is available for reimbursements, escalation, and open grants teams.')
  }
  const unit = programDenom(program) ?? 'asset units'
  const name = policyInfo(item.lane, kind).item.toLowerCase()
  return {
    title: 'Approve partial amount',
    description: kind === 'open_grants'
      ? `Vote to approve less than the requested ${formatReadableAmount(item.amount, programAssetUnit(program))} for ${name} #${item.id}. When approvals reach quorum, the grant pays the smallest amount any approving reviewer agreed to.`
      : `Approve less than the requested ${formatReadableAmount(item.amount, programAssetUnit(program))} for ${name} #${item.id}. The remainder returns to the fund immediately${kind === 'escalation' ? ' (or once Tier 3 quorum completes)' : ''}.`,
    evidence: { program: program.id, lane: item.lane, item: item.id, commitment: evidence, memo: item.memo },
    fields: [
      { name: 'evidence', label: 'Receipt fingerprint', kind: 'digest' },
      { name: 'amount', label: `Approved amount (${unit})`, kind: 'amount', unit, max: item.amount, defaultValue: item.amount },
      { name: 'reason', label: 'Reason for partial amount (public)', kind: 'text', optional: true, hint: 'Required when approving less than requested' },
    ],
    prepare: ([value, amount, reason]) => {
      if (value !== evidence) throw new Error('The fingerprint must match the one on chain.')
      if (BigInt(amount) > BigInt(item.amount)) throw new Error('Approved amount cannot exceed what was requested.')
      if (BigInt(amount) < BigInt(item.amount) && !reason.trim()) {
        throw new Error('Explain why the approved amount is smaller than requested.')
      }
      const method = kind === 'open_grants' ? 'ApprovePartial' : kind === 'escalation' ? 'ReviewPartial' : 'DecidePartial'
      return policyCall(program, policy.path, method, item.lane, [item.id, value, amount, reason])
    },
  }
}

export function cancelItem(program: Program, item: Reservation, kindOverride?: PolicyKind): Action {
  requireLaneRelease(program.release)
  const { policy, kind } = actionPolicy(program, item.lane, kindOverride)
  const name = policyInfo(item.lane, kind).item.toLowerCase()
  const methods: Partial<Record<PolicyKind, string>> = {
    maintenance: 'CancelMilestone',
    reimbursements: 'CancelExpense',
    optimistic: 'CancelProposal',
    escalation: 'Cancel',
    open_grants: 'CancelApplication',
  }
  const method = methods[kind]
  if (!method) throw new Error('Stipend payments are approved as they run. Stop the schedule to end future payments.')
  return {
    title: `Cancel ${name}`,
    description: `Return ${formatReadableAmount(item.amount, programAssetUnit(program))} from ${name} #${item.id} to the fund.`,
    prepare: () => policyCall(program, policy.path, method, item.lane, [item.id]),
  }
}

export function resolveDeadlock(program: Program, item: Reservation, kindOverride?: PolicyKind): Action {
  requireLaneRelease(program.release)
  const { policy, kind } = actionPolicy(program, item.lane, kindOverride)
  if (kind !== 'escalation' && kind !== 'maintenance' && kind !== 'open_grants') {
    throw new Error('Deadlock resolution only applies to quorum teams.')
  }
  const name = policyInfo(item.lane, kind).item.toLowerCase()
  return {
    title: 'Release deadlocked request',
    description: `Release ${formatReadableAmount(item.amount, programAssetUnit(program))} from ${name} #${item.id} because remaining reviewers can no longer reach quorum.`,
    prepare: () => policyCall(program, policy.path, 'ResolveDeadlock', item.lane, [item.id]),
  }
}

export function pruneOpenGrantsClosed(program: Program, lane: PolicyLane): Action {
  if (!hasOpenFunding(program.release)) throw new Error('Pruning open grants records requires a release 6 fund.')
  const { policy } = actionPolicy(program, lane, 'open_grants')
  return {
    title: `Clear ${policyInfo(lane, 'open_grants').title} records`,
    description: `Permanently clear settled application records for ${policyInfo(lane, 'open_grants').title} once Fund #${program.id} is closed.`,
    prepare: () => policyCall(program, policy.path, 'PruneClosed', lane, []),
  }
}

/** Most payments one stipend schedule may promise; keeps a typo from committing a fund for decades. */
export const MAX_STIPEND_PAYMENTS = 520

export function proposeSchedule(program: Program, lane: PolicyLane, details?: PolicyDetails): Action {
  if (!hasOpenFunding(program.release)) throw new Error('Stipends need a release 6 fund.')
  const { policy } = actionPolicy(program, lane, 'stipends')
  const unit = programDenom(program) ?? 'asset units'
  const quorum = details?.quorum
  const votes = quorum === undefined ? 'the approvers' : `${quorum} approver${quorum === 1 ? '' : 's'}`
  return {
    title: 'Propose a recurring payment',
    description: `Propose a schedule for ${policyInfo(lane, 'stipends').title} in Fund #${program.id}. Once ${votes} agree, ` +
      'each payment comes due after its interval and anyone can run it. Every payment still has to fit the team\'s limits and the reserve floor when it runs.',
    fields: [
      { name: 'recipient', label: 'Payee address', kind: 'address' },
      { name: 'amount', label: `Amount per payment (${unit})`, kind: 'amount', unit, max: policy.itemCap },
      {
        name: 'every', label: 'Pay every (blocks)', kind: 'blocks', max: MAX_SCHEDULE_BLOCKS, example: '23400',
        hint: `About ${blocksForSeconds(86_400, program.release)} blocks a day and ${blocksForSeconds(30 * 86_400, program.release)} a month at ~${secondsPerBlock(program.release)}s per block.`,
      },
      { name: 'payments', label: 'Number of payments', kind: 'id', min: '1', max: String(MAX_STIPEND_PAYMENTS), defaultValue: '3' },
      { name: 'memo', label: 'What it is for (public memo)', kind: 'text', optional: true },
    ],
    prepare: (values) => {
      const [recipient] = values
      if (quorum !== undefined && details && details.reviewers.filter((approver) => approver !== recipient).length < quorum) {
        throw new Error('Choose a payee who leaves enough other approvers to reach the votes needed.')
      }
      return policyCall(program, policy.path, 'ProposeSchedule', lane, values)
    },
  }
}

export function voteSchedule(program: Program, lane: PolicyLane, schedule: StipendSchedule, approve: boolean): Action {
  const { policy } = actionPolicy(program, lane, 'stipends')
  const total = formatReadableAmount(schedule.amount, programAssetUnit(program))
  return {
    title: `${approve ? 'Approve' : 'Reject'} schedule #${schedule.id}`,
    description: approve
      ? `Agree to pay ${total} to ${schedule.recipient} every ${schedule.everyBlocks} blocks (${formatBlocksDuration(schedule.everyBlocks, program.release)}), ${schedule.totalPayments} times. The first payment comes due one interval after the schedule is approved.`
      : `Vote against schedule #${schedule.id}. It closes once enough approvers reject it or approval can no longer be reached.`,
    prepare: () => policyCall(program, policy.path, approve ? 'ApproveSchedule' : 'RejectSchedule', lane, [schedule.id]),
  }
}

export function payDueSchedule(program: Program, lane: PolicyLane, schedule: StipendSchedule): Action {
  const { policy } = actionPolicy(program, lane, 'stipends')
  const next = BigInt(schedule.paidCount) + 1n
  return {
    title: `Run payment ${next} of ${schedule.totalPayments}`,
    description: `Anyone can run a payment that is due. This sets aside and approves ${formatReadableAmount(schedule.amount, programAssetUnit(program))} ` +
      `for ${schedule.recipient} under the team's limits; the payee then withdraws it from Fund #${program.id}.`,
    prepare: () => policyCall(program, policy.path, 'PayDue', lane, [schedule.id]),
  }
}

export function stopSchedule(program: Program, lane: PolicyLane, schedule: StipendSchedule): Action {
  const { policy } = actionPolicy(program, lane, 'stipends')
  return {
    title: `Stop schedule #${schedule.id}`,
    description: 'No further payments will run. Payments already made stay with the payee. This cannot be undone.',
    fields: [{ name: 'reason', label: 'Why it stops (public)', kind: 'text' }],
    prepare: ([reason]) => {
      if (!reason.trim()) throw new Error('Say why the schedule stops.')
      return policyCall(program, policy.path, 'StopSchedule', lane, [schedule.id, reason])
    },
  }
}

export function pruneStipendsClosed(program: Program, lane: PolicyLane): Action {
  if (!hasOpenFunding(program.release)) throw new Error('Pruning stipend records requires a release 6 fund.')
  const { policy } = actionPolicy(program, lane, 'stipends')
  return {
    title: `Clear ${policyInfo(lane, 'stipends').title} records`,
    description: `Permanently clear schedule records for ${policyInfo(lane, 'stipends').title} once Fund #${program.id} is closed.`,
    prepare: () => policyCall(program, policy.path, 'PruneClosed', lane, []),
  }
}

export function rotateEscalationRoles(program: Program, lane: PolicyLane, current?: PolicyDetails): Action {
  if (!hasEarmarks(program.release)) throw new Error('Escalation roles need a v5 or newer fund.')
  const { policy } = actionPolicy(program, lane, 'escalation')
  return {
    title: 'Replace people',
    description: 'Replace the requester, approvers, or individual Tier 3 reviewers. The number of reviewers and the approvals needed stay fixed, so open votes keep their meaning. Votes already cast keep their original signers.',
    fields: [
      { name: 'requester', label: 'Requester address', kind: 'address', defaultValue: current?.submitter },
      { name: 'pettyApprover', label: 'Petty approver address (Tier 1)', kind: 'address', defaultValue: current?.pettyApprover },
      { name: 'financeOfficer', label: 'Finance approver address (Tiers 2–3)', kind: 'address', defaultValue: current?.financeOfficer },
      { name: 'reviewers', label: `Tier 3 reviewer addresses (exactly ${current?.reviewers.length ?? 'the current number'}, comma-separated)`, kind: 'addresses', defaultValue: current?.reviewers.join(', ') },
    ],
    prepare: (values) => {
      if (!current?.quorum) throw new Error('Wait for the current roles to load, then try again.')
      const [requester, pettyApprover, financeOfficer, reviewers] = values
      const quorum = String(current.quorum)
      if (reviewers.split(',').length !== current.reviewers.length) {
        throw new Error(`Keep exactly ${current.reviewers.length} Tier 3 reviewers. Replace a person instead of adding or removing one.`)
      }
      validateEscalationRoles(requester, pettyApprover, financeOfficer, reviewers, quorum)
      return policyCall(program, policy.path, 'RotateRoles', lane, [requester, pettyApprover, financeOfficer, reviewers, quorum])
    },
  }
}

export function queueEscalationLimits(program: Program, lane: PolicyLane, limits?: EscalationLimits): Action {
  if (!hasEarmarks(program.release)) throw new Error('Escalation limits need a v5 or newer fund.')
  const { policy } = actionPolicy(program, lane, 'escalation')
  const unit = programDenom(program) ?? 'asset units'
  const immediate = program.govDelay === '0'
  return {
    title: immediate ? 'Change tier limits' : 'Queue tier limits change',
    description: immediate
      ? 'Update the exposure limits for Tier 1 (petty) and Tier 2 (standard). Open requests keep the tier they were filed under.'
      : 'Queue new exposure limits for Tier 1 and Tier 2. Anyone can apply them after the safety delay. Open requests keep the tier they were filed under.',
    fields: [
      { name: 'pettyLimit', label: `Tier 1 limit (${unit})`, kind: 'amount', unit, defaultValue: limits?.pettyLimit },
      { name: 'standardLimit', label: `Tier 2 limit (${unit})`, kind: 'amount', unit, defaultValue: limits?.standardLimit },
    ],
    prepare: ([pettyLimit, standardLimit]) => {
      if (BigInt(pettyLimit) >= BigInt(standardLimit)) {
        throw new Error('Tier 2 limit must be larger than Tier 1 limit.')
      }
      return policyCall(program, policy.path, 'QueueLimits', lane, [pettyLimit, standardLimit])
    },
  }
}

export function executeEscalationLimits(program: Program, lane: PolicyLane): Action {
  if (!hasEarmarks(program.release)) throw new Error('Escalation limits need a v5 or newer fund.')
  const { policy } = actionPolicy(program, lane, 'escalation')
  return {
    title: 'Apply tier limits',
    description: 'Apply the queued Tier 1 and Tier 2 exposure limits now that the safety delay has passed.',
    prepare: () => policyCall(program, policy.path, 'ExecuteLimits', lane, []),
  }
}

export function cancelPendingEscalationLimits(program: Program, lane: PolicyLane): Action {
  if (!hasEarmarks(program.release)) throw new Error('Escalation limits need a v5 or newer fund.')
  const { policy } = actionPolicy(program, lane, 'escalation')
  return {
    title: 'Cancel tier limits change',
    description: 'Cancel the queued tier limits change before it takes effect.',
    prepare: () => policyCall(program, policy.path, 'CancelPendingLimits', lane, []),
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

export function rotateReviewer(program: Program, lane: PolicyLane, reviewerCount = 3, kindOverride?: PolicyKind): Action {
  requireLaneRelease(program.release)
  const { policy, kind } = actionPolicy(program, lane, kindOverride)
  if (kind !== 'maintenance' && kind !== 'open_grants') {
    throw new Error('Replacing a reviewer only applies to maintenance or open grants teams.')
  }
  const lastSeat = String(Math.max(0, reviewerCount - 1))
  const label = kind === 'open_grants' ? 'reviewer' : 'approver'
  return {
    title: kind === 'open_grants' ? 'Replace a reviewer' : 'Replace an approver',
    description: `Give a ${label} seat to someone else. Votes already cast for that seat still count.`,
    fields: [
      { name: 'index', label: `${kind === 'open_grants' ? 'Reviewer' : 'Approver'} seat (0–${lastSeat})`, kind: 'id', allowZero: true, max: lastSeat },
      { name: 'reviewer', label: `New ${label} address`, kind: 'address' },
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
    | 'Redeem'
    | 'PruneClosed'
    | 'ExecuteReserveFloor'
    | 'CancelPendingReserveFloor'
    | 'ExecutePolicyCaps'
    | 'CancelPendingPolicyCaps'
    | 'FreezeLane'
    | 'QueueUnfreezeLane'
    | 'ExecuteUnfreezeLane'
    | 'RetirePolicy'
    | 'ExecuteAddPolicy'
    | 'CancelPendingPolicy'
    | 'AcceptSponsorTransfer',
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
