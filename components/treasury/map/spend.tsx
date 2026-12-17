import Link from 'next/link'
import { useEffect, useState } from 'react'
import { SpendAmountInput } from '@/components/spending-check'
import { Icon } from '@/components/ui'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import { chainName, findPolicy, hasDynamicLanes, type Program, type SpendCheckResult } from '@/lib/budget'
import { evaluatePolicySpend, parseSpendInput, PLAIN_SPEND_LIMITS } from '@/lib/spending'
import { useTreasuryRead } from '../read'
import { useTreasury } from '../workspace'

export function useMapSpend(program: Program, lane?: string) {
  const { revision } = useTreasury()
  const [input, setInput] = useState('')
  const [settled, setSettled] = useState<string | null>(null)
  const unit = programAssetUnit(program)
  const amount = parseSpendInput(input, unit === 'ugnot')
  const policy = lane && program.status === 'active' ? findPolicy(program, lane) : undefined
  const onChain = hasDynamicLanes(program.release)
  const query = onChain && policy?.registered && lane && amount
    ? new URLSearchParams({ view: 'check', program: program.id, release: program.release, lane, amount }).toString()
    : null
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(query), 280)
    return () => window.clearTimeout(timer)
  }, [query])
  const { data, error, loading } = useTreasuryRead<SpendCheckResult>(settled === query ? query : null, revision)
  if (!policy?.registered || !lane) return
  const result = !onChain && amount
    ? evaluatePolicySpend(program, policy, BigInt(amount))
    : !loading && data?.amount === amount ? data : undefined
  const verdict = result ? (result.allowed ? 'allowed' as const : 'blocked' as const) : undefined
  return { input, setInput, unit, lane, amount, result, verdict, error, onChain, chain: chainName(program.release) }
}

export function MapSpend({ check }: { check: NonNullable<ReturnType<typeof useMapSpend>> }) {
  const { href } = useTreasury()
  const { input, setInput, unit, lane, amount, result, verdict, error, onChain, chain } = check
  return (
    <section className="tmap-spend" aria-label="Simulate a spend">
      <strong>Simulate a spend</strong>
      <SpendAmountInput amount={input} onChange={setInput} unit={unit} inGnot={unit === 'ugnot'} />
      <div role="status" data-verdict={verdict}>
        {!input ? 'Check the limits without signing.'
          : !amount ? 'Enter a valid positive amount.'
          : error ? `Check unavailable. ${error}`
          : !result ? `Checking on ${chain}…`
          : (
            <>
              <strong>{onChain ? chain : 'Estimate'} · {result.allowed ? 'Fits' : 'Blocked'}</strong>{' '}
              {result.bindingConstraint && PLAIN_SPEND_LIMITS[result.bindingConstraint].error}{' '}
              Maximum: {formatReadableAmount(String(result.maxAllowed), unit)}.
            </>
          )}
      </div>
      {amount && (
        <Link className="quiet-link" href={href('/treasury/check', { checkLane: lane, amount })}>
          Full spending check <Icon name="arrow" size={14} />
        </Link>
      )}
    </section>
  )
}
