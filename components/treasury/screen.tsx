'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LedgerOverview, PolicyRow } from '@/components/budget-card'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { BrandImage, Icon, Status } from '@/components/ui'
import { addPolicy, canFundProgram, createProgram, fundProgram, standardPoliciesBatch, type Action } from '@/lib/actions'
import { programAssetUnit } from '@/lib/assets'
import {
  CHAIN_ID,
  CURRENT_RELEASE,
  DEMO,
  explorerPath,
  formatAmount,
  hasDynamicLanes,
  isLane,
  isPolicyLane,
  isPositiveInt64,
  isRelease,
  knownPolicyKind,
  MAX_POLICIES,
  policyInfo,
  programPolicies,
  programURL,
  realms,
  STATUS_LABELS,
  transactionLink,
  V3_DEMO,
  type PolicyLane,
  type ProgramRoles,
  type Release,
  type Reservation,
  type Workspace,
} from '@/lib/budget'
import { adena, readWallet, signBatch, verifiedSponsorRealm, type Receipt, type WalletAccount } from '@/lib/wallet'
import { Activity } from './activity'
import { ItemDialog, PolicyDialog, ProgramDialog, RefundDialog } from './details'
import { ActionDialog, SelectProgramDialog, WalletDialog } from './dialogs'
import { HistoryPanel, PeriodDialog } from './history'
import { JudgeGuide } from './judge-guide'
import { ProofDrawer, ProofLink } from './proof-drawer'
import { useProgramRoles, useTreasuryRead } from './read'
import { RolePreview } from './role-preview'
import { Sandbox } from './sandbox'
import { LIVE_SPENDING_CHECK_ID, LiveSpendingCheck } from './spending-check'
import { EmptyState, ProblemState, Skeleton } from './states'
import { useReceipts } from './transactions'

type Overlay =
  | { type: 'select' }
  | { type: 'wallet'; after?: Action; address?: string; returnToProgram?: string }
  | { type: 'program' | 'refund' | 'period'; key: string }
  | { type: 'policy'; key: string; lane: PolicyLane }
  | { type: 'action'; action: Action; account: WalletAccount }
  | { type: 'proof'; hash: string }

const walletSession = 'earmarked-wallet'

export function TreasuryScreen() {
  const params = useSearchParams()
  const sandbox = params.get('mode') === 'sandbox'
  const live = new URLSearchParams(params)
  live.delete('mode')
  const livePath = live.size ? `/treasury?${live}` : '/treasury'
  const local = new URLSearchParams(live)
  local.set('mode', 'sandbox')
  local.delete('lane')
  local.delete('item')
  const mode = (
    <nav className="workspace-mode" aria-label="Treasury mode">
      <Link href={livePath} aria-current={!sandbox ? 'page' : undefined}>
        <Icon name="bank" size={16} /> Live on Onyx
      </Link>
      <Link href={`/treasury?${local}`} aria-current={sandbox ? 'page' : undefined}>
        <Icon name="flash" size={16} /> Sandbox · no wallet
      </Link>
    </nav>
  )
  return sandbox ? (
    <div className="workspace">
      <Header product simulation />
      <main className="workspace-main wrap" id="main">
        {mode}
        <Sandbox />
      </main>
      <Footer />
    </div>
  ) : <LiveTreasuryScreen mode={mode} />
}

function checkField(values: string[]) {
  if (values.length > 1) return ''
  return values[0] ?? null
}

