'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { LedgerOverview, PolicyRow } from '@/components/budget-card'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { BrandImage, Icon, Status } from '@/components/ui'
import { createProgram, fundProgram, type Action } from '@/lib/actions'
import {
  CHAIN_ID,
  CURRENT_RELEASE,
  DEMO,
  explorerPath,
  formatAmount,
  isLane,
  isPositiveInt64,
  isRelease,
  LANES,
  POLICIES,
  programURL,
  realms,
  STATUS_LABELS,
  transactionLink,
  type Lane,
  type Release,
  type Reservation,
  type Workspace,
} from '@/lib/budget'
import { adena, readWallet, type Receipt, type WalletAccount } from '@/lib/wallet'
import { Activity } from './activity'
import { ItemDialog, PolicyDialog, ProgramDialog, RefundDialog } from './details'
import { ActionDialog, SelectProgramDialog, WalletDialog } from './dialogs'
import { HistoryPanel, PeriodDialog } from './history'
import { useTreasuryRead } from './read'
import { useReceipts } from './transactions'

type Overlay =
  | { type: 'select' }
  | { type: 'wallet'; after?: Action; address?: string }
  | { type: 'program' | 'refund' | 'period'; key: string }
  | { type: 'policy'; key: string; lane: Lane }
  | { type: 'action'; action: Action; account: WalletAccount }

const walletSession = 'shared-budget-wallet'

