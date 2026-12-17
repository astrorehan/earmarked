import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ActionDialog } from '../components/treasury/dialogs'
import { createProgram, readFields, type Field } from '../lib/actions'
import { blocksForSeconds, formatBlocksDuration, secondsPerBlock } from '../lib/budget'
import { NETWORKS } from '../lib/network'
import {
  blocksForDuration,
  DAY_SECONDS,
  DURATION_CHIPS,
  durationChipOptions,
  formatBlocksPreview,
  FUND_PRESETS,
  fundPresetValues,
  isCreateFundAction,
} from '../lib/fund-presets'

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'

test('FUND_PRESETS defines the three expected fund presets with team hints', () => {
  assert.deepEqual(
    FUND_PRESETS.map((preset) => preset.label),
    ['Gno Grant Program', 'Sub-DAO + AI Agent', 'Open Micro-Grants Pool'],
  )
  for (const preset of FUND_PRESETS) {
    assert.ok(preset.nextTeamsHint.length > 0)
    assert.ok(preset.issueDays >= preset.periodDays)
    assert.ok(preset.periodDays >= preset.maxHoldDays)
  }
})

test('isCreateFundAction identifies CreateProgram across releases and rejects other actions', () => {
  for (const release of ['2', '3', '4', '5', '6'] as const) {
    assert.equal(isCreateFundAction(createProgram(release)), true)
  }
  assert.equal(
    isCreateFundAction({ title: 'Add money', fields: [{ name: 'amount', label: 'Amount', kind: 'amount' }] }),
    false,
  )
})

test('fundPresetValues populates only fields present in the release and passes validation', () => {
  const v5 = createProgram('5')
  const v5FieldNames = new Set(v5.fields!.map((field) => field.name))

  for (const preset of FUND_PRESETS) {
    const values = fundPresetValues(preset, v5.fields!, '5')
    for (const key of Object.keys(values)) {
      assert.ok(v5FieldNames.has(key), `unexpected key ${key}`)
    }
    const keys = Object.keys(values)
    assert.ok(keys.indexOf('asset') < keys.indexOf('reserveFloor'))
    assert.equal(values.periodBlocks, blocksForSeconds(preset.periodDays * DAY_SECONDS, '5'))
    assert.equal(values.issueBlocks, blocksForSeconds(preset.issueDays * DAY_SECONDS, '5'))
    assert.equal(values.holdBlocks, blocksForSeconds(preset.maxHoldDays * DAY_SECONDS, '5'))
    assert.equal(values.govDelay, blocksForSeconds(preset.govDelayDays * DAY_SECONDS, '5'))

    const form = new FormData()
    for (const field of v5.fields!) {
      form.set(field.name, values[field.name] ?? field.defaultValue ?? '')
    }
    const call = v5.prepare(readFields(form, v5.fields!))
    assert.equal(call.method, 'CreateProgram')
  }

  // Release 3 has no asset or govDelay fields; presets must omit them.
  const v3 = createProgram('3')
  const v3Values = fundPresetValues(FUND_PRESETS[0], v3.fields!, '3')
  assert.equal('asset' in v3Values, false)
  assert.equal('govDelay' in v3Values, false)
  assert.equal(v3Values.reserveFloor, '100000')
  assert.equal(v3Values.holdBlocks, blocksForSeconds(14 * DAY_SECONDS, '3'))

  // Release 2 has no title, asset, reserveFloor, or govDelay fields.
  const v2 = createProgram('2')
  const v2Values = fundPresetValues(FUND_PRESETS[1], v2.fields!, '2')
  assert.deepEqual(Object.keys(v2Values).sort(), ['holdBlocks', 'issueBlocks', 'periodBlocks'])

  // Also supports actions that name the hold field `maxHold`.
  const maxHoldFields: Field[] = [
    { name: 'periodBlocks', label: 'Period', kind: 'blocks', max: '1000000' },
    { name: 'issueBlocks', label: 'Intake', kind: 'blocks', max: '5000000' },
    { name: 'maxHold', label: 'Max hold', kind: 'blocks', max: '500000' },
  ]
  const maxHoldValues = fundPresetValues(FUND_PRESETS[0], maxHoldFields, '6')
  assert.equal(maxHoldValues.maxHold, blocksForSeconds(14 * DAY_SECONDS, '6'))
  assert.equal('holdBlocks' in maxHoldValues, false)
})

