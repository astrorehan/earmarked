import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { isDepositExitWindowReturnRestricted } from '../components/treasury/deposit-addresses'
import { PolicyDialog, ProgramDialog } from '../components/treasury/details'
import { ActionDialog } from '../components/treasury/dialogs'
import { NewRequestDialog, requestOptions } from '../components/treasury/new-request'
import { RolePreview } from '../components/treasury/role-preview'
import {
  resolveSetupTransaction,
  setupDoneCopy,
  setupPollDelay,
} from '../components/treasury/setup-wizard'
import type { Team } from '../components/treasury/workspace'
import {
  acceptSponsorTransfer,
  cancelItem,
  canTeamAcceptRequests,
  createProgram,
  decidePartialItem,
  formatPlanInput,
  fundProgram,
  hasOpenEarmarkHolds,
  isRequestDeadlocked,
  parsePlanAmount,
  planFundFit,
  policyExplorerSuffix,
  proposeSponsorTransfer,
  queuePolicyCaps,
  readFields,
  redeemStake,
  resolveDeadlock,
  V5_TREASURY_ADDRESS,
  type Action,
} from '../lib/actions'
import { realmAddress } from '../lib/transfer-proof'
import {
  realms,
  type Bucket,
  type ItemDetails,
  type LanePolicy,
  type PolicyDetails,
  type Program,
  type ProgramRoles,
  type Reservation,
  type Workspace,
} from '../lib/budget'
import type { PlanMatch } from '../lib/plan'

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const nextSponsor = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const requester = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const petty = 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8'
const finance = 'g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7'
const reviewer1 = 'g1774whqzhz722ul0zypu5gv7j9ud76eydg8w9wt'
const reviewer2 = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const reviewer3 = 'g1nt6v2ymztws9fqgqehx6u0jcvhjhtr8lvjynzm'
const payee = 'g1kfjhxtlnwat26g77ufaek0qne0e22ynghccuvs'
const digest = 'ab'.repeat(32)
const v5 = realms('5')

function bucket(earmark: string, available: string, reserved = '0'): Bucket {
  return {
    earmark,
    balance: {
      funded: (BigInt(available) + BigInt(reserved)).toString(),
      available,
      reserved,
      claimable: '0',
      paid: '0',
    },
    contributed: (BigInt(available) + BigInt(reserved)).toString(),
    donors: 1,
    refunded: '0',
    lapsed: '0',
    redeemable: false,
  }
}

function makePolicy(lane: string, path: string, overrides: Partial<LanePolicy> = {}): LanePolicy {
  return {
    lane,
    path,
    registered: true,
    periodCap: '5000000',
    itemCap: '2000000',
    used: '0',
    canBreachFloor: false,
    pendingCapsETA: '0',
    frozen: false,
    retired: false,
    earmark: bucket(lane, '0', '0'),
    ...overrides,
  }
}

function makeV5Program(policies: LanePolicy[], overrides: Partial<Program> = {}): Program {
  return {
    id: '2',
    release: '5',
    title: 'Onyx v5 Fund',
    sponsor,
    status: 'active',
    asset: 'ugnot',
    assetSymbol: 'GNOT',
    assetDecimals: 6,
    govDelay: '10',
    reserveFloor: '1000000',
    startHeight: '100',
    issueEndHeight: '1000',
    periodBlocks: '100',
    maxHoldBlocks: '50',
    period: '0',
    activeReservations: '0',
    balance: { funded: '3000000', available: '3000000', reserved: '0', claimable: '0', paid: '0' },
    general: bucket('', '3000000', '0'),
    policies: Object.fromEntries(policies.map((p) => [p.lane, p])),
    policyList: policies,
    ...overrides,
  }
}

function prepare(action: Action, values: Record<string, string> = {}) {
  const fields = action.fields ?? []
  const form = new FormData()
  for (const field of fields) form.set(field.name, values[field.name] ?? field.defaultValue ?? '')
  return action.prepare(readFields(form, fields))
}

