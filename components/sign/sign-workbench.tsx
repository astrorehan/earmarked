'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { SpendMeters, SpendResult } from '@/components/spending-check'
import { useTreasuryRead } from '@/components/treasury/read'
import { Skeleton } from '@/components/treasury/states'
import { BrandImage, Icon, PolicyTile, Status } from '@/components/ui'
import { formatAssetAmount } from '@/lib/assets'
import {
  ADENA_URL,
  findPolicy,
  formatAmount,
  formatGnot,
  knownPolicyKind,
  policyInfo,
  networkOf,
  programURL,
  releasePlace,
  STATUS_LABELS,
  transactionLink,
  type PolicyDetails,
  type Release,
  type SpendCheckResult,
  type StipendSchedule,
  type Workspace,
} from '@/lib/budget'
import { formatLeftoverPreviewNote, previewPooledLeftovers } from '@/lib/leftover-preview'
import {
  describeSignBatch,
  describeSignRequest,
  type SignBatchRequest,
  type SignRequest,
} from '@/lib/sign-link'
import { batchBudget, gasForMethod, maxDepositUgnot } from '@/lib/gas'
import { predictNextProgramId } from '@/lib/setup-plan'
import { onChainSpendView, PLAIN_SPEND_LIMITS, spendLimitSentence } from '@/lib/spending'
import {
  adena,
  connectWallet,
  isWalletRemembered,
  readWallet,
  setWalletRemembered,
  signBatch,
  signCall,
  switchNetwork,
  WALLET_SESSION_KEY,
  type Receipt,
  type WalletAccount,
} from '@/lib/wallet'
import {
  batchAmountUnit,
  depositRefusal,
  formatAttachedCoins,
  formatSignAmount,
  formatSignArgumentValue,
  isMonospaceArgument,
  requiresSpendCheck,
  signAmountUnit,
  signArgumentLabel,
  signGroupLabel,
  signGroupNote,
  stipendScheduleRefusal,
} from './helpers'

// Shown once in the Fund and Team rows, so the argument list skips them.
const SUMMARY_PARAMS = new Set(['programID', 'lane', 'earmark'])

