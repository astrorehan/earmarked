import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SetupWizard } from '../components/treasury/setup-wizard'
import { createProgram } from '../lib/actions'
import { MAX_INT64, realms } from '../lib/budget'
import { blocksForDuration, DAY_SECONDS } from '../lib/fund-presets'
import { gasForMethod, maxDepositUgnot } from '../lib/gas'
import {
  buildSetupCalls,
  cloneTemplatePlan,
  createBlankTeam,
  daysToBlocks,
  estimateSetupBatchBudget,
  parseAddressList,
  parseSetupAmount,
  predictNextProgramId,
  SETUP_TEMPLATES,
  validateSetupPlan,
  type SetupPlan,
  type SetupTemplateId,
} from '../lib/setup-plan'

// Valid bech32 g1 addresses (taken from existing test suites).
const A1 = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const A2 = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const A3 = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const A4 = 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8'
const A5 = 'g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7'
const A6 = 'g1774whqzhz722ul0zypu5gv7j9ud76eydg8w9wt'
const A7 = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const A8 = 'g1nt6v2ymztws9fqgqehx6u0jcvhjhtr8lvjynzm'

const v6 = realms('6')

function populateTemplate(id: SetupTemplateId): SetupPlan {
  const plan = cloneTemplatePlan(id)
  plan.teams = plan.teams.map((team) => {
    switch (team.kind) {
      case 'maintenance':
        return { ...team, coordinator: A1, reviewers: [A2, A3, A4] }
      case 'reimbursements':
        return { ...team, clerk: A1, financeOfficer: A2 }
      case 'escalation':
        return {
          ...team,
          requester: A1,
          pettyApprover: A2,
          financeOfficer: A3,
          reviewers: [A4, A5, A6],
        }
      case 'optimistic':
        return { ...team, proposer: A7, guardian1: A2, guardian2: A8 }
      case 'open_grants':
        return { ...team, reviewers: [A2, A3, A4] }
      case 'stipends':
        return { ...team, approvers: [A2, A3, A4] }
    }
  })
  return plan
}

test('predictNextProgramId increments non-negative int64 ids and rejects invalid values', () => {
  assert.equal(predictNextProgramId('0'), '1')
  assert.equal(predictNextProgramId('5'), '6')
  assert.equal(predictNextProgramId(' 42 '), '43')
  assert.throws(() => predictNextProgramId('-1'), /non-negative integer/)
  assert.throws(() => predictNextProgramId('abc'), /non-negative integer/)
  assert.throws(() => predictNextProgramId(MAX_INT64.toString()), /limit reached/)
})

test('daysToBlocks converts days via blocksForDuration and preserves 0 when allowZero is true', () => {
  assert.equal(daysToBlocks(1, '6'), blocksForDuration(DAY_SECONDS, '6', { min: '1', max: '2147483647' }))
  assert.equal(daysToBlocks(30, '6'), blocksForDuration(30 * DAY_SECONDS, '6', { min: '1', max: '2147483647' }))
  assert.equal(daysToBlocks(0, '6'), null)
  assert.equal(daysToBlocks(0, '6', { allowZero: true }), '0')
  assert.equal(daysToBlocks(-5, '6', { allowZero: true }), null)
  assert.equal(daysToBlocks(Number.NaN, '6'), null)
})

test('parseAddressList handles commas, newlines, spaces, and semicolons', () => {
  assert.deepEqual(
    parseAddressList(`${A1}, ${A2}\n${A3};  ${A4}\t`),
    [A1, A2, A3, A4],
  )
  assert.deepEqual(parseAddressList('   '), [])
})

test('parseSetupAmount converts GNOT decimals to ugnot and validates non-ugnot integers', () => {
  assert.equal(parseSetupAmount('1.5', 'ugnot'), '1500000')
  assert.equal(parseSetupAmount('0.05 GNOT', 'ugnot'), '50000')
  assert.equal(parseSetupAmount('0', 'ugnot', true), '0')
  assert.equal(parseSetupAmount('0', 'ugnot', false), null)
  assert.equal(parseSetupAmount('1.1234567', 'ugnot'), null)
  assert.equal(parseSetupAmount('250', 'uother'), '250')
  assert.equal(parseSetupAmount('1.5', 'uother'), null)
})

