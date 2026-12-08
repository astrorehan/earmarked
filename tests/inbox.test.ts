import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { GET } from '../app/api/treasury/route'
import { isOpenGrantsFund, onyxStatusPill, partitionAttention, programAttention } from '../components/treasury/attention'
import { NewRequestDialog, requestOptions } from '../components/treasury/new-request'
import type { Team } from '../components/treasury/workspace'
import {
  realms,
  type ActivityPage,
  type DepositView,
  type ItemDetails,
  type LanePolicy,
  type Program,
  type ProgramRoles,
  type Reservation,
  type Workspace,
} from '../lib/budget'
import {
  buildFundInbox,
  combineWalletInbox,
  withActionableActivity,
  type ActionableFilter,
} from '../lib/inbox'
import type { FundNextActionsResult } from '../lib/mcp/authority'

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const coordinator = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const petty = 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8'
const finance = 'g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7'
const r1 = 'g1774whqzhz722ul0zypu5gv7j9ud76eydg8w9wt'
const r2 = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const r3 = 'g1nt6v2ymztws9fqgqehx6u0jcvhjhtr8lvjynzm'
const payee = 'g1kfjhxtlnwat26g77ufaek0qne0e22ynghccuvs'
const stranger = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const digest = 'ab'.repeat(32)
const v6 = realms('6')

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
    ...overrides,
  }
}

function makeItem(lane: string, id: string, overrides: Partial<Reservation> = {}): Reservation {
  return {
    id,
    lane,
    recipient: payee,
    amount: '500000',
    status: 'reserved',
    period: '0',
    deadline: '500',
    canExpire: false,
    paid: false,
    ...overrides,
  }
}

function makeWorkspace(
  id: string,
  title: string,
  policies: LanePolicy[],
  activity: Record<string, ActivityPage>,
  height = '200',
  overrides: Partial<Program> = {},
): Workspace {
  const program: Program = {
    id,
    release: '6',
    title,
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
    activeReservations: '1',
    balance: { funded: '5000000', available: '4000000', reserved: '1000000', claimable: '0', paid: '0' },
    policies: Object.fromEntries(policies.map((p) => [p.lane, p])),
    policyList: policies,
    ...overrides,
  }
  return { height, program, refund: null, activity }
}