export function SignWorkbench({ request }: { request: SignRequest }) {
  const { call, realm, method, values, signer: expectedSigner } = request
  const programID = values.programID
  const release = call.release
  const chain = networkOf(release)
  const lane = values.lane
  const needsSpendCheck = requiresSpendCheck(request)
  const callBudget = gasForMethod(call.method)

  const [revision, setRevision] = useState(0)
  const [installed, setInstalled] = useState(false)
  const [account, setAccount] = useState<WalletAccount>()
  const [walletBusy, setWalletBusy] = useState(false)
  const [signing, setSigning] = useState(false)
  const [walletError, setWalletError] = useState('')
  const [receipt, setReceipt] = useState<Receipt>()
  const [copiedHash, setCopiedHash] = useState(false)
  const shouldReadWallet = useRef(false)

  const workspaceQuery = programID
    ? `program=${encodeURIComponent(programID)}&release=${encodeURIComponent(release)}`
    : null
  const workspaceRead = useTreasuryRead<Workspace>(workspaceQuery, revision)

  // A stipends call names a schedule by number, so read it to show who gets paid and whether Onyx would take it now.
  const scheduleID = request.realm === 'stipends' ? values.scheduleID : undefined
  const scheduleRead = useTreasuryRead<PolicyDetails>(
    scheduleID && programID && lane
      ? new URLSearchParams({ view: 'policy', release, program: programID, lane }).toString()
      : null,
    revision,
  )

  const spendQuery =
    needsSpendCheck && programID && lane && values.amount
      ? new URLSearchParams({
          view: 'check',
          release,
          program: programID,
          lane,
          amount: values.amount,
        }).toString()
      : null
  const spendRead = useTreasuryRead<SpendCheckResult>(spendQuery, revision)

  useEffect(() => {
    shouldReadWallet.current = isWalletRemembered()
    let mounted = true
    let seq = 0
    let timer: number | undefined

    async function syncWallet(attempt = 0) {
      if (!mounted) return
      window.clearTimeout(timer)
      const provider = adena()
      setInstalled(Boolean(provider))
      if (!provider) {
        if (shouldReadWallet.current && attempt < 16) {
          timer = window.setTimeout(() => void syncWallet(attempt + 1), 250)
        }
        return
      }
      if (!shouldReadWallet.current) return
      const current = ++seq
      const next = await readWallet().catch(() => undefined)
      if (mounted && shouldReadWallet.current && current === seq) {
        setAccount(next)
      }
    }

    const onFocus = () => void syncWallet()
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== WALLET_SESSION_KEY) return
      const remembered = isWalletRemembered()
      shouldReadWallet.current = remembered
      if (!remembered) setAccount(undefined)
      else void syncWallet()
    }
    onFocus()
    window.addEventListener('focus', onFocus)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      mounted = false
      window.clearTimeout(timer)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [])

  function updateAccount(next?: WalletAccount) {
    shouldReadWallet.current = Boolean(next)
    setWalletRemembered(Boolean(next))
    setAccount(next)
  }

  async function handleConnect() {
    setWalletError('')
    setWalletBusy(true)
    try {
      const next = await connectWallet()
      updateAccount(next)
    } catch (error) {
      setWalletError(error instanceof Error ? error.message : 'Adena could not be connected.')
    } finally {
      setWalletBusy(false)
    }
  }

  async function handleSwitchNetwork() {
    setWalletError('')
    setWalletBusy(true)
    try {
      const next = await switchNetwork(release)
      updateAccount(next)
    } catch (error) {
      setWalletError(error instanceof Error ? error.message : `Could not switch Adena to ${chain.short}.`)
    } finally {
      setWalletBusy(false)
    }
  }

  async function handleSign() {
    if (!account || account.chainId !== chain.chainId || signing || spendBlocked || depositBlocked || scheduleBlocked) return
    setWalletError('')
    setReceipt(undefined)
    setSigning(true)
    try {
      const result = await signCall(call, account.address)
      setReceipt(result)
      setCopiedHash(false)
    } catch (error) {
      setWalletError(error instanceof Error ? error.message : 'The transaction could not be signed.')
    } finally {
      setSigning(false)
    }
  }

  const program = workspaceRead.data?.program
  const unit = signAmountUnit(request, program)
  const inGnot = unit === 'ugnot'
  const fundHref = programID ? programURL(release, programID) : '/treasury'
  const fundLabel = program?.title
    ? `${program.title} (Fund #${programID})`
    : programID
      ? `Fund #${programID}`
      : 'Treasury'

  const policy = program && lane ? findPolicy(program, lane) : undefined
  const policyKind = lane
    ? policy
      ? knownPolicyKind(release, lane, policy.path)
      : realm === 'openGrants'
        ? 'open_grants'
        : realm === 'treasury' || realm === 'deposit'
          ? 'custom'
          : realm
    : undefined
  const teamTitle = lane
    ? policyInfo(lane, policyKind).title
    : values.earmark !== undefined
      ? values.earmark
        ? policyInfo(values.earmark).title
        : 'General fund'
      : 'Fund-wide'

  const teamKey = lane ?? (values.earmark || undefined)

  const headline = describeSignRequest(request, (raw) => formatSignAmount(raw, unit))
  const groupNote = signGroupNote(request)

  const protectedPool = program ? BigInt(program.reserveFloor ?? '0') > 0n && !policy?.canBreachFloor : false
  const spendCheck = spendRead.data
    ? onChainSpendView(spendRead.data, protectedPool, spendRead.data.available ?? program?.balance.available)
    : undefined
  const spendLoading = needsSpendCheck && spendRead.loading && !spendRead.data
  const spendFailedOnChain = Boolean(
    needsSpendCheck && (spendRead.data?.allowed === false || Boolean(spendRead.error)),
  )
  const spendBlocked = spendLoading || spendFailedOnChain

  const chainLimit = spendCheck?.bindingConstraint ? PLAIN_SPEND_LIMITS[spendCheck.bindingConstraint].error : undefined
  const frozenOrRetired =
    spendCheck?.bindingConstraint === 'lane_frozen' ||
    spendCheck?.bindingConstraint === 'lane_retired' ||
    spendCheck?.bindingConstraint === 'exit_window'
  const spendDescription =
    chainLimit && spendCheck
      ? frozenOrRetired
        ? spendLimitSentence(chainLimit)
        : (
          <>
            {spendLimitSentence(chainLimit)} Largest amount within the limits is{' '}
            {inGnot
              ? <span title={formatAssetAmount(spendCheck.maxAllowed.toString(), unit ?? 'ugnot')}>{formatGnot(spendCheck.maxAllowed.toString())}</span>
              : formatAssetAmount(spendCheck.maxAllowed.toString(), unit ?? 'raw units')}.
          </>
        )
      : undefined

  const signerMismatch = Boolean(expectedSigner && account && account.address !== expectedSigner)
  // A deposit is only signable once the fund has loaded and Onyx would take it.
  const isDeposit = Boolean(method.send)
  const depositChecking = isDeposit && !program && workspaceRead.loading
  const depositUnchecked = isDeposit && !program && !workspaceRead.loading
  const depositRefused = isDeposit && program ? depositRefusal(request, program, account?.address) : undefined
  const depositBlocked = isDeposit && (!program || Boolean(depositRefused))
  const schedule = scheduleID ? scheduleRead.data?.schedules?.find((entry) => entry.id === scheduleID) : undefined
  const scheduleRefused = scheduleID && scheduleRead.data && !schedule
    ? scheduleRead.data.schedulesPruned
      ? 'This fund has closed and its schedule records were cleared.'
      : `Schedule #${scheduleID} does not exist in this team.`
    : stipendScheduleRefusal(call.method, schedule, workspaceRead.data?.height, release)
  const scheduleBlocked = Boolean(scheduleRefused)
  const earmarkLane = call.method === 'Fund' ? (values.earmark ?? '') : ''
  const earmarkPolicy = program && earmarkLane ? findPolicy(program, earmarkLane) : undefined
  const fundBucket = call.method === 'Fund' && program
    ? earmarkLane
      ? earmarkPolicy?.earmark
      : program.general
    : undefined
  const fundAmount = call.amount ?? values.amount
  const leftoverPreview =
    call.method === 'Fund' && !depositBlocked && fundBucket
      ? previewPooledLeftovers(fundBucket, fundAmount)
      : null
  const leftoverNote = leftoverPreview
    ? formatLeftoverPreviewNote(leftoverPreview, unit ?? 'ugnot', earmarkLane)
    : undefined
  const onOnyx = account?.chainId === chain.chainId
  const confirmed = receipt && (receipt.status === 'confirmed' || receipt.status === 'submitted')

  return (
    <div className="sign-container">
      <header className="sign-head">
        <div className="sign-eyebrow">
          <span className="sign-chip">
            <Icon name="shield" size={14} />
            {signGroupLabel(method.group)}
          </span>
          <span className="label-mono">{releasePlace(release)}</span>
        </div>
        <h1 className="sign-headline">{headline}</h1>
        <p className="sign-sub">
          Review the validated transaction details below before signing in Adena.
        </p>
      </header>

      <div className="sign-note" data-tone={groupNote.tone}>
        <Icon
          name={groupNote.tone === 'warning' ? 'alert' : 'info'}
          size={18}
          className="sign-note-icon"
        />
        <div className="sign-note-body">
          <p>{groupNote.text}</p>
          {groupNote.requestHref && groupNote.requestLabel && (
            <Link className="sign-inline-link" href={groupNote.requestHref}>
              {groupNote.requestLabel}
              <Icon name="arrow" size={15} />
            </Link>
          )}
        </div>
      </div>

      {depositRefused && (
        <div className="sign-note" data-tone="error" role="alert">
          <Icon name="alert" size={18} className="sign-note-icon" />
          <div className="sign-note-body">
            <strong>This deposit will be refused on {chain.short}</strong>
            <p>{depositRefused}</p>
          </div>
        </div>
      )}

      {scheduleRefused && (
        <div className="sign-note" data-tone="error" role="alert">
          <Icon name="alert" size={18} className="sign-note-icon" />
          <div className="sign-note-body">
            <strong>{chain.short} would refuse this right now</strong>
            <p>{scheduleRefused}</p>
            <button type="button" className="sign-inline-link" onClick={() => setRevision((value) => value + 1)}>
              <Icon name="refresh" size={15} /> Check again
            </button>
          </div>
        </div>
      )}

      {leftoverNote && (
        <div className="sign-note" data-tone="info" role="status">
          <Icon name="info" size={18} className="sign-note-icon" />
          <div className="sign-note-body">
            <p>{leftoverNote}</p>
          </div>
        </div>
      )}

      {needsSpendCheck && (
        <section className="sign-panel sign-spend-section" aria-labelledby="sign-spend-title">
          <div className="sign-panel-head">
            <h2 id="sign-spend-title">On-chain spending check</h2>
            {spendCheck && (
              <Status tone={spendCheck.allowed ? 'green' : 'red'}>
                {spendCheck.allowed ? 'Allowed' : 'Would be refused'}
              </Status>
            )}
          </div>
          {spendLoading && <Skeleton label={`Checking spending limits on ${chain.short}…`} />}
          {spendRead.error && (
            <div className="sign-spend-section">
              <p role="alert" className="form-error">
                {spendRead.error}
              </p>
              <button
                type="button"
                className="quiet-link"
                onClick={() => setRevision((value) => value + 1)}
              >
                <Icon name="refresh" size={15} /> Retry spending check
              </button>
            </div>
          )}
          {spendCheck && values.amount && (
            <>
              <SpendResult
                check={spendCheck}
                amount={values.amount}
                description={spendDescription}
                unit={unit ?? 'ugnot'}
                inGnot={inGnot}
                limits={PLAIN_SPEND_LIMITS}
              />
              <SpendMeters
                check={spendCheck}
                amount={values.amount}
                onChain
                unit={unit ?? 'ugnot'}
                inGnot={inGnot}
                limits={PLAIN_SPEND_LIMITS}
              />
            </>
          )}
        </section>
      )}

      <section className="sign-panel" aria-labelledby="sign-details-title">
        <div className="sign-panel-head">
          <h2 id="sign-details-title">Transaction details</h2>
          {workspaceRead.loading && !program && (
            <span className="label-mono">Reading fund on {chain.short}…</span>
          )}
          {program && (
            <Status tone={program.status === 'active' ? 'green' : program.status === 'draft' ? 'violet' : 'muted'}>
              {STATUS_LABELS[program.status]}{program.asset ? ` · ${program.asset === 'ugnot' ? 'GNOT' : program.asset}` : ''}
            </Status>
          )}
        </div>

        {workspaceRead.error && (
          <div className="sign-spend-section">
            <p className="sign-sub" role="status">
              Could not load this fund from {chain.short}: {workspaceRead.error.replace(/\.$/, '')}. The details below are the
              checked values from the link.
            </p>
            <button
              type="button"
              className="quiet-link"
              onClick={() => setRevision((value) => value + 1)}
            >
              <Icon name="refresh" size={15} /> Retry reading the fund
            </button>
          </div>
        )}

        <dl className="sign-details">
          {programID && (
            <div className="sign-detail-row">
              <dt>Fund</dt>
              <dd className="sign-fund-cell">
                <Link className="sign-inline-link" href={fundHref}>
                  {fundLabel}
                  <Icon name="arrow" size={14} />
                </Link>
              </dd>
            </div>
          )}

          <div className="sign-detail-row">
            <dt>Team &amp; function</dt>
            <dd className="sign-team-cell">
              {lane && <PolicyTile lane={lane} kind={policyKind} />}
              <span>
                {teamTitle}
                {teamKey && <span className="mono sign-team-key"> ({teamKey})</span>}
              </span>
              <code className="sign-func-badge mono">{call.method}</code>
            </dd>
          </div>

          {method.params.filter((name) => !SUMMARY_PARAMS.has(name)).map((name) => {
            const rawValue = values[name]
            const formatted = formatSignArgumentValue(name, rawValue, unit, release)
            const isRequestLink = name === 'itemID' && Boolean(lane) && Boolean(programID)
            return (
              <div className="sign-detail-row" key={name}>
                <dt>{signArgumentLabel(name)}</dt>
                <dd className={isMonospaceArgument(name) ? 'mono sign-mono-value' : undefined}>
                  {isRequestLink ? (
                    <Link
                      className="sign-inline-link"
                      href={programURL(release, programID, { lane: lane!, id: rawValue })}
                    >
                      {formatted}
                      <Icon name="arrow" size={14} />
                    </Link>
                  ) : (
                    formatted
                  )}
                </dd>
              </div>
            )
          })}

          {schedule && (
            <ScheduleRows schedule={schedule} quorum={scheduleRead.data?.quorum} unit={unit} release={release} />
          )}

          <div className="sign-detail-row">
            <dt>Attached coins</dt>
            <dd className={call.amount !== undefined ? 'mono sign-mono-value' : undefined}>
              {formatAttachedCoins(call)}
            </dd>
          </div>

          <div className="sign-detail-row">
            <dt>Gas fee</dt>
            <dd>{formatGnot(String(callBudget.gasFee))}</dd>
          </div>

          <div className="sign-detail-row">
            <dt>Storage deposit</dt>
            <dd>Up to {formatGnot(maxDepositUgnot(callBudget).toString())}, for the data this call writes (unused amount stays in your wallet)</dd>
          </div>

          <div className="sign-detail-row">
            <dt>Realm</dt>
            <dd>
              <code className="sign-realm-path mono">{call.realm}</code>
            </dd>
          </div>
        </dl>
      </section>

      {confirmed && receipt ? (
        <section className="sign-receipt" aria-labelledby="sign-receipt-title" role="status">
          <div className="sign-receipt-head">
            <Icon name="check" size={20} />
            <h2 id="sign-receipt-title">
              {receipt.status === 'confirmed' ? 'Transaction confirmed' : 'Transaction submitted'}
            </h2>
          </div>
          {receipt.hash && (
            <div className="sign-account-box">
              <a
                className="sign-hash-link mono"
                href={transactionLink(receipt.hash, release)}
                target="_blank"
                rel="noreferrer"
              >
                {receipt.hash}
                <Icon name="external" size={14} />
              </a>
              <button
                type="button"
                className="icon-button"
                aria-label={copiedHash ? 'Transaction hash copied' : 'Copy transaction hash'}
                title={copiedHash ? 'Copied' : 'Copy transaction hash'}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(receipt.hash!)
                    setCopiedHash(true)
                  } catch {
                    setCopiedHash(false)
                  }
                }}
              >
                <Icon name={copiedHash ? 'check' : 'copy'} size={16} />
              </button>
            </div>
          )}
          <div className="sign-actions">
            <Link className="button" href={fundHref}>
              Back to {fundLabel}
              <Icon name="arrow" size={16} />
            </Link>
            {lane && values.itemID && (
              <Link
                className="button button-outline"
                href={programURL(release, programID, { lane, id: values.itemID })}
              >
                View request #{values.itemID}
              </Link>
            )}
          </div>
        </section>
      ) : (
        <section className="sign-panel" aria-labelledby="sign-wallet-title">
          <div className="sign-wallet-head">
            <div className="sign-wallet-brand">
              <BrandImage brand="adena" size={28} />
              <div>
                <h2 id="sign-wallet-title">Sign with Adena</h2>
                <small>{chain.name} ({chain.chainId})</small>
              </div>
            </div>
            {account ? (
              <Status tone={onOnyx ? 'green' : 'amber'}>
                {onOnyx ? `Connected on ${chain.short}` : `Switch to ${chain.short}`}
              </Status>
            ) : (
              <Status tone="muted">{installed ? 'Not connected' : 'Adena not detected'}</Status>
            )}
          </div>

          {expectedSigner && !signerMismatch && (
            <p className="sign-sub">
              Expected account: <code className="mono sign-mono-value">{expectedSigner}</code>
            </p>
          )}

          {account && (
            <div className="sign-account-box">
              <code className="mono">{account.address}</code>
              <button
                type="button"
                className="quiet-link"
                onClick={() => updateAccount(undefined)}
                disabled={walletBusy || signing}
              >
                Disconnect
              </button>
            </div>
          )}

          {signerMismatch && account && expectedSigner && (
            <div className="sign-note" data-tone="warning" role="alert">
              <Icon name="alert" size={18} className="sign-note-icon" />
              <div className="sign-note-body">
                <strong>Connected account does not match the link</strong>
                <p>
                  This link expects <code className="mono">{expectedSigner}</code>, but Adena is
                  connected as <code className="mono">{account.address}</code>. Switch accounts in
                  Adena if you meant to sign with the expected address.
                </p>
              </div>
            </div>
          )}

          {receipt?.status === 'rejected' && (
            <div className="sign-note" data-tone="error" role="alert">
              <Icon name="alert" size={18} className="sign-note-icon" />
              <div className="sign-note-body">
                <strong>{chain.short} rejected the transaction</strong>
                <p>{receipt.error ?? 'Check the fund state and try again.'}</p>
                {receipt.hash && (
                  <a
                    className="sign-inline-link mono"
                    href={transactionLink(receipt.hash, release)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View transaction {receipt.hash.slice(0, 12)}…
                    <Icon name="external" size={14} />
                  </a>
                )}
              </div>
            </div>
          )}

          {walletError && (
            <p role="alert" className="form-error">
              {walletError}
            </p>
          )}

          {(spendFailedOnChain || depositRefused || depositUnchecked) && (
            <p className="sign-sub" role="status">
              {depositRefused
                ? `Signing is disabled because ${chain.short} would refuse this deposit.`
                : depositUnchecked
                  ? `Signing is disabled until the fund loads from ${chain.short}.`
                  : `Signing is disabled because ${chain.short} would refuse this request.`}
            </p>
          )}

          {!installed ? (
            <div className="sign-note" data-tone="warning">
              <Icon name="wallet" size={18} className="sign-note-icon" />
              <div className="sign-note-body">
                <p>
                  Adena was not found in this browser. Open this link in a desktop browser with
                  Adena installed to sign.
                </p>
                <a className="sign-inline-link" href={ADENA_URL} target="_blank" rel="noreferrer">
                  Install Adena
                  <Icon name="external" size={14} />
                </a>
              </div>
            </div>
          ) : !account ? (
            <div className="sign-actions">
              <button
                type="button"
                className="button button-wide"
                onClick={() => void handleConnect()}
                disabled={walletBusy}
              >
                <Icon name="wallet" size={18} />
                {walletBusy ? 'Waiting for Adena…' : 'Connect Adena'}
              </button>
            </div>
          ) : !onOnyx ? (
            <div className="sign-actions">
              <button
                type="button"
                className="button button-wide"
                onClick={() => void handleSwitchNetwork()}
                disabled={walletBusy}
              >
                <Icon name="refresh" size={18} />
                {walletBusy ? 'Switching network…' : `Switch to ${chain.short}`}
              </button>
            </div>
          ) : (
            <div className="sign-actions">
              <button
                type="button"
                className="button button-wide"
                onClick={() => void handleSign()}
                disabled={signing || spendBlocked || depositBlocked || scheduleBlocked}
              >
                <Icon name="wallet" size={18} />
                {signing
                  ? 'Waiting for Adena…'
                  : spendLoading
                    ? 'Checking spending limits…'
                    : depositChecking
                      ? `Checking the fund on ${chain.short}…`
                      : 'Review and sign in Adena'}
              </button>
            </div>
          )}

          <div className="sign-actions">
            {chain.faucetUrl && (
              <a className="quiet-link" href={chain.faucetUrl} target="_blank" rel="noreferrer">
                Get test GNOT <Icon name="external" size={14} />
              </a>
            )}
            <Link className="quiet-link" href="/ai">
              Connect your AI <Icon name="arrow" size={14} />
            </Link>
          </div>
        </section>
      )}
    </div>
  )
}