test('SETUP_TEMPLATES includes all 6 templates in wizard order and builds exact release 6 calls', () => {
  assert.deepEqual(
    SETUP_TEMPLATES.map((t) => t.id),
    [
      'hackathon-prize-pool',
      'hackathon-team',
      'oss-project-budget',
      'gno-grant-program',
      'open-micro-grants',
      'sub-dao-ai-agent',
    ],
  )
  const expectedCounts: Record<SetupTemplateId, number> = {
    'hackathon-prize-pool': 6,
    'hackathon-team': 6,
    'oss-project-budget': 6,
    'gno-grant-program': 6,
    'open-micro-grants': 4,
    'sub-dao-ai-agent': 6,
  }

  for (const template of SETUP_TEMPLATES) {
    const plan = populateTemplate(template.id)
    const validation = validateSetupPlan(plan, '6')
    assert.equal(validation.valid, true, `${template.id} failed validation: ${JSON.stringify(validation.errors)}`)

    const built = buildSetupCalls(plan, '6', '6')
    const teamCount = plan.teams.length
    assert.equal(built.calls.length, expectedCounts[template.id], `${template.id} call count`)
    assert.equal(built.calls.length, 1 + teamCount * 2 + 1)
    assert.equal(built.opensFund, true)
    assert.equal(built.predictedProgramId, '6')

    // Call 0: CreateProgram
    assert.equal(built.calls[0].realm, v6.treasury)
    assert.equal(built.calls[0].method, 'CreateProgram')
    assert.equal(built.calls[0].release, '6')
    assert.equal(built.calls[0].args[0], plan.title)
    assert.equal(built.calls[0].args[1], 'ugnot')

    // Next N calls: AddPolicy
    for (let i = 0; i < teamCount; i++) {
      const addCall = built.calls[1 + i]
      assert.equal(addCall.realm, v6.treasury)
      assert.equal(addCall.method, 'AddPolicy')
      assert.equal(addCall.program, '6')
      assert.equal(addCall.args[0], '6')
      assert.equal(addCall.args[1], plan.teams[i].lane)
    }

    // Next N calls: Configure on each policy realm
    for (let i = 0; i < teamCount; i++) {
      const cfgCall = built.calls[1 + teamCount + i]
      assert.equal(cfgCall.method, 'Configure')
      assert.equal(cfgCall.program, '6')
      assert.equal(cfgCall.args[0], '6')
      assert.equal(cfgCall.args[1], plan.teams[i].lane)
    }

    // Last call: Open with initial deposit
    const openCall = built.calls.at(-1)!
    assert.equal(openCall.realm, v6.treasury)
    assert.equal(openCall.method, 'Open')
    assert.deepEqual(openCall.args, ['6'])
    assert.equal(openCall.denom, 'ugnot')
    assert.equal(openCall.amount, parseSetupAmount(plan.initialDeposit!, 'ugnot'))

    // Budget calculation: the same per-call budgets signBatch sends to Adena
    assert.equal(built.budget.messageCount, built.calls.length)
    assert.equal(
      built.budget.maxStorageDepositUgnot,
      built.calls.reduce((sum, call) => sum + maxDepositUgnot(gasForMethod(call.method)), 0n).toString(),
    )
    assert.equal(
      built.budget.gasFeeUgnot,
      built.calls.reduce((sum, call) => sum + BigInt(gasForMethod(call.method).gasFee), 0n).toString(),
    )
    assert.equal(built.budget.openingDepositRaw, openCall.amount)
  }
})

