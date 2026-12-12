'use client'

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { CoinAmount } from '@/components/budget-card'
import { BrandImage, Icon, Status } from '@/components/ui'
import { MAX_MEMO_BYTES, readFields, type Action, type Field } from '@/lib/actions'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import {
  ADENA_URL,
  CHAIN_ID,
  CURRENT_RELEASE,
  FAUCET_URL,
  explorerPath,
  findPolicy,
  formatAmount,
  formatGnot,
  isExitWindowOpen,
  parseGnotToUgnot,
  isNonNegativeInt64,
  isOfficialFund,
  isPositiveInt64,
  isRelease,
  LANES,
  realms,
  RELEASES,
  shortenAddress,
  STATUS_LABELS,
  transactionLink,
  SHOWCASES,
  type Cursor,
  type Directory,
  type Release,
  type WalletPrograms,
} from '@/lib/budget'
import {
  adena,
  connectWallet,
  gnokeyCommand,
  signBatch,
  switchToOnyx,
  tokenFundingCalls,
  type Receipt,
  type TokenFundingState,
  type WalletAccount,
} from '@/lib/wallet'
import { formatLeftoverPreviewNote, previewPooledLeftovers } from '@/lib/leftover-preview'
import { actionStorageDepositHint } from '@/lib/storage-deposit'
import { directoryQuery } from '@/lib/treasury-queries'
import { formatBlocksPreview, FUND_PRESETS, fundPresetValues, isCreateFundAction } from '@/lib/fund-presets'
import { readTreasury, useTreasuryRead } from './read'
import { DurationChips } from './duration-chips'
import { EvidenceInput } from './evidence'
import { Address, Dialog } from './dialog'
import { SetupWizardWithRouter } from './setup-wizard'
import { EmptyState, Skeleton } from './states'

const fieldLengths: Partial<Record<Field['kind'], number>> = {
  address: 40,
  addresses: 320,
  asset: 274,
  digest: 64,
  text: MAX_MEMO_BYTES,
  lane: 32,
  policyRealm: 256,
}

/** The picker leads with current funds; older treasury versions follow, newest first. */
function pickerReleases(): Release[] {
  return [CURRENT_RELEASE, ...[...RELEASES].reverse().filter((version) => version !== CURRENT_RELEASE)]
}

/** People pick current or older funds, so the version number only tells older ones apart. */
export function releaseLabel(release: Release) {
  if (release === CURRENT_RELEASE) return 'Current funds'
  return `${Number(release) < Number(CURRENT_RELEASE) ? 'Older' : 'Newer'} funds · version ${release}`
}