test('queuePolicyCaps refuses on release 5 when the team earmark has open holds', () => {
  const held = makePolicy('maintenance', v5.maintenance, { earmark: bucket('maintenance', '500000', '200000') })
  const clear = makePolicy('reimbursements', v5.reimbursements, { earmark: bucket('reimbursements', '500000', '0') })
  const program = makeV5Program([held, clear])

  assert.equal(hasOpenEarmarkHolds(program, held), true)
  assert.equal(hasOpenEarmarkHolds(program, clear), false)
  assert.throws(
    () => prepare(queuePolicyCaps(program, 'maintenance'), { periodCap: '6000000', itemCap: '2000000' }),
    /Open holds on this team's earmark must finish first\./,
  )
  assert.deepEqual(
    prepare(queuePolicyCaps(program, 'reimbursements'), { periodCap: '6000000', itemCap: '2000000' }),
    { realm: v5.treasury, method: 'QueuePolicyCaps', args: ['2', 'reimbursements', '6000000', '2000000'], release: '5', program: '2' },
  )
})

test('canTeamAcceptRequests gates on active, registered, not frozen/retired/exit-window, and non-custom', () => {
  const base = makePolicy('maintenance', v5.maintenance)
  const active = makeV5Program([base])
  assert.equal(canTeamAcceptRequests(active, base, 'maintenance'), true)
  assert.equal(canTeamAcceptRequests({ ...active, status: 'draft' }, base, 'maintenance'), false)
  assert.equal(canTeamAcceptRequests({ ...active, status: 'closed' }, base, 'maintenance'), false)
  assert.equal(canTeamAcceptRequests(active, { ...base, registered: false }, 'maintenance'), false)
  assert.equal(canTeamAcceptRequests(active, { ...base, frozen: true }, 'maintenance'), false)
  assert.equal(canTeamAcceptRequests(active, { ...base, retired: true }, 'maintenance'), false)
  assert.equal(canTeamAcceptRequests(active, { ...base, pendingCapsETA: '250' }, 'maintenance'), false)
  assert.equal(canTeamAcceptRequests(active, base, 'custom'), false)
  // Release 4 has no exit window; queued cap changes do not pause new requests.
  const v4Active: Program = { ...active, release: '4' }
  assert.equal(canTeamAcceptRequests(v4Active, { ...base, pendingCapsETA: '250' }, 'maintenance'), true)
})

test('isRequestDeadlocked mirrors maintenance and escalation contract conditions', () => {
  const maintRoles: PolicyDetails = {
    kind: 'maintenance',
    submitter: requester,
    reviewers: [reviewer1, reviewer2, reviewer3],
    quorum: 2,
  }
  const maintSplit: ItemDetails = {
    evidence: digest,
    votes: ['approved', 'rejected', ''],
    voters: [reviewer1, reviewer2, ''],
  }
  assert.equal(isRequestDeadlocked('maintenance', maintRoles, maintSplit, payee), false)
  assert.equal(isRequestDeadlocked('maintenance', maintRoles, maintSplit, reviewer3), true)
  // Reviewer 3 rotated into seat 3 after already voting as seat 1
  const rotatedRoles: PolicyDetails = { ...maintRoles, reviewers: [reviewer1, reviewer2, reviewer1] }
  assert.equal(isRequestDeadlocked('maintenance', rotatedRoles, maintSplit, payee), true)

  const escRoles: PolicyDetails = {
    kind: 'escalation',
    submitter: requester,
    pettyApprover: petty,
    financeOfficer: finance,
    reviewers: [reviewer1, reviewer2],
    quorum: 2,
  }
  const tier3Open: ItemDetails = {
    evidence: digest,
    tier: 3,
    financeVote: '',
    votes: ['approved', ''],
    voters: [reviewer1, ''],
  }
  // Finance officer can still approve and reviewer2 can still approve -> not deadlocked
  assert.equal(isRequestDeadlocked('escalation', escRoles, tier3Open, payee), false)
  // Finance officer IS the recipient -> financeCanApprove is false; rejections(0)+remaining(1) < 2 -> deadlocked!
  assert.equal(isRequestDeadlocked('escalation', escRoles, tier3Open, finance), true)
  // Finance officer already voted on a reviewer seat -> financeCanApprove is false; rejections(0)+remaining(1) < 2 -> deadlocked!
  const financeRotated: PolicyDetails = { ...escRoles, financeOfficer: reviewer1 }
  assert.equal(isRequestDeadlocked('escalation', financeRotated, tier3Open, payee), true)
  // Finance officer cannot approve, but both reviewers can still reject (0 + 2 >= 2) -> NOT deadlocked
  const tier3NoVotes: ItemDetails = {
    evidence: digest,
    tier: 3,
    financeVote: '',
    votes: ['', ''],
    voters: ['', ''],
  }
  assert.equal(isRequestDeadlocked('escalation', escRoles, tier3NoVotes, finance), false)
  // Tier 2 never deadlocks
  assert.equal(isRequestDeadlocked('escalation', escRoles, { ...tier3Open, tier: 2 }, finance), false)
  // financeVoter rotated into an unvoted reviewer seat counts as already voted -> remaining=0 -> deadlocked!
  const tier3FinApproved: ItemDetails = {
    evidence: digest,
    tier: 3,
    financeVote: 'approved',
    financeVoter: finance,
    votes: ['approved', ''],
    voters: [reviewer1, ''],
    submittedBy: requester,
  }
  assert.equal(isRequestDeadlocked('escalation', { ...escRoles, reviewers: [reviewer1, finance] }, tier3FinApproved, payee), true)
  // Requester (submittedBy) rotated into an unvoted reviewer seat is ineligible -> remaining=0 -> deadlocked!
  assert.equal(isRequestDeadlocked('escalation', { ...escRoles, reviewers: [reviewer1, requester] }, tier3FinApproved, payee), true)
  // Requester (submittedBy) rotated into financeOfficer before finance votes -> financeCanApprove=false, rejections(0)+remaining(1) < 2 -> deadlocked!
  assert.equal(isRequestDeadlocked('escalation', { ...escRoles, financeOfficer: requester }, { ...tier3Open, submittedBy: requester }, payee), true)
})