export function TreasuryScreen() {
  const router = useRouter()
  const params = useSearchParams()
  const id = params.get('program') ?? DEMO.program
  const version = params.get('release') ?? (params.has('program') ? '1' : DEMO.release)
  const release = isRelease(version) ? version : DEMO.release
  const validId = isPositiveInt64(id) && isRelease(version)
  const itemId = params.get('item')
  const itemLane = params.get('lane')
  const hasItem = isPositiveInt64(itemId) && isLane(itemLane)
  const programKey = `${release}:${id}`
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision((current) => current + 1), [])
  const {
    data: workspace,
    loading,
    error,
  } = useTreasuryRead<Workspace>(validId ? `program=${id}&release=${release}` : null, revision)
  const [account, setAccount] = useState<WalletAccount>()
  const [overlay, setOverlay] = useState<Overlay>()
  const { receipts, track } = useReceipts(refresh)
  const checkWallet = useRef(false)
  const program = workspace?.program
  const address = account?.address
  const closeDialog = () => {
    setOverlay(undefined)
    if (hasItem) router.replace(programURL(release, id), { scroll: false })
  }
  const openWallet = () => setOverlay({ type: 'wallet' })
  const openPolicy = (lane: Lane) => setOverlay({ type: 'policy', key: programKey, lane })

  useEffect(() => {
    try {
      checkWallet.current = sessionStorage.getItem(walletSession) === 'connected'
    } catch {
      /* Session storage is optional. */
    }
    let mounted = true
    let request = 0
    let timer: number | undefined
    async function refreshWallet(attempt = 0) {
      if (!mounted || !checkWallet.current) return
      window.clearTimeout(timer)
      if (!adena()) {
        if (attempt < 20) timer = window.setTimeout(() => void refreshWallet(attempt + 1), 250)
        return
      }
      const current = ++request
      const next = await readWallet().catch(() => undefined)
      if (mounted && checkWallet.current && current === request) setAccount(next)
    }
    const update = () => void refreshWallet()
    update()
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      mounted = false
      window.clearTimeout(timer)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  useEffect(() => {
    if (program?.status !== 'active' && program?.status !== 'issuance_closed') return
    const interval = window.setInterval(() => {
      if (!document.hidden) refresh()
    }, 15_000)
    return () => window.clearInterval(interval)
  }, [program?.status, refresh])

  function updateAccount(next?: WalletAccount) {
    checkWallet.current = Boolean(next)
    try {
      if (next) sessionStorage.setItem(walletSession, 'connected')
      else sessionStorage.removeItem(walletSession)
    } catch {
      /* Wallet state remains available in this tab. */
    }
    setAccount(next)
  }

  function openProgram(nextRelease: Release, value: string) {
    setOverlay(undefined)
    if (nextRelease === release && value === id && !hasItem) refresh()
    else router.push(programURL(nextRelease, value), { scroll: false })
  }

  function requestAction(action: Action) {
    setOverlay(
      account?.chainId === CHAIN_ID
        ? { type: 'action', action, account }
        : { type: 'wallet', after: action, address },
    )
  }

  function completeAction(result: Receipt) {
    closeDialog()
    track(result)
  }

  const sponsor = Boolean(program && program.sponsor === address)
  const canFund =
    program &&
    sponsor &&
    (program.status === 'active' ||
      (program.status === 'draft' && LANES.every((lane) => program.policies[lane].registered)))
  const policyToConfigure =
    sponsor && program?.status === 'draft'
      ? LANES.find((lane) => !program.policies[lane].registered)
      : undefined
  const emptyError = validId ? error : 'Enter a valid program ID and treasury version.'
  const context = program && { program, address, onAction: requestAction, onClose: closeDialog }
  const visibleOverlay =
    overlay && (!('key' in overlay) || overlay.key === programKey) ? overlay : undefined

  return (
    <div className="workspace">
      <Header product address={address} onWallet={openWallet} />
      <main className="workspace-main wrap" id="main">
        <div className="workspace-heading">
          <div className="workspace-identity">
            <h1 className="text-display">Treasury</h1>
            <div className="program-metadata">
              <span className="workspace-compact-network label-mono">Onyx testnet</span>
              {program ? (
                <>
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
                  {program.status !== 'draft' && (
                    <button
                      type="button"
                      className="quiet-link period-shortcut label-mono"
                      aria-haspopup="dialog"
                      onClick={() => setOverlay({ type: 'period', key: programKey })}
                    >
                      Period {program.period} <Icon name="chevron" size={13} />
                    </button>
                  )}
                  {workspace.height !== '0' && (
                    <span className="label-mono chain-height">
                      Block {formatAmount(workspace.height)}
                    </span>
                  )}
                </>
              ) : (
                loading && (
                  <span className="muted" role="status">
                    Reading Onyx…
                  </span>
                )
              )}
            </div>
          </div>
          <div className="program-toolbar" role="group" aria-label="Program controls">
            <button
              type="button"
              className="select-chip"
              aria-haspopup="dialog"
              onClick={() => setOverlay({ type: 'select' })}
            >
              <Icon name="layers" size={17} />
              <span>
                {validId ? (
                  <>
                    Program{' '}
                    <span className="mono">
                      #{id} · v{release}
                    </span>
                  </>
                ) : (
                  'Select program'
                )}
              </span>
              <Icon name="chevron" size={15} />
            </button>
            <button
              type="button"
              className="icon-button toolbar-button"
              aria-label="Refresh program"
              title="Refresh program"
              disabled={loading}
              data-loading={loading || undefined}
              onClick={refresh}
            >
              <Icon name="refresh" size={18} />
            </button>
            {program && (
              <button
                type="button"
                className="icon-button toolbar-button"
                aria-label="Program settings"
                title="Program settings"
                aria-haspopup="dialog"
                onClick={() => setOverlay({ type: 'program', key: programKey })}
              >
                <Icon name="settings" size={18} />
              </button>
            )}
          </div>
        </div>

        <div className="workspace-grid">
          <section
            className="dashboard-panel overview-panel"
            aria-labelledby="balance-title"
            aria-busy={loading}
          >
            <div className="dashboard-heading">
              <h2 id="balance-title">Program balance</h2>
              {program && (
                <a href={explorerPath(realms(release).treasury, program.id)} className="quiet-link">
                  View program on Onyx <Icon name="external" size={15} />
                </a>
              )}
            </div>
            {emptyError ? (
              <div role="alert" className="workspace-error">
                <Icon name="info" />
                <p>{emptyError}</p>
              </div>
            ) : (
              <LedgerOverview balance={program?.balance ?? null} />
            )}
          </section>
          <section
            className="dashboard-panel policy-board"
            aria-labelledby="policies-title"
            aria-busy={loading}
          >
            <div className="dashboard-heading">
              <h2 id="policies-title">Spending policies</h2>
            </div>
            <div className="policy-list">
              {LANES.map((lane) => (
                <PolicyRow
                  key={lane}
                  lane={lane}
                  policy={program?.policies[lane]}
                  active={visibleOverlay?.type === 'policy' && visibleOverlay.lane === lane}
                  onClick={program ? () => openPolicy(lane) : undefined}
                />
              ))}
            </div>
            <div className="policy-actions">
              {account?.chainId !== CHAIN_ID ? (
                <button
                  type="button"
                  className="button button-wide"
                  onClick={openWallet}
                  aria-haspopup="dialog"
                >
                  {account ? <Icon name="wallet" /> : <BrandImage brand="adena" size={19} />}
                  {account ? 'Switch wallet to Onyx' : 'Connect Adena wallet'}
                </button>
              ) : policyToConfigure && program ? (
                <button
                  type="button"
                  className="button button-wide"
                  aria-haspopup="dialog"
                  onClick={() => openPolicy(policyToConfigure)}
                >
                  Configure {POLICIES[policyToConfigure].title} <Icon name="arrow" />
                </button>
              ) : (
                <button
                  type="button"
                  className="button button-wide"
                  aria-haspopup="dialog"
                  onClick={() =>
                    requestAction(canFund ? fundProgram(program) : createProgram(CURRENT_RELEASE))
                  }
                >
                  <Icon name={canFund ? 'wallet' : 'plus'} />
                  {canFund
                    ? program.status === 'draft'
                      ? 'Open and fund program'
                      : 'Add funds'
                    : 'Create a program'}
                </button>
              )}
              {(canFund || policyToConfigure) && account?.chainId === CHAIN_ID && (
                <button
                  type="button"
                  className="quiet-link"
                  aria-haspopup="dialog"
                  onClick={() => requestAction(createProgram(CURRENT_RELEASE))}
                >
                  <Icon name="plus" size={15} /> New program
                </button>
              )}
            </div>
          </section>
        </div>

        {receipts[0] && (
          <ReceiptCard
            receipt={receipts[0]}
            release={release}
            program={id}
            onOpen={openProgram}
            live
          />
        )}
        {receipts.length > 1 && (
          <details className="receipt-list">
            <summary>Recent transaction receipts ({receipts.length - 1})</summary>
            {receipts.slice(1).map((item, index) => (
              <ReceiptCard
                key={item.hash ?? index}
                receipt={item}
                release={release}
                program={id}
                onOpen={openProgram}
              />
            ))}
          </details>
        )}

        <section
          className="activity-section dashboard-panel"
          id="activity"
          aria-labelledby="activity-title"
        >
          <div className="dashboard-heading activity-heading">
            <h2 id="activity-title">Program activity</h2>
          </div>
          {workspace ? (
            <ProgramActivity
              key={programKey}
              workspace={workspace}
              revision={revision}
              address={address}
              onItem={(item) => router.push(programURL(release, id, item), { scroll: false })}
              onRefund={() => setOverlay({ type: 'refund', key: programKey })}
              onPolicy={openPolicy}
            />
          ) : (
            <p className="activity-empty muted">
              {loading ? 'Reading program activity…' : 'Open a program to see its activity.'}
            </p>
          )}
        </section>
      </main>
      <Footer />
      {visibleOverlay?.type === 'select' && (
        <SelectProgramDialog
          current={id}
          release={release}
          address={address}
          onSelect={openProgram}
          onClose={closeDialog}
        />
      )}
      {visibleOverlay?.type === 'wallet' && (
        <WalletDialog
          account={account}
          onAccount={updateAccount}
          onClose={() => setOverlay(undefined)}
          onReady={(next) => {
            if (
              visibleOverlay.after &&
              (!visibleOverlay.address || visibleOverlay.address === next.address)
            ) {
              setOverlay({ type: 'action', action: visibleOverlay.after, account: next })
            } else setOverlay(undefined)
          }}
        />
      )}
      {visibleOverlay?.type === 'action' && (
        <ActionDialog
          action={visibleOverlay.action}
          account={visibleOverlay.account}
          onComplete={completeAction}
          onClose={closeDialog}
        />
      )}
      {visibleOverlay?.type === 'program' && context && (
        <ProgramDialog {...context} onPolicy={openPolicy} />
      )}
      {visibleOverlay?.type === 'period' && program && (
        <PeriodDialog program={program} onClose={closeDialog} />
      )}
      {visibleOverlay?.type === 'policy' && context && (
        <PolicyDialog {...context} lane={visibleOverlay.lane} />
      )}
      {!visibleOverlay && hasItem && context && workspace && (
        <ItemDialog
          key={`${programKey}:${itemLane}:${itemId}`}
          {...context}
          lane={itemLane}
          itemId={itemId}
          height={workspace.height}
          onWallet={openWallet}
        />
      )}
      {visibleOverlay?.type === 'refund' && context && workspace.refund && (
        <RefundDialog {...context} refund={workspace.refund} />
      )}
    </div>
  )
}

function ReceiptCard({
  receipt,
  release,
  program,
  onOpen,
  live,
}: {
  receipt: Receipt
  release: Release
  program: string
  onOpen: (release: Release, program: string) => void
  live?: boolean
}) {
  const created =
    receipt.method === 'CreateProgram' && receipt.status === 'confirmed'
      ? receipt.program
      : undefined
  return (
    <div className="receipt" role={live ? 'status' : undefined} data-status={receipt.status}>
      <Icon name={receipt.status === 'confirmed' ? 'check' : 'info'} />
      <span>
        {receipt.status === 'confirmed'
          ? 'Transaction confirmed.'
          : receipt.status === 'submitted'
            ? 'Transaction submitted. Waiting for Onyx confirmation.'
            : (receipt.error ?? 'Onyx rejected the transaction.')}
        {receipt.hash && (
          <a
            className="quiet-link"
            href={transactionLink(receipt.hash)}
            target="_blank"
            rel="noreferrer"
          >
            View transaction <Icon name="external" size={14} />
          </a>
        )}
      </span>
      {created && (receipt.release !== release || created !== program) && (
        <button
          type="button"
          className="button button-outline button-small"
          onClick={() => onOpen(receipt.release, created)}
        >
          Open program #{created}
        </button>
      )}
    </div>
  )
}

function ProgramActivity({
  workspace,
  revision,
  address,
  onItem,
  onRefund,
  onPolicy,
}: {
  workspace: Workspace
  revision: number
  address?: string
  onItem: (item: Reservation) => void
  onRefund: () => void
  onPolicy: (lane: Lane) => void
}) {
  const [history, setHistory] = useState(false)
  return (
    <>
      <div className="activity-tabs activity-views" role="group" aria-label="Activity view">
        <button type="button" aria-pressed={!history} onClick={() => setHistory(false)}>
          Reservations
        </button>
        <button type="button" aria-pressed={history} onClick={() => setHistory(true)}>
          Transactions
        </button>
      </div>
      {history ? (
        <HistoryPanel program={workspace.program} revision={revision} />
      ) : (
        <Activity
          workspace={workspace}
          revision={revision}
          address={address}
          onItem={onItem}
          onRefund={onRefund}
          onPolicy={onPolicy}
        />
      )}
    </>
  )
}
