'use client'

import { useState, type FormEvent } from 'react'
import { CoinAmount } from '@/components/budget-card'
import { Icon, PolicyTile, Status } from '@/components/ui'
import { rescueDeposit, returnDeposit, sweepDeposit, type Action } from '@/lib/actions'
import { formatReadableAmount, isTokenAsset, programAssetUnit, programDenom } from '@/lib/assets'
import {
  chainName,
  findPolicy,
  formatGnot,
  hasOpenFunding,
  policyInfo,
  programPolicies,
  shortenAddress,
  type DepositView,
  type Program,
} from '@/lib/budget'
import {
  DEPOSIT_SEND_GAS,
  depositAddress,
  depositExplorerPath,
  depositFundExplorerPath,
  gnokeyDepositSendCommand,
  validateRefundAddress,
} from '@/lib/deposit'
import { formatDepositLeftoverWarning, previewPooledLeftovers } from '@/lib/leftover-preview'
import { Address } from './dialog'
import { useTreasuryRead } from './read'
import { Skeleton } from './states'
import type { Team } from './workspace'

export function isDepositExitWindowReturnRestricted(program: Program, earmark: string): boolean {
  if (program.status === 'closed' || !earmark) return false
  const policy = findPolicy(program, earmark)
  return Boolean(policy && !policy.retired && policy.pendingCapsETA && policy.pendingCapsETA !== '0')
}

function DepositBucketRow({
  program,
  earmark,
  title,
  team,
  refundTo,
  signer,
  revision,
  onAction,
}: {
  program: Program
  earmark: string
  title: string
  team?: Team
  refundTo: string
  signer?: string
  revision: number
  onAction: (action: Action) => void
}) {
  const [copiedCmd, setCopiedCmd] = useState(false)
  if (!hasOpenFunding(program.release)) return null
  const unit = programAssetUnit(program)
  const denom = programDenom(program) ?? 'ugnot'
  const derived = depositAddress(program.id, earmark, refundTo, program.release)
  const gnowebUrl = depositExplorerPath(program.id, earmark, refundTo, program.release)
  const sendAmount = denom === 'ugnot' ? '1000000' : '1000'
  const sendCmd = gnokeyDepositSendCommand({
    to: derived,
    release: program.release,
    amount: sendAmount,
    denom,
    from: signer || '<your-key>',
  })
  const { data, loading, error } = useTreasuryRead<DepositView>(
    `view=deposit&release=${program.release}&program=${program.id}&earmark=${encodeURIComponent(earmark)}&address=${refundTo}`,
    revision,
    { remember: true },
  )

  const stateTone = data?.state === 'fund' ? 'green' : data?.state === 'wait' ? 'amber' : 'muted'
  const stateLabel = data?.state === 'fund'
    ? 'Ready to sweep'
    : data?.state === 'wait'
      ? 'Waiting'
      : data?.state === 'refund'
        ? 'Refunds to refund address'
        : undefined
  const hasWaiting = Boolean(data && data.waiting !== '0')
  const canSweep = Boolean(hasWaiting && data?.state !== 'wait')
  const exitWindowOnlyRefund = isDepositExitWindowReturnRestricted(program, earmark)
  const isRedeemable = Boolean(data?.redeemable)
  const canReturn = Boolean(isRedeemable && (!exitWindowOnlyRefund || signer === refundTo))
  const exitWindowBlocked = Boolean(isRedeemable && exitWindowOnlyRefund && signer !== refundTo)
  const policy = earmark ? findPolicy(program, earmark) : undefined
  const bucket = earmark ? policy?.earmark : program.general
  const leftoverPreview =
    program.status !== 'closed' && !policy?.retired && bucket
      ? previewPooledLeftovers(bucket)
      : null
  const leftoverWarning = leftoverPreview ? formatDepositLeftoverWarning(leftoverPreview, earmark) : undefined

  return (
    <li className="stake-row">
      <div className="stake-head">
        <span className="earmark-title-line">
          {team ? <PolicyTile lane={team.lane} kind={team.kind} /> : (
            <span className="candy-tile candy-green"><Icon name="bank" /></span>
          )}
          <strong>{title}</strong>
        </span>
        <span className="earmark-tags">
          {stateLabel && <Status tone={stateTone}>{stateLabel}</Status>}
          {data?.redeemable && <Status tone="green">Redeemable</Status>}
        </span>
      </div>

      <div className="earmark-donor-head">
        <Address address={derived} copyLabel={`Copy ${title} deposit address`} />
        <a className="quiet-link" href={gnowebUrl} target="_blank" rel="noreferrer">
          Deposit page on {chainName(program.release)} <Icon name="external" size={14} />
        </a>
      </div>

      {leftoverWarning && (
        <p className="picker-note muted" role="note">
          {leftoverWarning}
        </p>
      )}

      {loading && !data && <Skeleton label="Reading deposit balance…" variant="chip" />}
      {error && <p className="muted">{error}</p>}
      {data && (
        <>
          <dl className="stake-metrics">
            <div>
              <dt>Waiting to sweep</dt>
              <dd><CoinAmount value={data.waiting} unit={unit} /></dd>
            </div>
            <div>
              <dt>In the fund</dt>
              <dd><CoinAmount value={data.contributed} unit={unit} /></dd>
            </div>
            <div>
              <dt>Returned so far</dt>
              <dd><CoinAmount value={data.redeemed} unit={unit} /></dd>
            </div>
          </dl>
          {data.reason && <p className="muted">{data.reason}</p>}
        </>
      )}

      <div className="dialog-shortcuts">
        {canSweep && (
          <button
            type="button"
            className="button button-small"
            aria-haspopup="dialog"
            onClick={() => onAction(sweepDeposit(program, earmark, refundTo))}
          >
            <Icon name="arrow" size={15} /> {data?.state === 'refund' ? 'Return waiting coins' : 'Sweep into fund'}
          </button>
        )}
        {canReturn && (
          <button
            type="button"
            className="button button-small button-outline"
            aria-haspopup="dialog"
            onClick={() => onAction(returnDeposit(program, earmark, refundTo))}
          >
            <Icon name="wallet" size={15} /> Return share
          </button>
        )}
        <button
          type="button"
          className="quiet-link"
          aria-haspopup="dialog"
          onClick={() => onAction(rescueDeposit(program, earmark, refundTo))}
        >
          Rescue wrong coin
        </button>
      </div>
      {exitWindowBlocked && (
        <p className="muted">
          During an exit window, only the refund address ({shortenAddress(refundTo)}) can return this share early.
        </p>
      )}

      <details className="advanced-settings cli-disclosure">
        <summary>Send via gnokey bank transfer</summary>
        <p className="muted">
          Send an ordinary bank transfer with Adena or gnokey, then click Sweep (anyone can sweep). This command sends{' '}
          {formatReadableAmount(sendAmount, denom)} on {chainName(program.release)} (change <code>-send</code> for
          another amount) and pays a {formatGnot(String(DEPOSIT_SEND_GAS.gasFee))} fee.
        </p>
        <code className="mono">{sendCmd}</code>
        <button
          type="button"
          className="button button-small button-outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(sendCmd)
              setCopiedCmd(true)
            } catch {
              setCopiedCmd(false)
            }
          }}
        >
          <Icon name="copy" size={14} /> {copiedCmd ? 'Command copied' : 'Copy send command'}
        </button>
      </details>
    </li>
  )
}

