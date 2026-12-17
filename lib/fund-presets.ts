import type { Action, Field } from './actions'
import { blocksForSeconds, formatBlocksDuration, isNonNegativeInt64, isPositiveInt64, secondsPerBlock, type Release } from './budget'

export const DAY_SECONDS = 86_400

export type DurationChip = {
  id: string
  label: string
  seconds: number
}

/** Quick duration presets offered for every `kind: 'blocks'` input in action dialogs. */
export const DURATION_CHIPS: readonly DurationChip[] = [
  { id: '1d', label: '1 day', seconds: 1 * DAY_SECONDS },
  { id: '7d', label: '7 days', seconds: 7 * DAY_SECONDS },
  { id: '30d', label: '30 days', seconds: 30 * DAY_SECONDS },
]

export type DurationChipOption = DurationChip & {
  blocks: string
  clamped: boolean
}

/**
 * Converts a duration in seconds into whole blocks of the release's chain, respecting optional min/max bounds.
 * The result never exceeds `bounds.max` when a valid positive `max` is set.
 */
export function blocksForDuration(
  seconds: number,
  release: Release,
  bounds?: Pick<Field, 'min' | 'max'>,
): string {
  let blocks = BigInt(blocksForSeconds(seconds, release))
  if (bounds?.min && isNonNegativeInt64(bounds.min)) {
    const min = BigInt(bounds.min)
    if (blocks < min) blocks = min
  }
  if (bounds?.max && isPositiveInt64(bounds.max)) {
    const max = BigInt(bounds.max)
    if (blocks > max) blocks = max
  }
  return blocks.toString()
}

/** Resolves the duration chips for a specific blocks field, clamping each option to the field's bounds. */
export function durationChipOptions(release: Release, bounds?: Pick<Field, 'min' | 'max'>): DurationChipOption[] {
  return DURATION_CHIPS.map((chip) => {
    const raw = blocksForSeconds(chip.seconds, release)
    const blocks = blocksForDuration(chip.seconds, release, bounds)
    return { ...chip, blocks, clamped: blocks !== raw }
  })
}

/** Human-readable preview for a block count at the measured cadence of the release's chain. */
export function formatBlocksPreview(blocks: string, release: Release, allowZero = false): string | undefined {
  const trimmed = blocks.trim()
  if (isPositiveInt64(trimmed)) return `${formatBlocksDuration(trimmed, release)} at ~${secondsPerBlock(release)}s/block`
  if (allowZero && trimmed === '0') return 'No delay (0 blocks)'
  return undefined
}

export type FundPreset = {
  id: string
  label: string
  title: string
  asset: string
  /** Reserve floor in ugnot (converted to GNOT when displayed in a GNOT input). */
  reserveFloor: string
  periodDays: number
  issueDays: number
  maxHoldDays: number
  govDelayDays: number
  nextTeamsHint: string
}

export const FUND_PRESETS: readonly FundPreset[] = [
  {
    id: 'gno-grant-program',
    label: 'Gno Grant Program',
    title: 'Gno Grant Program',
    asset: 'ugnot',
    reserveFloor: '100000',
    periodDays: 30,
    issueDays: 90,
    maxHoldDays: 14,
    govDelayDays: 1,
    nextTeamsHint: 'Next: add Maintenance (2-of-3 quorum) + Reimbursements (finance approver).',
  },
  {
    id: 'sub-dao-ai-agent',
    label: 'Sub-DAO + AI Agent',
    title: 'Sub-DAO + AI Agent',
    asset: 'ugnot',
    reserveFloor: '50000',
    periodDays: 7,
    issueDays: 30,
    maxHoldDays: 3,
    govDelayDays: 1,
    nextTeamsHint: 'Next: add Operations (3-tier escalation) + an optimistic AI agent team.',
  },
  {
    id: 'open-micro-grants',
    label: 'Open Micro-Grants Pool',
    title: 'Open Micro-Grants Pool',
    asset: 'ugnot',
    reserveFloor: '0',
    periodDays: 7,
    issueDays: 60,
    maxHoldDays: 7,
    govDelayDays: 1,
    nextTeamsHint: 'Next: add an Open grants team (anyone applies, review committee decides).',
  },
]

/** Identifies a CreateProgram action so ActionDialog can offer fund presets. */
export function isCreateFundAction(action: Pick<Action, 'title' | 'fields'>): boolean {
  if (action.title !== 'Create a fund') return false
  const names = new Set((action.fields ?? []).map((field) => field.name))
  return names.has('periodBlocks') && names.has('issueBlocks') && (names.has('holdBlocks') || names.has('maxHold'))
}

/**
 * Maps a fund preset to values for only the fields present in the action.
 * Keys keep `asset` ahead of `reserveFloor` so ugnot-to-GNOT formatting sees the preset asset first.
 */
export function fundPresetValues(preset: FundPreset, fields: readonly Field[], release: Release): Record<string, string> {
  const byName = new Map(fields.map((field) => [field.name, field]))
  const values: Record<string, string> = {}

  if (byName.has('title')) values.title = preset.title
  if (byName.has('asset')) values.asset = preset.asset
  if (byName.has('reserveFloor')) values.reserveFloor = preset.reserveFloor

  const periodField = byName.get('periodBlocks')
  if (periodField) values.periodBlocks = blocksForDuration(preset.periodDays * DAY_SECONDS, release, periodField)

  const issueField = byName.get('issueBlocks')
  if (issueField) values.issueBlocks = blocksForDuration(preset.issueDays * DAY_SECONDS, release, issueField)

  const holdField = byName.get('holdBlocks') ?? byName.get('maxHold')
  if (holdField) values[holdField.name] = blocksForDuration(preset.maxHoldDays * DAY_SECONDS, release, holdField)

  const govDelayField = byName.get('govDelay')
  if (govDelayField) values.govDelay = blocksForDuration(preset.govDelayDays * DAY_SECONDS, release, govDelayField)

  return values
}
