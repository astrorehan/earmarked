import assert from 'node:assert/strict'
import test from 'node:test'
import { MAX_INT64 } from '../lib/budget'
import { SANDBOX_LIMIT_ERRORS } from '../lib/sandbox'
import {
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
