import assert from 'node:assert/strict'
import test from 'node:test'
import { fundPeople } from '../components/treasury/attention'
import { readyOptions, requestOptions } from '../components/treasury/new-request'
import type { Team } from '../components/treasury/workspace'
import { realms, type LanePolicy, type ProgramRoles, type Reservation, type Workspace } from '../lib/budget'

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
