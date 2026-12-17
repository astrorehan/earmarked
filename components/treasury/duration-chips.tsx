'use client'

import type { Field } from '@/lib/actions'
import { formatAmount, type Release } from '@/lib/budget'
import { durationChipOptions } from '@/lib/fund-presets'

/** Quick 1 day / 7 days / 30 days duration chips for any `kind: 'blocks'` input, clamped to field bounds. */
export function DurationChips({
  field,
  release,
  value,
  disabled,
  onSelect,
}: {
  field: Pick<Field, 'label' | 'min' | 'max'>
  /** Block pace differs by chain, so the same day is a different number of blocks. */
  release: Release
  value: string
  disabled?: boolean
  onSelect: (blocks: string) => void
}) {
  const options = durationChipOptions(release, field)
  return (
    <div className="dialog-shortcuts" role="group" aria-label={`Quick durations for ${field.label}`}>
      {options.map((option) => {
        const active = value === option.blocks
        const title = option.clamped
          ? `${option.label} (clamped to ${formatAmount(option.blocks)} blocks)`
          : `${option.label} (${formatAmount(option.blocks)} blocks)`
        return (
          <button
            key={option.id}
            type="button"
            className="button button-small button-outline"
            aria-pressed={active}
            title={title}
            disabled={disabled}
            onClick={() => onSelect(option.blocks)}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