test('RolePreview includes escalation roles and gates submit readiness on team status', () => {
  const escPolicy = makePolicy('operations', v5.escalation)
  const frozenMaint = makePolicy('maintenance', v5.maintenance, { frozen: true })
  const program = makeV5Program([escPolicy, frozenMaint])
  const workspace: Workspace = {
    height: '120',
    program,
    refund: null,
    activity: {
      operations: { items: [], next: null },
      maintenance: { items: [], next: null },
    },
  }
  const roles: ProgramRoles = {
    operations: {
      kind: 'escalation',
      submitter: requester,
      pettyApprover: petty,
      financeOfficer: finance,
      reviewers: [reviewer1, reviewer2],
      quorum: 2,
    },
    maintenance: {
      kind: 'maintenance',
      submitter: requester,
      reviewers: [reviewer1, reviewer2, reviewer3],
      quorum: 2,
    },
  }
  const pettyMarkup = renderToStaticMarkup(createElement(RolePreview, {
    workspace,
    roles,
    loading: false,
    connectedAddress: petty,
  }))
  assert.match(pettyMarkup, /Your roles: Petty approver/)
  assert.doesNotMatch(pettyMarkup, /Visitor · no role in this fund/)
  assert.match(pettyMarkup, /Submit a tiered request/)
  assert.match(pettyMarkup, /Approve a Tier 1 request/)

  const requesterMarkup = renderToStaticMarkup(createElement(RolePreview, {
    workspace,
    roles,
    loading: false,
    connectedAddress: requester,
  }))
  // Operations is open -> ready; frozen maintenance is NOT ready and explains why.
  assert.match(requesterMarkup, /data-ready="true"[^>]*>.*?Submit a tiered request/)
  assert.match(requesterMarkup, /This team is frozen\./)
  assert.doesNotMatch(requesterMarkup, /data-ready="true"[^>]*>.*?Ask for a milestone payment/)
})