test('exact call arguments for hackathon-prize-pool, sub-dao-ai-agent, and draft mode', () => {
  const hackathon = populateTemplate('hackathon-prize-pool')
  const built = buildSetupCalls(hackathon, '9', '6')

  // CreateProgram(title, asset, reserveFloor, periodBlocks, issueBlocks, maxHold, govDelay)
  assert.deepEqual(built.calls[0].args, [
    'Hackathon prize pool',
    'ugnot',
    '0',
    daysToBlocks(90, '6'),
    daysToBlocks(210, '6'),
    daysToBlocks(14, '6'),
    daysToBlocks(1, '6', { allowZero: true }),
  ])
  // AddPolicy: applications (open_grants) + milestones (maintenance)
  assert.deepEqual(built.calls[1].args, ['9', 'applications', v6.openGrants, '5000000', '1000000', 'false'])
  assert.deepEqual(built.calls[2].args, ['9', 'milestones', v6.maintenance, '10000000', '5000000', 'false'])
  // Configure: open_grants + maintenance
  assert.equal(built.calls[3].realm, v6.openGrants)
  assert.deepEqual(built.calls[3].args, ['9', 'applications', `${A2},${A3},${A4}`, '2', '25', daysToBlocks(14, '6')])
  assert.equal(built.calls[4].realm, v6.maintenance)
  assert.deepEqual(built.calls[4].args, ['9', 'milestones', A1, `${A2},${A3},${A4}`, '2'])
  // Open
  assert.deepEqual(built.calls[5], {
    realm: v6.treasury,
    method: 'Open',
    args: ['9'],
    amount: '5000000',
    denom: 'ugnot',
    release: '6',
    program: '9',
  })

  // Sub-DAO + AI Agent exact Configure calls (escalation + optimistic)
  const subDao = populateTemplate('sub-dao-ai-agent')
  const subDaoBuilt = buildSetupCalls(subDao, '12', '6')
  assert.equal(subDaoBuilt.calls[3].realm, v6.escalation)
  assert.deepEqual(subDaoBuilt.calls[3].args, [
    '12',
    'operations',
    A1,
    A2,
    A3,
    `${A4},${A5},${A6}`,
    '2',
    '100000',
    '400000',
  ])
  assert.equal(subDaoBuilt.calls[4].realm, v6.optimistic)
  assert.deepEqual(subDaoBuilt.calls[4].args, [
    '12',
    'agent',
    A7,
    A2,
    A8,
    daysToBlocks(1, '6', { min: '2' }),
  ])

  // Draft mode (initialDeposit = '0') omits Open
  const draftPlan: SetupPlan = { ...hackathon, initialDeposit: '0' }
  const draftBuilt = buildSetupCalls(draftPlan, '10', '6')
  assert.equal(draftBuilt.opensFund, false)
  assert.equal(draftBuilt.calls.length, 5)
  assert.equal(draftBuilt.calls.some((c) => c.method === 'Open'), false)
  assert.equal(draftBuilt.budget.openingDepositRaw, '0')
})

test('exact call arguments for hackathon-team (expenses reimbursements + prize split stipends)', () => {
  const teamFund = populateTemplate('hackathon-team')
  const built = buildSetupCalls(teamFund, '11', '6')

  assert.equal(built.calls.length, 6)
  assert.deepEqual(built.calls[0].args, [
    'Hackathon team fund',
    'ugnot',
    '0',
    daysToBlocks(30, '6'),
    daysToBlocks(120, '6'),
    daysToBlocks(7, '6'),
    daysToBlocks(1, '6', { allowZero: true }),
  ])
  assert.deepEqual(built.calls[1].args, ['11', 'expenses', v6.reimbursements, '1000000', '500000', 'false'])
  assert.deepEqual(built.calls[2].args, ['11', 'prize', v6.stipends, '3000000', '1000000', 'false'])
  assert.equal(built.calls[3].realm, v6.reimbursements)
  assert.deepEqual(built.calls[3].args, ['11', 'expenses', A1, A2])
  assert.equal(built.calls[4].realm, v6.stipends)
  assert.deepEqual(built.calls[4].args, ['11', 'prize', `${A2},${A3},${A4}`, '2'])
  assert.deepEqual(built.calls[5], {
    realm: v6.treasury,
    method: 'Open',
    args: ['11'],
    amount: '1000000',
    denom: 'ugnot',
    release: '6',
    program: '11',
  })
})

