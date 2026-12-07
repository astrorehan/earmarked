import assert from 'node:assert/strict'
import test from 'node:test'
import { MAX_INT64, type Policy, type Program } from '../lib/budget'
import { SANDBOX_LIMIT_ERRORS } from '../lib/sandbox'
import {
  evaluatePolicySpend,
  formatGnotInput,
  initialSpendInput,
  parseSpendInput,
  PLAIN_SPEND_LIMITS,
  SPEND_LIMITS,
  spendLimitSentence,
} from '../lib/spending'
import { SPEND_LIMIT_LABELS } from '../lib/story'

test('PLAIN_SPEND_LIMITS mirrors plain-English labels and errors while leaving SPEND_LIMITS untouched', () => {
  assert.equal(SPEND_LIMITS.item_cap.label, 'Per item')
  assert.equal(SPEND_LIMITS.period_cap.label, 'Period budget left')
  assert.equal(SPEND_LIMITS.shared_balance.label, 'Shared funds left')
  assert.equal(SPEND_LIMITS.reserve_floor.label, 'After reserve floor')

  for (const key of Object.keys(SPEND_LIMIT_LABELS) as (keyof typeof SPEND_LIMIT_LABELS)[]) {
    assert.equal(PLAIN_SPEND_LIMITS[key].label, SPEND_LIMIT_LABELS[key])
    assert.equal(PLAIN_SPEND_LIMITS[key].error, SANDBOX_LIMIT_ERRORS[key])
  }
})

test('formatGnotInput formats ugnot values as plain GNOT input text', () => {
  assert.equal(formatGnotInput('150000'), '0.15')
  assert.equal(formatGnotInput('200000'), '0.20')
  assert.equal(formatGnotInput('250001'), '0.250001')
  assert.equal(formatGnotInput('200'), '0.0002')
  assert.equal(formatGnotInput('1000000'), '1.00')
  assert.equal(formatGnotInput('1234567890'), '1234.56789')
  assert.equal(formatGnotInput(MAX_INT64.toString()), '9223372036854.775807')
})

test('initialSpendInput converts valid ugnot URL params to GNOT and preserves invalid or raw inputs', () => {
  assert.equal(initialSpendInput(null, true), '0.20')
  assert.equal(initialSpendInput('150000', true), '0.15')
  assert.equal(initialSpendInput('250001', true), '0.250001')
  assert.equal(initialSpendInput('0', true), '0')
  assert.equal(initialSpendInput('invalid', true), 'invalid')
  assert.equal(initialSpendInput('', true), '')
  assert.equal(initialSpendInput((MAX_INT64 + 1n).toString(), true), (MAX_INT64 + 1n).toString())

  assert.equal(initialSpendInput(null, false), '200000')
  assert.equal(initialSpendInput('125', false), '125')
  assert.equal(initialSpendInput('invalid', false), 'invalid')
})

test('parseSpendInput validates GNOT and raw unit inputs into positive int64 strings', () => {
  assert.equal(parseSpendInput('0.15', true), '150000')
  assert.equal(parseSpendInput(' 0.250001 ', true), '250001')
  assert.equal(parseSpendInput('1', true), '1000000')
  assert.equal(parseSpendInput('0.000001', true), '1')
  assert.equal(parseSpendInput('9223372036854.775807', true), MAX_INT64.toString())

  for (const invalid of ['', '0', '0.00', '-1', 'abc', '0.0000001', '.5', '1.', '9223372036854.775808']) {
    assert.equal(parseSpendInput(invalid, true), null, `GNOT should reject ${JSON.stringify(invalid)}`)
  }

  assert.equal(parseSpendInput('125', false), '125')
  assert.equal(parseSpendInput(MAX_INT64.toString(), false), MAX_INT64.toString())
  for (const invalid of ['', '0', '0.5', '-1', 'invalid', (MAX_INT64 + 1n).toString()]) {
    assert.equal(parseSpendInput(invalid, false), null, `Raw should reject ${JSON.stringify(invalid)}`)
  }
})

test('spendLimitSentence capitalizes and avoids double punctuation', () => {
  assert.equal(spendLimitSentence('item cap exceeded'), 'Item cap exceeded.')
  assert.equal(spendLimitSentence('Exceeds the limit per request.'), 'Exceeds the limit per request.')
  assert.equal(spendLimitSentence('Already done!'), 'Already done!')
})

