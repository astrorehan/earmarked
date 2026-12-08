'use client'

import { useState, type ReactNode } from 'react'
import { Icon } from '@/components/ui'
import { formatAssetAmount } from '@/lib/assets'
import { formatAmount, formatGnot, MAX_INT64, percentageOf } from '@/lib/budget'
import { SPEND_LIMITS, spendLimitSentence, type SpendCheck, type SpendLimitCopy } from '@/lib/spending'

export function SpendAmountInput({ amount, onChange, unit = 'ugnot', type = 'number', inGnot = false }: {
  amount: string
  onChange: (amount: string) => void
  unit?: string
  type?: 'number' | 'text'
  inGnot?: boolean
}) {
  if (inGnot) {
    return (
      <label className="form-field">
        <span>Amount in GNOT</span>
        <input
          type="text"
          inputMode="decimal"
          spellCheck={false}
          autoComplete="off"
          placeholder="0.15"
          value={amount}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    )
  }
  return (
    <label className="form-field">
      <span>Proposed amount in {unit}</span>
      <input
        type={type}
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

export function SpendMeters({ check, amount, onChain, unit = 'ugnot', inGnot = false, limits = SPEND_LIMITS }: {
  check: SpendCheck
  amount: string
  onChain?: boolean
  unit?: string
  inGnot?: boolean
  limits?: SpendLimitCopy
}) {
  // The earmark split is its own list after the limits: a <dl> may only hold dt/dd groups, not nested groups.
  return (
    <div className="spend-meters">
      <dl className="spend-limits" aria-label="Spending limits">
        {check.limits.map(({ key, room }) => {
          const emphasized = check.highlight === key
          const exceeds = BigInt(amount) > room
          const label = limits[key].label
          const roomText = room.toString()
          const limit = inGnot ? formatGnot(roomText) : formatAssetAmount(roomText, unit)
          const current = inGnot ? formatGnot(amount) : formatAmount(amount)
          return (
            <div key={key} data-highlight={emphasized || undefined} data-exceeds={exceeds || undefined}>
              <dt>
                <span className="spend-limit-label">{label}</span>
                {emphasized && <span>{check.allowed ? 'Tightest limit' : onChain ? 'Binding limit' : 'First limit exceeded'}</span>}
              </dt>
              <dd title={inGnot ? formatAssetAmount(roomText, unit) : undefined}>{limit}</dd>
              <dd className="spend-meter">
                <progress
                  className="policy-meter"
                  max={100}
                  value={room === 0n && exceeds ? 100 : percentageOf(amount, roomText)}
                  aria-label={`Proposed amount against ${label.toLowerCase()}`}
                  aria-valuetext={`${current} of ${limit}${exceeds ? ', over limit' : ''}`}
                />
              </dd>
            </div>
          )
        })}
      </dl>
      {check.earmarkRoom !== undefined && check.generalRoom !== undefined && (
        <dl className="spend-earmark-split" aria-label="Where the money for this team comes from">
          <div>
            <dt><span className="spend-limit-label">Earmarked for this team</span></dt>
            <dd title={inGnot ? formatAssetAmount(check.earmarkRoom.toString(), unit) : undefined}>
              {inGnot ? formatGnot(check.earmarkRoom.toString()) : formatAssetAmount(check.earmarkRoom.toString(), unit)}
            </dd>
          </div>
          <div>
            <dt><span className="spend-limit-label">General fund room</span></dt>
            <dd title={inGnot ? formatAssetAmount(check.generalRoom.toString(), unit) : undefined}>
              {inGnot ? formatGnot(check.generalRoom.toString()) : formatAssetAmount(check.generalRoom.toString(), unit)}
            </dd>
          </div>
          {check.elsewhereEarmarked !== undefined && check.elsewhereEarmarked > 0n && (
            <div>
              <dt><span className="spend-limit-label">Earmarked for other teams</span></dt>
              <dd title={inGnot ? formatAssetAmount(check.elsewhereEarmarked.toString(), unit) : undefined}>
                {inGnot ? formatGnot(check.elsewhereEarmarked.toString()) : formatAssetAmount(check.elsewhereEarmarked.toString(), unit)}
              </dd>
            </div>
          )}
        </dl>
      )}
    </div>
  )
}

export function SpendResult({ check, amount, description, closed, updating, unit = 'ugnot', inGnot = false, limits = SPEND_LIMITS }: {
  check: SpendCheck
  amount: string
  description?: ReactNode
  closed?: string
  updating?: boolean
  unit?: string
  inGnot?: boolean
  limits?: SpendLimitCopy
}) {
  const error = limits[check.highlight].error
  const shortfall = check.shortfall.toString()
  const maxAllowed = check.maxAllowed.toString()
  return (
    <div className="spend-result" data-allowed={check.allowed && !closed} role="status">
      <div className="spend-result-heading">
        <strong title={inGnot && !closed && !check.allowed ? formatAssetAmount(shortfall, unit) : undefined}>
          {closed ?? (check.allowed
            ? `Fits all ${check.limits.length === 4 ? 'four' : check.limits.length === 3 ? 'three' : check.limits.length} limits`
            : check.bindingConstraint === 'lane_frozen'
              ? 'Team is frozen'
              : check.bindingConstraint === 'lane_retired'
                ? 'Team is retired'
                : check.bindingConstraint === 'exit_window'
                  ? 'Team is paused for a queued limit change'
                : `Short by ${inGnot ? formatGnot(shortfall) : formatAssetAmount(shortfall, unit)}`)}
        </strong>
        {updating && <span className="spend-updating">Updating on Onyx…</span>}
      </div>
      <p className="mono spend-value" title={inGnot ? formatAssetAmount(amount, unit) : undefined}>
        {inGnot ? formatGnot(amount) : <>{unit === 'ugnot' && `${formatGnot(amount)} · `}{formatAssetAmount(amount, unit)}</>}
      </p>
      {description ? <p>{description}</p> : !check.allowed && (
        <p>
          {spendLimitSentence(error)}
          {check.bindingConstraint !== 'lane_frozen' &&
            check.bindingConstraint !== 'lane_retired' &&
            check.bindingConstraint !== 'exit_window' && (
              <>
                {' '}Largest amount within the limits is{' '}
                {inGnot
                  ? <span title={formatAssetAmount(maxAllowed, unit)}>{formatGnot(maxAllowed)}</span>
                  : formatAssetAmount(maxAllowed, unit)}.
              </>
            )}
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