const SCHEDULE_STATUS: Record<Exclude<StipendSchedule['status'], 'active' | 'pending'>, string> = {
  completed: 'None: every payment has run',
  stopped: 'None: the schedule was stopped',
  rejected: 'None: the approvers rejected it',
}

/** The live schedule behind a stipends call: who is paid, how much, and when the next payment can run. */
function ScheduleRows({ schedule, quorum, unit, release }: { schedule: StipendSchedule; quorum?: number; unit?: string; release: Release }) {
  const approvals = schedule.votes.filter((vote) => vote === 'approved').length
  const next = schedule.status === 'pending'
    ? `Waiting for approval${quorum ? ` (${approvals} of ${quorum})` : ''}`
    : schedule.status === 'active'
      ? schedule.dueNow
        ? `Payment ${BigInt(schedule.paidCount) + 1n} is due now (since block ${formatAmount(schedule.nextDueHeight)})`
        : `Payment ${BigInt(schedule.paidCount) + 1n} at block ${formatAmount(schedule.nextDueHeight)}`
      : SCHEDULE_STATUS[schedule.status]
  return (
    <>
      <div className="sign-detail-row">
        <dt>Payee</dt>
        <dd className="mono sign-mono-value">{schedule.recipient}</dd>
      </div>
      <div className="sign-detail-row">
        <dt>Each payment</dt>
        <dd>{formatSignArgumentValue('amount', schedule.amount, unit, release)}</dd>
      </div>
      <div className="sign-detail-row">
        <dt>Progress</dt>
        <dd>
          {schedule.paidCount} of {schedule.totalPayments} paid, every {formatSignArgumentValue('everyBlocks', schedule.everyBlocks, undefined, release)}
        </dd>
      </div>
      <div className="sign-detail-row">
        <dt>Next payment</dt>
        <dd>{next}</dd>
      </div>
      {schedule.memo && (
        <div className="sign-detail-row">
          <dt>Purpose</dt>
          <dd>{schedule.memo}</dd>
        </div>
      )}
    </>
  )
}