test('evaluatePolicySpend (release 5) chooses bindingConstraint by tightest room matching budget.gno', () => {
  const mkProgram = (generalAvailable: string, reserveFloor: string, otherEarmark = '0'): Program => {
    const maint: Policy = {
      lane: 'maintenance',
      path: 'gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/maintenance/v5',
      registered: true,
      itemCap: '300000',
      periodCap: '500000',
      used: '300000', // periodRoom = 200_000
      canBreachFloor: false,
      earmark: {
        earmark: 'maintenance',
        balance: { funded: '0', available: '0', reserved: '0', claimable: '0', paid: '0' },
        contributed: '0',
        donors: 0,
        refunded: '0',
        lapsed: '0',
        redeemable: false,
      },
    }
    const other: Policy = {
      lane: 'reimbursements',
      path: 'gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/reimbursements/v5',
      registered: true,
      itemCap: '300000',
      periodCap: '500000',
      used: '0',
      canBreachFloor: false,
      earmark: {
        earmark: 'reimbursements',
        balance: { funded: otherEarmark, available: otherEarmark, reserved: '0', claimable: '0', paid: '0' },
        contributed: otherEarmark,
        donors: otherEarmark === '0' ? 0 : 1,
        refunded: '0',
        lapsed: '0',
        redeemable: false,
      },
    }
    return {
      id: '1',
      release: '5',
      sponsor: 'g1sponsor',
      status: 'active',
      reserveFloor,
      startHeight: '100',
      issueEndHeight: '1000',
      periodBlocks: '300',
      maxHoldBlocks: '100',
      period: '0',
      activeReservations: '0',
      balance: { funded: generalAvailable, available: generalAvailable, reserved: '0', claimable: '0', paid: '0' },
      general: {
        earmark: '',
        balance: { funded: generalAvailable, available: generalAvailable, reserved: '0', claimable: '0', paid: '0' },
        contributed: generalAvailable,
        donors: 1,
        refunded: '0',
        lapsed: '0',
        redeemable: false,
      },
      policies: { maintenance: maint, reimbursements: other },
      policyList: [
        { ...maint, lane: 'maintenance' },
        { ...other, lane: 'reimbursements' },
      ],
    }
  }

  // itemCap=300k, periodRoom=200k, poolRoom=50k, amount=400k -> maxAllowed=50k, bindingConstraint=shared_balance
  const p1 = mkProgram('50000', '0')
  const r1 = evaluatePolicySpend(p1, p1.policies.maintenance, 400_000n)
  assert.equal(r1.allowed, false)
  assert.equal(r1.maxAllowed, 50_000n)
  assert.equal(r1.shortfall, 350_000n)
  assert.equal(r1.bindingConstraint, 'shared_balance')

  // Same tightest poolRoom=50k, but rawAvailable=150k (floor=100k), elsewhereEarmarked=300k:
  // amount=400k (> 150k, <= 450k) -> earmarked_elsewhere even though amount > itemCap!
  const p2 = mkProgram('150000', '100000', '300000')
  const r2 = evaluatePolicySpend(p2, p2.policies.maintenance, 400_000n)
  assert.equal(r2.maxAllowed, 50_000n)
  assert.equal(r2.bindingConstraint, 'earmarked_elsewhere')

  // amount=120k (<= 150k rawAvailable) -> reserve_floor
  const r3 = evaluatePolicySpend(p2, p2.policies.maintenance, 120_000n)
  assert.equal(r3.maxAllowed, 50_000n)
  assert.equal(r3.bindingConstraint, 'reserve_floor')

  // Ties favor item_cap, then period_cap, then pool
  const pTie = mkProgram('200000', '0')
  const tiePolicy: Policy = { ...pTie.policies.maintenance, itemCap: '200000', periodCap: '200000', used: '0' }
  assert.equal(evaluatePolicySpend(pTie, tiePolicy, 250_000n).bindingConstraint, 'item_cap')

  const periodTiePolicy: Policy = { ...pTie.policies.maintenance, itemCap: '300000', periodCap: '200000', used: '0' }
  assert.equal(evaluatePolicySpend(pTie, periodTiePolicy, 350_000n).bindingConstraint, 'period_cap')

  // Release-5 treasury overrides remain intact
  const exitPolicy: Policy = { ...p1.policies.maintenance, pendingCapsETA: '200' }
  const rExit = evaluatePolicySpend(p1, exitPolicy, 10_000n)
  assert.equal(rExit.allowed, false)
  assert.equal(rExit.maxAllowed, 0n)
  assert.equal(rExit.bindingConstraint, 'exit_window')
})
