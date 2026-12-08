import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  cancelItem,
  configurePolicy,
  payDueSchedule,
  proposeSchedule,
  readFields,
  standardPolicyPresets,
  stopSchedule,
  submitItem,
  voteSchedule,
  type Action,
} from '../lib/actions'
import {
  knownPolicyKind,
  policyInfo,
  realms,
  type LanePolicy,
  type PolicyDetails,
  type Program,
  type Reservation,
  type StipendSchedule,
} from '../lib/budget'
import { actorRole, eventLabel } from '../lib/history-format'
import { historyActor } from '../lib/onyx-indexer'
import { buildSignUrl, describeSignRequest, parseSignParams } from '../lib/sign-link'
import { formatSignArgumentValue, signArgumentLabel, signGroupNote, stipendScheduleRefusal } from '../components/sign/helpers'

const sponsor = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'
const approver1 = 'g16je7ysnq33x9l7jacv8dvcs3pwxxlsx9qyky54'
const approver2 = 'g1dvd0wlj3usx9xqzejzu6kamj70g76qjcyx6fj4'
const approver3 = 'g14ea90sqtuyxmrl0ekzcnyhm8dm69s220c8yct9'
const payee = 'g1wv9nlntnwn870wqmmcc9x59fu5hlpqrsnchzf8'
const paths = realms('6')

const stipendsPolicy: LanePolicy = {
  lane: 'stipends', path: paths.stipends, registered: true, periodCap: '100000', itemCap: '50000', used: '0',
}
const program: Program = {
  id: '6', release: '6', sponsor, status: 'active', title: 'Contributor stipends', reserveFloor: '20000', asset: 'ugnot',
  startHeight: '1704137', issueEndHeight: '1800000', periodBlocks: '1000', maxHoldBlocks: '300', period: '0',
  activeReservations: '0', balance: { funded: '150000', available: '130000', reserved: '0', claimable: '0', paid: '20000' },
  policies: { stipends: stipendsPolicy }, policyList: [stipendsPolicy],
}
const details: PolicyDetails = {
  kind: 'stipends', submitter: '', reviewers: [approver1, approver2, approver3], quorum: 2, scheduleCount: '1', schedules: [],
}
const schedule: StipendSchedule = {
  id: '1', proposer: approver1, recipient: payee, amount: '20000', everyBlocks: '30', totalPayments: '3', paidCount: '1',
  approvedHeight: '1704144', nextDueHeight: '1704204', dueNow: true, status: 'active', memo: 'Monthly contributor stipend',
  votes: ['approved', 'approved', ''], voters: [approver1, approver2, ''], stoppedBy: '', stopReason: '', lastItemId: '1', paidItems: ['1'],
}

function prepare(action: Action, values: Record<string, string> = {}) {
  const data = new FormData()
  for (const [name, value] of Object.entries(values)) data.set(name, value)
  return action.prepare(readFields(data, action.fields ?? []))
}

test('stipends/v6 is a known release 6 team kind with its own preset', () => {
  assert.equal(paths.stipends, 'gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6')
  assert.equal(knownPolicyKind('6', 'stipends', paths.stipends), 'stipends')
  assert.equal(knownPolicyKind('6', 'payroll', paths.stipends), 'stipends')
  assert.equal(policyInfo('stipends', 'stipends').item, 'Payment')
  const preset = standardPolicyPresets('6').find((entry) => entry.id === 'stipends')
  assert.equal(preset?.path, paths.stipends)
  assert.equal(standardPolicyPresets('5').some((entry) => entry.id === 'stipends'), false)
})

test('setting up a stipends team takes 1 to 7 distinct approvers and a quorum they can reach', () => {
  const draft: Program = { ...program, status: 'draft', policies: { stipends: { ...stipendsPolicy, registered: false } }, policyList: [{ ...stipendsPolicy, registered: false }] }
  const action = configurePolicy('stipends', draft)
  assert.deepEqual(action.fields?.map(({ name }) => name), ['approvers', 'quorum'])
  const call = prepare(action, { approvers: `${approver1}, ${approver2},${approver3}`, quorum: '2' })
  assert.deepEqual(call, {
    realm: paths.stipends, method: 'Configure', args: ['6', 'stipends', `${approver1},${approver2},${approver3}`, '2'], release: '6', program: '6',
  })
  assert.throws(() => prepare(action, { approvers: approver1, quorum: '2' }), /cannot be more than the number of approvers/)
  assert.throws(() => prepare(action, { approvers: `${approver1},${approver1}`, quorum: '1' }), /different address/)
})

test('an approver proposes a schedule from the team’s New request button', () => {
  const action = submitItem(program, 'stipends', details)
  assert.equal(action.title, 'Propose a recurring payment')
  const call = prepare(action, { recipient: payee, amount: '20000', every: '30', payments: '3', memo: 'Monthly contributor stipend' })
  assert.deepEqual(call.args, ['6', 'stipends', payee, '20000', '30', '3', 'Monthly contributor stipend'])
  assert.equal(call.method, 'ProposeSchedule')
  assert.throws(() => prepare(action, { recipient: payee, amount: '60000', every: '30', payments: '3' }), /at most/)
  assert.throws(() => prepare(action, { recipient: payee, amount: '20000', every: '30', payments: '521' }), /at most/)
  const twoApprovers = { ...details, reviewers: [approver1, approver2] }
  assert.throws(
    () => prepare(proposeSchedule(program, 'stipends', twoApprovers), { recipient: approver1, amount: '1000', every: '30', payments: '1' }),
    /enough other approvers/,
  )
})

