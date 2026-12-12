import assert from 'node:assert/strict'
import test from 'node:test'
import { fundPeople, programAttention } from '../components/treasury/attention'
import { fundGraph } from '../components/treasury/map/graph'
import { layoutGraph } from '../components/treasury/map/layout'
import { readyOptions, requestOptions } from '../components/treasury/new-request'
import type { Team } from '../components/treasury/workspace'
import { isSettleReady, realms, type LanePolicy, type ProgramRoles, type Reservation, type Workspace } from '../lib/budget'

const sponsor = 'g1sponsor'
const coordinator = 'g1coordinator'
const clerk = 'g1clerk'
const officer = 'g1officer'
const payee = 'g1payee'
const [r1, r2, r3] = ['g1r1', 'g1r2', 'g1r3']
const paths = realms('4')

const teams: Team[] = [
  { lane: 'maintenance', kind: 'maintenance', title: 'Maintenance', item: 'Milestone', rule: '2 of 3 approvers say yes' },
  { lane: 'travel', kind: 'reimbursements', title: 'Travel', item: 'Expense', rule: 'The finance approver decides' },
  { lane: 'emergency', kind: 'optimistic', title: 'Emergency', item: 'Proposal', rule: 'Paid unless a guardian blocks it in time' },
]
const roles: ProgramRoles = {
  maintenance: { kind: 'maintenance', submitter: coordinator, reviewers: [r1, r2, r3], quorum: 2 },
  travel: { kind: 'reimbursements', submitter: clerk, reviewers: [officer] },
  emergency: { kind: 'optimistic', submitter: coordinator, reviewers: [], guardians: [r1, sponsor], challengeBlocks: '20' },
}

function request(lane: string, id: string, status: Reservation['status'], amount: string, paid = false): Reservation {
  return { id, lane, recipient: payee, amount, status, period: '0', deadline: '400', canExpire: false, paid }
}

function workspace(policies: LanePolicy[], items: Reservation[] = []): Workspace {
  return {
    height: '150', refund: null,
    program: {
      id: '5', release: '4', sponsor, status: 'active', asset: 'ugnot', reserveFloor: '100000', startHeight: '100',
      issueEndHeight: '1900', periodBlocks: '300', maxHoldBlocks: '300', period: '0', activeReservations: '1',
      balance: { funded: '1400000', available: '900000', reserved: '200000', claimable: '0', paid: '300000' },
      policies: {}, policyList: policies,
    },
    activity: Object.fromEntries(teams.map(({ lane }) => [lane, { items: items.filter((item) => item.lane === lane), next: null }])),
  }
}

const policies: LanePolicy[] = [
  { lane: 'maintenance', path: paths.maintenance, periodCap: '800000', itemCap: '600000', used: '200000', registered: true },
  { lane: 'travel', path: paths.reimbursements, periodCap: '500000', itemCap: '300000', used: '500000', registered: true },
  { lane: 'emergency', path: paths.optimistic, periodCap: '400000', itemCap: '250000', used: '0', registered: true, canBreachFloor: true },
]

test('fundPeople lists each address once with all its roles, treasurer first, and sums what payees are owed', () => {
  const items = [
    request('maintenance', '1', 'reserved', '200000'),
    request('travel', '1', 'approved', '300000', true),
    // A declined request pays nobody, so it adds nothing to the payee.
    request('travel', '2', 'rejected', '50000'),
  ]
  const people = fundPeople(workspace(policies, items), teams, roles)
  assert.equal(people[0].address, sponsor)
  assert.deepEqual(people.map(({ address }) => address).sort(), [clerk, coordinator, officer, payee, r1, r2, r3, sponsor].sort())
  const byAddress = new Map(people.map((person) => [person.address, person]))
  assert.deepEqual(byAddress.get(sponsor)?.roles.map(({ role, team }) => [role, team?.lane]), [['Treasurer', undefined], ['Guardian 2', 'emergency']])
  assert.deepEqual(byAddress.get(coordinator)?.roles.map(({ role, team }) => [role, team?.lane]), [['Requester', 'maintenance'], ['Requester', 'emergency']])
  assert.deepEqual(byAddress.get(r1)?.roles.map(({ role }) => role), ['Approver 1', 'Guardian 1'])
  assert.deepEqual(byAddress.get(officer)?.roles.map(({ role }) => role), ['Finance approver'])
  assert.deepEqual(byAddress.get(payee), { address: payee, roles: [], payee: { requests: 2, paid: 300000n, waiting: 200000n } })
  // Role holders come before people who are only payees.
  assert.equal(people.at(-1)?.address, payee)
})