test('fund presets on mainnet keep the same days in fewer, slower Gno.land blocks', () => {
  const mainnet = createProgram('mainnet')
  const testnet = createProgram('6')
  for (const preset of FUND_PRESETS) {
    const onMainnet = fundPresetValues(preset, mainnet.fields!, 'mainnet')
    const onTestnet = fundPresetValues(preset, testnet.fields!, '6')
    assert.equal(onMainnet.periodBlocks, blocksForSeconds(preset.periodDays * DAY_SECONDS, 'mainnet'))
    assert.equal(onMainnet.holdBlocks, blocksForSeconds(preset.maxHoldDays * DAY_SECONDS, 'mainnet'))
    assert.ok(BigInt(onMainnet.periodBlocks) < BigInt(onTestnet.periodBlocks))
    assert.ok(BigInt(onMainnet.issueBlocks) < BigInt(onTestnet.issueBlocks))
  }
})

test('blocksForDuration and durationChipOptions compute Onyx blocks and clamp to field max', () => {
  assert.deepEqual(
    DURATION_CHIPS.map((chip) => chip.label),
    ['1 day', '7 days', '30 days'],
  )

  const unclamped = durationChipOptions('5', { max: '2147483647' })
  assert.deepEqual(
    unclamped.map((option) => ({ label: option.label, blocks: option.blocks, clamped: option.clamped })),
    [
      { label: '1 day', blocks: blocksForSeconds(1 * DAY_SECONDS, '5'), clamped: false },
      { label: '7 days', blocks: blocksForSeconds(7 * DAY_SECONDS, '5'), clamped: false },
      { label: '30 days', blocks: blocksForSeconds(30 * DAY_SECONDS, '5'), clamped: false },
    ],
  )

  // Tight max clamps every chip so it never exceeds field.max.
  const tight = durationChipOptions('5', { max: '300' })
  for (const option of tight) {
    assert.equal(option.blocks, '300')
    assert.equal(option.clamped, true)
    assert.ok(BigInt(option.blocks) <= 300n)
  }

  // Mid-range max leaves 1 day unclamped and clamps 7 days and 30 days.
  const mid = durationChipOptions('5', { max: '50000' })
  assert.equal(mid[0].clamped, false)
  assert.equal(mid[0].blocks, blocksForSeconds(1 * DAY_SECONDS, '5'))
  assert.equal(mid[1].clamped, true)
  assert.equal(mid[1].blocks, '50000')
  assert.equal(mid[2].clamped, true)
  assert.equal(mid[2].blocks, '50000')

  // Respects min while still never exceeding max.
  assert.equal(blocksForDuration(60, '5', { min: '100', max: '500' }), '100')
  assert.equal(blocksForDuration(60, '5', { min: '600', max: '500' }), '500')

  // A mainnet day is fewer blocks, so its chip clamps later.
  assert.equal(durationChipOptions('mainnet', { max: '2147483647' })[0].blocks, '22041')
  assert.equal(durationChipOptions('mainnet', { max: '22041' })[0].clamped, false)
  assert.equal(durationChipOptions('5', { max: '22041' })[0].clamped, true)
})

test('formatBlocksPreview reports Onyx duration and zero-delay copy cleanly', () => {
  const oneDay = blocksForSeconds(DAY_SECONDS, '6')
  assert.equal(
    formatBlocksPreview(oneDay, '6'),
    `${formatBlocksDuration(oneDay, '6')} at ~${secondsPerBlock('6')}s/block`,
  )
  assert.equal(formatBlocksPreview(oneDay, '6'), '~1.0 days at ~3.7s/block')
  assert.equal(formatBlocksPreview(blocksForSeconds(DAY_SECONDS, 'mainnet'), 'mainnet'), '~1.0 days at ~3.92s/block')
  assert.equal(formatBlocksPreview('0', '6', false), undefined)
  assert.equal(formatBlocksPreview('0', '6', true), 'No delay (0 blocks)')
  assert.equal(formatBlocksPreview('', '6'), undefined)
})

test('ActionDialog renders fund presets and duration chips for CreateProgram', () => {
  const markup = renderToStaticMarkup(createElement(ActionDialog, {
    action: createProgram('5'),
    account: { address: sponsor, chainId: NETWORKS.testnet.chainId },
    release: '5',
    onComplete: () => {},
    onClose: () => {},
  }))
  assert.match(markup, /Fund presets/)
  assert.match(markup, /Gno Grant Program/)
  assert.match(markup, /Sub-DAO \+ AI Agent/)
  assert.match(markup, /Open Micro-Grants Pool/)
  assert.match(markup, /1 day/)
  assert.match(markup, /7 days/)
  assert.match(markup, /30 days/)
  assert.match(markup, /No delay \(0 blocks\)/)
})