export function DepositAddressesPanel({
  program,
  teams,
  signer,
  revision,
  onAction,
}: {
  program: Program
  teams: Team[]
  signer?: string
  revision: number
  onAction: (action: Action) => void
}) {
  const [customInput, setCustomInput] = useState<string | null>(null)
  const [customRefundTo, setCustomRefundTo] = useState<string | null>(null)
  const [error, setError] = useState('')
  const input = customInput ?? signer ?? ''
  const refundTo = customRefundTo ?? signer ?? ''

  if (!hasOpenFunding(program.release)) return null
  const asset = programDenom(program)
  const tokenFund = Boolean(asset && isTokenAsset(asset))

  const buckets: { key: string; title: string; team?: Team }[] = [
    { key: '', title: 'General fund' },
    ...programPolicies(program).map((policy) => {
      const team = teams.find((entry) => entry.lane === policy.lane)
      return { key: policy.lane, title: team?.title ?? policyInfo(policy.lane).title, team }
    }),
  ]

  function applyRefundAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!hasOpenFunding(program.release)) return
    const trimmed = input.trim()
    const validation = validateRefundAddress(trimmed, program.release)
    if (validation) {
      setError(validation)
      return
    }
    setError('')
    setCustomRefundTo(trimmed)
  }

  const activeRefund = refundTo && !validateRefundAddress(refundTo, program.release) ? refundTo : ''

  return (
    <section className="dashboard-panel" id="deposit-addresses" aria-labelledby="deposit-addresses-title">
      <div className="dashboard-heading">
        <h2 id="deposit-addresses-title">Deposit addresses</h2>
        <a
          className="quiet-link"
          href={depositFundExplorerPath(program.id, program.release)}
          target="_blank"
          rel="noreferrer"
        >
          Fund deposit buckets <Icon name="external" size={14} />
        </a>
      </div>

      {tokenFund ? (
        <p className="muted">
          This fund holds a GRC20 token ({asset}). Deposit addresses accept native coins only, so use Add money for this fund.
        </p>
      ) : (
        <>
          <p className="dash-hint muted">
            Send an ordinary bank transfer (from Adena, <code className="mono">gnokey maketx send</code> or a DAO realm) to a deposit address. Anyone can then sweep it into that bucket. When the fund closes, anyone can send your share of what is left back to your refund address.
          </p>
          <form className="period-picker" onSubmit={applyRefundAddress}>
            <label className="form-field">
              <span>Refund address</span>
              <input
                value={input}
                onChange={(event) => {
                  setCustomInput(event.target.value)
                  setError('')
                }}
                placeholder="g1..."
                spellCheck={false}
                autoComplete="off"
              />
            </label>
            <button type="submit" className="button button-small button-outline">
              Show addresses
            </button>
          </form>
          {error && <p className="form-error" role="alert">{error}</p>}
          {activeRefund ? (
            <>
              <p className="muted">
                Leftovers from these deposit addresses forward to{' '}
                <span className="mono" title={activeRefund}>{shortenAddress(activeRefund)}</span>.
              </p>
              <ul className="stake-list">
                {buckets.map((bucket) => (
                  <DepositBucketRow
                    key={bucket.key || 'general'}
                    program={program}
                    earmark={bucket.key}
                    title={bucket.title}
                    team={bucket.team}
                    refundTo={activeRefund}
                    signer={signer}
                    revision={revision}
                    onAction={onAction}
                  />
                ))}
              </ul>
            </>
          ) : (
            <p className="muted">
              Enter a Gno address (or connect Adena) to compute your deposit addresses for each bucket.
            </p>
          )}
        </>
      )}
    </section>
  )
}