test('fundPeople leaves out payees whose only requests were declined, canceled or expired', () => {
  const items = [request('travel', '2', 'rejected', '50000'), request('maintenance', '3', 'expired', '1000')]
  const people = fundPeople(workspace(policies, items), teams, roles)
  assert.equal(people.some(({ address }) => address === payee), false)
})

test('the map keeps shared wallets together and separates governance from payments', () => {
  const current = workspace(policies, [
    request('maintenance', '1', 'reserved', '200000'),
    request('travel', '1', 'approved', '300000', true),
    request('travel', '2', 'rejected', '50000'),
    request('travel', '3', 'approved', '10000'),
  ])
  const donors = [{ earmark: 'travel', donors: [{ donor: sponsor, contributed: '200000', redeemed: '0' }], next: null }]
  const network = fundGraph(current, teams, roles, donors, 'network')
  assert.equal(network.nodes.filter((node) => node.kind === 'wallet' && node.address === sponsor).length, 1)
  assert.deepEqual(network.links.filter((link) => link.kind === 'donation').map(({ to }) => to), ['team:travel'])
  assert.equal(network.links.filter((link) => link.kind === 'pending').length, 2)
  const governance = fundGraph(current, teams, roles, donors, 'governance')
  assert.ok(governance.links.every((link) => link.kind === 'team' || link.kind === 'role'))
  assert.ok(!governance.nodes.some((node) => node.kind === 'wallet' && node.address === payee))
  const paid = fundGraph(current, teams, roles, donors, 'money', 'travel', 'paid')
  assert.deepEqual(paid.links.map((link) => link.kind), ['team', 'donation', 'paid'])
  const money = fundGraph(current, teams, roles, donors, 'money')
  const recipient = money.nodes.find((node) => node.kind === 'wallet' && node.address === payee)
  assert.ok(recipient?.kind === 'wallet')
  assert.deepEqual(recipient.amounts, ['Unpaid 0.21 GNOT', 'Paid 0.30 GNOT'])
  const filtered = fundGraph(current, teams, roles, donors, 'money', 'maintenance', 'paid')
  assert.deepEqual(filtered.nodes.map((node) => node.id), ['fund', 'team:maintenance'])
})

test('map layout covers a draft and large donor lists without leaving dangling nodes', () => {
  const draft = fundGraph(workspace([]), [], {}, [], 'money')
  assert.deepEqual(layoutGraph(draft, 360, 390).points, { fund: { x: 0, y: 0 } })
  const donors = teams.map(({ lane }) => ({
    earmark: lane, next: null,
    donors: Array.from({ length: 10 }, (_, index) => ({ donor: `${lane}-${index}`, contributed: '1', redeemed: '0' })),
  }))
  const graph = fundGraph(workspace(policies), teams, roles, donors, 'network')
  const { points, fit } = layoutGraph(graph, 720, 530)
  assert.equal(Object.keys(points).length, graph.nodes.length)
  for (const { x, y } of Object.values(points)) {
    assert.ok(Math.abs(x * fit) < 360 && Math.abs(y * fit) < 265)
  }
})

test('requestOptions marks the teams a wallet can ask now, with the most one request can take', () => {
  const current = workspace(policies).program
  const options = requestOptions(current, teams, roles, coordinator)
  assert.deepEqual(options.map(({ team, max, yours, closed }) => [team.lane, max, yours, closed]), [
    // The 0.10 GNOT emergency reserve keeps ordinary teams to 0.80 GNOT of the 0.90 GNOT available.
    ['maintenance', 600000n, true, undefined],
    ['travel', 0n, false, 'Nothing left to ask for this period'],
    // Emergency may use the reserve, so only its own limit per request applies.
    ['emergency', 250000n, true, undefined],
  ])
  assert.deepEqual(readyOptions(options).map(({ team }) => team.lane), ['maintenance', 'emergency'])
  assert.deepEqual(readyOptions(requestOptions(current, teams, roles, clerk)), [])
  assert.deepEqual(readyOptions(requestOptions(current, teams, roles)), [])
})