export function SelectProgramDialog({
  current,
  release,
  address,
  onSelect,
  onCreate,
  onClose,
}: {
  current: string
  release: Release
  address?: string
  onSelect: (release: Release, value: string) => void
  onCreate: () => void
  onClose: () => void
}) {
  const [selected, setSelected] = useState(release)
  const [mine, setMine] = useState(false)
  const [before, setBefore] = useState<string>()
  const [cursor, setCursor] = useState<Cursor>()
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState('')
  const showcaseId = useId()
  const directory = useTreasuryRead<Directory>(
    !mine ? `${directoryQuery(selected)}${before ? `&before=${before}` : ''}` : null,
    refresh,
    { remember: true },
  )
  const wallet = useTreasuryRead<WalletPrograms>(
    mine && address
      ? `view=wallet-programs&release=${selected}&address=${address}${cursor ? `&height=${cursor.height}&index=${cursor.index}` : ''}`
      : null,
    refresh,
    { remember: true },
  )
  const listing = mine ? wallet : directory

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = String(new FormData(event.currentTarget).get('program') ?? '').trim()
    if (isPositiveInt64(id)) onSelect(selected, id)
    else setError('Enter a fund number above 0.')
  }

  return (
    <Dialog title={current ? 'Switch fund' : 'Browse funds'} onClose={onClose}>
      <button type="button" className="quiet-link" onClick={onCreate}>
        <Icon name="plus" size={16} /> Create a fund
      </button>
      <label className="form-field">
        <span>Which funds</span>
        <select
          value={selected}
          onChange={(event) => {
            const value = event.target.value
            if (isRelease(value)) {
              setSelected(value)
              setBefore(undefined)
              setCursor(undefined)
            }
          }}
        >
          {pickerReleases().map((version) => (
            <option key={version} value={version}>{releaseLabel(version)}</option>
          ))}
        </select>
      </label>
      {selected !== CURRENT_RELEASE && (
        <p className="picker-note muted">
          {Number(selected) > Number(CURRENT_RELEASE)
            ? `Funds made with version ${selected} of Earmarked (earmarks and pro-rata refunds).`
            : 'Funds made with an earlier version of Earmarked. Onyx still keeps every one of them.'}
        </p>
      )}
      {address && (
        <div className="activity-tabs" role="group" aria-label="Fund list">
          <button type="button" aria-pressed={!mine} onClick={() => setMine(false)}>
            All funds
          </button>
          <button type="button" aria-pressed={mine} onClick={() => setMine(true)}>
            My wallet
          </button>
        </div>
      )}
      {listing.loading && !listing.data && <Skeleton label="Reading funds…" />}
      {listing.error && (
        <p className="form-error" role="alert">
          {listing.error}{' '}
          <button
            type="button"
            className="quiet-link"
            onClick={() => setRefresh((value) => value + 1)}
          >
            Retry
          </button>
        </p>
      )}
      {directory.data && !mine && (
        <div className="program-directory">
          {directory.data.programs.map((program) => (
            <button
              type="button"
              key={program.id}
              className="directory-row"
              aria-current={selected === release && program.id === current ? 'true' : undefined}
              onClick={() => onSelect(selected, program.id)}
            >
              <span>
                <strong>{program.title || `Fund #${program.id}`}</strong>
                <small>
                  {program.title && `Fund #${program.id} · `}
                  {program.sponsor === address
                    ? 'You are the treasurer'
                    : shortenAddress(program.sponsor)}
                </small>
                {isOfficialFund(program.release, program.id) && (
                  <span className="showcase-badge"><Icon name="badgeCheck" size={14} /> Earmarked showcase</span>
                )}
              </span>
              <span className="directory-balance">
                <Status tone={program.status === 'active' ? 'green' : program.status === 'draft' ? 'violet' : 'muted'}>
                  {STATUS_LABELS[program.status]}
                </Status>
                {program.pruned && <Status>Records cleared</Status>}
                {selected === release && program.id === current && <Status tone="green">Open now</Status>}
                <CoinAmount
                  value={program.status === 'closed' ? program.balance.paid : program.balance.available}
                  unit={programAssetUnit(program)}
                />
                <small>{program.status === 'closed' ? 'Paid out' : 'Available'}</small>
              </span>
            </button>
          ))}
          {directory.data.programs.length === 0 && <EmptyState icon="layers" title="No funds on this page." />}
          {(before || directory.data.next) && (
            <div className="dialog-shortcuts">
              {before && (
                <button type="button" className="quiet-link" onClick={() => setBefore(undefined)}>
                  Back to latest
                </button>
              )}
              {directory.data.next && (
                <button
                  type="button"
                  className="quiet-link"
                  onClick={() => setBefore(directory.data!.next!)}
                >
                  Older funds <Icon name="arrow" size={15} />
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {wallet.data && mine && (
        <div className="program-directory">
          {wallet.data.ids.map((id) => (
            <button
              type="button"
              key={id}
              className="directory-row"
              onClick={() => onSelect(selected, id)}
            >
              <strong>Fund #{id}</strong>
              <Icon name="arrow" size={16} />
            </button>
          ))}
          {wallet.data.ids.length === 0 && (
            <EmptyState icon="wallet" title="No funds found for this wallet on this page.">
              <button className="quiet-link" type="button" onClick={() => setMine(false)}>Browse all funds</button>
            </EmptyState>
          )}
          {(cursor || wallet.data.next) && (
            <div className="dialog-shortcuts">
              {cursor && (
                <button type="button" className="quiet-link" onClick={() => setCursor(undefined)}>
                  Back to latest
                </button>
              )}
              {wallet.data.next && (
                <button
                  type="button"
                  className="quiet-link"
                  onClick={() => setCursor(wallet.data!.next!)}
                >
                  Older activity <Icon name="arrow" size={15} />
                </button>
              )}
            </div>
          )}
        </div>
      )}
      <form className="dialog-form" onSubmit={submit}>
        <label className="form-field">
          <span>Fund number</span>
          <input
            name="program"
            inputMode="numeric"
            key={selected}
            defaultValue={selected === release && isPositiveInt64(current) ? current : ''}
            maxLength={19}
            required
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="button button-wide" type="submit">
          Open fund <Icon name="arrow" size={17} />
        </button>
      </form>
      <div className="showcase-shortcuts">
        {([
          { key: 'live', name: 'Live showcase', status: 'Active' },
          { key: 'settled', name: 'Settled showcase', status: 'Closed' },
          { key: 'grants', name: 'Open grants', status: 'Active' },
          { key: 'stipends', name: 'Recurring stipends', status: 'Active' },
        ] as const).map(({ key, name, status }) => (
          <button
            key={key}
            className="button button-outline"
            type="button"
            aria-labelledby={`${showcaseId}-${key}-name`}
            aria-describedby={`${showcaseId}-${key}-details`}
            onClick={() => onSelect(SHOWCASES[key].release, SHOWCASES[key].program)}
          >
            <span>
              <strong id={`${showcaseId}-${key}-name`}>{name}</strong>
              <small id={`${showcaseId}-${key}-details`}>{status} · Fund #{SHOWCASES[key].program}</small>
            </span>
            <Icon name="arrow" size={16} />
          </button>
        ))}
      </div>
    </Dialog>
  )
}

export function WalletDialog({
  account,
  onAccount,
  onClose,
  onReady,
}: {
  account?: WalletAccount
  onAccount: (account?: WalletAccount) => void
  onClose: () => void
  onReady?: (account: WalletAccount) => void
}) {
  const [installed, setInstalled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const funds = useTreasuryRead<{ balance: string }>(
    account?.chainId === CHAIN_ID ? `view=balance&address=${account.address}` : null,
  )

  useEffect(() => {
    const check = () => setInstalled(Boolean(adena()))
    check()
    window.addEventListener('focus', check)
    return () => window.removeEventListener('focus', check)
  }, [])

  async function changeWallet() {
    setError('')
    setBusy(true)
    try {
      const next = account ? await switchToOnyx() : await connectWallet()
      onAccount(next)
      if (next.chainId === CHAIN_ID) {
        if (onReady) onReady(next)
        else onClose()
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Adena could not be connected.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title={account ? 'Your wallet' : 'Connect wallet'} onClose={onClose} busy={busy}>
      <p className="dialog-intro">
        Sign fund and payment transactions with Adena on Onyx testnet.
      </p>
      <div className="wallet-tile">
        <BrandImage brand="adena" size={37} />
        <span>
          <strong>Adena</strong>
          <small>Gno.land wallet</small>
        </span>
        {account && (
          <Status tone={account.chainId === CHAIN_ID ? 'green' : 'amber'}>
            {account.chainId === CHAIN_ID ? 'Onyx' : 'Switch network'}
          </Status>
        )}
      </div>
      {account && <Address address={account.address} />}
      {funds.data && (
        <div className="wallet-balance">
          <CoinAmount value={funds.data.balance} />
          <p className="muted">Onyx wallet balance. Signers pay gas and storage where applicable.</p>
        </div>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {!installed ? (
        <a href={ADENA_URL} className="button button-wide" target="_blank" rel="noreferrer">
          Get Adena <Icon name="external" />
        </a>
      ) : account?.chainId === CHAIN_ID ? (
        <button
          className="button button-wide button-outline"
          type="button"
          onClick={() => {
            onAccount(undefined)
            onClose()
          }}
        >
          Disconnect
        </button>
      ) : (
        <button
          className="button button-wide"
          type="button"
          onClick={() => void changeWallet()}
          disabled={busy}
        >
          {busy ? 'Waiting for Adena…' : account ? 'Switch to Onyx' : 'Connect Adena'}{' '}
          <Icon name="wallet" />
        </button>
      )}
      <a className="quiet-link" href={FAUCET_URL}>
        Get test GNOT <Icon name="external" size={15} />
      </a>
    </Dialog>
  )
}

/** A ugnot amount as typed in a GNOT field: plain GNOT, no separators. */
const gnotText = (ugnot: string) => formatGnot(ugnot).replace(/ GNOT$/, '').replace(/,/g, '')
/** A field label for a GNOT amount, whatever raw unit its action named. */
const gnotLabel = (label: string) => label.replace(/\((?:ugnot|asset units)\)/, '(GNOT)')

export function ActionDialog({
  action,
  account,
  onComplete,
  onClose,
}: {
  action: Action
  account: WalletAccount
  onComplete: (receipt: Receipt) => void
  onClose: () => void
}) {
  if (action.setupWizard === '6') {
    return <SetupWizardWithRouter account={account} onComplete={onComplete} onClose={onClose} />
  }
  return <SingleCallActionDialog action={action} account={account} onComplete={onComplete} onClose={onClose} />
}

function SingleCallActionDialog({
  action,
  account,
  onComplete,
  onClose,
}: {
  action: Action
  account: WalletAccount
  onComplete: (receipt: Receipt) => void
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [command, setCommand] = useState('')
  const [commandMessage, setCommandMessage] = useState('')
  const [commandError, setCommandError] = useState('')
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({})
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null)
  const pending = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  const commandDetails = useRef<HTMLDetailsElement>(null)
  const fieldId = useId()
  const fields = action.fields ?? []
  const isCreateFund = isCreateFundAction(action)
  const activeFundPreset = isCreateFund ? FUND_PRESETS.find((preset) => preset.id === selectedPresetId) : undefined
  const advanced = fields.filter((field) => field.kind === 'realm')
  const token = action.tokenFunding
  const tokenQuery = token ? new URLSearchParams({
    view: 'token-funding', release: token.release, program: token.program, address: account.address,
  }).toString() : null
  const funding = useTreasuryRead<TokenFundingState>(tokenQuery)
  const assetField = fields.find(({ kind }) => kind === 'asset')

  const fundContext = action.fundContext
  const selectedEarmark = fundContext
    ? (fieldValues.earmark ?? fields.find((field) => field.name === 'earmark')?.defaultValue ?? '').trim()
    : ''
  const selectedPolicy = fundContext && selectedEarmark ? findPolicy(fundContext.program, selectedEarmark) : undefined
  const fundBlockedByCaps = Boolean(
    fundContext && selectedPolicy && isExitWindowOpen(selectedPolicy, fundContext.program.status),
  )
  const selectedBucket = fundContext
    ? selectedEarmark
      ? selectedPolicy?.earmark
      : fundContext.program.general
    : undefined
  const fundAmountField = fundContext ? fields.find((field) => field.name === 'amount') : undefined
  const rawFundAmount = fundAmountField ? (fieldValues.amount ?? fundAmountField.defaultValue ?? '').trim() : ''
  const parsedFundAmount = (() => {
    if (!fundContext || !fundAmountField || !rawFundAmount) return undefined
    if (fundContext.unit === 'ugnot') {
      const clean = rawFundAmount.replace(/[,\s]/g, '').replace(/gnot$/i, '')
      return parseGnotToUgnot(clean) ?? undefined
    }
    return isPositiveInt64(rawFundAmount) ? rawFundAmount : undefined
  })()
  const leftoverPreview =
    !fundBlockedByCaps && selectedBucket
      ? previewPooledLeftovers(selectedBucket, parsedFundAmount)
      : null
  const leftoverNote =
    fundContext && leftoverPreview
      ? formatLeftoverPreviewNote(leftoverPreview, fundContext.unit, selectedEarmark)
      : undefined

  /** The unit an amount field is in: the asset picked in the form, or the field's own. */
  const unitOf = (field: Field, read: (name: string) => string | undefined) =>
    assetField ? (read(assetField.name) ?? assetField.defaultValue ?? '').trim() : field.unit ?? 'ugnot'
  /** GNOT amounts are typed in GNOT. Onyx still receives ugnot, converted on the way out. */
  const inGnot = (field: Field, read: (name: string) => string | undefined) => field.kind === 'amount' && unitOf(field, read) === 'ugnot'

  /** The form as Onyx needs it: every amount typed in GNOT becomes ugnot, checked against its limits in GNOT. */
  function chainForm(form: FormData) {
    const read = (name: string) => {
      const value = form.get(name)
      return value === null ? undefined : String(value)
    }
    const next = new FormData()
    form.forEach((value, key) => next.append(key, value))
    for (const field of fields) {
      if (!inGnot(field, read)) continue
      const label = gnotLabel(field.label)
      const lowerLabel = label.toLowerCase().replace(/\(gnot\)/g, '(GNOT)')
      const raw = String(form.get(field.name) ?? '').replace(/[,\s]/g, '').replace(/gnot$/i, '')
      if (!raw) {
        if (!field.optional) throw new Error(`Enter a valid ${lowerLabel}.`)
        continue
      }
      const ugnot = parseGnotToUgnot(raw)
      if (ugnot === null) throw new Error(`${label}: enter GNOT with up to 6 decimals, like 1.5.`)
      if (!(field.allowZero ? isNonNegativeInt64(ugnot) : isPositiveInt64(ugnot))) {
        throw new Error(`Enter a valid ${lowerLabel}.`)
      }
      if (field.max && BigInt(ugnot) > BigInt(field.max)) {
        throw new Error(`${label} can be at most ${formatReadableAmount(field.max, 'ugnot')}.`)
      }
      if (field.min && BigInt(ugnot) < BigInt(field.min)) {
        throw new Error(`${label} must be at least ${formatReadableAmount(field.min, 'ugnot')}.`)
      }
      next.set(field.name, ugnot)
    }
    return next
  }

  const updateCommand = useCallback(() => {
    if (!formRef.current || !commandDetails.current?.open) return
    setCommandMessage('')
    setCommandError('')
    let call
    try {
      call = action.prepare(readFields(chainForm(new FormData(formRef.current)), action.fields ?? []))
    } catch {
      setCommand('')
      return
    }
    try {
      if (token && !funding.data) throw new Error(funding.error ?? 'Reading the token allowance…')
      const calls = token && funding.data ? tokenFundingCalls(call, token.asset, funding.data) : [call]
      setCommand(calls.map((entry) => gnokeyCommand(entry, account.address)).join(' &&\n'))
    } catch (error) {
      setCommand('')
      setCommandError(error instanceof Error ? error.message : 'The command could not be prepared.')
    }
  }, [action, account.address, funding.data, funding.error, token])

  useEffect(updateCommand, [updateCommand])

  function updateForm() {
    if (!formRef.current) return
    const form = new FormData(formRef.current)
    setFieldValues(Object.fromEntries(fields
      .filter(({ kind }) => kind === 'amount' || kind === 'blocks' || kind === 'asset' || kind === 'select')
      .map(({ name }) => [name, String(form.get(name) ?? '')]),
    ))
    updateCommand()
  }

  function fillFields(values: Record<string, string | boolean>) {
    const read = (name: string) => {
      const input = formRef.current?.elements.namedItem(name)
      return input instanceof HTMLInputElement ? input.value : undefined
    }
    for (const [name, value] of Object.entries(values)) {
      const input = formRef.current?.elements.namedItem(name)
      if (!(input instanceof HTMLInputElement)) continue
      const field = fields.find((entry) => entry.name === name)
      if (typeof value === 'boolean') input.checked = value
      // Samples and presets are written in ugnot; a GNOT field shows them in GNOT.
      else input.value = field && inGnot(field, read) && /^[0-9]+$/.test(value) ? gnotText(value) : value
    }
    updateForm()
  }

  function useExample() {
    fillFields(Object.fromEntries(fields.flatMap(({ name, example }) => example === undefined ? [] : [[name, example]])))
  }

  function renderField(field: Field) {
    const id = `${fieldId}-${field.name}`
    const value = (fieldValues[field.name] ?? field.defaultValue ?? '').trim()
    const unit = unitOf(field, (name) => fieldValues[name])
    const gnot = inGnot(field, (name) => fieldValues[name])
    let preview: string | undefined
    if (field.kind === 'amount' && unit === 'ugnot' && !gnot && isNonNegativeInt64(value)) preview = formatGnot(value)
    if (field.kind === 'blocks') preview = formatBlocksPreview(value, field.allowZero)
    const limit = (amount: string) => formatReadableAmount(amount, unit)

    if (field.kind === 'blocks') {
      return (
        <div className="form-field" key={field.name}>
          <label htmlFor={id} id={`${id}-label`} style={{ paddingLeft: '0.2rem' }}>{field.label}</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <input
              id={id}
              aria-labelledby={`${id}-label`}
              aria-describedby={preview ? `${id}-preview` : undefined}
              name={field.name}
              defaultValue={field.defaultValue}
              required={!field.optional}
              disabled={busy}
              inputMode="numeric"
              maxLength={fieldLengths[field.kind] ?? 19}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              style={{ flex: '1 1 8rem' }}
            />
            {preview && (
              <small className="action-field-preview" id={`${id}-preview`} style={{ whiteSpace: 'nowrap' }}>
                {preview}
              </small>
            )}
          </div>
          <DurationChips
            field={field}
            value={value}
            disabled={busy}
            onSelect={(blocks) => {
              setSelectedPresetId(null)
              fillFields({ [field.name]: blocks })
            }}
          />
          {field.hint && <small className="muted">{field.hint}</small>}
          {field.min && <small className="muted">Minimum {formatAmount(field.min)} {field.min === '1' ? 'block' : 'blocks'}</small>}
          {field.max && <small className="muted">Maximum {formatAmount(field.max)} {field.max === '1' ? 'block' : 'blocks'}</small>}
        </div>
      )
    }

    const initialValue = fieldValues[field.name]
      ?? (gnot && field.defaultValue && /^[0-9]+$/.test(field.defaultValue) ? gnotText(field.defaultValue) : field.defaultValue)

    return (
      <label className="form-field" key={`${field.name}:${gnot ? 'gnot' : 'raw'}`}>
        <span id={`${id}-label`}>{gnot ? gnotLabel(field.label) : field.label}</span>
        <input
          aria-labelledby={`${id}-label`}
          aria-describedby={preview ? `${id}-preview` : undefined}
          name={field.name}
          defaultValue={initialValue}
          required={!field.optional}
          disabled={busy}
          inputMode={gnot ? 'decimal' : field.kind === 'amount' || field.kind === 'id' ? 'numeric' : 'text'}
          maxLength={field.maxBytes ?? fieldLengths[field.kind] ?? 19}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
        />
        {preview && <small className="action-field-preview" id={`${id}-preview`}>{preview}</small>}
        {field.hint && <small className="muted">{field.hint}</small>}
        {field.kind === 'text' && !field.hint && <small className="muted">Optional · {field.maxBytes ?? MAX_MEMO_BYTES} UTF-8 bytes</small>}
        {field.kind === 'text' && field.hint && <small className="muted">Up to {field.maxBytes ?? MAX_MEMO_BYTES} UTF-8 bytes</small>}
        {field.min && <small className="muted">Minimum {field.kind === 'amount' ? limit(field.min) : formatAmount(field.min)}</small>}
        {field.max && (
          <small className="muted">
            Maximum {field.kind === 'amount' ? limit(field.max) : formatAmount(field.max)}
          </small>
        )}
      </label>
    )
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || fundBlockedByCaps) return
    setError('')
    try {
      const call = action.prepare(
        readFields(chainForm(new FormData(event.currentTarget)), action.fields ?? []),
      )
      pending.current = true
      setBusy(true)
      if (call.method === 'CreateProgram' && (call.release === '1' || call.release === '2')) {
        await Promise.all(
          LANES.map((lane, index) => {
            const path = call.args[index]
            if (path === realms(call.release)[lane]) return
            return readTreasury(
              new URLSearchParams({
                view: 'adapter',
                release: call.release,
                lane,
                path,
              }).toString(),
            )
          }),
        )
      }
      if (call.method === 'AddPolicy' || call.method === 'QueueAddPolicy') {
        const [, lane, path] = call.args
        await readTreasury(new URLSearchParams({ view: 'adapter', release: call.release, lane, path }).toString())
      }
      const calls = token && tokenQuery
        ? tokenFundingCalls(call, token.asset, await readTreasury<TokenFundingState>(tokenQuery))
        : [call]
      onComplete(await signBatch(calls, account.address))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The transaction could not be signed.')
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return (
    <Dialog title={action.title} onClose={onClose} busy={busy}>
      <p className="dialog-intro">{action.description}</p>
      {token && funding.data && (
        <p className="muted">
          Treasury allowance {formatAmount(funding.data.allowance)} {funding.data.asset}.{funding.data.approvalMethod
            ? ' Adena will include an approval if this funding needs more allowance.' : ' Approve any additional allowance through the token realm.'}{' '}
          {funding.data.tokenRealm && (
            <a className="quiet-link" href={explorerPath(funding.data.tokenRealm)}>
              View token realm <Icon name="external" size={15} />
            </a>
          )}
        </p>
      )}
      <form
        className="dialog-form"
        ref={formRef}
        onSubmit={submit}
        onChange={() => {
          setSelectedPresetId(null)
          updateForm()
        }}
      >
        {action.communityTreasurer && action.communityTreasurer !== account.address && (
          <p className="community-note" role="note">
            <Icon name="alert" size={16} />
            <span>
              <strong>Community fund.</strong> The Earmarked team doesn&apos;t run it. Its treasurer,{' '}
              <code className="mono" title={action.communityTreasurer}>{shortenAddress(action.communityTreasurer)}</code>, set the
              rules for this money. Add money only if you know who that is.
            </span>
          </p>
        )}
        {isCreateFund && (
          <div className="action-presets" role="group" aria-label="Fund presets">
            <p className="label-mono" aria-hidden="true">Fund presets</p>
            <div className="dialog-shortcuts">
              {FUND_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="button button-small button-outline"
                  aria-pressed={selectedPresetId === preset.id}
                  disabled={busy}
                  style={{
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    textAlign: 'left',
                    gap: '0.15rem',
                    height: 'auto',
                    paddingBlock: '0.5rem',
                  }}
                  onClick={() => {
                    setSelectedPresetId(preset.id)
                    fillFields(fundPresetValues(preset, fields))
                  }}
                >
                  <strong>{preset.label}</strong>
                  <small className="muted" style={{ fontWeight: 400 }}>{preset.nextTeamsHint}</small>
                </button>
              ))}
            </div>
            {activeFundPreset && (
              <p className="picker-note muted" role="status">
                Applied {activeFundPreset.label}. {activeFundPreset.nextTeamsHint}
              </p>
            )}
          </div>
        )}
        {fields.some((field) => field.example) && (
          <button
            type="button"
            className="quiet-link"
            onClick={() => {
              setSelectedPresetId(null)
              useExample()
            }}
            disabled={busy}
          >
            {action.title === 'Create a fund'
              ? fields.some(({ name }) => name === 'reserveFloor') ? 'Fill sample settings' : 'Fill sample budgets and timing'
              : fields.length === 1 && fields[0].unit === 'ugnot' ? 'Use 1 test GNOT' : 'Fill sample amounts'}
          </button>
        )}
        {action.presets?.length ? (
          <div className="action-presets" role="group" aria-label="Team presets">
            <p className="label-mono" aria-hidden="true">Team presets</p>
            <div className="dialog-shortcuts">
              {action.presets.map(({ id, label, lane, path, periodCap, itemCap, canBreachFloor }) => (
                <button
                  key={id}
                  className="button button-small button-outline"
                  type="button"
                  disabled={busy}
                  onClick={() => fillFields({ lane, policyPath: path, periodCap, itemCap, canBreachFloor })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {fields
          .filter((field) => field.kind !== 'realm')
          .map((field) =>
            field.kind === 'digest' && action.evidence ? (
              <EvidenceInput
                key={field.name}
                context={action.evidence}
                field={field}
                disabled={busy}
                onValueChange={updateCommand}
              />
            ) : field.kind === 'boolean' ? (
              <label className="action-checkbox" key={field.name}>
                <input name={field.name} type="checkbox" value="true" disabled={busy} />
                <span>{field.label}</span>
              </label>
            ) : field.kind === 'select' ? (
              <label className="form-field" key={field.name}>
                <span>{field.label}</span>
                <select name={field.name} defaultValue={field.defaultValue ?? ''} disabled={busy} required={!field.optional}>
                  {(field.options ?? []).map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
                {field.hint && <small className="muted">{field.hint}</small>}
              </label>
            ) : renderField(field),
          )}
        {advanced.length > 0 && (
          <details className="advanced-settings">
            <summary>Advanced · pinned policy realms</summary>
            <p className="muted">
              Custom policies must use this treasury version. Paths are fixed after creation.
            </p>
            {advanced.map((field) => (
              <label className="form-field" key={field.name}>
                <span>{field.label}</span>
                <input
                  name={field.name}
                  defaultValue={field.defaultValue}
                  maxLength={256}
                  disabled={busy}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoComplete="off"
                />
              </label>
            ))}
          </details>
        )}
        {fundBlockedByCaps && selectedPolicy && (
          <p className="form-error" role="alert">
            This team has a queued limit change (executable from block {formatAmount(selectedPolicy.pendingCapsETA!)}). Earmarked deposits are paused until it is applied or canceled.
          </p>
        )}
        {leftoverNote && (
          <p className="picker-note muted" role="status">
            {leftoverNote}
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
            {/insufficient|storage deposit/i.test(error) && (
              <>
                {' '}
                <a className="quiet-link" href={FAUCET_URL} target="_blank" rel="noreferrer">
                  Get test GNOT <Icon name="external" size={14} />
                </a>
              </>
            )}
          </p>
        )}
        {action.storageDepositEstimate ? (
          <p className="dialog-intro">
            Budget about <strong>{action.storageDepositEstimate.range}</strong> for the refundable storage deposit based on local tests.
            The deposit can vary. Your wallet pays the deposit and a separate gas fee. The fund covers the expense.
            {' '}
            <a href={transactionLink(action.storageDepositEstimate.sampleTx)} target="_blank" rel="noreferrer" className="quiet-link">
              Onyx example ({formatGnot(action.storageDepositEstimate.sampleUgnot)})
            </a>
          </p>
        ) : (() => {
          const depositHint = actionStorageDepositHint(action)
          return depositHint ? <p className="muted">{depositHint}</p> : null
        })()}
        <details className="advanced-settings cli-disclosure" ref={commandDetails} onToggle={updateCommand}>
          <summary>Copy gnokey CLI command</summary>
          {command ? (
            <>
              <p className="muted">Run this command in a POSIX shell with the local gnokey key for the signing address.</p>
              <code className="mono">{command}</code>
              <button
                type="button"
                className="button button-small button-outline"
                disabled={busy}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(command)
                    setCommandMessage('Command copied.')
                  } catch {
                    setCommandMessage('Select the command above to copy it.')
                  }
                }}
              >
                <Icon name="copy" size={15} /> Copy command
              </button>
              <span aria-live="polite">{commandMessage}</span>
            </>
          ) : <p className="muted">{commandError || 'Complete the action fields to build the command.'}</p>}
        </details>
        <div className="dialog-footer">
          <button className="button button-wide" disabled={busy || fundBlockedByCaps} type="submit">
            {busy ? 'Waiting for Adena…' : 'Review in Adena'} <Icon name="wallet" />
          </button>
        </div>
      </form>
    </Dialog>
  )
}
