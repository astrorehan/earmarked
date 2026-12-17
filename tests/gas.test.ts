import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { batchBudget, gasForMethod, maxDepositUgnot } from '../lib/gas'
import { gnokeyDepositSendCommand, DEPOSIT_SEND_GAS } from '../lib/deposit'
import { gasForCall } from '../lib/wallet'

type Step = { module: string; function: string; status: string; gas_used?: number; id: string }

function measured(file: string): Step[] {
  const evidence = JSON.parse(readFileSync(new URL(`../docs/evidence/${file}`, import.meta.url), 'utf8'))
  return (evidence.steps as Step[]).filter((step) => step.module !== 'bank' && step.status === 'ok' && step.gas_used)
}

test('every budget keeps a quarter of headroom over the gas each method burned on mainnet and Onyx', () => {
  const steps = [...measured('mainnet.json'), ...measured('release-6.json')]
  assert.ok(steps.length > 100, 'the evidence files list the showcase transactions')
  for (const step of steps) {
    const { gasWanted } = gasForMethod(step.function)
    assert.ok(
      gasWanted >= Math.ceil(step.gas_used! * 1.25),
      `${step.function} (${step.id}) burned ${step.gas_used} gas; its ${gasWanted} budget leaves under 25% headroom`,
    )
  }
})

test('the calls that ran out of budget on mainnet now fit: Return and a three-tier escalation Configure', () => {
  // Fund #4 Return burned 27,966,010 gas and Fund #1's escalation Configure 42,811,944 on mainnet (17 December 2026).
  assert.ok(gasForMethod('Return').gasWanted > 27_966_010 * 1.25)
  assert.ok(gasForMethod('Configure').gasWanted > 42_811_944 * 1.25)
})

test('storage deposit caps cover the largest deposit each kind of call locked on mainnet', () => {
  // Read from the StorageDepositEvent of each mainnet showcase receipt (17 December 2026).
  const largest: Record<string, number> = {
    Apply: 1_093_300, Submit: 842_000, CreateProgram: 830_800, AddPolicy: 816_400, Propose: 690_700,
    SubmitMilestone: 685_000, Configure: 660_500, SubmitExpense: 609_000, ProposeSchedule: 462_900, PayDue: 428_800,
    Open: 392_400, Fund: 290_600, Sweep: 290_600, DecidePartial: 20_600, ApprovePartial: 20_000, Veto: 19_600,
    Approve: 19_000, Review: 16_600, ApproveSchedule: 13_600, Vote: 12_600, Decide: 10_200, Settle: 5_900,
  }
  for (const [method, deposit] of Object.entries(largest)) {
    assert.ok(maxDepositUgnot(gasForMethod(method)) >= BigInt(deposit), `${method} locked ${deposit} ugnot`)
  }
})

test('fees pay 1.2 ugnot per 1,000 gas and the wallet signs with the shared budgets', () => {
  for (const method of ['Vote', 'Fund', 'Configure', 'PayDue', 'Withdraw', 'SomethingNew']) {
    const budget = gasForMethod(method)
    assert.equal(budget.gasFee * 1_000, budget.gasWanted * 1.2)
    assert.deepEqual(gasForCall({ method }), budget)
  }
  // Methods the evidence never measured get the large tier, not the small one.
  assert.equal(gasForMethod('SomethingNew').gasWanted, 48_000_000)
})

test('a batch budget is the sum of its calls, as signBatch sends it', () => {
  const methods = ['CreateProgram', 'AddPolicy', 'Configure', 'AddPolicy', 'Configure', 'Open']
  const budget = batchBudget(methods)
  assert.equal(budget.messageCount, 6)
  assert.equal(budget.gasWanted, String(24e6 + 24e6 + 64e6 + 24e6 + 64e6 + 24e6))
  assert.equal(budget.gasFeeUgnot, String(28_800 * 4 + 76_800 * 2))
  assert.equal(budget.maxStorageDepositUgnot, String(2_000_000 * 6))
  assert.equal(batchBudget(['Vote', 'Settle']).maxStorageDepositUgnot, '1000000')
})

test('a plain bank transfer to a deposit address pays a 0.01 GNOT fee for 2M gas', () => {
  assert.deepEqual(DEPOSIT_SEND_GAS, { gasFee: 10_000, gasWanted: 2_000_000 })
  const command = gnokeyDepositSendCommand({ to: 'g1cwkaxhv7hyjs9qmlvmpulqsywqmqdlw3nr40zz', release: 'mainnet' })
  assert.match(command, / -gas-fee 10000ugnot -gas-wanted 2000000 /)
  assert.doesNotMatch(command, /1000000ugnot -gas-wanted/)
})
