import assert from 'node:assert/strict'
import test from 'node:test'
import type { Reservation } from '../lib/budget'
import {
  decodePlan, encodePlan, examplePlan, importPlan, matchPlan, planToCSV, planTotals, teamPeriodLoad, type PlanLine,
} from '../lib/plan'

function request(lane: string, id: string, amount: string, status: Reservation['status'], memo?: string, paid = false): Reservation {
  return { id, lane, recipient: 'g1recipient', amount, status, period: '0', deadline: '100', memo, canExpire: false, paid }
}

const teams = [
  { lane: 'maintenance', title: 'Maintenance' },
  { lane: 'reimbursements', title: 'Reimbursements' },
]

test('plan lines meet requests through the memo, exact names first, and leftovers are unplanned', () => {
  const lines: PlanLine[] = [
    { id: 'a', item: 'Q4 interrealm audit and docs', team: 'maintenance', period: 0, amount: '500000' },
    { id: 'b', item: 'CI hosting', team: 'reimbursements', period: 0, amount: '300000' },
    { id: 'c', item: 'Travel refunds', team: 'reimbursements', period: 1, amount: '150000' },
    { id: 'd', item: 'Milestone #2', team: 'maintenance', period: 0, amount: '100000' },
  ]
  const requests = [
    request('maintenance', '1', '500000', 'reserved', 'Q4 interrealm audit and docs'),
    request('maintenance', '2', '100000', 'approved'),
    request('reimbursements', '1', '300000', 'approved', 'Onyx RPC and CI hosting', true),
    request('reimbursements', '2', '90000', 'reserved', 'Coffee for the sprint'),
    // Same words, other team: never a match.
    request('reimbursements', '3', '500000', 'reserved', 'Q4 interrealm audit and docs'),
  ]
  const { lines: matched, unplanned } = matchPlan(lines, requests)
  assert.deepEqual(matched.map(({ line, status, request }) => [line.id, status, request?.lane, request?.id]), [
    ['a', 'waiting', 'maintenance', '1'],
    ['b', 'paid', 'reimbursements', '1'],
    ['c', 'planned', undefined, undefined],
    ['d', 'approved', 'maintenance', '2'],
  ])
  assert.deepEqual(unplanned.map(({ lane, id }) => `${lane}#${id}`), ['reimbursements#2', 'reimbursements#3'])
  assert.deepEqual(planTotals(matched), { planned: 1_050_000n, asked: 900_000n, paid: 300_000n, toAsk: 150_000n })
  assert.equal(teamPeriodLoad(lines, 'maintenance', 0), 600_000n)
})

test('a declined request leaves its line to ask again, and a live request wins over it', () => {
  const lines: PlanLine[] = [{ id: 'a', item: 'Audit', team: 'maintenance', period: 0, amount: '200000' }]
  const declined = request('maintenance', '1', '200000', 'rejected', 'Audit')
  assert.equal(matchPlan(lines, [declined]).lines[0].status, 'declined')
  assert.equal(planTotals(matchPlan(lines, [declined]).lines).toAsk, 200_000n)
  const retry = request('maintenance', '2', '200000', 'reserved', 'Audit')
  const result = matchPlan(lines, [declined, retry])
  assert.equal(result.lines[0].request?.id, '2')
  assert.deepEqual(result.unplanned.map(({ id }) => id), ['1'])
})

test('spreadsheet rows import with or without a header, from CSV or pasted cells', () => {
  const csv = 'Team,Amount (GNOT),What,Period\nMaintenance,0.5,"Audit, part 2",next\nreimbursements,1,Hosting,\nSales,1,Nope,0\nmaintenance,abc,Bad,0\n'
  const fromCSV = importPlan(csv, teams, 3)
  assert.deepEqual(fromCSV.lines.map(({ item, team, period, amount }) => [item, team, period, amount]), [
    ['Audit, part 2', 'maintenance', 4, '500000'],
    ['Hosting', 'reimbursements', 3, '1000000'],
  ])
  assert.equal(fromCSV.skipped, 2)
  assert.match(fromCSV.problems[0], /Row 4: no team called “Sales”/)
  assert.match(fromCSV.problems[1], /Row 5: the amount “abc”/)

  const pasted = importPlan('Docs sprint\tMaintenance\tAyu\t0\t0.25\n', teams, 0)
  assert.deepEqual(pasted.lines, [{ id: 'l1', item: 'Docs sprint', team: 'maintenance', period: 0, amount: '250000', owner: 'Ayu' }])
})

