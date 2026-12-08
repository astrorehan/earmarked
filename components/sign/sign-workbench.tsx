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
  CHAIN_ID,
  FAUCET_URL,
  findPolicy,
  formatGnot,
  knownPolicyKind,
  policyInfo,
  programURL,
  STATUS_LABELS,
  transactionLink,
  type SpendCheckResult,
  type Workspace,
} from '@/lib/budget'
import { formatLeftoverPreviewNote, previewPooledLeftovers } from '@/lib/leftover-preview'
import { describeSignRequest, type SignRequest } from '@/lib/sign-link'
import { onChainSpendView, PLAIN_SPEND_LIMITS, spendLimitSentence } from '@/lib/spending'
import {
  adena,
  connectWallet,
  readWallet,
  signCall,
  switchToOnyx,
  type Receipt,
  type WalletAccount,
} from '@/lib/wallet'
import {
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
} from './helpers'

const WALLET_SESSION_KEY = 'earmarked-wallet'

// Shown once in the Fund and Team rows, so the argument list skips them.
const SUMMARY_PARAMS = new Set(['programID', 'lane', 'earmark'])

export function SignWorkbench({ request }: { request: SignRequest }) {
  const { call, realm, method, values, signer: expectedSigner } = request
  const programID = values.programID
  const release = call.release
  const lane = values.lane
  const needsSpendCheck = requiresSpendCheck(request)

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
    try {
      shouldReadWallet.current = sessionStorage.getItem(WALLET_SESSION_KEY) === 'connected'
    } catch {
      /* Session storage is optional. */
    }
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
    onFocus()
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      mounted = false
      window.clearTimeout(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [])

  function updateAccount(next?: WalletAccount) {
    shouldReadWallet.current = Boolean(next)
    try {
      if (next) sessionStorage.setItem(WALLET_SESSION_KEY, 'connected')
      else sessionStorage.removeItem(WALLET_SESSION_KEY)
    } catch {
      /* Ignore storage failure. */
    }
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
      const next = await switchToOnyx()
      updateAccount(next)
    } catch (error) {
      setWalletError(error instanceof Error ? error.message : 'Could not switch Adena to Onyx.')
    } finally {
      setWalletBusy(false)
    }
  }

  async function handleSign() {
    if (!account || account.chainId !== CHAIN_ID || signing || spendBlocked || depositBlocked) return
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
  const onOnyx = account?.chainId === CHAIN_ID
  const confirmed = receipt && (receipt.status === 'confirmed' || receipt.status === 'submitted')

  return (
    <div className="sign-container">
      <header className="sign-head">
        <div className="sign-eyebrow">
          <span className="sign-chip">
            <Icon name="shield" size={14} />
            {signGroupLabel(method.group)}
          </span>
          <span className="label-mono">Onyx testnet · Release {release}</span>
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
            <strong>This deposit will be refused on Onyx</strong>
            <p>{depositRefused}</p>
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
          {spendLoading && <Skeleton label="Checking spending limits on Onyx…" />}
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
            <span className="label-mono">Reading fund on Onyx…</span>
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
              Could not load this fund from Onyx: {workspaceRead.error.replace(/\.$/, '')}. The details below are the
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
            const formatted = formatSignArgumentValue(name, rawValue, unit)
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

          <div className="sign-detail-row">
            <dt>Attached coins</dt>
            <dd className={call.amount !== undefined ? 'mono sign-mono-value' : undefined}>
              {formatAttachedCoins(call)}
            </dd>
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
                href={transactionLink(receipt.hash)}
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
                <small>Onyx testnet ({CHAIN_ID})</small>
              </div>
            </div>
            {account ? (
              <Status tone={onOnyx ? 'green' : 'amber'}>
                {onOnyx ? 'Connected on Onyx' : 'Switch to Onyx'}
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
                <strong>Onyx rejected the transaction</strong>
                <p>{receipt.error ?? 'Check the fund state and try again.'}</p>
                {receipt.hash && (
                  <a
                    className="sign-inline-link mono"
                    href={transactionLink(receipt.hash)}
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
                ? 'Signing is disabled because Onyx would refuse this deposit.'
                : depositUnchecked
                  ? 'Signing is disabled until the fund loads from Onyx.'
                  : 'Signing is disabled because Onyx would refuse this request.'}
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
                {walletBusy ? 'Switching network…' : 'Switch to Onyx'}
              </button>
            </div>
          ) : (
            <div className="sign-actions">
              <button
                type="button"
                className="button button-wide"
                onClick={() => void handleSign()}
                disabled={signing || spendBlocked || depositBlocked}
              >
                <Icon name="wallet" size={18} />
                {signing
                  ? 'Waiting for Adena…'
                  : spendLoading
                    ? 'Checking spending limits…'
                    : depositChecking
                      ? 'Checking the fund on Onyx…'
                      : 'Review and sign in Adena'}
              </button>
            </div>
          )}

          <div className="sign-actions">
            <a className="quiet-link" href={FAUCET_URL} target="_blank" rel="noreferrer">
              Get test GNOT <Icon name="external" size={14} />
            </a>
            <Link className="quiet-link" href="/ai">
              Connect your AI <Icon name="arrow" size={14} />
            </Link>
          </div>
        </section>
      )}
    </div>
  )
}