test('requestOptions explains teams that cannot take requests yet', () => {
  const draft = workspace([{ ...policies[0], registered: false }, policies[1], policies[2]]).program
  const custom: Team = { lane: 'grants', kind: 'custom', title: 'Grants', item: 'Reservation', rule: 'Its own custom rule' }
  const withCustom = { ...draft, policyList: [...draft.policyList!, { lane: 'grants', path: 'gno.land/r/example/grants', periodCap: '1000', itemCap: '1000', used: '0', registered: true }] }
  const options = requestOptions(withCustom, [...teams, custom], { travel: roles.travel }, clerk, true)
  assert.deepEqual(options.map(({ closed }) => closed), [
    'Needs setting up first',
    'Nothing left to ask for this period',
    'Reading who asks…',
    'Takes requests through its own rules on Onyx',
  ])
  assert.equal(requestOptions(withCustom, teams, {}, clerk, false)[2].closed, 'Who asks could not be read')
})

test('programAttention marks queued unfreeze, reserve floor, and pending policy ready/yours/tone accurately', () => {
  const v5Paths = realms('5')
  const v5Policies: LanePolicy[] = [
    {
      lane: 'maintenance',
      path: v5Paths.maintenance,
      periodCap: '800000',
      itemCap: '600000',
      used: '0',
      registered: true,
      frozen: true,
      pendingUnfreezeETA: '200',
    },
    {
      lane: 'travel',
      path: v5Paths.reimbursements,
      periodCap: '500000',
      itemCap: '300000',
      used: '0',
      registered: true,
      frozen: false,
      pendingUnfreezeETA: '200', // not frozen -> must not emit unfreeze item
    },
  ]
  const v5Teams: Team[] = [
    { lane: 'maintenance', kind: 'maintenance', title: 'Maintenance', item: 'Milestone', rule: '2 of 3 approvers say yes' },
    { lane: 'travel', kind: 'reimbursements', title: 'Travel', item: 'Expense', rule: 'The finance approver decides' },
  ]
  const makeV5Workspace = (height: string, status: Workspace['program']['status'] = 'active'): Workspace => ({
    height,
    refund: null,
    program: {
      id: '9',
      release: '5',
      sponsor,
      status,
      asset: 'ugnot',
      reserveFloor: '100000',
      pendingFloor: '150000',
      pendingFloorETA: '200',
      pendingPolicies: [
        { lane: 'grants', path: v5Paths.escalation, periodCap: '500000', itemCap: '200000', canBreachFloor: false, eta: '200' },
      ],
      startHeight: '100',
      issueEndHeight: '1900',
      periodBlocks: '300',
      maxHoldBlocks: '300',
      period: '0',
      activeReservations: '0',
      balance: { funded: '1000000', available: '1000000', reserved: '0', claimable: '0', paid: '0' },
      policies: {},
      policyList: v5Policies,
    },
    activity: { maintenance: { items: [], next: null }, travel: { items: [], next: null } },
  })

  // Before ETA (height 150 < 200): muted, yours=true only for sponsor, not non-sponsor
  const beforeSponsor = programAttention(makeV5Workspace('150'), v5Teams, roles, sponsor)
  const beforeOther = programAttention(makeV5Workspace('150'), v5Teams, roles, clerk)
  assert.equal(beforeSponsor.some((a) => a.key === 'unfreeze:travel'), false)
  for (const key of ['unfreeze:maintenance', 'floor', 'pending-policy:grants']) {
    const sItem = beforeSponsor.find((a) => a.key === key)
    const oItem = beforeOther.find((a) => a.key === key)
    assert.ok(sItem, `expected ${key} before ETA`)
    assert.equal(sItem.tone, 'muted')
    assert.equal(sItem.yours, true)
    assert.equal(oItem?.tone, 'muted')
    assert.equal(oItem?.yours, false)
  }

  // At/after ETA (height 200 >= 200): amber, anyone=true, and yours=false (permissionless keeper duty on v5)
  const readyOther = programAttention(makeV5Workspace('200'), v5Teams, roles, clerk)
  const readyAnon = programAttention(makeV5Workspace('200'), v5Teams, roles)
  for (const key of ['unfreeze:maintenance', 'floor', 'pending-policy:grants']) {
    const oItem = readyOther.find((a) => a.key === key)
    const aItem = readyAnon.find((a) => a.key === key)
    assert.ok(oItem, `expected ${key} when ready`)
    assert.equal(oItem.tone, 'amber')
    assert.equal(oItem.yours, false)
    assert.equal(oItem.anyone, true)
    assert.equal(aItem?.tone, 'amber')
    assert.equal(aItem?.yours, false)
    assert.equal(aItem?.anyone, true)
  }

  // issuance_closed still shows queued unfreeze, but closed hides it
  const issuanceClosed = programAttention(makeV5Workspace('200', 'issuance_closed'), v5Teams, roles, clerk)
  assert.equal(issuanceClosed.some((a) => a.key === 'unfreeze:maintenance'), true)
  const closed = programAttention(makeV5Workspace('200', 'closed'), v5Teams, roles, clerk)
  assert.equal(closed.some((a) => a.key === 'unfreeze:maintenance'), false)

  // Release 4 reserve floor is also permissionless once ready; older release (< 4) stays sponsor-only
  const v4Ready = workspace(policies)
  v4Ready.height = '200'
  v4Ready.program.pendingFloor = '150000'
  v4Ready.program.pendingFloorETA = '200'
  const v4Floor = programAttention(v4Ready, teams, roles, clerk).find((a) => a.key === 'floor')
  assert.equal(v4Floor?.tone, 'amber')
  assert.equal(v4Floor?.yours, false)
  assert.equal(v4Floor?.anyone, true)

  const v3Ready = workspace(policies)
  v3Ready.height = '200'
  v3Ready.program.release = '3'
  v3Ready.program.pendingFloor = '150000'
  v3Ready.program.pendingFloorETA = '200'
  const v3FloorOther = programAttention(v3Ready, teams, roles, clerk).find((a) => a.key === 'floor')
  const v3FloorSponsor = programAttention(v3Ready, teams, roles, sponsor).find((a) => a.key === 'floor')
  assert.equal(v3FloorOther?.yours, false)
  assert.equal(v3FloorSponsor?.yours, true)
})

