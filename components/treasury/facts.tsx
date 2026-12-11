'use client'

import { type ReactNode } from 'react'
import { CoinAmount } from '@/components/budget-card'
import { formatReadableAmount, programAssetUnit, programDenom } from '@/lib/assets'
import { type Program } from '@/lib/budget'

export function readableAmount(value: string, program: Program) {
  return formatReadableAmount(value, programAssetUnit(program))
}

export function ProgramAmount({ value, program }: { value: string; program: Program }) {
  return programDenom(program) === 'ugnot' ? <CoinAmount value={value} /> : <span>{readableAmount(value, program)}</span>
}

export function Facts({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="fact-list">
      {rows.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
