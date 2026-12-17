import assert from 'node:assert/strict'
import test from 'node:test'
import { parsePlanAmount } from '../lib/actions'
import { AMOUNT_COMMA_MESSAGE, compactAmount } from '../lib/budget'
import { parseSetupAmount } from '../lib/setup-plan'

// A judge following the suggested 0.1 GNOT donation may type it with a decimal comma. Stripping the comma once turned
// "0,10" into 10 GNOT, a hundred times the money, so every typed-amount path now refuses a comma outright.
const COMMA_INPUTS = ['0,1', '0,10', '1,25', '1,000', '0,5 GNOT']

test('typed amounts with a comma are refused, never guessed', () => {
  for (const input of COMMA_INPUTS) {
    assert.equal(compactAmount(input), null, input)
    assert.equal(parseSetupAmount(input, 'ugnot'), null, input)
    assert.equal(parseSetupAmount(input, 'ugnot', true), null, input)
    assert.equal(parseSetupAmount(input, 'uatom'), null, input)
    assert.equal(parsePlanAmount(input, 'ugnot'), null, input)
    assert.equal(parsePlanAmount(input, 'uatom'), null, input)
  }
  assert.match(AMOUNT_COMMA_MESSAGE, /dot for decimals/)
})

test('amounts with a dot still read exactly', () => {
  assert.equal(parseSetupAmount('0.10', 'ugnot'), '100000')
  assert.equal(parseSetupAmount('0.1', 'ugnot'), '100000')
  assert.equal(parseSetupAmount('1.25 GNOT', 'ugnot'), '1250000')
  assert.equal(parseSetupAmount(' 1500 ', 'ugnot'), '1500000000')
  assert.equal(parseSetupAmount('0', 'ugnot', true), '0')
  assert.equal(parsePlanAmount('0.10', 'ugnot'), '100000')
  assert.equal(compactAmount(' 0.1 GNOT '), '0.1GNOT')
})