test('F09(a): programAttention never badges You when signer already voted, is excluded, or cannot act at current tier', () => {
  const policies = [
    makePolicy('maintenance', v6.maintenance),
    makePolicy('reimbursements', v6.reimbursements),
    makePolicy('operations', v6.escalation),
    makePolicy('docs', v6.openGrants),
  ]
  const teams: Team[] = [
    { lane: 'maintenance', kind: 'maintenance', title: 'Maintenance', item: 'Milestone', rule: '2 of 3' },
    { lane: 'reimbursements', kind: 'reimbursements', title: 'Reimbursements', item: 'Expense', rule: 'Finance' },
    { lane: 'operations', kind: 'escalation', title: 'Operations', item: 'Request', rule: '3-tier' },
    { lane: 'docs', kind: 'open_grants', title: 'Docs', item: 'Application', rule: 'Open grants' },
  ]
  const roles: ProgramRoles = {
    maintenance: { kind: 'maintenance', submitter: coordinator, reviewers: [r1, r2, r3], quorum: 2 },
    reimbursements: { kind: 'reimbursements', submitter: coordinator, reviewers: [finance] },
    operations: {
      kind: 'escalation',
      submitter: coordinator,
      pettyApprover: petty,
      financeOfficer: finance,
      reviewers: [r1, r2],
      quorum: 2,
    },
    docs: { kind: 'open_grants', submitter: '', reviewers: [r1, r2, r3], quorum: 2 },
  }
  const ws = makeWorkspace('3', 'Earmarked Live', policies, {
    maintenance: { items: [makeItem('maintenance', '1', { recipient: r3 })], next: null },
    reimbursements: { items: [makeItem('reimbursements', '1')], next: null },
    operations: {
      items: [
        makeItem('operations', '1'),
        makeItem('operations', '2'),
        makeItem('operations', '3'),
      ],
      next: null,
    },
    docs: { items: [makeItem('docs', '1', { recipient: r1 })], next: null },
  })
  const details = new Map<string, ItemDetails>([
    ['maintenance:1', { evidence: digest, votes: ['approved', '', ''], voters: [r1, '', ''] }],
    ['reimbursements:1', { evidence: digest, submittedBy: finance, votes: [''], voters: [''] }],
    ['operations:1', { evidence: digest, tier: 1, submittedBy: coordinator, votes: ['', ''], voters: ['', ''] }],
    ['operations:2', { evidence: digest, tier: 2, submittedBy: coordinator, votes: ['', ''], voters: ['', ''] }],
    [
      'operations:3',
      {
        evidence: digest,
        tier: 3,
        submittedBy: coordinator,
        financeVote: 'approved',
        financeVoter: finance,
        votes: ['approved', ''],
        voters: [r1, ''],
      },
    ],
    ['docs:1', { evidence: digest, applicant: r1, votes: ['', 'approved', ''], voters: ['', r2, ''] }],
  ])

  // r1 already voted on maintenance:1 and operations:3, is applicant on docs:1, and wrong tier on operations:1/2.
  const forR1 = programAttention(ws, teams, roles, r1, details)
  assert.equal(forR1.some((entry) => entry.yours), false)

  // r2 has NOT voted on maintenance:1 or operations:3, but already voted on docs:1.
  const forR2 = programAttention(ws, teams, roles, r2, details)
  assert.deepEqual(
    forR2.filter((entry) => entry.yours).map((entry) => entry.key).sort(),
    ['decide:maintenance:1', 'decide:operations:3'],
  )

  // r3 is recipient on maintenance:1 (excluded), but unvoted reviewer on docs:1.
  const forR3 = programAttention(ws, teams, roles, r3, details)
  assert.deepEqual(
    forR3.filter((entry) => entry.yours).map((entry) => entry.key),
    ['decide:docs:1'],
  )

  // finance submitted reimbursements:1 (blocked) and already voted on operations:3 (blocked), so only operations:2 (Tier 2).
  const forFinance = programAttention(ws, teams, roles, finance, details)
  assert.deepEqual(
    forFinance.filter((entry) => entry.yours).map((entry) => entry.key),
    ['decide:operations:2'],
  )

  // petty can act ONLY on operations:1 (Tier 1).
  const forPetty = programAttention(ws, teams, roles, petty, details)
  assert.deepEqual(
    forPetty.filter((entry) => entry.yours).map((entry) => entry.key),
    ['decide:operations:1'],
  )

  // Without itemDetails, never falsely mark review items as yours for vote-based teams.
  const withoutDetails = programAttention(ws, teams, roles, r2)
  assert.equal(withoutDetails.some((entry) => entry.yours), false)
})

test('F09(b): permissionless keeper duties stay under Anyone can do this and stranger never sees You', () => {
  const policies = [
    makePolicy('agent', v6.optimistic, { pendingCapsETA: '180' }),
    makePolicy('maintenance', v6.maintenance),
  ]
  const teams: Team[] = [
    { lane: 'agent', kind: 'optimistic', title: 'Agent', item: 'Proposal', rule: 'Optimistic' },
    { lane: 'maintenance', kind: 'maintenance', title: 'Maintenance', item: 'Milestone', rule: '2 of 3' },
  ]
  const roles: ProgramRoles = {
    agent: { kind: 'optimistic', submitter: coordinator, reviewers: [], guardians: [r1], challengeBlocks: '20' },
    maintenance: { kind: 'maintenance', submitter: coordinator, reviewers: [r1, r2, r3], quorum: 2 },
  }
  const ws = makeWorkspace('3', 'Earmarked Live', policies, {
    agent: {
      items: [
        makeItem('agent', '1', { challengeEnd: '190', deadline: '500' }), // settle-ready
        makeItem('agent', '2', { canExpire: true, deadline: '150' }), // expired
      ],
      next: null,
    },
    maintenance: { items: [makeItem('maintenance', '1')], next: null },
  }, '200', { pendingFloor: '500000', pendingFloorETA: '190' })

  const list = programAttention(ws, teams, roles, stranger)
  const { yours, anyone } = partitionAttention(list)
  assert.equal(yours.length, 0)
  assert.deepEqual(
    anyone.map((entry) => entry.key).sort(),
    ['caps:agent', 'expire:agent:2', 'floor', 'settle:agent:1'],
  )
  assert.equal(list.every((entry) => !entry.yours), true)
})

