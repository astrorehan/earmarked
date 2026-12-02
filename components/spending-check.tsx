'use client'

import { useState } from 'react'
import { Icon } from '@/components/ui'
import { formatAmount, formatGnot, MAX_INT64, percentageOf } from '@/lib/budget'
import { SPEND_LIMITS, type SpendCheck } from '@/lib/spending'

export function SpendAmountInput({ amount, onChange }: {
  amount: string
  onChange: (amount: string) => void
}) {
  return (
    <label className="form-field">
      <span>Proposed amount in ugnot</span>
      <input
        type="number"
        min="1"
        max={MAX_INT64.toString()}
        step="1"
        inputMode="numeric"
        value={amount}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

export function SpendMeters({ check, amount, onChain }: { check: SpendCheck; amount: string; onChain?: boolean }) {
  return (
    <dl className="spend-limits" aria-label="Spending limits">
      {check.limits.map(({ key, room }) => {
        const emphasized = check.highlight === key
        const exceeds = BigInt(amount) > room
        const label = SPEND_LIMITS[key].label
        return (
          <div key={key} data-highlight={emphasized || undefined} data-exceeds={exceeds || undefined}>
            <dt>
              <span className="spend-limit-label">{label}</span>
              {emphasized && <span>{check.allowed ? 'Tightest limit' : onChain ? 'Binding limit' : 'First limit exceeded'}</span>}
            </dt>
            <dd>{formatAmount(room.toString())} ugnot</dd>
            <progress
              className="policy-meter"
              max={100}
              value={room === 0n && exceeds ? 100 : percentageOf(amount, room.toString())}
              aria-label={`Proposed amount against ${label.toLowerCase()}`}
              aria-valuetext={exceeds ? 'Over limit' : `${formatAmount(amount)} of ${formatAmount(room.toString())} ugnot`}
            />
          </div>
        )
      })}
    </dl>
  )
}

export function SpendResult({ check, amount, description, closed, updating }: {
  check: SpendCheck
  amount: string
  description?: string
  closed?: string
  updating?: boolean
}) {
  const error = SPEND_LIMITS[check.highlight].error
  return (
    <div className="spend-result" data-allowed={check.allowed && !closed} role="status">
      <div className="spend-result-heading">
        <strong>
          {closed ?? (check.allowed
            ? `Fits all ${check.limits.length === 4 ? 'four' : 'three'} limits`
            : `Short by ${formatAmount(check.shortfall.toString())} ugnot`)}
        </strong>
        {updating && <span className="spend-updating">Updating on Onyx…</span>}
      </div>
      <p className="mono spend-value">{formatGnot(amount)} · {formatAmount(amount)} ugnot</p>
      {description ? <p>{description}</p> : !check.allowed && (
        <p>
          {error[0].toUpperCase() + error.slice(1)}. Largest amount within the limits is{' '}
          {formatAmount(check.maxAllowed.toString())} ugnot.
        </p>
      )}
    </div>
  )
}

export function CopyCheck({ sharePath }: { sharePath: string }) {
  const [copyState, setCopyState] = useState<'ready' | 'copied' | 'manual'>('ready')

  async function copyCheck() {
    try {
      await navigator.clipboard.writeText(new URL(sharePath, window.location.href).href)
      setCopyState('copied')
    } catch {
      setCopyState('manual')
    }
  }

  return (
    <>
      <button type="button" className="quiet-link" onClick={copyCheck}>
        <Icon name="copy" size={15} /> Copy this check
      </button>
      <span role="status">
        {copyState === 'copied' && 'Link copied.'}
        {copyState === 'manual' && <a href={sharePath}>Copy this link manually</a>}
      </span>
    </>
  )
}
