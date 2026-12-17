'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useHydrated, usePageQuery } from '@/components/page-query'
import { CopyCheck, SpendAmountInput, SpendMeters, SpendResult } from '@/components/spending-check'
import { chainName, formatAmount, formatGnot, hasDynamicLanes, isPositiveInt64, knownPolicyKind, MAX_INT64, parseGnotToUgnot, policyInfo, programPolicies, type Program, type SpendCheckResult } from '@/lib/budget'
import { formatAssetAmount, programAssetUnit } from '@/lib/assets'
import { estimatedSpendView, evaluatePolicySpend, formatGnotInput, initialSpendInput, onChainSpendView, parseSpendInput, PLAIN_SPEND_LIMITS, spendLimitSentence, type SpendCheck } from '@/lib/spending'
import { readTreasury } from './read'

export const LIVE_SPENDING_CHECK_ID = 'live-spending-check'

/** Only typing waits, so a half-typed amount is not sent to Onyx. */
const typingPauseMs = 280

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
  const unit = programAssetUnit(program)
  const inGnot = unit === 'ugnot'
  const [input, setInput] = useState(() => initialSpendInput(initialAmount, inGnot))
  const policies = programPolicies(program)
  const [selected, setLane] = useState(initialLane)
  const policy = selected === null
    ? policies.find(({ lane }) => lane === 'reimbursements') ?? policies[0]
    : policies.find(({ lane }) => lane === selected)
  const lane = policy?.lane
  const kind = policy ? knownPolicyKind(program.release, policy.lane, policy.path) : undefined
  // Open grants and stipends never take a plain request, so the verdict says how the team actually pays.
  const payRoute = kind === 'stipends'
    ? 'This team pays only through recurring schedules its approvers agree once. Each payment then comes due on its own.'
    : kind === 'open_grants'
      ? 'Anyone applies for themselves here, and the review committee decides. The check shows what one application could get.'
      : undefined
  const amount = parseSpendInput(input, inGnot)
  const valid = amount !== null
  const parsedGnot = inGnot ? parseGnotToUgnot(input) : null
  const tooLarge = parsedGnot !== null && BigInt(parsedGnot) > MAX_INT64
  const amountType = !inGnot && initialAmount !== null && !isPositiveInt64(initialAmount) ? 'text' : 'number'
  const onChain = hasDynamicLanes(program.release) && program.status === 'active' && policy?.registered === true
  const available = program.balance.available
  const protectedPool = BigInt(program.reserveFloor ?? '0') > 0n && !policy?.canBreachFloor
  const route = usePageQuery().toString()
  const hydrated = useHydrated()
  const context = `${program.release}:${program.id}:${route}`
  const request = useMemo(() => onChain && amount && lane ? {
    query: new URLSearchParams({ view: 'check', release: program.release, program: program.id, lane, amount }).toString(),
    lane, available, protectedPool, context, revision,
  } : null, [onChain, amount, lane, program.release, program.id, available, protectedPool, context, revision])
  const [read, setRead] = useState<{
    context: string
    request?: NonNullable<typeof request>
    result?: CheckedSpend
    error?: string
  }>()
  const typing = useRef(false)

  useLayoutEffect(() => {
    setRead((previous) => {
      if (!onChain || previous?.context !== context) return undefined
      if (request || !previous.request) return previous
      return previous.result ? { context, result: previous.result } : undefined
    })
  }, [request, context, onChain])

  useEffect(() => {
    const pause = typing.current ? typingPauseMs : 0
    typing.current = false
    // Until the query is read, this is the check of a page without one.
    if (!request || !hydrated) return
    const controller = new AbortController()
    const isCurrent = () => !controller.signal.aborted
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
          error: error instanceof Error ? error.message : `Spending limits could not be checked on ${chainName(program.release)}.`,
        }))
      }
    }, pause)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [request, context, hydrated])

  if (!policy && initialLane === null && initialAmount === null) return null
  const result = valid && onChain && read?.context === context ? read.result : undefined
  const error = read?.request === request ? read?.error : undefined
  const updating = request !== null && read?.request !== request
  const local = amount && policy ? evaluatePolicySpend(program, policy, BigInt(amount)) : undefined
  const answered = result?.lane === lane && result?.amount === amount
  // The page has the figures Onyx decides with, so a new amount gets its answer at once and Onyx confirms it. When Onyx
  // has not answered anything yet, this is also better than no answer.
  const estimate = onChain && local && !answered && (updating || (error && !result)) ? estimatedSpendView(local) : undefined
  const check = onChain ? estimate ?? result?.check : local
  const checkedAmount = (estimate ? amount : result?.amount ?? amount) ?? '0'
  const limits = PLAIN_SPEND_LIMITS
  const chainLimit = onChain && check?.bindingConstraint && limits[check.bindingConstraint].error
  const closed = !policy?.registered
    ? 'This team needs setting up.'
    : program.status !== 'active'
      ? 'This fund no longer takes requests.'
      : undefined
  // A closed lane fits no amount, so the binding limit is not the reason. Say what the meters still show instead.
    const frozenOrRetired = check?.bindingConstraint === 'lane_frozen' || check?.bindingConstraint === 'lane_retired' ||
      check?.bindingConstraint === 'exit_window'
    const description = closed
    ? !policy?.registered
      ? 'This team takes requests once the treasurer finishes setting it up.'
      : 'No amount can be reserved now. The meters show where each limit stands.'
    : chainLimit && check
      ? frozenOrRetired
        ? spendLimitSentence(chainLimit)
        : (
          <>
            {spendLimitSentence(chainLimit)} Largest amount within the limits is{' '}
            {inGnot
              ? <span title={formatAssetAmount(check.maxAllowed.toString(), unit)}>{formatGnot(check.maxAllowed.toString())}</span>
              : formatAssetAmount(check.maxAllowed.toString(), unit)}.
          </>
        )
      : undefined
  // Amounts worth trying, from the last answer for this lane, so they stay put while the visitor types.
  const basis = onChain
    ? read?.context === context && read.result?.lane === lane ? read.result?.check : undefined
    : policy ? evaluatePolicySpend(program, policy, amount ? BigInt(amount) : 1n) : undefined
  const itemCap = basis?.limits.find(({ key }) => key === 'item_cap')?.room
  const shortcuts = basis && !closed
    ? [
      { label: 'Largest that fits', value: basis.maxAllowed },
      { label: limits.item_cap.label, value: itemCap },
    ].filter((entry, index, list): entry is { label: string; value: bigint } =>
      entry.value !== undefined && entry.value > 0n && list.findIndex(({ value }) => value === entry.value) === index)
    : []
  const sharePath = amount && lane ? `/treasury/check?${new URLSearchParams({
    program: program.id,
    release: program.release,
    amount,
    checkLane: lane,
  })}` : undefined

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
            <SpendAmountInput
              amount={input}
              onChange={(value) => { typing.current = true; setInput(value) }}
              unit={unit}
              type={amountType}
              inGnot={inGnot}
            />
            <label className="form-field">
              <span>Team</span>
              <select value={lane ?? ''} onChange={(event) => setLane(event.target.value)} disabled={!policies.length}>
                {!policy && <option value="" disabled>Choose a team</option>}
                {policies.map(({ lane, path }) => <option key={lane} value={lane}>{policyInfo(lane, knownPolicyKind(program.release, lane, path)).title}</option>)}
              </select>
            </label>
          </div>
          {shortcuts.length > 0 && (
            <div className="spend-shortcuts" role="group" aria-label="Try an amount">
              {shortcuts.map(({ label, value }) => {
                const ugnot = value.toString()
                return (
                  <button
                    key={label}
                    type="button"
                    className="spend-shortcut"
                    aria-pressed={amount === ugnot}
                    title={inGnot ? formatAssetAmount(ugnot, unit) : undefined}
                    onClick={() => setInput(inGnot ? formatGnotInput(ugnot) : ugnot)}
                  >
                    {label}{' '}
                    <span className="mono">{inGnot ? formatGnot(ugnot) : formatAssetAmount(ugnot, unit)}</span>
                  </button>
                )
              })}
            </div>
          )}
          {sharePath && (
            <div className="spend-share">
              <CopyCheck key={sharePath} sharePath={sharePath} />
              {onChain && (
                <p className="spend-share-note muted">
                  The link keeps the amount and team. Opening it runs a new {chainName(program.release)} check at the latest block.
                </p>
              )}
            </div>
          )}
        </div>
        <div className="spend-assessment">
          {!policy && (
            <p role="status" className="form-error">
              {selected && <>Team “{selected}” is unavailable. </>}
              {policies.length ? 'Choose an existing team.' : 'This fund has no teams yet.'}
            </p>
          )}
          {!valid && (
            <p role="status" className="muted">
              {inGnot
                ? tooLarge
                  ? 'That amount is too large. Enter a smaller GNOT amount.'
                  : 'Enter a positive amount in GNOT with up to 6 decimals, such as 0.15.'
                : `Enter a positive whole amount in ${unit}, up to ${formatAmount(MAX_INT64.toString())}.`}
            </p>
          )}
          {error && <p role="alert" className="form-error">{error}</p>}
          {result && !estimate && (result.lane !== lane || error) && (
            <p className="spend-previous muted">
              Last {chainName(program.release)} check · {policyInfo(result.lane).title} · {observation(result)}
            </p>
          )}
          {check && (
            <>
              <SpendResult check={check} amount={checkedAmount} closed={closed} description={description} updating={updating && Boolean(estimate)} unit={unit} inGnot={inGnot} limits={limits} />
              <SpendMeters check={check} amount={checkedAmount} onChain={onChain} unit={unit} inGnot={inGnot} limits={limits} />
              {payRoute && !closed && <p className="spend-route muted">{payRoute}</p>}
              {estimate ? (
                <p className="spend-estimate label-mono">
                  Worked out on this page{height !== '0' && <> from block {formatAmount(height)}</>}
                </p>
              ) : result && result.lane === lane && !error && (
                <p className="spend-observed label-mono">Checked on {chainName(program.release)} · {observation(result)}</p>
              )}
              {!estimate && result?.period && result.period !== program.period && (
                <p className="spend-previous muted">
                  {chainName(program.release)} moved to period {formatAmount(result.period)} after this page loaded. The verdict uses that period.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  )
}