test('requestOptions and NewRequestDialog handle exit window, blocked requester, and custom teams', () => {
  const paused = makePolicy('maintenance', v5.maintenance, { pendingCapsETA: '200' })
  const custom = makePolicy('special', 'gno.land/r/demo/custom/v1')
  const program = makeV5Program([paused, custom])
  const teams: Team[] = [
    { lane: 'maintenance', kind: 'maintenance', title: 'Maintenance', item: 'Milestone', rule: '2 of 3' },
    { lane: 'special', kind: 'custom', title: 'Special', item: 'Reservation', rule: 'Custom' },
  ]
  const roles: ProgramRoles = {
    maintenance: { kind: 'maintenance', submitter: requester, reviewers: [reviewer1, reviewer2, reviewer3], quorum: 2 },
    special: { kind: 'custom', submitter: '', reviewers: [] },
  }
  const options = requestOptions(program, teams, roles, requester)
  assert.equal(options[0].closed, 'This team is paused while a limit change is queued')
  assert.equal(options[0].yours, true)
  assert.equal(options[1].closed, 'Takes requests through its own rules on Onyx')

  // Release 4 program with pendingCapsETA still accepts requests in requestOptions and RolePreview.
  const v4Program: Program = { ...program, release: '4' }
  const v4Options = requestOptions(v4Program, [teams[0]], roles, requester)
  assert.equal(v4Options[0].closed, undefined)

  // Draft RolePreview explains the fund opens once funded rather than "no longer takes requests".
  const draftPreview = renderToStaticMarkup(createElement(RolePreview, {
    workspace: {
      height: '120',
      program: makeV5Program([makePolicy('maintenance', v5.maintenance)], { status: 'draft' }),
      refund: null,
      activity: { maintenance: { items: [], next: null } },
    },
    roles: { maintenance: roles.maintenance },
    loading: false,
    connectedAddress: requester,
  }))
  assert.match(draftPreview, /The fund opens for requests once it is funded\./)
  assert.doesNotMatch(draftPreview, /The fund no longer takes requests\./)

  const requesterDialog = renderToStaticMarkup(createElement(NewRequestDialog, {
    program,
    options,
    connected: true,
    signer: requester,
    onChoose: () => {},
    onConnect: () => {},
    onClose: () => {},
  }))
  assert.match(requesterDialog, /None of your teams can take requests right now\./)
  assert.doesNotMatch(requesterDialog, /This wallet is not a requester in this fund/)
  // Custom team has empty submitter -> should only render one request-team-who (for maintenance)
  assert.equal(requesterDialog.match(/class="request-team-who"/g)?.length, 1)

  const outsiderOptions = requestOptions(program, teams, roles, payee)
  const outsiderDialog = renderToStaticMarkup(createElement(NewRequestDialog, {
    program,
    options: outsiderOptions,
    connected: true,
    signer: payee,
    onChoose: () => {},
    onConnect: () => {},
    onClose: () => {},
  }))
  assert.match(outsiderDialog, /This wallet is not a requester in this fund/)
})

test('planFundFit separates release 5 general reserve floor from earmarks and parses non-ugnot amounts', () => {
  const teamA = makePolicy('maintenance', v5.maintenance, { earmark: bucket('maintenance', '5000000') })
  const teamB = makePolicy('reimbursements', v5.reimbursements, { earmark: bucket('reimbursements', '0') })
  const program = makeV5Program([teamA, teamB], {
    reserveFloor: '1000000',
    general: bucket('', '600000'),
    balance: { funded: '5600000', available: '5600000', reserved: '0', claimable: '0', paid: '0' },
  })
  // Reserve floor protects only general (600k < 1M -> protected = 600k, free = 0), NOT teamA's 5M earmark.
  const teamBLine: PlanMatch = {
    line: { id: 'l1', item: 'Travel', team: 'reimbursements', period: 0, amount: '100000' },
    status: 'planned',
  }
  const fitB = planFundFit(program, [teamBLine])
  assert.equal(fitB.protectedReserve, 600000n)
  assert.equal(fitB.free, 0n)
  assert.equal(fitB.earmarked, 5000000n)
  assert.equal(fitB.toAskGeneral, 100000n)
  assert.equal(fitB.short, true)

  // Team A's own earmark covers Team A's planned spend.
  const teamALine: PlanMatch = {
    line: { id: 'l2', item: 'Audit', team: 'maintenance', period: 0, amount: '4000000' },
    status: 'planned',
  }
  const fitA = planFundFit(program, [teamALine])
  assert.equal(fitA.toAskGeneral, 0n)
  assert.equal(fitA.short, false)

  // Unit-aware amount formatting & parsing
  assert.equal(formatPlanInput('1500000', 'ugnot'), '1.50')
  assert.equal(formatPlanInput('250', 'uother'), '250')
  assert.equal(parsePlanAmount('1.5', 'ugnot'), '1500000')
  assert.equal(parsePlanAmount('9223372036854.775807', 'ugnot'), '9223372036854775807')
  assert.equal(parsePlanAmount('9223372036854.775808', 'ugnot'), null)
  assert.equal(parsePlanAmount('250', 'uother'), '250')
  assert.equal(parsePlanAmount('1.5', 'uother'), null)
  assert.equal(parsePlanAmount('', 'uother'), '0')
})