test('schedule votes, due payments and stops call stipends/v6 with the schedule ID', () => {
  assert.deepEqual(prepare(voteSchedule(program, 'stipends', { ...schedule, status: 'pending' }, true)).method, 'ApproveSchedule')
  assert.deepEqual(prepare(voteSchedule(program, 'stipends', { ...schedule, status: 'pending' }, false)).args, ['6', 'stipends', '1'])
  const pay = payDueSchedule(program, 'stipends', schedule)
  assert.equal(pay.title, 'Run payment 2 of 3')
  assert.deepEqual(prepare(pay), { realm: paths.stipends, method: 'PayDue', args: ['6', 'stipends', '1'], release: '6', program: '6' })
  const stop = stopSchedule(program, 'stipends', schedule)
  assert.throws(() => prepare(stop, { reason: ' ' }), /why the schedule stops/)
  assert.deepEqual(prepare(stop, { reason: 'Contributor moved on' }).args, ['6', 'stipends', '1', 'Contributor moved on'])
  const paid: Reservation = {
    id: '1', lane: 'stipends', recipient: payee, amount: '20000', period: '0', deadline: '1704175', memo: '', status: 'approved', canExpire: false, paid: true,
  }
  assert.throws(() => cancelItem(program, paid), /Stop the schedule/)
})

test('stipend calls round-trip through sign links with a plain description', () => {
  const propose = prepare(submitItem(program, 'stipends', details), { recipient: payee, amount: '20000', every: '23400', payments: '12', memo: 'Docs stipend' })
  const url = buildSignUrl(propose)
  assert.ok(url)
  const parsed = parseSignParams(new URL(url!).searchParams)
  assert.deepEqual(parsed.call.args, propose.args)
  assert.match(describeSignRequest(parsed), /^Propose paying g1wv9.* 20000 raw units every 23,400 blocks \(~1\.0 days\), 12 times/)

  const payUrl = buildSignUrl(prepare(payDueSchedule(program, 'stipends', schedule)))
  const pay = parseSignParams(new URL(payUrl!).searchParams)
  assert.equal(pay.method.group, 'keeper')
  assert.match(describeSignRequest(pay), /Anyone may do this/)

  const configure = new URLSearchParams({
    release: '6', realm: 'stipends', func: 'Configure', programID: '6', lane: 'stipends', approversCSV: `${approver1},${approver2}`, quorum: '3',
  })
  assert.throws(() => parseSignParams(configure), /quorum must be between 1 and the approver count \(2\)/)
  configure.set('quorum', '2')
  assert.match(describeSignRequest(parseSignParams(configure)), /2 of 2 approvers agree to each schedule/)
})

test('history names stipend events and the people behind them', () => {
  const roles = { stipends: details }
  assert.equal(historyActor('ScheduleProposed', { proposer: approver1, recipient: payee }), approver1)
  assert.equal(historyActor('ScheduleVote', { approver: approver2 }), approver2)
  assert.equal(eventLabel({ type: 'ScheduleVote', lane: 'stipends', decision: 'approved' }), 'Approver agreed to a schedule')
  assert.equal(eventLabel({ type: 'SchedulePaid', lane: 'stipends' }), 'Scheduled payment run')
  assert.equal(eventLabel({ type: 'StipendsConfigured', lane: 'stipends' }), 'Stipends: approvers assigned')
  assert.equal(actorRole({ type: 'ScheduleVote', lane: 'stipends', actor: approver2 }, program, roles), 'Approver 2')
  assert.equal(actorRole({ type: 'SchedulePaid', lane: 'stipends', actor: payee }, program, roles), 'Keeper')
  assert.equal(actorRole({ type: 'SchedulePaid', lane: 'stipends', actor: sponsor }, program, roles), 'Treasurer')
})

test('the sign page explains stipend calls and holds the ones Onyx would refuse', () => {
  assert.equal(stipendScheduleRefusal('PayDue', schedule, '1704300'), undefined)
  const waiting = { ...schedule, dueNow: false, nextDueHeight: '1704400' }
  assert.equal(
    stipendScheduleRefusal('PayDue', waiting, '1704300'),
    'Payment 2 of 3 is not due until block 1,704,400, 100 blocks from now (~6 min). Onyx refuses it until then.',
  )
  assert.match(stipendScheduleRefusal('PayDue', { ...schedule, status: 'pending' }) ?? '', /not approved yet/)
  assert.match(stipendScheduleRefusal('PayDue', { ...schedule, status: 'completed' }) ?? '', /is completed/)
  assert.match(stipendScheduleRefusal('ApproveSchedule', schedule) ?? '', /no longer takes votes/)
  assert.equal(stipendScheduleRefusal('ApproveSchedule', { ...schedule, status: 'pending' }), undefined)
  assert.equal(stipendScheduleRefusal('StopSchedule', schedule), undefined)
  assert.match(stipendScheduleRefusal('StopSchedule', { ...schedule, status: 'stopped' }) ?? '', /already stopped/)

  assert.equal(signArgumentLabel('scheduleID'), 'Schedule')
  assert.equal(formatSignArgumentValue('scheduleID', '2'), 'Schedule #2')
  assert.equal(formatSignArgumentValue('payments', '60'), '60 payments')
  assert.equal(formatSignArgumentValue('everyBlocks', '30'), '30 blocks (~2 min)')

  const propose = parseSignParams(new URL(buildSignUrl(prepare(submitItem(program, 'stipends', details), {
    recipient: payee, amount: '20000', every: '30', payments: '3', memo: 'Docs stipend',
  }))!).searchParams)
  const note = signGroupNote(propose)
  assert.match(note.text, /moves no money/)
  assert.equal(note.requestHref, '/treasury/teams/stipends?program=6&release=6')
  const vote = parseSignParams(new URL(buildSignUrl(prepare(voteSchedule(program, 'stipends', schedule, true)))!).searchParams)
  assert.match(signGroupNote(vote).text, /one vote covers every payment/)
})