test('validateSetupPlan catches fund basics and cap validation errors inline', () => {
  const base = populateTemplate('oss-project-budget')

  // Bad title
  const emptyTitle = validateSetupPlan({ ...base, title: '   ' }, '6')
  assert.equal(emptyTitle.valid, false)
  assert.ok(emptyTitle.basicsErrors.title)

  const badCharTitle = validateSetupPlan({ ...base, title: 'Fund | bad' }, '6')
  assert.ok(badCharTitle.basicsErrors.title)

  const longTitle = validateSetupPlan({ ...base, title: 'a'.repeat(81) }, '6')
  assert.ok(longTitle.basicsErrors.title)

  // GRC20 with positive initialDeposit refused
  const grc20Open = validateSetupPlan({
    ...base,
    asset: 'grc20:t1234567890abcdef12345678',
    reserveFloor: '0',
    initialDeposit: '100',
    teams: base.teams.map((t) => ({ ...t, periodCap: '100', itemCap: '50' })),
  }, '6')
  assert.ok(grc20Open.basicsErrors.initialDeposit)

  // GRC20 as draft (initialDeposit = '0') succeeds
  const grc20Draft = validateSetupPlan({
    ...base,
    asset: 'grc20:t1234567890abcdef12345678',
    reserveFloor: '0',
    initialDeposit: '0',
    teams: base.teams.map((t) => ({ ...t, periodCap: '100', itemCap: '50' })),
  }, '6')
  assert.equal(grc20Draft.valid, true)

  // Negative reserveFloor / zero durations
  const badTiming = validateSetupPlan({ ...base, reserveFloor: '-1', periodDays: 0, issueDays: 0, maxHoldDays: 0, govDelayDays: -1 }, '6')
  assert.ok(badTiming.basicsErrors.reserveFloor)
  assert.ok(badTiming.basicsErrors.periodDays)
  assert.ok(badTiming.basicsErrors.issueDays)
  assert.ok(badTiming.basicsErrors.maxHoldDays)
  assert.ok(badTiming.basicsErrors.govDelayDays)

  // Zero teams / > 8 teams
  assert.ok(validateSetupPlan({ ...base, teams: [] }, '6').teamsErrors.teams)
  const nineTeams = Array.from({ length: 9 }, (_, i) => ({
    lane: `team${i + 1}`,
    kind: 'reimbursements' as const,
    periodCap: '1',
    itemCap: '0.5',
    canBreachFloor: false,
    clerk: A1,
    financeOfficer: A2,
  }))
  assert.ok(validateSetupPlan({ ...base, teams: nineTeams }, '6').teamsErrors.teams)

  // Reserved lane name & duplicate lane names
  const reserved = validateSetupPlan({
    ...base,
    teams: [
      { ...base.teams[0], lane: 'general' },
      { ...base.teams[1], lane: 'donor' },
    ],
  }, '6')
  assert.ok(reserved.teamsErrors['teams.0.lane'])
  assert.ok(reserved.teamsErrors['teams.1.lane'])

  const duplicate = validateSetupPlan({
    ...base,
    teams: [
      { ...base.teams[0], lane: 'core' },
      { ...base.teams[1], lane: 'core' },
    ],
  }, '6')
  assert.ok(duplicate.teamsErrors['teams.1.lane'])

  // itemCap > periodCap
  const badCaps = validateSetupPlan({
    ...base,
    teams: [{ ...base.teams[0], periodCap: '1', itemCap: '2' }, base.teams[1]],
  }, '6')
  assert.match(badCaps.teamsErrors['teams.0.itemCap'], /fit within/)
})

