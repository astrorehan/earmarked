import assert from 'node:assert/strict'
import test from 'node:test'
import { aggregateLedger, assertEarmarkConserved, checkLaneSpend } from '../lib/earmark-model'
import { buildGuidedDemo } from '../lib/guided-demo'

test('the guide protects both the emergency reserve and the donation, then settles every coin', () => {
  const { opening, funded, request, bill, paid, settled, donorRefund, sponsorRefund } = buildGuidedDemo()
  for (const fund of [opening, funded, paid, settled]) assertEarmarkConserved(fund)
  assert.equal(aggregateLedger(opening).available, 600_000n)
  assert.equal(aggregateLedger(funded).available, 900_000n)
  assert.equal(request.amount, 700_000n)
  assert.equal(request.bindingConstraint, 'earmarked_elsewhere')
  assert.equal(request.maxAllowed, 500_000n)
  assert.equal(checkLaneSpend(funded, 'maintenance', 510_000n).bindingConstraint, 'reserve_floor')
  assert.equal(checkLaneSpend(funded, 'maintenance', 500_000n).allowed, true)

  assert.equal(bill.fromEarmark, 200_000n)
  assert.equal(bill.fromGeneral, 0n)
  assert.equal(paid.general.ledger.available, opening.general.ledger.available)
  assert.equal(aggregateLedger(paid).available, 700_000n)
  assert.equal(donorRefund, 100_000n)
  assert.equal(sponsorRefund, 600_000n)
  assert.equal(settled.status, 'closed')
  assert.equal(aggregateLedger(settled).paid, bill.amount + sponsorRefund + donorRefund)
  assert.equal(aggregateLedger(settled).paid, aggregateLedger(funded).funded)
})
