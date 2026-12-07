import { formatAssetAmount, formatReadableAmount } from '@/lib/assets'
import {
  AMOUNT_STATES,
  formatAmount,
  formatGnot,
  percentageOf,
  policyInfo,
  type Ledger,
  type Policy,
  type PolicyKind,
  type PolicyLane,
} from '@/lib/budget'
import { GnotCoin } from './coin'
import { Icon, PolicyTile, Status } from './ui'

export function Amount({ value, className = '' }: { value: string; className?: string }) {
  const text = formatAmount(value)
  return (
    <span className={`text-amount ${className}`} data-long={text.length > 12 || undefined}>
      {text}
    </span>
  )
}

/** An amount as people read it: GNOT with its coin. The exact ugnot figure stays in the tooltip. */
export function CoinAmount({ value, unit = 'ugnot', className = '' }: { value: string; unit?: string; className?: string }) {
  if (unit !== 'ugnot') return <span className={`coin-amount ${className}`}>{formatAssetAmount(value, unit)}</span>
  const number = formatGnot(value).replace(/ GNOT$/, '')
  return (
    <span className={`coin-amount ${className}`} title={`${formatAmount(value)} ugnot`}>
      <span className="coin-gnot">
        <GnotCoin />
        <span>{number} <span className="coin-unit">GNOT</span></span>
      </span>
    </span>
  )
}

const amountStates = Object.keys(AMOUNT_STATES) as (keyof typeof AMOUNT_STATES)[]

export function ledgerAllocations(balance: Ledger, reserveFloor?: string, generalAvailable?: string) {
  const floor = BigInt(reserveFloor ?? '0')
  const available = BigInt(balance.available)
  const general = generalAvailable !== undefined ? BigInt(generalAvailable) : available
  const floorBase = general < available ? general : available
  const allocations: { state: string; label: string; value: string }[] = amountStates.map((state) => ({
    state, label: AMOUNT_STATES[state].label, value: balance[state],
  }))
  if (floor > 0n) {
    const protectedAmount = floorBase < floor ? floorBase : floor
    allocations.splice(0, 1,
      { state: 'available', label: 'Free to spend', value: String(available - protectedAmount) },
      { state: 'reserve-floor', label: 'Emergency reserve', value: String(protectedAmount) },
    )
  }
  return { allocations, floor, floorBase }
}

export function LedgerOverview({
  balance,
  reserveFloor,
  generalAvailable,
  unit = 'ugnot',
}: {
  balance: Ledger
  reserveFloor?: string
  generalAvailable?: string
  unit?: string
}) {
  const { allocations, floor, floorBase } = ledgerAllocations(balance, reserveFloor, generalAvailable)
  const funded = Number(balance.funded)

  return (
    <div className="ledger">
      <dl className="ledger-balances">
        <div className="ledger-available">
          <dt className="label-mono">Available now</dt>
          <dd><CoinAmount value={balance.available} unit={unit} /></dd>
        </div>
        <div className="ledger-funded">
          <dt className="label-mono">Total funded</dt>
          <dd><CoinAmount value={balance.funded} unit={unit} /></dd>
        </div>
      </dl>
      <div className="ledger-allocation">
        <p className="label-mono">Where the money is</p>
        <div className="allocation-bar" aria-hidden>
          {allocations.map(({ state, value }) => {
            const share = funded > 0 ? (100 * Number(value)) / funded : 0
            return share > 0 ? (
              <span key={state} className={`allocation-${state}`} style={{ flexGrow: share }} />
            ) : null
          })}
        </div>
        <dl className="allocation-legend" data-reserve-floor={floor > 0n || undefined}>
          {allocations.map(({ state, label, value }) => (
            <div key={state} className={`allocation-${state}`}>
              <dt>
                {state === 'reserve-floor' ? <Icon name="shield" size={15} /> : <span className="amount-dot" aria-hidden />}
                {label}
              </dt>
              <dd><CoinAmount value={value} unit={unit} /></dd>
            </div>
          ))}
        </dl>
        {floor > floorBase && (
          <p className="ledger-floor-target muted">
            Emergency reserve target {formatReadableAmount(String(floor), unit)}
          </p>
        )}
      </div>
    </div>
  )
}

export function PolicyRow({
  lane,
  kind,
  policy,
  unit = 'ugnot',
  previewAmount,
  onClick,
  active,
}: {
  lane: PolicyLane
  kind?: PolicyKind
  policy?: Policy
  unit?: string
  previewAmount?: string
  onClick?: () => void
  active?: boolean
}) {
  const info = policyInfo(lane, kind)
  const content = (
    <>
      <span className="policy-row-heading">
        <PolicyTile lane={lane} kind={kind} />
        <span className="policy-text">
          <strong>{info.title}</strong>
          <small>{info.rule}</small>
          {policy?.canBreachFloor && <Status tone="amber">Can breach floor</Status>}
        </span>
        {previewAmount !== undefined && (
          <span className="policy-value">
            <Amount value={previewAmount} />
            <small>{unit} reserved</small>
          </span>
        )}
        {onClick && <Icon name="arrow" size={16} className="policy-arrow" />}
      </span>
      {policy?.registered ? (
        <span className="policy-usage">
          <span className="policy-cap-amounts">
            <span>Period cap</span>
            <span>
              <Amount value={policy.used} /> / <Amount value={policy.periodCap} /> {unit}
            </span>
          </span>
          <progress
            className="policy-meter"
            value={percentageOf(policy.used, policy.periodCap)}
            max={100}
            aria-hidden
          />
        </span>
      ) : (
        policy && <small className="policy-setup">Setup needed</small>
      )}
    </>
  )

  return onClick ? (
    <button
      type="button"
      className="policy-row"
      onClick={onClick}
      aria-haspopup="dialog"
      data-lane={kind ?? lane}
      data-active={active || undefined}
    >
      {content}
    </button>
  ) : (
    <div className="policy-row" data-lane={kind ?? lane}>
      {content}
    </div>
  )
}