test('validateSetupPlan catches role, quorum, and window errors for every policy kind', () => {
  // Maintenance: coordinator in reviewers, duplicate reviewers, quorum > reviewers
  const maintBase = populateTemplate('oss-project-budget')
  const maintTeam = maintBase.teams[0]
  assert.equal(maintTeam.kind, 'maintenance')
  const badMaint = validateSetupPlan({
    ...maintBase,
    teams: [
      { ...maintTeam, coordinator: A1, reviewers: [A1, A2], quorum: 3 },
      { kind: 'reimbursements', lane: 'reimbursements', periodCap: '1', itemCap: '0.5', canBreachFloor: false, clerk: A1, financeOfficer: A1 },
    ],
  }, '6')
  assert.match(badMaint.teamsErrors['teams.0.reviewers'], /coordinator cannot also be a reviewer/i)
  assert.match(badMaint.teamsErrors['teams.0.quorum'], /between 2 and 2/)
  assert.match(badMaint.teamsErrors['teams.1.financeOfficer'], /different address/)

  // Escalation: overlapping roles and tier limits
  const escBase = populateTemplate('sub-dao-ai-agent')
  const escTeam = escBase.teams[0]
  const optTeam = escBase.teams[1]
  assert.equal(escTeam.kind, 'escalation')
  assert.equal(optTeam.kind, 'optimistic')
  const badEsc = validateSetupPlan({
    ...escBase,
    teams: [
      {
        ...escTeam,
        requester: A1,
        pettyApprover: A1,
        financeOfficer: A2,
        reviewers: [A2, A3],
        quorum: 3,
        pettyLimit: '0.5',
        standardLimit: '0.5',
      },
      {
        ...optTeam,
        proposer: A1,
        guardian1: A1,
        guardian2: A1,
        challengeDays: 3, // equals maxHoldDays=3 -> no 2-block settlement buffer
      },
    ],
  }, '6')
  assert.ok(badEsc.teamsErrors['teams.0.pettyApprover'])
  assert.match(badEsc.teamsErrors['teams.0.reviewers'], /finance approver cannot also be/i)
  assert.ok(badEsc.teamsErrors['teams.0.quorum'])
  assert.match(badEsc.teamsErrors['teams.0.standardLimit'], /larger than Tier 1/)
  assert.ok(badEsc.teamsErrors['teams.1.guardian1'])
  assert.ok(badEsc.teamsErrors['teams.1.guardian2'])
  assert.match(badEsc.teamsErrors['teams.1.challengeDays'], /leave room/)

  // Open grants: quorum > reviewers, maxOpen > 50, maxHoldDays > fund maxHoldDays
  const ogBase = populateTemplate('open-micro-grants')
  const ogTeam = ogBase.teams[0]
  assert.equal(ogTeam.kind, 'open_grants')
  const badOg = validateSetupPlan({
    ...ogBase,
    teams: [
      {
        ...ogTeam,
        reviewers: [A2, A2],
        quorum: 3,
        maxOpen: 51,
        maxHoldDays: 30, // > fund maxHoldDays of 7
      },
    ],
  }, '6')
  assert.match(badOg.teamsErrors['teams.0.reviewers'], /different address/)
  assert.ok(badOg.teamsErrors['teams.0.quorum'])
  assert.ok(badOg.teamsErrors['teams.0.maxOpen'])
  assert.ok(badOg.teamsErrors['teams.0.maxHoldDays'])

  assert.throws(() => buildSetupCalls(badOg ? { ...ogBase, teams: [{ ...ogTeam, maxOpen: 51 }] } : ogBase, '6', '6'))
  assert.throws(() => buildSetupCalls(ogBase, '0', '6'), /positive integer/)
})

test('the same plan builds for Gno.land mainnet: same realms and order, mainnet calls and mainnet block counts', () => {
  const plan = populateTemplate('hackathon-prize-pool')
  assert.equal(validateSetupPlan(plan, 'mainnet').valid, true)
  const mainnet = buildSetupCalls(plan, '6', 'mainnet')
  const testnet = buildSetupCalls(plan, '6', '6')
  assert.deepEqual(
    mainnet.calls.map(({ realm, method }) => `${method} ${realm}`),
    testnet.calls.map(({ realm, method }) => `${method} ${realm}`),
  )
  assert.ok(mainnet.calls.every((call) => call.release === 'mainnet'))
  assert.ok(testnet.calls.every((call) => call.release === '6'))
  // The same 90 days is fewer of the slower mainnet blocks.
  assert.equal(mainnet.calls[0].args[3], daysToBlocks(90, 'mainnet'))
  assert.equal(daysToBlocks(1, 'mainnet'), '22041')
  assert.equal(daysToBlocks(1, '6'), '23352')
  assert.notEqual(mainnet.calls[0].args[3], testnet.calls[0].args[3])
  assert.match(mainnet.summaryLines.join('\n'), /Gno\.land mainnet/)
})