test('action descriptions use readable GNOT and readFields names GNOT in errors', () => {
  const escPolicy = makePolicy('operations', v5.escalation)
  const gnotProgram = makeV5Program([escPolicy])
  const tokenProgram = makeV5Program([escPolicy], { asset: 'uother', assetSymbol: 'uother', assetDecimals: 0 })
  const item: Reservation = {
    id: '4',
    lane: 'operations',
    recipient: payee,
    amount: '1500000',
    status: 'reserved',
    period: '0',
    deadline: '200',
    canExpire: false,
    paid: false,
  }
  assert.match(redeemStake(gnotProgram, 'operations', '1500000').description, /1\.50 GNOT/)
  assert.doesNotMatch(redeemStake(gnotProgram, 'operations', '1500000').description, /ugnot/)
  assert.match(decidePartialItem(gnotProgram, item, digest).description, /1\.50 GNOT/)
  assert.match(cancelItem(gnotProgram, item).description, /1\.50 GNOT/)
  assert.match(resolveDeadlock(gnotProgram, item).description, /1\.50 GNOT/)
  assert.match(cancelItem(tokenProgram, { ...item, amount: '250' }).description, /250 uother/)

  const fundForm = new FormData()
  fundForm.set('earmark', '')
  fundForm.set('amount', '0')
  assert.throws(() => readFields(fundForm, fundProgram(gnotProgram).fields!), /Enter a valid amount \(GNOT\)\./)

  const createForm = new FormData()
  createForm.set('asset', 'ugnot')
  createForm.set('reserveFloor', '-1')
  createForm.set('periodBlocks', '100')
  createForm.set('issueBlocks', '500')
  createForm.set('holdBlocks', '50')
  createForm.set('govDelay', '0')
  assert.throws(() => readFields(createForm, createProgram('5').fields!), /Enter a valid emergency reserve \(GNOT\)\./)
})