test('F09(b)+(c): buildFundInbox & combineWalletInbox cover all wallet funds with titles, pending counts, and deposit sweep/return separation', () => {
  const maintPolicy = makePolicy('maintenance', v6.maintenance)
  const agentPolicy = makePolicy('agent', v6.optimistic, { pendingCapsETA: '300' })
  const ws3 = makeWorkspace('3', 'Earmarked Live', [maintPolicy, agentPolicy], {
    maintenance: { items: [makeItem('maintenance', '1')], next: null },
    agent: { items: [makeItem('agent', '2', { challengeEnd: '180' })], next: null },
  })
  const teams3: Team[] = [
    { lane: 'maintenance', kind: 'maintenance', title: 'Maintenance', item: 'Milestone', rule: '2 of 3' },
    { lane: 'agent', kind: 'optimistic', title: 'Agent', item: 'Proposal', rule: 'Optimistic' },
  ]
  const roles3: ProgramRoles = {
    maintenance: { kind: 'maintenance', submitter: coordinator, reviewers: [r1, r2, r3], quorum: 2 },
    agent: { kind: 'optimistic', submitter: coordinator, reviewers: [], guardians: [r1], challengeBlocks: '20' },
  }
  const dummyCall = {
    release: '6' as const,
    fund: '3',
    realm: v6.treasury,
    method: 'Noop',
    args: [] as string[],
    gnokeyCommand: '',
    txlinkUrl: '',
    signUrl: '',
  }
  const res3: FundNextActionsResult = {
    release: '6',
    fund: '3',
    address: r2,
    status: 'active',
    height: '200',
    workspace: ws3,
    teams: teams3,
    rolesByLane: roles3,
    itemDetailsByKey: new Map(),
    donorReceipt: null,
    actions: [
      {
        kind: 'review',
        what: 'Review maintenance request #1',
        why: 'Waiting for your decision.',
        who: 'you',
        team: 'maintenance',
        item: '1',
        timing: { currentHeight: '200' },
        call: dummyCall,
      },
      {
        kind: 'settle',
        duty: 'settle',
        what: 'Settle agent proposal #2',
        why: 'Challenge window ended.',
        who: 'anyone',
        team: 'agent',
        item: '2',
        timing: { currentHeight: '200' },
        call: dummyCall,
      },
    ],
    upcoming: [],
    waitingByRole: {},
    attentionCount: 2,
  }

  const grantPolicy = makePolicy('docs', v6.openGrants)
  const ws4 = makeWorkspace('4', 'Open Micro-Grants', [grantPolicy], {
    docs: { items: [makeItem('docs', '1', { recipient: r2, status: 'approved', paid: false })], next: null },
  })
  const teams4: Team[] = [
    { lane: 'docs', kind: 'open_grants', title: 'Docs', item: 'Application', rule: 'Open grants' },
  ]
  const roles4: ProgramRoles = {
    docs: { kind: 'open_grants', submitter: '', reviewers: [r1, r2, r3], quorum: 2 },
  }
  const res4: FundNextActionsResult = {
    release: '6',
    fund: '4',
    address: r2,
    status: 'active',
    height: '200',
    workspace: ws4,
    teams: teams4,
    rolesByLane: roles4,
    itemDetailsByKey: new Map(),
    donorReceipt: null,
    actions: [
      {
        kind: 'withdraw',
        what: 'Withdraw approved payout for docs #1',
        why: 'Approved.',
        who: 'you',
        team: 'docs',
        item: '1',
        timing: { currentHeight: '200' },
        call: dummyCall,
      },
    ],
    upcoming: [],
    waitingByRole: {},
    attentionCount: 1,
  }

  // Deposit waiting to sweep (permissionless) + exit-window restricted return (personal to refundTo).
  const sweepDeposit: DepositView = {
    address: 'g1dep1',
    subpath: '3/general/' + r2,
    asset: 'ugnot',
    waiting: '1000000',
    state: 'fund',
    reason: '',
    contributed: '0',
    redeemed: '0',
    redeemable: false,
  }
  const exitReturnDeposit: DepositView = {
    address: 'g1dep2',
    subpath: '3/agent.lane/' + r2,
    asset: 'ugnot',
    waiting: '0',
    state: 'wait',
    reason: '',
    contributed: '1000000',
    redeemed: '0',
    redeemable: true,
  }

  const inbox3 = buildFundInbox(res3, r2, {
    listedByIndexer: true,
    deposits: [
      { earmark: '', view: sweepDeposit },
      { earmark: 'agent', view: exitReturnDeposit },
    ],
  })
  const inbox4 = buildFundInbox(res4, r2, { listedByIndexer: true })
  const combined = combineWalletInbox('6', r2, [inbox3, inbox4], { openProgramId: '3' })

  assert.equal(combined.noFunds, false)
  assert.equal(combined.funds.length, 2)
  assert.deepEqual(
    combined.funds.map((f) => ({ id: f.id, title: f.title, needsYouCount: f.needsYouCount })),
    [
      { id: '3', title: 'Earmarked Live', needsYouCount: 2 }, // review + exit-window deposit return
      { id: '4', title: 'Open Micro-Grants', needsYouCount: 1 }, // withdraw
    ],
  )
  assert.equal(combined.needsYou.every((item) => item.scope === 'you'), true)
  assert.equal(combined.anyone.every((item) => item.scope === 'anyone'), true)
  assert.deepEqual(
    combined.anyone.map((item) => item.kind).sort(),
    ['deposit_sweep', 'settle'],
  )

  // Brand-new wallet viewing stranger Fund #3 sees noFunds=true, 0 needsYou, and keeper duties only under anyone.
  const strangerRes3: FundNextActionsResult = {
    ...res3,
    address: stranger,
    actions: res3.actions.filter((a) => a.who === 'anyone'),
  }
  const strangerInbox = combineWalletInbox('6', stranger, [buildFundInbox(strangerRes3, stranger)], {
    openProgramId: '3',
  })
  assert.equal(strangerInbox.noFunds, true)
  assert.equal(strangerInbox.funds.length, 0)
  assert.equal(strangerInbox.needsYou.length, 0)
  assert.equal(strangerInbox.anyone.length, 1)
  assert.equal(strangerInbox.anyone[0].scope, 'anyone')
})

