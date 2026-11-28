'use client'

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { BrandImage, Icon, Status } from '@/components/ui'
import { type Action, readFields } from '@/lib/actions'
import {
  ADENA_URL,
  CHAIN_ID,
  CURRENT_RELEASE,
  DEMO,
  FAUCET_URL,
  formatAmount,
  isPositiveInt64,
  isRelease,
  LANES,
  realms,
  RELEASES,
  shortenAddress,
  STATUS_LABELS,
  type Cursor,
  type Directory,
  type Release,
  type WalletPrograms,
} from '@/lib/budget'
import {
  adena,
  connectWallet,
  signCall,
  switchToOnyx,
  type Receipt,
  type WalletAccount,
} from '@/lib/wallet'
import { readTreasury, useTreasuryRead } from './read'
import { EvidenceInput } from './evidence'

export function Dialog({
  title,
  children,
  onClose,
  busy = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const node = ref.current
    node?.showModal()
    return () => {
      if (node?.open) node.close()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
      onClick={(event) => {
        if (!busy && event.target === event.currentTarget) onClose()
      }}
    >
      <div className="dialog-body">
        <div className="dialog-header">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close dialog"
            onClick={onClose}
            disabled={busy}
          >
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Address({ address }: { address: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <span className="address-line">
      <code className="mono">{address}</code>
      <button
        type="button"
        className="icon-button"
        aria-label={copied ? 'Copied' : 'Copy value'}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(address)
            setCopied(true)
          } catch {
            setCopied(false)
          }
        }}
      >
        <Icon name={copied ? 'check' : 'copy'} size={16} />
      </button>
    </span>
  )
}

export function SelectProgramDialog({
  current,
  release,
  address,
  onSelect,
  onClose,
}: {
  current: string
  release: Release
  address?: string
  onSelect: (release: Release, value: string) => void
  onClose: () => void
}) {
  const [selected, setSelected] = useState(release)
  const [mine, setMine] = useState(false)
  const [before, setBefore] = useState<string>()
  const [cursor, setCursor] = useState<Cursor>()
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState('')
  const directory = useTreasuryRead<Directory>(
    !mine ? `view=directory&release=${selected}${before ? `&before=${before}` : ''}` : null,
    refresh,
  )
  const wallet = useTreasuryRead<WalletPrograms>(
    mine && address
      ? `view=wallet-programs&release=${selected}&address=${address}${cursor ? `&height=${cursor.height}&index=${cursor.index}` : ''}`
      : null,
    refresh,
  )
  const listing = mine ? wallet : directory

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = String(new FormData(event.currentTarget).get('program') ?? '').trim()
    if (isPositiveInt64(id)) onSelect(selected, id)
    else setError('Enter a positive program ID.')
  }

  return (
    <Dialog title="Switch program" onClose={onClose}>
      <label className="form-field">
        <span>Treasury version</span>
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
          {RELEASES.map((version) => (
            <option key={version} value={version}>
              v{version}
              {version === CURRENT_RELEASE ? ' · Current' : ' · Archive'}
            </option>
          ))}
        </select>
      </label>
      <div className="activity-tabs" role="group" aria-label="Program list">
        <button type="button" aria-pressed={!mine} onClick={() => setMine(false)}>
          All programs
        </button>
        {address && (
          <button type="button" aria-pressed={mine} onClick={() => setMine(true)}>
            My wallet
          </button>
        )}
      </div>
      {listing.loading && (
        <p role="status" className="muted">
          Reading programs…
        </p>
      )}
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
              onClick={() => onSelect(selected, program.id)}
            >
              <span>
                <strong>Program #{program.id}</strong>
                <small>
                  {program.sponsor === address
                    ? 'You sponsor this program'
                    : shortenAddress(program.sponsor)}
                </small>
              </span>
              <Status
                tone={
                  program.status === 'active'
                    ? 'green'
                    : program.status === 'draft'
                      ? 'violet'
                      : 'muted'
                }
              >
                {STATUS_LABELS[program.status]}
              </Status>
            </button>
          ))}
          {directory.data.programs.length === 0 && (
            <p className="muted">No programs on this page.</p>
          )}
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
                  Older programs <Icon name="arrow" size={15} />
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
              <strong>Program #{id}</strong>
              <Icon name="arrow" size={16} />
            </button>
          ))}
          {wallet.data.ids.length === 0 && (
            <p className="muted">No indexed program links for this wallet on this page.</p>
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
          <span>Program ID</span>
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
          Open program <Icon name="arrow" size={17} />
        </button>
      </form>
      <div className="dialog-shortcuts">
        <button
          className="button button-outline"
          type="button"
          onClick={() => onSelect(DEMO.release, DEMO.program)}
        >
          Demo program
        </button>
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
        Sign program and payment transactions with Adena on Onyx testnet.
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
        <p className="muted">
          <strong>{formatAmount(funds.data.balance)} ugnot</strong> on Onyx. Signers pay gas and
          storage where applicable.
        </p>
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
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  const fields = action.fields ?? []
  const advanced = fields.filter((field) => field.kind === 'realm')

  function useExample() {
    for (const field of fields) {
      const input = formRef.current?.elements.namedItem(field.name)
      if (input instanceof HTMLInputElement && field.example !== undefined)
        input.value = field.example
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    setError('')
    try {
      const call = action.prepare(
        readFields(new FormData(event.currentTarget), action.fields ?? []),
      )
      pending.current = true
      setBusy(true)
      if (call.method === 'CreateProgram') {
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
      onComplete(await signCall(call, account.address))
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
      <form className="dialog-form" ref={formRef} onSubmit={submit}>
        {fields.some((field) => field.example) && (
          <button type="button" className="quiet-link" onClick={useExample} disabled={busy}>
            {action.title === 'Create a program'
              ? 'Fill sample caps and block windows'
              : 'Use 1 test GNOT'}
          </button>
        )}
        {fields
          .filter((field) => field.kind !== 'realm')
          .map((field) =>
            field.kind === 'digest' && action.evidence ? (
              <EvidenceInput
                key={field.name}
                context={action.evidence}
                field={field}
                disabled={busy}
              />
            ) : (
              <label className="form-field" key={field.name}>
                <span>{field.label}</span>
                <input
                  name={field.name}
                  defaultValue={field.defaultValue}
                  required
                  disabled={busy}
                  inputMode={
                    field.kind === 'address' || field.kind === 'digest' ? 'text' : 'numeric'
                  }
                  maxLength={field.kind === 'address' ? 40 : field.kind === 'digest' ? 64 : 19}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoComplete="off"
                />
                {field.max && (
                  <small className="muted">
                    Maximum {formatAmount(field.max)} {field.kind === 'blocks' ? 'blocks' : 'ugnot'}
                  </small>
                )}
              </label>
            ),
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
        <button className="button button-wide" disabled={busy} type="submit">
          {busy ? 'Waiting for Adena…' : 'Review in Adena'} <Icon name="wallet" />
        </button>
      </form>
    </Dialog>
  )
}