test('sponsor transfer builders validate release 5 and addresses, and ProgramDialog surfaces them and draft timing', () => {
  const policy = makePolicy('maintenance', v5.maintenance)
  const program = makeV5Program([policy], { pendingSponsor: nextSponsor })
  const v4Program: Program = { ...program, release: '4' }

  assert.equal(V5_TREASURY_ADDRESS, realmAddress(realms('5').treasury))
  assert.throws(() => proposeSponsorTransfer(v4Program), /v5 or newer fund/)
  assert.throws(() => acceptSponsorTransfer(v4Program), /v5 or newer fund/)
  assert.throws(() => acceptSponsorTransfer({ ...program, pendingSponsor: undefined }), /No treasurer transfer is pending/)
  assert.throws(() => prepare(proposeSponsorTransfer(program), { nextSponsor: sponsor }), /different address/)
  assert.throws(() => prepare(proposeSponsorTransfer(program), { nextSponsor: V5_TREASURY_ADDRESS }), /outside the treasury/)
  assert.throws(() => prepare(proposeSponsorTransfer(program), { nextSponsor: 'not-an-address' }), /valid new treasurer address/)

  assert.deepEqual(prepare(proposeSponsorTransfer(program), { nextSponsor }), {
    realm: v5.treasury,
    method: 'ProposeSponsorTransfer',
    args: ['2', nextSponsor],
    release: '5',
    program: '2',
  })
  assert.deepEqual(prepare(acceptSponsorTransfer(program)), {
    realm: v5.treasury,
    method: 'AcceptSponsorTransfer',
    args: ['2'],
    release: '5',
    program: '2',
  })

  // Explorer suffix consistency
  assert.equal(policyExplorerSuffix(program, policy, 'maintenance'), '2/maintenance')
  assert.equal(policyExplorerSuffix(program, { ...policy, registered: false }, 'maintenance'), '2')
  assert.equal(policyExplorerSuffix({ ...program, release: '3' }, policy, 'maintenance'), '2')
  assert.equal(policyExplorerSuffix(program, { ...policy, path: 'gno.land/r/demo/custom/v1' }, 'custom'), '2')

  // ProgramDialog: draft shows "Starts when the fund opens", sponsor sees "Transfer treasurer role", pendingSponsor sees "Accept treasurer role"
  const draft = makeV5Program([policy], { status: 'draft', startHeight: '0', issueEndHeight: '0', pendingSponsor: nextSponsor })
  const sponsorMarkup = renderToStaticMarkup(createElement(ProgramDialog, {
    program: draft,
    height: '120',
    address: sponsor,
    onAction: () => {},
    onClose: () => {},
    onPolicy: () => {},
    revision: 0,
  }))
  assert.match(sponsorMarkup, /Starts when the fund opens/)
  assert.doesNotMatch(sponsorMarkup, /No end date/)
  assert.match(sponsorMarkup, /Transfer treasurer role/)
  assert.doesNotMatch(sponsorMarkup, /Accept treasurer role/)

  const pendingMarkup = renderToStaticMarkup(createElement(ProgramDialog, {
    program: draft,
    height: '120',
    address: nextSponsor,
    onAction: () => {},
    onClose: () => {},
    onPolicy: () => {},
    revision: 0,
  }))
  assert.match(pendingMarkup, /Accept treasurer role/)
  assert.doesNotMatch(pendingMarkup, /Transfer treasurer role/)
})

test('PolicyDialog gates open_grants PruneClosed on zero unpaid claims and active reservations, and deposit exit-window guard restricts return to refundTo', () => {
  const v6 = realms('6')
  const openGrantsPolicy = makePolicy('grants', v6.openGrants, { pendingCapsETA: '500' })
  const closedV6: Program = {
    ...makeV5Program([openGrantsPolicy], { status: 'closed', unpaidClaims: '0', activeReservations: '0' }),
    release: '6',
  }

  const renderPolicy = (program: Program) =>
    renderToStaticMarkup(createElement(PolicyDialog, {
      program,
      height: '120',
      lane: 'grants',
      address: sponsor,
      onAction: () => {},
      onClose: () => {},
      revision: 0,
    }))

  assert.match(renderPolicy(closedV6), /Clear open grants records/)
  assert.doesNotMatch(renderPolicy({ ...closedV6, unpaidClaims: '1' }), /Clear open grants records/)
  assert.doesNotMatch(renderPolicy({ ...closedV6, activeReservations: '1' }), /Clear open grants records/)
  assert.doesNotMatch(renderPolicy({ ...closedV6, status: 'active' }), /Clear open grants records/)

  // Deposit exit-window restriction helper mirrors deposit.Return
  const activeV6: Program = { ...closedV6, status: 'active' }
  assert.equal(isDepositExitWindowReturnRestricted(activeV6, 'grants'), true)
  assert.equal(isDepositExitWindowReturnRestricted(activeV6, ''), false)
  assert.equal(isDepositExitWindowReturnRestricted(closedV6, 'grants'), false)
  const retiredPolicy = { ...openGrantsPolicy, retired: true }
  assert.equal(
    isDepositExitWindowReturnRestricted({ ...activeV6, policies: { grants: retiredPolicy }, policyList: [retiredPolicy] }, 'grants'),
    false,
  )
  const noPendingPolicy = { ...openGrantsPolicy, pendingCapsETA: '0' }
  assert.equal(
    isDepositExitWindowReturnRestricted({ ...activeV6, policies: { grants: noPendingPolicy }, policyList: [noPendingPolicy] }, 'grants'),
    false,
  )
})

