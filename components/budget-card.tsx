import {
  AMOUNT_STATES,
  formatAmount,
  percentageOf,
  POLICIES,
  type Lane,
  type Ledger,
  type Policy,
} from '@/lib/budget'
import { BrandImage, Icon, PolicyTile } from './ui'

export function Amount({ value, className = '' }: { value: string; className?: string }) {
  const text = formatAmount(value)
  return (
    <span className={`text-amount ${className}`} data-long={text.length > 12 || undefined}>
      {text}
    </span>
  )
}

const amountStates = Object.keys(AMOUNT_STATES) as (keyof typeof AMOUNT_STATES)[]

export function LedgerOverview({ balance }: { balance: Ledger | null }) {
  return (
    <div className="ledger">
      <dl className="ledger-balances">
        <div className="ledger-available">
          <dt className="label-mono">Available to reserve</dt>
          <dd>
            {balance ? (
              <Amount value={balance.available} />
            ) : (
              <span className="text-amount">—</span>
            )}
            <span className="unit-chip">
              <BrandImage brand="gno-land" size={18} /> ugnot
            </span>
          </dd>
        </div>
        <div className="ledger-funded">
          <dt className="label-mono">Total funded</dt>
          <dd>{balance ? <Amount value={balance.funded} /> : '—'}</dd>
        </div>
      </dl>
      <div className="ledger-allocation">
        <p className="label-mono">Treasury allocation</p>
        <div className="allocation-bar" aria-hidden>
          {balance &&
            amountStates.map((state) => {
              const share = percentageOf(balance[state], balance.funded)
              return share > 0 ? (
                <span key={state} className={`allocation-${state}`} style={{ flexGrow: share }} />
              ) : null
            })}
        </div>
        <dl className="allocation-legend">
          {amountStates.map((state) => (
            <div key={state} className={`allocation-${state}`}>
              <dt>
                <span className="amount-dot" aria-hidden />
                {AMOUNT_STATES[state].label}
              </dt>
              <dd>{balance ? <Amount value={balance[state]} /> : '—'}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}

export function PolicyRow({
  lane,
  policy,
  previewAmount,
  onClick,
  active,
}: {
  lane: Lane
  policy?: Policy
  previewAmount?: string
  onClick?: () => void
  active?: boolean
}) {
  const content = (
    <>
      <span className="policy-row-heading">
        <PolicyTile lane={lane} />
        <span className="policy-text">
          <strong>{POLICIES[lane].title}</strong>
          <small>{POLICIES[lane].rule}</small>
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
      data-lane={lane}
      data-active={active || undefined}
    >
      {content}
    </button>
  ) : (
    <div className="policy-row" data-lane={lane}>
      {content}
    </div>
  )
}
