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
import { Icon, PolicyTile, Status } from './ui'

export function Amount({ value, className = '' }: { value: string; className?: string }) {
  const text = formatAmount(value)
  return (
    <span className={`text-amount ${className}`} data-long={text.length > 12 || undefined}>
      {text}
    </span>
  )
}

export function CoinAmount({ value, className = '' }: { value: string; className?: string }) {
  return (
    <span className={`coin-amount ${className}`}>
      <span className="coin-gnot">{formatGnot(value)}</span>
      <span className="coin-ugnot mono">{formatAmount(value)} ugnot</span>
    </span>
  )
}

const amountStates = Object.keys(AMOUNT_STATES) as (keyof typeof AMOUNT_STATES)[]

export function LedgerOverview({ balance }: { balance: Ledger }) {
  return (
    <div className="ledger">
      <dl className="ledger-balances">
        <div className="ledger-available">
          <dt className="label-mono">Available to reserve</dt>
          <dd><CoinAmount value={balance.available} /></dd>
        </div>
        <div className="ledger-funded">
          <dt className="label-mono">Total funded</dt>
          <dd><CoinAmount value={balance.funded} /></dd>
        </div>
      </dl>
      <div className="ledger-allocation">
        <p className="label-mono">Treasury allocation</p>
        <div className="allocation-bar" aria-hidden>
          {amountStates.map((state) => {
              const share = percentageOf(balance[state], balance.funded)
              return share > 0 ? (
                <span key={state} className={`allocation-${state}`} style={{ flexGrow: share }} />
              ) : null
            })}
        </div>
        <dl className="allocation-legend">
          {amountStates.map((state) => (
            <div key={state} className={`allocation-${state}`} tabIndex={0}>
              <dt>
                <span className="amount-dot" aria-hidden />
                {AMOUNT_STATES[state].label}
              </dt>
              <dd><CoinAmount value={balance[state]} /></dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}

export function PolicyRow({
  lane,
  kind,
  policy,
  previewAmount,
  onClick,
  active,
}: {
  lane: PolicyLane
  kind?: PolicyKind
  policy?: Policy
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
            <small>ugnot reserved</small>
          </span>
        )}
        {onClick && <Icon name="arrow" size={16} className="policy-arrow" />}
      </span>
      {policy?.registered ? (
        <span className="policy-usage">
          <span className="policy-cap-amounts">
            <span>Period cap</span>
            <span>
              <Amount value={policy.used} /> / <Amount value={policy.periodCap} /> ugnot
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