test('setup wizard transaction polling backoff, outcome resolution, and draft done copy', () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5].map(setupPollDelay),
    [1_000, 2_000, 4_000, 8_000, 15_000, 15_000],
  )
  assert.equal(setupPollDelay(-1), 1_000)

  assert.deepEqual(resolveSetupTransaction({ status: 'submitted', id: null }, 'mainnet'), { kind: 'pending' })
  assert.deepEqual(resolveSetupTransaction({ status: 'confirmed', id: '12' }, 'mainnet'), { kind: 'confirmed', id: '12' })

  const missingId = resolveSetupTransaction({ status: 'confirmed', id: null }, 'mainnet')
  assert.equal(missingId.kind, 'failed')
  assert.equal(missingId.checkRace, false)
  assert.match(missingId.error ?? '', /Gno\.land/)

  const invalidId = resolveSetupTransaction({ status: 'confirmed', id: '0' }, '6')
  assert.equal(invalidId.kind, 'failed')
  assert.equal(invalidId.checkRace, false)
  assert.match(invalidId.error ?? '', /Onyx/)

  assert.deepEqual(
    resolveSetupTransaction({ status: 'rejected', id: null, error: 'out of gas' }, 'mainnet'),
    { kind: 'failed', error: 'out of gas', checkRace: true },
  )

  assert.deepEqual(setupDoneCopy(true, '9', 'mainnet'), {
    title: 'Your fund is live',
    summary: 'Fund #9 was created on Gno.land mainnet.',
  })
  assert.deepEqual(setupDoneCopy(false, '9', 'mainnet'), {
    title: 'Your draft is ready',
    summary: 'Fund #9 is saved as a draft on Gno.land mainnet. Add an opening deposit to open it for requests.',
  })
  assert.deepEqual(setupDoneCopy(false, '4', '6'), {
    title: 'Your draft is ready',
    summary: 'Fund #4 is saved as a draft on Onyx testnet. Add an opening deposit to open it for requests.',
  })
})

test('ActionDialog labels the 1 GNOT shortcut accurately and notes real GNOT on mainnet', () => {
  const maintenance = makePolicy('maintenance', realms('mainnet').maintenance, { registered: true })
  const mainnetDraft: Program = {
    ...makeV5Program([maintenance], { status: 'draft' }),
    release: 'mainnet',
  }
  const mainnetActive: Program = { ...mainnetDraft, status: 'active' }
  const testnetDraft: Program = { ...mainnetDraft, release: '6' }
  const mainnetTokenDraft: Program = { ...mainnetDraft, asset: 'grc20:test/token', assetSymbol: 'TOK' }

  const renderFund = (program: Program, release = program.release) =>
    renderToStaticMarkup(createElement(ActionDialog, {
      action: fundProgram(program),
      account: { address: sponsor, chainId: release === 'mainnet' ? 'gnoland-1' : 'onyx-1' },
      release,
      onComplete: () => {},
      onClose: () => {},
    }))

  const mainnetDraftHtml = renderFund(mainnetDraft)
  assert.match(mainnetDraftHtml, /Enter 1 GNOT/)
  assert.doesNotMatch(mainnetDraftHtml, /Use 1 test GNOT/)
  assert.match(mainnetDraftHtml, /This sends real GNOT on Gno\.land mainnet\./)

  const mainnetActiveHtml = renderFund(mainnetActive)
  assert.doesNotMatch(mainnetActiveHtml, /Use 1 test GNOT/)
  assert.match(mainnetActiveHtml, /This sends real GNOT on Gno\.land mainnet\./)

  // When fundContext carries a mainnet release, it takes precedence over a testnet release prop.
  const mismatchedPropHtml = renderFund(mainnetActive, '6')
  assert.match(mismatchedPropHtml, /This sends real GNOT on Gno\.land mainnet\./)

  const testnetDraftHtml = renderFund(testnetDraft)
  assert.match(testnetDraftHtml, /Use 1 test GNOT/)
  assert.doesNotMatch(testnetDraftHtml, /Enter 1 GNOT/)
  assert.doesNotMatch(testnetDraftHtml, /real GNOT/)

  const mainnetTokenHtml = renderFund(mainnetTokenDraft)
  assert.doesNotMatch(mainnetTokenHtml, /Enter 1 GNOT/)
  assert.doesNotMatch(mainnetTokenHtml, /Use 1 test GNOT/)
  assert.doesNotMatch(mainnetTokenHtml, /real GNOT/)
})
