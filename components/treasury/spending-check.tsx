'use client'

import { useState } from 'react'
import { CopyCheck, SpendAmountInput, SpendMeters, SpendResult } from '@/components/spending-check'
import { formatAmount, isPositiveInt64, policyInfo, programPolicies, programURL, type Program, type SpendCheckResult } from '@/lib/budget'
import { evaluatePolicySpend, onChainSpendView, SPEND_LIMITS } from '@/lib/spending'
import { useTreasuryRead } from './read'
import { Skeleton } from './states'

export function LiveSpendingCheck({ program, height, revision, initialAmount, initialLane }: {
  program: Program
  height: string
  revision: number
  initialAmount: string | null
  initialLane: string | null
}) {
  const [amount, setAmount] = useState(isPositiveInt64(initialAmount) ? initialAmount : '200000')
  const [selected, setLane] = useState(initialLane ?? 'reimbursements')
  const policies = programPolicies(program)
  const policy = policies.find((entry) => entry.lane === selected) ??
    policies.find((entry) => entry.lane === 'reimbursements') ?? policies[0]
  const valid = isPositiveInt64(amount)
  const onChain = program.release === '3' && program.status === 'active' && policy?.registered
  const { data, error, loading } = useTreasuryRead<SpendCheckResult>(onChain && valid
    ? new URLSearchParams({ view: 'check', release: '3', program: program.id, lane: policy.lane, amount }).toString()
    : null,
    revision,
  )
  if (!policy) return null
  const lane = policy.lane
  const check = onChain
    ? data && onChainSpendView(data, Boolean(program.reserveFloor && program.reserveFloor !== '0' && !policy.canBreachFloor))
    : evaluatePolicySpend(program, policy, valid ? BigInt(amount) : 0n)
  const chainLimit = data?.bindingConstraint && SPEND_LIMITS[data.bindingConstraint].error
  const description = chainLimit && data
    ? `${chainLimit[0].toUpperCase()}${chainLimit.slice(1)}. Largest amount within the limits is ${formatAmount(data.maxAllowed)} ugnot.`
    : undefined
  const closed = !policy.registered
    ? 'This policy needs setup.'
    : program.status !== 'active'
      ? 'This program is closed to new reservations.'
      : undefined
  const sharePath = `${programURL(program.release, program.id)}&${new URLSearchParams({
    amount,
    checkLane: lane,
  })}#live-spending-check`

  return (
    <section className="dashboard-panel live-spending" id="live-spending-check" aria-labelledby="live-check-title">
      <div className="dashboard-heading">
        <h2 id="live-check-title">Live spending check</h2>
        <span className="label-mono">
          Period {formatAmount(program.period)}{height !== '0' && ` · Block ${formatAmount(height)}`}
        </span>
      </div>
      <div className="spend-columns">
        <div className="spend-controls">
          <div className="spend-fields">
            <SpendAmountInput amount={amount} onChange={setAmount} />
            <label className="form-field">
              <span>Spending lane</span>
              <select value={lane} onChange={(event) => setLane(event.target.value)}>
                {policies.map(({ lane }) => <option key={lane} value={lane}>{policyInfo(lane).title}</option>)}
              </select>
            </label>
          </div>
          {valid && (
            <div className="spend-share">
              <CopyCheck key={sharePath} sharePath={sharePath} />
            </div>
          )}
        </div>
        <div className="spend-assessment">
          {!valid ? <p role="status" className="muted">Enter a positive whole amount in ugnot.</p> :
          error ? <p role="alert" className="form-error">{error}</p> :
          loading ? <Skeleton label="Checking spending limits on Onyx…" /> : check && (
            <>
              <SpendResult check={check} amount={amount} closed={closed} description={description} />
              <SpendMeters check={check} amount={amount} onChain={onChain} />
            </>
          )}
        </div>
      </div>
    </section>
  )
}