test('createBlankTeam generates unique lane slugs and estimateSetupBatchBudget handles empty/open calls', () => {
  const t1 = createBlankTeam('maintenance', ['maintenance'], 7)
  assert.equal(t1.lane, 'maintenance-2')
  const t2 = createBlankTeam('open_grants', ['grants', 'grants-2'], 14)
  assert.equal(t2.lane, 'grants-3')
  assert.equal(estimateSetupBatchBudget([]).messageCount, 0)
})

test('createProgram routes release 6 to the setup wizard and keeps older releases on ActionDialog', () => {
  assert.equal(createProgram('mainnet').setupWizard, 'mainnet')
  assert.equal(createProgram('6').setupWizard, '6')
  assert.equal(createProgram('5').setupWizard, undefined)
  assert.equal(createProgram('4').setupWizard, undefined)
  assert.equal(createProgram('3').setupWizard, undefined)
  assert.equal(createProgram('2').setupWizard, undefined)
})

test('SetupWizard renders for guests with all 6 templates, one short line each, and no jargon', () => {
  const html = renderToStaticMarkup(createElement(SetupWizard, { onClose: () => {} }))
  const icons = [...html.matchAll(/class="medallion-face">(<svg.*?<\/svg>)/g)]
  assert.equal(new Set(icons.map(([, svg]) => svg)).size, SETUP_TEMPLATES.length)
  assert.match(html, /Create a fund/)
  assert.match(html, /Hackathon prize pool/)
  assert.match(html, /Hackathon team fund/)
  assert.match(html, /Open-source project budget/)
  assert.match(html, /Gno Grant Program/)
  assert.match(html, /Open Micro-Grants Pool/)
  assert.match(html, /Sub-DAO \+ AI Agent/)
  for (const template of SETUP_TEMPLATES) {
    assert.ok(template.summary.length <= 45, `${template.id} keeps its card to one short line`)
    assert.ok(html.includes(template.summary))
  }
  assert.doesNotMatch(html, /ugnot/i)
  assert.doesNotMatch(html, /Dana Darurat/i)
  assert.doesNotMatch(html, /\blane\b/i)
})

test('a stipends team joins the one-signature setup with its approvers and quorum', () => {
  const plan = populateTemplate('gno-grant-program')
  const team = createBlankTeam('stipends', plan.teams.map(({ lane }) => lane), plan.maxHoldDays)
  assert.equal(team.lane, 'stipends')
  plan.teams.push(team)
  const invalid = validateSetupPlan(plan, '6')
  assert.equal(invalid.valid, false)
  assert.match(invalid.errors['teams.2.approvers'] ?? '', /approver/)

  if (team.kind !== 'stipends') throw new Error('expected a stipends team')
  team.approvers = [A5, A6]
  team.quorum = 3
  assert.match(validateSetupPlan(plan, '6').errors['teams.2.quorum'] ?? '', /between 1 and 2/)
  team.quorum = 2
  const built = buildSetupCalls(plan, '8', '6')
  const add = built.calls.find((call) => call.method === 'AddPolicy' && call.args[1] === 'stipends')
  assert.equal(add?.args[2], v6.stipends)
  const configure = built.calls.find((call) => call.realm === v6.stipends)
  assert.deepEqual(configure?.args, ['8', 'stipends', `${A5},${A6}`, '2'])
  assert.ok(built.summaryLines.some((line) => line.includes('2 of 2 approvers agree to each schedule')))
})