test('F09(d): withActionableActivity fetches pending, expiring, and claimable items beyond page 1 with a page cap', async () => {
  const page1Items = Array.from({ length: 6 }, (_, i) =>
    makeItem('maintenance', String(i + 1), { status: 'approved', paid: true }),
  )
  const ws = makeWorkspace('3', 'Busy Fund', [makePolicy('maintenance', v6.maintenance)], {
    maintenance: { items: page1Items, next: 6 },
    reimbursements: { items: [makeItem('reimbursements', '1')], next: null },
  })

  const calls: { lane: string; offset: number; filter: ActionableFilter }[] = []
  const full = await withActionableActivity(
    '6',
    '3',
    ws,
    async (_release, _id, lane, offset, filter) => {
      calls.push({ lane, offset, filter })
      if (filter === 'pending' && offset === 6) {
        return { items: [makeItem(lane, '42', { status: 'reserved' })], next: 50 }
      }
      if (filter === 'pending' && offset === 50) {
        return { items: [makeItem(lane, '99', { status: 'reserved' })], next: null }
      }
      if (filter === 'expiring' && offset === 6) {
        return { items: [makeItem(lane, '43', { status: 'reserved', canExpire: true })], next: null }
      }
      if (filter === 'claimable' && offset === 6) {
        return { items: [makeItem(lane, '44', { status: 'approved', paid: false })], next: null }
      }
      return { items: [], next: null }
    },
  )

  // Lane with next === null ('reimbursements') should trigger zero extra reads.
  assert.equal(calls.every((call) => call.lane === 'maintenance'), true)
  // Page 2+ pending, expiring, and claimable items are all merged into workspace.activity.
  const ids = full.activity.maintenance.items.map((item) => item.id)
  assert.equal(ids.includes('42'), true)
  assert.equal(ids.includes('99'), true)
  assert.equal(ids.includes('43'), true)
  assert.equal(ids.includes('44'), true)

  // Respects maxPages cap even if next never becomes null.
  let reads = 0
  await withActionableActivity(
    '6',
    '3',
    ws,
    async (_release, _id, lane, offset) => {
      reads++
      return { items: [makeItem(lane, `cap-${reads}`)], next: offset + 6 }
    },
    2,
  )
  // 3 actionable filters * 2 pages max = 6 reads.
  assert.equal(reads, 6)
})