test('an optimistic proposal past its review window is ready to finalize for anyone', () => {
  const v5Paths = realms('5')
  const agent: LanePolicy = {
    lane: 'agent', path: v5Paths.optimistic, periodCap: '150000', itemCap: '50000', used: '30000', registered: true,
  }
  const teams: Team[] = [
    { lane: 'agent', kind: 'optimistic', title: 'Agent', item: 'Proposal', rule: 'Paid unless a guardian blocks it in time' },
  ]
  const proposal: Reservation = {
    id: '3', lane: 'agent', recipient: payee, amount: '30000', status: 'reserved', period: '0',
    deadline: '1000', memo: 'Faucet refill', canExpire: false, paid: false, challengeEnd: '600',
  }
  const at = (height: string, item: Reservation = proposal): Workspace => ({
    height,
    refund: null,
    program: {
      id: '2', release: '5', sponsor, status: 'active', asset: 'ugnot', startHeight: '100', issueEndHeight: '1900',
      periodBlocks: '300', maxHoldBlocks: '900', period: '0', activeReservations: '1',
      balance: { funded: '150000', available: '120000', reserved: '30000', claimable: '0', paid: '0' },
      policies: {}, policyList: [agent],
    },
    activity: { agent: { items: [item], next: null } },
  })

  assert.equal(isSettleReady(proposal, '599'), false)
  assert.equal(isSettleReady(proposal, '600'), true)
  assert.equal(isSettleReady(proposal, '0'), false)
  assert.equal(isSettleReady({ ...proposal, challengeEnd: undefined }, '900'), false)
  assert.equal(isSettleReady({ ...proposal, canExpire: true }, '900'), false)

  const during = programAttention(at('500'), teams, {}, clerk)
  assert.equal(during.some((a) => a.key === 'settle:agent:3'), false)
  assert.match(during.find((a) => a.key === 'decide:agent:3')!.detail, /Guardians can block it for .+\. Then anyone can finalize it\./)

  const after = programAttention(at('600'), teams, {}, clerk)
  const settle = after.find((a) => a.key === 'settle:agent:3')
  assert.ok(settle)
  assert.equal(settle.tone, 'amber')
  assert.equal(settle.yours, false)
  assert.equal(settle.anyone, true)
  assert.match(settle.title, /Agent proposal #3 is ready to finalize/)
  assert.equal(after.some((a) => a.key === 'decide:agent:3'), false)

  // A frozen team cannot finalize, so the proposal waits for the unfreeze instead of asking anyone to act.
  const frozen = at('600')
  frozen.program.policyList = [{ ...agent, frozen: true }]
  const whileFrozen = programAttention(frozen, teams, {}, clerk)
  assert.equal(whileFrozen.some((a) => a.key === 'settle:agent:3'), false)
  const waiting = whileFrozen.find((a) => a.key === 'settle-frozen:agent:3')
  assert.ok(waiting)
  assert.equal(waiting.yours, false)
  assert.match(waiting.title, /waiting for the unfreeze/)
})