export function SignBatchWorkbench({ batch }: { batch: SignBatchRequest }) {
  const { release, requests, calls, signer: expectedSigner } = batch
  const chain = networkOf(release)
  const unit = batchAmountUnit(batch)
  const formatAmountForBatch = (raw: string) => formatSignAmount(raw, unit)
  const headline = describeSignBatch(batch, formatAmountForBatch)
  const budget = batchBudget(calls.map(({ method }) => method))
  const attachedTotals = [...calls.reduce((totals, call) => {
    if (call.amount === undefined) return totals
    const denom = call.denom ?? 'ugnot'
    return totals.set(denom, (totals.get(denom) ?? 0n) + BigInt(call.amount))
  }, new Map<string, bigint>())]

  const createRequest = requests[0]?.realm === 'treasury' && requests[0].call.method === 'CreateProgram'
    ? requests[0]
    : undefined
  const addedTeams = requests.filter((entry) => entry.realm === 'treasury' && entry.call.method === 'AddPolicy')
  const openRequest = requests.find((entry) => entry.realm === 'treasury' && entry.call.method === 'Open')
  const predictedProgramId = addedTeams[0]?.values.programID ?? openRequest?.values.programID

  const [revision, setRevision] = useState(0)
  const [installed, setInstalled] = useState(false)
  const [account, setAccount] = useState<WalletAccount>()
  const [walletBusy, setWalletBusy] = useState(false)
  const [signing, setSigning] = useState(false)
  const [walletError, setWalletError] = useState('')
  const [receipt, setReceipt] = useState<Receipt>()
  const [copiedHash, setCopiedHash] = useState(false)
  const shouldReadWallet = useRef(false)

  // When creating a new fund atomically, verify the predicted program ID against Onyx's LatestProgramID.
  const latestRead = useTreasuryRead<{ id: string }>(
    createRequest && predictedProgramId ? `view=latest&release=${encodeURIComponent(release)}` : null,
    revision,
  )

  useEffect(() => {
    shouldReadWallet.current = isWalletRemembered()
    let mounted = true
    let seq = 0
    let timer: number | undefined

    async function syncWallet(attempt = 0) {
      if (!mounted) return
      window.clearTimeout(timer)
      const provider = adena()
      setInstalled(Boolean(provider))
      if (!provider) {
        if (shouldReadWallet.current && attempt < 16) {
          timer = window.setTimeout(() => void syncWallet(attempt + 1), 250)
        }
        return
      }
      if (!shouldReadWallet.current) return
      const current = ++seq
      const next = await readWallet().catch(() => undefined)
      if (mounted && shouldReadWallet.current && current === seq) {
        setAccount(next)
      }
    }

    const onFocus = () => void syncWallet()
    const onStorage = (event: StorageEvent) => {
      if (event.key !== WALLET_SESSION_KEY) return
      shouldReadWallet.current = isWalletRemembered()
      if (!shouldReadWallet.current) setAccount(undefined)
      else void syncWallet()
    }
    onFocus()
    window.addEventListener('focus', onFocus)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      mounted = false
      window.clearTimeout(timer)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [])

  function updateAccount(next?: WalletAccount) {
    shouldReadWallet.current = Boolean(next)
    setWalletRemembered(Boolean(next))
    setAccount(next)
  }

  async function handleConnect() {
    setWalletError('')
    setWalletBusy(true)
    try {
      const next = await connectWallet()
      updateAccount(next)
    } catch (error) {
      setWalletError(error instanceof Error ? error.message : 'Adena could not be connected.')
    } finally {
      setWalletBusy(false)
    }
  }

  async function handleSwitchNetwork() {
    setWalletError('')
    setWalletBusy(true)
    try {
      const next = await switchNetwork(release)
      updateAccount(next)
    } catch (error) {
      setWalletError(error instanceof Error ? error.message : `Could not switch Adena to ${chain.short}.`)
    } finally {
      setWalletBusy(false)
    }
  }

  let chainNextId: string | undefined
  if (latestRead.data?.id !== undefined) {
    try {
      chainNextId = predictNextProgramId(latestRead.data.id)
    } catch {
      chainNextId = undefined
    }
  }
  const idMismatch = Boolean(createRequest && predictedProgramId && chainNextId && chainNextId !== predictedProgramId)

  async function handleSignBatch() {
    if (!account || account.chainId !== chain.chainId || signing || idMismatch) return
    setWalletError('')
    setReceipt(undefined)
    setSigning(true)
    try {
      // Gno multi-message transactions are atomic: if any message fails (for example, another
      // fund was created concurrently), none of the calls apply.
      const result = await signBatch(calls, account.address)
      setReceipt(result)
      setCopiedHash(false)
      if (result.status === 'rejected') {
        setRevision((value) => value + 1)
      }
    } catch (error) {
      setWalletError(error instanceof Error ? error.message : 'The transaction could not be signed.')
    } finally {
      setSigning(false)
    }
  }

  const signerMismatch = Boolean(expectedSigner && account && account.address !== expectedSigner)
  const onOnyx = account?.chainId === chain.chainId
  const confirmed = receipt && (receipt.status === 'confirmed' || receipt.status === 'submitted')
  const createdProgramId = receipt?.program ?? predictedProgramId
  const fundHref = createdProgramId ? programURL(release, createdProgramId) : '/treasury'

  return (
    <div className="sign-container">
      <header className="sign-head">
        <div className="sign-eyebrow">
          <span className="sign-chip">
            <Icon name="layers" size={14} />
            Atomic batch · {calls.length} messages
          </span>
          <span className="label-mono">{releasePlace(release)}</span>
        </div>
        <h1 className="sign-headline">{headline}</h1>
        <p className="sign-sub">
          All {calls.length} messages run in one atomic transaction. If any step fails on {chain.short}, nothing applies.
        </p>
      </header>

      {idMismatch && chainNextId && predictedProgramId && (
        <div className="sign-note" data-tone="error" role="alert">
          <Icon name="alert" size={18} className="sign-note-icon" />
          <div className="sign-note-body">
            <strong>This link is out of date</strong>
            <p>
              Another fund was created on {chain.short} since this link was prepared. This link targets Fund #{predictedProgramId},
              but the next available fund number is now Fund #{chainNextId}. Ask your AI assistant to prepare a fresh
              link, or use the setup wizard in Earmarked.
            </p>
          </div>
        </div>
      )}

      {createRequest && predictedProgramId && chainNextId === predictedProgramId && (
        <div className="sign-note" data-tone="info" role="status">
          <Icon name="check" size={18} className="sign-note-icon" />
          <div className="sign-note-body">
            <p>
              Checked against {chain.short}: Fund #{predictedProgramId} is the next fund number. Signing once creates
              {openRequest ? ', configures, and opens' : ' and configures'} it atomically.
            </p>
          </div>
        </div>
      )}

      <section className="sign-panel" aria-labelledby="sign-batch-summary-title">
        <div className="sign-panel-head">
          <h2 id="sign-batch-summary-title">Transaction summary</h2>
          <Status tone="green">1 signature · {calls.length} messages</Status>
        </div>

        <dl className="sign-details">
          <div className="sign-detail-row">
            <dt>Messages</dt>
            <dd>{budget.messageCount} calls in one transaction</dd>
          </div>
          {attachedTotals.length > 0 && (
            <div className="sign-detail-row">
              <dt>{openRequest && attachedTotals.length === 1 && calls.filter((call) => call.amount !== undefined).length === 1 ? 'Opening deposit' : 'Attached coins'}</dt>
              <dd>{attachedTotals.map(([denom, total]) => formatSignAmount(total.toString(), denom)).join(' + ')}</dd>
            </div>
          )}
          <div className="sign-detail-row">
            <dt>Storage deposit cap</dt>
            <dd>Up to {formatGnot(budget.maxStorageDepositUgnot)} (unused amount stays in your wallet)</dd>
          </div>
          <div className="sign-detail-row">
            <dt>Gas fee</dt>
            <dd>{formatGnot(budget.gasFeeUgnot)}</dd>
          </div>
        </dl>
      </section>

      <section className="sign-panel" aria-labelledby="sign-batch-steps-title">
        <div className="sign-panel-head">
          <h2 id="sign-batch-steps-title">What happens on chain</h2>
          <span className="label-mono">In exact order</span>
        </div>

        <ol className="sign-batch-list">
          {requests.map((entry, index) => {
            const stepSummary = describeSignRequest(entry, formatAmountForBatch)
            return (
              <li className="sign-batch-step" key={`${entry.realm}-${entry.call.method}-${index}`}>
                <div className="sign-batch-step-head">
                  <span className="sign-batch-index">{index + 1}</span>
                  <div className="sign-batch-step-copy">
                    <p className="sign-batch-step-summary">{stepSummary}</p>
                    <code className="sign-func-badge mono">
                      {entry.realm}.{entry.call.method}
                    </code>
                  </div>
                </div>
                <details className="sign-batch-details">
                  <summary>Inspect parameters</summary>
                  <dl className="sign-details">
                    {entry.method.params.map((name) => (
                      <div className="sign-detail-row" key={name}>
                        <dt>{signArgumentLabel(name)}</dt>
                        <dd className={isMonospaceArgument(name) ? 'mono sign-mono-value' : undefined}>
                          {formatSignArgumentValue(name, entry.values[name], unit, release)}
                        </dd>
                      </div>
                    ))}
                    {entry.call.amount !== undefined && (
                      <div className="sign-detail-row">
                        <dt>Attached coins</dt>
                        <dd>{formatAttachedCoins(entry.call)}</dd>
                      </div>
                    )}
                    <div className="sign-detail-row">
                      <dt>Realm</dt>
                      <dd>
                        <code className="sign-realm-path mono">{entry.call.realm}</code>
                      </dd>
                    </div>
                  </dl>
                </details>
              </li>
            )
          })}
        </ol>
      </section>

      {confirmed && receipt ? (
        <section className="sign-receipt" aria-labelledby="sign-batch-receipt-title" role="status">
          <div className="sign-receipt-head">
            <Icon name="check" size={20} />
            <h2 id="sign-batch-receipt-title">
              {receipt.status === 'confirmed' ? (createRequest ? 'Fund created' : 'Transaction confirmed') : 'Transaction submitted'}
            </h2>
          </div>
          {receipt.hash && (
            <div className="sign-account-box">
              <a
                className="sign-hash-link mono"
                href={transactionLink(receipt.hash, release)}
                target="_blank"
                rel="noreferrer"
              >
                {receipt.hash}
                <Icon name="external" size={14} />
              </a>
              <button
                type="button"
                className="icon-button"
                aria-label={copiedHash ? 'Transaction hash copied' : 'Copy transaction hash'}
                title={copiedHash ? 'Copied' : 'Copy transaction hash'}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(receipt.hash!)
                    setCopiedHash(true)
                  } catch {
                    setCopiedHash(false)
                  }
                }}
              >
                <Icon name={copiedHash ? 'check' : 'copy'} size={16} />
              </button>
            </div>
          )}
          <div className="sign-actions">
            <Link className="button" href={fundHref}>
              Open {createdProgramId ? `Fund #${createdProgramId}` : 'treasury'}
              <Icon name="arrow" size={16} />
            </Link>
            {createdProgramId && addedTeams.map((teamReq) => (
              <Link
                key={teamReq.values.lane}
                className="button button-outline"
                href={`/treasury/teams/${encodeURIComponent(teamReq.values.lane)}?program=${createdProgramId}&release=${release}`}
              >
                {policyInfo(teamReq.values.lane).title}
              </Link>
            ))}
          </div>
        </section>
      ) : (
        <section className="sign-panel" aria-labelledby="sign-batch-wallet-title">
          <div className="sign-wallet-head">
            <div className="sign-wallet-brand">
              <BrandImage brand="adena" size={28} />
              <div>
                <h2 id="sign-batch-wallet-title">Sign once with Adena</h2>
                <small>{chain.name} ({chain.chainId})</small>
              </div>
            </div>
            {account ? (
              <Status tone={onOnyx ? 'green' : 'amber'}>
                {onOnyx ? `Connected on ${chain.short}` : `Switch to ${chain.short}`}
              </Status>
            ) : (
              <Status tone="muted">{installed ? 'Not connected' : 'Adena not detected'}</Status>
            )}
          </div>

          {expectedSigner && !signerMismatch && (
            <p className="sign-sub">
              Expected account: <code className="mono sign-mono-value">{expectedSigner}</code>
            </p>
          )}

          {account && (
            <div className="sign-account-box">
              <code className="mono">{account.address}</code>
              <button
                type="button"
                className="quiet-link"
                onClick={() => updateAccount(undefined)}
                disabled={walletBusy || signing}
              >
                Disconnect
              </button>
            </div>
          )}

          {signerMismatch && account && expectedSigner && (
            <div className="sign-note" data-tone="warning" role="alert">
              <Icon name="alert" size={18} className="sign-note-icon" />
              <div className="sign-note-body">
                <strong>Connected account does not match the link</strong>
                <p>
                  This link expects <code className="mono">{expectedSigner}</code>, but Adena is connected as{' '}
                  <code className="mono">{account.address}</code>.
                </p>
              </div>
            </div>
          )}

          {receipt?.status === 'rejected' && (
            <div className="sign-note" data-tone="error" role="alert">
              <Icon name="alert" size={18} className="sign-note-icon" />
              <div className="sign-note-body">
                <strong>{chain.short} rejected the transaction</strong>
                <p>{receipt.error ?? 'Nothing was created. Check the details and try again.'}</p>
              </div>
            </div>
          )}

          {walletError && (
            <p role="alert" className="form-error">
              {walletError}
            </p>
          )}

          {!installed ? (
            <div className="sign-note" data-tone="warning">
              <Icon name="wallet" size={18} className="sign-note-icon" />
              <div className="sign-note-body">
                <p>
                  Adena was not found in this browser. Open this link in a desktop browser with Adena installed to sign.
                </p>
                <a className="sign-inline-link" href={ADENA_URL} target="_blank" rel="noreferrer">
                  Install Adena
                  <Icon name="external" size={14} />
                </a>
              </div>
            </div>
          ) : !account ? (
            <div className="sign-actions">
              <button
                type="button"
                className="button button-wide"
                onClick={() => void handleConnect()}
                disabled={walletBusy}
              >
                <Icon name="wallet" size={18} />
                {walletBusy ? 'Waiting for Adena…' : 'Connect Adena'}
              </button>
            </div>
          ) : !onOnyx ? (
            <div className="sign-actions">
              <button
                type="button"
                className="button button-wide"
                onClick={() => void handleSwitchNetwork()}
                disabled={walletBusy}
              >
                <Icon name="refresh" size={18} />
                {walletBusy ? 'Switching network…' : `Switch to ${chain.short}`}
              </button>
            </div>
          ) : (
            <div className="sign-actions">
              <button
                type="button"
                className="button button-wide"
                onClick={() => void handleSignBatch()}
                disabled={signing || idMismatch}
              >
                <Icon name="wallet" size={18} />
                {signing
                  ? 'Waiting for Adena…'
                  : idMismatch
                    ? 'Link out of date — refresh needed'
                    : `Sign ${calls.length} messages in Adena`}
              </button>
            </div>
          )}

          <div className="sign-actions">
            {chain.faucetUrl && (
              <a className="quiet-link" href={chain.faucetUrl} target="_blank" rel="noreferrer">
                Get test GNOT <Icon name="external" size={14} />
              </a>
            )}
            <Link className="quiet-link" href="/ai">
              Connect your AI <Icon name="arrow" size={14} />
            </Link>
          </div>
        </section>
      )}
    </div>
  )
}
