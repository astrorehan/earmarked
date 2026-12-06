'use client'

import { useSearchParams } from 'next/navigation'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CopyCheck, SpendAmountInput, SpendMeters, SpendResult } from '@/components/spending-check'
import { formatAmount, hasDynamicLanes, isPositiveInt64, MAX_INT64, policyInfo, programPolicies, programURL, type Program, type SpendCheckResult } from '@/lib/budget'
import { formatAssetAmount, programAssetUnit } from '@/lib/assets'
import { evaluatePolicySpend, onChainSpendView, SPEND_LIMITS, type SpendCheck } from '@/lib/spending'
import { readTreasury } from './read'
import { Skeleton } from './states'

export const LIVE_SPENDING_CHECK_ID = 'live-spending-check'

const amountDebounceMs = 280

type CheckedSpend = {
  lane: string
  amount: string
  check: SpendCheck
  height?: string
  period?: string
  checkedAt: number
}

function observation({ height, period, checkedAt }: CheckedSpend) {
  const time = new Date(checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  return [
    height ? `Block ${formatAmount(height)}` : 'Block unconfirmed',
    period && `Period ${formatAmount(period)}`,
    time,
  ].filter(Boolean).join(' · ')
}

export function LiveSpendingCheck({ program, height, revision, initialAmount, initialLane }: {
  program: Program
  height: string
  revision: number
  initialAmount: string | null
  initialLane: string | null
}) {
  const [amount, setAmount] = useState(initialAmount ?? '200000')
  const policies = programPolicies(program)
  const [selected, setLane] = useState(initialLane)
  const policy = selected === null
    ? policies.find(({ lane }) => lane === 'reimbursements') ?? policies[0]
    : policies.find(({ lane }) => lane === selected)
  const lane = policy?.lane
  const valid = isPositiveInt64(amount)
  const amountType = initialAmount !== null && !isPositiveInt64(initialAmount) ? 'text' : 'number'
  const onChain = hasDynamicLanes(program.release) && program.status === 'active' && policy?.registered === true
  const unit = programAssetUnit(program)
  const available = program.balance.available
  const protectedPool = BigInt(program.reserveFloor ?? '0') > 0n && !policy?.canBreachFloor
  const route = useSearchParams().toString()
  const context = `${program.release}:${program.id}:${revision}:${route}`
  const request = useMemo(() => onChain && valid && lane ? {
    query: new URLSearchParams({ view: 'check', release: program.release, program: program.id, lane, amount }).toString(),
    lane, available, protectedPool, context,
  } : null, [onChain, valid, lane, program.release, program.id, amount, available, protectedPool, context])
  const [read, setRead] = useState<{
    context: string
    request?: NonNullable<typeof request>
    result?: CheckedSpend
    error?: string
  }>()
  const requestToken = useRef(0)

  useLayoutEffect(() => {
    const token = ++requestToken.current
    setRead((previous) => {
      if (!onChain || previous?.context !== context) return undefined
      if (request || !previous.request) return previous
      return previous.result ? { context, result: previous.result } : undefined
    })
    if (!request) return
    const controller = new AbortController()
    const isCurrent = () => !controller.signal.aborted && requestToken.current === token
    const timer = window.setTimeout(async () => {
      try {
        const data = await readTreasury<SpendCheckResult>(request.query, controller.signal)
        if (!isCurrent()) return
        const check = onChainSpendView(data, request.protectedPool, data.available ?? request.available)
        setRead({
          context,
          request,
          result: {
            lane: request.lane, amount: data.amount, check,
            height: data.height, period: data.period, checkedAt: Date.now(),
          },
        })
      } catch (error) {
        if (!isCurrent()) return
        setRead((previous) => ({
          context,
          request,
          result: previous?.result,
          error: error instanceof Error ? error.message : 'Spending limits could not be checked on Onyx.',
        }))
      }
    }, amountDebounceMs)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [request, context, onChain])

  if (!policy && initialLane === null && initialAmount === null) return null
  const result = valid && onChain && read?.context === context ? read.result : undefined
  const error = read?.request === request ? read?.error : undefined
  const updating = request !== null && read?.request !== request
  const check = onChain
    ? result?.check
    : valid && policy ? evaluatePolicySpend(program, policy, BigInt(amount)) : undefined
  const checkedAmount = result?.amount ?? amount
  const chainLimit = onChain && check?.bindingConstraint && SPEND_LIMITS[check.bindingConstraint].error
  const closed = !policy?.registered
    ? 'This policy needs setup.'
    : program.status !== 'active'
      ? 'This program is closed to new reservations.'
      : undefined
  // A closed lane fits no amount, so the binding limit is not the reason. Say what the meters still show instead.
  const description = closed
    ? !policy?.registered
      ? 'This lane takes reservations once its policy realm is set up.'
      : 'No amount can be reserved now. The meters show where each limit stands.'
    : chainLimit && check
      ? `${chainLimit[0].toUpperCase()}${chainLimit.slice(1)}. Largest amount within the limits is ${formatAssetAmount(check.maxAllowed.toString(), unit)}.`
      : undefined
  // Amounts worth trying, from the last answer for this lane, so they stay put while the visitor types.
  const basis = onChain
    ? read?.context === context && read.result?.lane === lane ? read.result?.check : undefined
    : policy ? evaluatePolicySpend(program, policy, valid ? BigInt(amount) : 1n) : undefined
  const itemCap = basis?.limits.find(({ key }) => key === 'item_cap')?.room
  const shortcuts = basis && !closed
    ? [
      { label: 'Largest that fits', value: basis.maxAllowed },
      { label: 'Item cap', value: itemCap },
    ].filter((entry, index, list): entry is { label: string; value: bigint } =>
      entry.value !== undefined && entry.value > 0n && list.findIndex(({ value }) => value === entry.value) === index)
    : []
  const sharePath = valid && lane ? `${programURL(program.release, program.id)}&${new URLSearchParams({
    amount,
    checkLane: lane,
  })}#${LIVE_SPENDING_CHECK_ID}` : undefined

  return (
    <section className="dashboard-panel live-spending" id={LIVE_SPENDING_CHECK_ID} aria-labelledby="live-check-title">
      <div className="dashboard-heading">
        <h2 id="live-check-title">Live spending check</h2>
        <span className="label-mono">
          Page loaded · Period {formatAmount(program.period)}{height !== '0' && ` · Block ${formatAmount(height)}`}
        </span>
      </div>
      <div className="spend-columns">
        <div className="spend-controls">
          <div className="spend-fields">
            <SpendAmountInput amount={amount} onChange={setAmount} unit={unit} type={amountType} />
            <label className="form-field">
              <span>Spending lane</span>
              <select value={lane ?? ''} onChange={(event) => setLane(event.target.value)} disabled={!policies.length}>
                {!policy && <option value="" disabled>Choose a spending lane</option>}
                {policies.map(({ lane }) => <option key={lane} value={lane}>{policyInfo(lane).title}</option>)}
              </select>
            </label>
          </div>
          {shortcuts.length > 0 && (
            <div className="spend-shortcuts" role="group" aria-label="Try an amount">
              {shortcuts.map(({ label, value }) => (
                <button
                  key={label}
                  type="button"
                  className="spend-shortcut"
                  aria-pressed={amount === value.toString()}
                  onClick={() => setAmount(value.toString())}
                >
                  {label}{' '}
                  <span className="mono">{formatAssetAmount(value.toString(), unit)}</span>
                </button>
              ))}
            </div>
          )}
          {sharePath && (
            <div className="spend-share">
              <CopyCheck key={sharePath} sharePath={sharePath} />
              {onChain && (
                <p className="spend-share-note muted">
                  The link keeps the amount and lane. Opening it runs a new Onyx check at the latest block.
                </p>
              )}
            </div>
          )}
        </div>
        <div className="spend-assessment">
          {!policy && (
            <p role="status" className="form-error">
              {selected && <>Spending lane “{selected}” is unavailable. </>}
              {policies.length ? 'Choose an existing spending lane.' : 'This program has no spending lanes.'}
            </p>
          )}
          {!valid && <p role="status" className="muted">Enter a positive whole amount in {unit}, up to {formatAmount(MAX_INT64.toString())}.</p>}
          {error && <p role="alert" className="form-error">{error}</p>}
          {result && (result.lane !== lane || error) && (
            <p className="spend-previous muted">
              Last Onyx check · {policyInfo(result.lane).title} · {observation(result)}
            </p>
          )}
          {!check && updating && <Skeleton label="Checking spending limits on Onyx…" />}
          {check && (
            <>
              <SpendResult check={check} amount={checkedAmount} closed={closed} description={description} updating={updating} unit={unit} />
              <SpendMeters check={check} amount={checkedAmount} onChain={onChain} unit={unit} />
              {result && result.lane === lane && !error && (
                <p className="spend-observed label-mono">Checked on Onyx · {observation(result)}</p>
              )}
              {result?.period && result.period !== program.period && (
                <p className="spend-previous muted">
                  Onyx moved to period {formatAmount(result.period)} after this page loaded. The verdict uses that period.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  )
}