test('F13(b): onyxStatusPill maps healthy, stale-while-error, and unavailable states accurately', () => {
  assert.deepEqual(
    onyxStatusPill({ hasProgram: true, height: '1468697' }),
    {
      tone: 'green',
      label: 'Live on Onyx',
      title: 'Read from Onyx testnet at block 1,468,697',
    },
  )

  const slow = onyxStatusPill({
    hasProgram: true,
    error: 'Onyx is temporarily unavailable. Try again.',
    height: '1468697',
  })
  assert.equal(slow.tone, 'amber')
  assert.equal(slow.label, 'Onyx is slow')

  const down = onyxStatusPill({
    failure: 'unavailable',
    error: 'Onyx is temporarily unavailable. Try again.',
    hasProgram: false,
  })
  assert.equal(down.tone, 'red')
  assert.equal(down.label, 'Onyx unavailable')

  // 404 missing fund means Onyx responded normally -> green.
  const missing = onyxStatusPill({
    failure: 'missing',
    error: 'Not found',
    hasProgram: false,
  })
  assert.equal(missing.tone, 'green')
  assert.equal(missing.label, 'Live on Onyx')
})

test('F12(b): open-grants funds promote Apply for a grant and let guests pick among multiple grant teams', () => {
  const grantTeams: Team[] = [
    { lane: 'docs', kind: 'open_grants', title: 'Docs', item: 'Application', rule: 'Open grants' },
    { lane: 'tooling', kind: 'open_grants', title: 'Tooling', item: 'Application', rule: 'Open grants' },
  ]
  const mixedTeams: Team[] = [
    grantTeams[0],
    { lane: 'maintenance', kind: 'maintenance', title: 'Maintenance', item: 'Milestone', rule: '2 of 3' },
  ]
  assert.equal(isOpenGrantsFund(grantTeams), true)
  assert.equal(isOpenGrantsFund(mixedTeams), false)
  assert.equal(isOpenGrantsFund([]), false)

  const ws = makeWorkspace('4', 'Open Micro-Grants', [
    makePolicy('docs', v6.openGrants),
    makePolicy('tooling', v6.openGrants),
  ], {
    docs: { items: [], next: null },
    tooling: { items: [], next: null },
  })
  const roles: ProgramRoles = {
    docs: { kind: 'open_grants', submitter: '', reviewers: [r1, r2, r3], quorum: 2 },
    tooling: { kind: 'open_grants', submitter: '', reviewers: [r1, r2, r3], quorum: 2 },
  }
  // Even without a connected signer, both grant teams are selectable buttons in the Apply for a grant dialog.
  const guestOptions = requestOptions(ws.program, grantTeams, roles, undefined)
  const markup = renderToStaticMarkup(
    createElement(NewRequestDialog, {
      program: ws.program,
      options: guestOptions,
      connected: false,
      signer: undefined,
      onChoose: () => {},
      onConnect: () => {},
      onClose: () => {},
    }),
  )
  assert.match(markup, /Apply for a grant/)
  assert.equal(markup.match(/<button type="button" class="request-team">/g)?.length, 2)
})

test('GET /api/treasury?view=inbox rejects invalid wallet address or program ID with 400', async () => {
  const badAddr = await GET(new NextRequest('http://localhost/api/treasury?view=inbox&release=6&address=not-an-address'))
  assert.equal(badAddr.status, 400)

  const badProg = await GET(new NextRequest(`http://localhost/api/treasury?view=inbox&release=6&address=${r1}&program=abc`))
  assert.equal(badProg.status, 400)
})