test('a plan survives the CSV round trip and the share link', () => {
  const lines: PlanLine[] = [
    { id: 'a', item: 'Audit "final", docs', team: 'maintenance', period: 0, amount: '1234567', owner: 'g1abc' },
    { id: 'b', item: 'Hosting', team: 'reimbursements', period: 2, amount: '300000' },
  ]
  const csv = planToCSV(matchPlan(lines, []).lines)
  assert.equal(csv.split('\n')[0], 'What,Team,Who asks,Period,Amount (GNOT),Status,Request')
  assert.equal(csv.split('\n')[1], '"Audit ""final"", docs",maintenance,g1abc,0,1.234567,Not asked yet,')
  const back = importPlan(csv, teams, 0)
  assert.deepEqual(back.lines.map(({ item, team, period, amount, owner }) => [item, team, period, amount, owner]),
    lines.map(({ item, team, period, amount, owner }) => [item, team, period, amount, owner]))

  const shared = decodePlan(encodePlan(lines))
  assert.deepEqual(shared?.map(({ item, amount, owner }) => [item, amount, owner]), [['Audit "final", docs', '1234567', 'g1abc'], ['Hosting', '300000', undefined]])
  assert.equal(decodePlan('not-a-plan'), null)
})

test('the example plan starts from real requests and adds one upcoming line per team', () => {
  const lines = examplePlan(
    [
      { lane: 'maintenance', kind: 'maintenance', item: 'Milestone', periodCap: '800000', owner: 'g1lead' },
      { lane: 'reimbursements', kind: 'reimbursements', item: 'Expense', periodCap: '500000' },
    ],
    [request('maintenance', '1', '500000', 'reserved', 'Audit'), request('reimbursements', '4', '300000', 'approved', undefined, true)],
    0,
  )
  assert.deepEqual(lines.map(({ item, team, period, amount }) => [item, team, period, amount]), [
    ['Audit', 'maintenance', 0, '500000'],
    ['Expense #4', 'reimbursements', 0, '300000'],
    ['Next milestone: docs and tests', 'maintenance', 1, '200000'],
    ['Travel and venue refunds', 'reimbursements', 1, '150000'],
  ])
  const matched = matchPlan(lines, [request('reimbursements', '4', '300000', 'approved', undefined, true)]).lines
  assert.equal(matched[1].status, 'paid')
})

test('non-ugnot plans export and import raw units with the unit in the CSV header', () => {
  const lines: PlanLine[] = [
    { id: 'a', item: 'Audit', team: 'maintenance', period: 0, amount: '250', owner: 'g1abc' },
    { id: 'b', item: 'Hosting', team: 'reimbursements', period: 1, amount: '1200' },
  ]
  const csv = planToCSV(matchPlan(lines, []).lines, 'grc20:credits')
  assert.equal(csv.split('\n')[0], 'What,Team,Who asks,Period,Amount (grc20:credits),Status,Request')
  assert.equal(csv.split('\n')[1], 'Audit,maintenance,g1abc,0,250,Not asked yet,')
  assert.equal(csv.split('\n')[2], 'Hosting,reimbursements,,1,1200,Not asked yet,')

  const back = importPlan(csv, teams, 0, [], 'grc20:credits')
  assert.deepEqual(
    back.lines.map(({ item, team, period, amount, owner }) => [item, team, period, amount, owner]),
    lines.map(({ item, team, period, amount, owner }) => [item, team, period, amount, owner]),
  )
  const bad = importPlan('Audit\tMaintenance\tAyu\t0\t1.5\n', teams, 0, [], 'grc20:credits')
  assert.equal(bad.lines.length, 0)
  assert.equal(bad.skipped, 1)
  assert.match(bad.problems[0], /whole number of grc20:credits/)
})