function LiveTreasuryScreen({ mode }: { mode: React.ReactNode }) {
  const router = useRouter()
  const params = useSearchParams()
  const id = params.get('program') ?? DEMO.program
  const version = params.get('release') ?? CURRENT_RELEASE
  const release = isRelease(version) ? version : CURRENT_RELEASE
  const validId = isPositiveInt64(id) && isRelease(version)
  const itemId = params.get('item')
  const itemLane = params.get('lane') ?? ''
  const checkAmount = checkField(params.getAll('amount'))
  const checkLane = checkField(params.getAll('checkLane'))
  const hasItem = isPositiveInt64(itemId) && (hasDynamicLanes(release) ? isPolicyLane(itemLane) : isLane(itemLane))
  const programKey = `${release}:${id}`
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision((current) => current + 1), [])
  const {
    data: workspace,
    loading,
    error,
    status: errorStatus,
  } = useTreasuryRead<Workspace>(validId ? `program=${id}&release=${release}` : null, revision, { keepStale: true })
  const [account, setAccount] = useState<WalletAccount>()
  const [overlay, setOverlay] = useState<Overlay>()
  const { receipts, track } = useReceipts(refresh)
  const checkWallet = useRef(false)
  const checkNavigation = useRef<{ href: string; pending: boolean } | null>(null)
  const program = workspace?.program
  const policies = program ? programPolicies(program) : []
  const [resolvedSponsor, setResolvedSponsor] = useState<{ address: string; realm?: string }>()
  const sponsorAddress = program?.sponsor
  const sponsorHint = program?.sponsorRealm
  const sponsorRealm = release === '4' && resolvedSponsor?.address === sponsorAddress ? resolvedSponsor?.realm : undefined
  const { roles, loading: rolesLoading, error: rolesError } = useProgramRoles(program, revision)
  const address = account?.address
  const closeDialog = () => {
    setOverlay(undefined)
    if (hasItem) router.replace(programURL(release, id), { scroll: false })
  }
  const openWallet = () => setOverlay({ type: 'wallet' })
  const openPolicy = (lane: PolicyLane) => setOverlay({ type: 'policy', key: programKey, lane })
  const inspect = (hash: string) => setOverlay({ type: 'proof', hash })

  useLayoutEffect(() => {
    function captureNavigation() {
      const { href, hash } = window.location
      if (checkNavigation.current?.href === href) return
      // The browser and router handle fragments whose target already exists.
      checkNavigation.current = {
        href,
        pending: hash === `#${LIVE_SPENDING_CHECK_ID}` && !document.getElementById(LIVE_SPENDING_CHECK_ID),
      }
    }

    captureNavigation()
    window.addEventListener('hashchange', captureNavigation)
    return () => window.removeEventListener('hashchange', captureNavigation)
  }, [params])

  useLayoutEffect(() => {
    const navigation = checkNavigation.current
    if (!navigation?.pending) return
    if (navigation.href !== window.location.href) {
      checkNavigation.current = null
      return
    }
    const check = document.getElementById(LIVE_SPENDING_CHECK_ID)
    if (!check) return
    navigation.pending = false
    check.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [params, workspace])

  useEffect(() => {
    if (!sponsorAddress) return
    let current = true
    void verifiedSponsorRealm({ release, sponsor: sponsorAddress, sponsorRealm: sponsorHint })
      .then((realm) => { if (current) setResolvedSponsor({ address: sponsorAddress, realm }) })
      .catch(() => { if (current) setResolvedSponsor({ address: sponsorAddress }) })
    return () => { current = false }
  }, [release, sponsorAddress, sponsorHint])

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

  const sponsor = Boolean(program && program.sponsor === address && !sponsorRealm)
  const canFund = program && canFundProgram(program, sponsorRealm && program.sponsor === address ? undefined : address)
  const rolePreviewAddress = account?.chainId === CHAIN_ID ? account.address : undefined
  const canAdd = sponsor && program && hasDynamicLanes(program.release) &&
    program.status === 'draft' && policies.length < MAX_POLICIES
  const standardCalls = canAdd ? standardPoliciesBatch(program) : []
  const canQuickAdd = standardCalls.length > 0
  const pendingDraftTransaction = canQuickAdd && receipts.some((receipt) =>
    receipt.release === program?.release && receipt.program === program.id && receipt.method === 'AddPolicy' && receipt.status === 'submitted',
  )
  const quickAddStatus = pendingDraftTransaction
    ? 'Waiting for Onyx confirmation.'
    : canQuickAdd && loading ? 'Refreshing draft policies…' : undefined

  async function quickAddPolicies() {
    if (!canQuickAdd || quickAddStatus || !program || !account) return
    if (account.chainId !== CHAIN_ID) {
      setOverlay({ type: 'wallet', returnToProgram: programKey })
      return
    }
    completeAction(await signBatch(standardCalls, account.address))
  }

  const policyToConfigure =
    sponsor && program?.status === 'draft'
      ? policies.find((policy) => !policy.registered)?.lane
      : undefined
  const create = () => requestAction(createProgram(release))
  const switchProgram = () => setOverlay({ type: 'select' })
  // Why no program is on screen: the link names none, Onyx has no such program, or Onyx did not answer. A failed
  // re-read of a program already on screen keeps it there and says so instead.
  const failure: ProgramFailure | undefined = !validId
    ? 'invalid'
    : program || !error
      ? undefined
      : errorStatus === 404 ? 'missing' : errorStatus === 400 ? 'invalid' : 'unavailable'
  const context = program && { program, height: workspace.height, address, sponsorRealm, onAction: requestAction, onClose: closeDialog, revision }
  const visibleOverlay =
    overlay && (!('key' in overlay) || overlay.key === programKey) ? overlay : undefined

  return (
    <div className="workspace">
      <Header product address={address} onWallet={openWallet} />
      <main className="workspace-main wrap" id="main">
        {mode}
        <div className="workspace-heading">
          <div className="workspace-identity">
            <h1 className="text-display">Treasury</h1>
            {program?.title && <p className="workspace-program-title">{program.title}</p>}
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
                  {program.pruned && <Status>Pruned</Status>}
                  {sponsorRealm && <Status>DAO sponsor</Status>}
                  {program.status !== 'draft' && !program.pruned && (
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
              ) : loading && <Skeleton label="Reading Onyx…" variant="chip" />}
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

        {program && error && (
          <div className="workspace-stale" role="status">
            <Icon name="clock" size={17} />
            <p>
              Onyx did not answer the last refresh.{' '}
              {workspace.height !== '0' ? `Showing the program as of block ${formatAmount(workspace.height)}.` : 'Showing the last reading.'}
            </p>
            <button type="button" className="quiet-link" disabled={loading} onClick={refresh}>
              {loading ? 'Refreshing…' : 'Refresh now'}
            </button>
          </div>
        )}
        {!account && validId && (
          (release === V3_DEMO.release && id === V3_DEMO.program) || (release === DEMO.release && id === DEMO.program)
        ) && (
          <JudgeGuide key={release} release={release} onInspect={inspect} />
        )}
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
            {failure ? (
              <ProgramProblem
                failure={failure}
                id={id}
                release={release}
                message={error}
                onRetry={refresh}
                onSwitch={switchProgram}
              />
            ) : program ? (
              <>
                <LedgerOverview balance={program.balance} reserveFloor={program.reserveFloor} unit={programAssetUnit(program)} />
                <span className="overview-mark" aria-hidden><span /></span>
              </>
            ) : (
              <Skeleton label="Reading program balance…" variant="ledger" />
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
              {loading && !program && <Skeleton label="Reading spending policies…" variant="policy" />}
              {program && policies.map((policy) => {
                const { lane } = policy
                return (
                  <PolicyRow
                    key={lane}
                    lane={lane}
                    kind={roles[lane]?.kind ?? knownPolicyKind(release, lane, policy.path)}
                    policy={policy}
                    unit={programAssetUnit(program)}
                    active={visibleOverlay?.type === 'policy' && visibleOverlay.lane === lane}
                    onClick={() => openPolicy(lane)}
                  />
                )
              })}
              {program && policies.length === 0 && (
                <EmptyState icon="shield" title="No spending policies yet.">
                  <p>The sponsor adds them while the program is a draft.</p>
                </EmptyState>
              )}
              {failure && (
                <EmptyState
                  icon="shield"
                  title={failure === 'unavailable' ? 'Policies load with the program.' : 'No program open.'}
                >
                  <p>
                    {failure === 'unavailable'
                      ? 'Each lane shows its approval rule and period cap once Onyx answers.'
                      : 'Each lane shows its approval rule and period cap here.'}
                  </p>
                </EmptyState>
              )}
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
                  Configure {policyInfo(policyToConfigure).title} <Icon name="arrow" />
                </button>
              ) : (
                <button
                  type="button"
                  className="button button-wide"
                  aria-haspopup="dialog"
                  onClick={() => {
                    if (canFund) requestAction(fundProgram(program))
                    else if (canAdd) requestAction(addPolicy(program))
                    else create()
                  }}
                >
                  <Icon name={canFund ? 'wallet' : 'plus'} />
                  {canFund
                    ? program.status === 'draft'
                      ? 'Open and fund program'
                      : 'Add funds'
                    : canAdd ? 'Add a policy' : 'Create a program'}
                </button>
              )}
              {canAdd && (canFund || policyToConfigure) && account?.chainId === CHAIN_ID && (
                <button type="button" className="quiet-link" aria-haspopup="dialog" onClick={() => requestAction(addPolicy(program))}>
                  <Icon name="plus" size={15} /> Add a policy
                </button>
              )}
              {(canFund || policyToConfigure || canAdd) && account?.chainId === CHAIN_ID && (
                <button
                  type="button"
                  className="quiet-link"
                  aria-haspopup="dialog"
                  onClick={create}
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
            onInspect={inspect}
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
                onInspect={inspect}
              />
            ))}
          </details>
        )}

        {workspace && (
          <>
            {(!account || rolePreviewAddress) && (
              <RolePreview
                key={`${programKey}:${rolePreviewAddress ?? 'observer'}`}
                workspace={workspace}
                roles={roles}
                loading={rolesLoading}
                error={rolesError}
                connectedAddress={rolePreviewAddress}
                onProgram={() => setOverlay({ type: 'program', key: programKey })}
                onRefund={() => setOverlay({ type: 'refund', key: programKey })}
              />
            )}
            <LiveSpendingCheck
              key={JSON.stringify([programKey, checkAmount, checkLane])}
              program={workspace.program}
              height={workspace.height}
              revision={revision}
              initialAmount={checkAmount}
              initialLane={checkLane}
            />
          </>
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
              initialLane={itemLane || undefined}
              roles={roles}
              onItem={(item) => router.push(programURL(release, id, item), { scroll: false })}
              onRefund={() => setOverlay({ type: 'refund', key: programKey })}
              onPolicy={openPolicy}
              onInspect={inspect}
            />
          ) : loading ? (
            <Skeleton label="Reading program activity…" />
          ) : failure === 'unavailable' ? (
            <EmptyState icon="clock" title="Activity loads with the program.">
              <p>Reservations and transactions appear once Onyx answers.</p>
            </EmptyState>
          ) : (
            <EmptyState icon="layers" title="Open a program to see its activity.">
              <button type="button" className="quiet-link fx-arrow" aria-haspopup="dialog" onClick={switchProgram}>
                Switch program <Icon name="arrow" size={15} />
              </button>
            </EmptyState>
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
          onClose={() => setOverlay(visibleOverlay.returnToProgram === programKey ? { type: 'program', key: programKey } : undefined)}
          onReady={(next) => {
            if (
              visibleOverlay.after &&
              (!visibleOverlay.address || visibleOverlay.address === next.address)
            ) {
              setOverlay({ type: 'action', action: visibleOverlay.after, account: next })
            } else if (visibleOverlay.returnToProgram === programKey) {
              setOverlay({ type: 'program', key: programKey })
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
        <ProgramDialog
          {...context}
          onPolicy={openPolicy}
          onQuickAddPolicies={canQuickAdd ? quickAddPolicies : undefined}
          quickAddStatus={quickAddStatus}
        />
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
      {visibleOverlay?.type === 'proof' && <ProofDrawer hash={visibleOverlay.hash} onClose={closeDialog} />}
    </div>
  )
}

type ProgramFailure = 'invalid' | 'missing' | 'unavailable'

function ProgramProblem({ failure, id, release, message, onRetry, onSwitch }: {
  failure: ProgramFailure
  id: string
  release: Release
  message?: string
  onRetry: () => void
  onSwitch: () => void
}) {
  if (failure === 'unavailable') {
    return (
      <ProblemState
        tone="warning"
        icon="alert"
        title="This program can't be read right now."
        actions={
          <>
            <button type="button" className="button button-small" onClick={onRetry}>
              <Icon name="refresh" size={16} /> Retry
            </button>
            <Link href="/treasury?mode=sandbox" className="quiet-link fx-arrow">
              Try the rules in the sandbox <Icon name="arrow" size={15} />
            </Link>
          </>
        }
      >
        {message ?? 'Onyx is temporarily unavailable. Try again.'} Nothing on chain changes while this page waits.
      </ProblemState>
    )
  }
  // A missing default program has no better program to offer; a malformed link always does.
  const onDemo = failure === 'missing' && id === DEMO.program && release === CURRENT_RELEASE
  return (
    <ProblemState
      tone="info"
      icon={failure === 'missing' ? 'search' : 'info'}
      title={failure === 'missing' ? `There is no program #${id} on Treasury v${release}.` : "This link doesn't name a program."}
      actions={
        <>
          <button type="button" className="button button-small" aria-haspopup="dialog" onClick={onSwitch}>
            <Icon name="layers" size={16} /> Pick a program
          </button>
          {!onDemo && (
            <Link href="/treasury" className="quiet-link fx-arrow">
              Open the live program <Icon name="arrow" size={15} />
            </Link>
          )}
        </>
      }
    >
      {failure === 'missing'
        ? 'Onyx has no record of it. Check the number in the link, or pick a program from the directory.'
        : 'Enter a valid program ID and treasury version, or pick a program from the directory.'}
    </ProblemState>
  )
}

function ReceiptCard({
  receipt,
  release,
  program,
  onOpen,
  onInspect,
  live,
}: {
  receipt: Receipt
  release: Release
  program: string
  onOpen: (release: Release, program: string) => void
  onInspect: (hash: string) => void
  live?: boolean
}) {
  const created =
    receipt.method === 'CreateProgram' && receipt.status === 'confirmed'
      ? receipt.program
      : undefined
  return (
    <div className="receipt" role={live ? 'status' : undefined} data-status={receipt.status}>
      <span className={`candy-tile candy-${receipt.status === 'confirmed' ? 'green' : receipt.status === 'submitted' ? 'amber' : 'red'} receipt-medallion`}>
        <Icon name={receipt.status === 'confirmed' ? 'check' : receipt.status === 'submitted' ? 'clock' : 'alert'} />
      </span>
      <span>
        {receipt.status === 'confirmed'
          ? 'Transaction confirmed.'
          : receipt.status === 'submitted'
            ? 'Transaction submitted. Waiting for Onyx confirmation.'
            : (receipt.error ?? 'Onyx rejected the transaction.')}
        {receipt.hash && receipt.status !== 'submitted' && (
          <ProofLink className="quiet-link" hash={receipt.hash} onInspect={onInspect}>
            Inspect transaction receipt <Icon name="receipt" size={14} />
          </ProofLink>
        )}
        {receipt.hash && receipt.status === 'submitted' && (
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
  initialLane,
  roles,
  onItem,
  onRefund,
  onPolicy,
  onInspect,
}: {
  workspace: Workspace
  revision: number
  address?: string
  initialLane?: PolicyLane
  roles: ProgramRoles
  onItem: (item: Reservation) => void
  onRefund: () => void
  onPolicy: (lane: PolicyLane) => void
  onInspect: (hash: string) => void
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
        <HistoryPanel program={workspace.program} revision={revision} roles={roles} onInspect={onInspect} />
      ) : (
        <Activity
          workspace={workspace}
          revision={revision}
          address={address}
          initialLane={initialLane}
          policy={roles}
          onItem={onItem}
          onRefund={onRefund}
          onPolicy={onPolicy}
        />
      )}
    </>
  )
}
