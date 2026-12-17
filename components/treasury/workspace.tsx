'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { later, whenIdle } from '@/components/later'
import { usePageQuery } from '@/components/page-query'
import { ShellCard, WorkspaceShell, type WorkspaceNavigation } from '@/components/workspace/shell'
import { Icon, Status, type IconName } from '@/components/ui'
import { addPolicy, canFundProgram, createProgram, fundProgram, queueAddPolicy, standardPoliciesBatch, submitItem, type Action } from '@/lib/actions'
import {
  CURRENT_RELEASE,
  DEFAULT_PROGRAM,
  defaultProgramFor,
  DOCS_URL,
  formatAmount,
  hasDynamicLanes,
  hasEarmarks,
  hasMultiAsset,
  hasOpenFunding,
  isLane,
  isOfficialFund,
  isPolicyLane,
  isPositiveInt64,
  isRelease,
  knownPolicyKind,
  MAX_POLICIES,
  networkOf,
  policyInfo,
  programPolicies,
  programURL,
  releasePlace,
  shortenAddress,
  TESTNET_RELEASE,
  transactionLink,
  type Fund,
  type PolicyKind,
  type PolicyLane,
  type Program,
  type ProgramRoles,
  type Release,
  type RequestDetails,
  type Reservation,
  type Workspace,
} from '@/lib/budget'
import type { WalletInbox } from '@/lib/inbox'
import { getSetupTemplate, type SetupRelease, type SetupTemplateId } from '@/lib/setup-plan'
import { directoryQuery, fundQuery, inboxQuery, itemQuery } from '@/lib/treasury-queries'
import {
  adena,
  isWalletRemembered,
  readWallet,
  setWalletRemembered,
  signBatch,
  verifiedSponsorRealm,
  WALLET_SESSION_KEY,
  type Receipt,
  type WalletAccount,
} from '@/lib/wallet'
import { onyxStatusPill } from './attention'
import { MapIcon } from './map-icon'
import { Medallion, teamMark } from './medallion'
import { NewRequestDialog, requestOptions } from './new-request'
import { ProofDrawer, ProofLink } from './proof-drawer'
import { forgetAnswers, prepareTreasuryRead, readLive, rememberSeed, useFund, useTreasuryRead } from './read'
import { usePagePath } from './route'
import { useReceipts } from './transactions'
import { setWalletAccount, useWalletAccount } from './wallet-account'

const ItemDialog = later(() => import('./details').then((module) => module.ItemDialog))
const PolicyDialog = later(() => import('./details').then((module) => module.PolicyDialog))
const ProgramDialog = later(() => import('./details').then((module) => module.ProgramDialog))
const RefundDialog = later(() => import('./details').then((module) => module.RefundDialog))
const ActionDialog = later(() => import('./dialogs').then((module) => module.ActionDialog))
const SelectProgramDialog = later(() => import('./dialogs').then((module) => module.SelectProgramDialog))
const WalletDialog = later(() => import('./dialogs').then((module) => module.WalletDialog))
const FollowDialog = later(() => import('./follow-dialog').then((module) => module.FollowDialog))
const PeriodDialog = later(() => import('./history').then((module) => module.PeriodDialog))
const SetupWizard = later(() => import('./setup-wizard').then((module) => module.SetupWizardWithRouter))
const DIALOGS = [
  ItemDialog, PolicyDialog, ProgramDialog, RefundDialog, ActionDialog, SelectProgramDialog, WalletDialog, FollowDialog,
  PeriodDialog, SetupWizard,
]

type Overlay =
  | { type: 'select' }
  | { type: 'setup'; template?: SetupTemplateId; release?: SetupRelease }
  | { type: 'wallet'; after?: Action; address?: string; returnToProgram?: string; returnToRequest?: string }
  | { type: 'program' | 'refund' | 'period' | 'request' | 'follow'; key: string }
  | { type: 'policy'; key: string; lane: PolicyLane }
  | { type: 'action'; action: Action; account: WalletAccount }
  | { type: 'proof'; hash: string; release: Release }

/** Why no program is on screen: the link names none, the chain has no such program, or the chain did not answer. */
export type ProgramFailure = 'invalid' | 'missing' | 'unavailable'

export type ProgramAction = { label: string; icon: IconName | 'adena'; onClick: () => void; primary?: boolean }

export type Team = { lane: PolicyLane; kind: PolicyKind; title: string; item: string; rule: string }

type TreasuryState = {
  id: string
  release: Release
  validId: boolean
  programKey: string
  workspace?: Workspace
  program?: Program
  teams: Team[]
  loading: boolean
  error?: string
  failure?: ProgramFailure
  revision: number
  inbox: ReturnType<typeof useTreasuryRead<WalletInbox>>
  refresh: () => void
  account?: WalletAccount
  /** The connected wallet's address, whichever chain it is on. */
  address?: string
  /** The connected address once the wallet is on this fund's chain and can sign. */
  signer?: string
  roles: ProgramRoles
  rolesLoading: boolean
  rolesError?: string
  sponsorRealm?: string
  /** A workspace path for the open program, e.g. href('/treasury/requests'). */
  href: (path?: string, extra?: Record<string, string>) => string
  openWallet: () => void
  openPolicy: (lane: PolicyLane) => void
  openProgram: () => void
  openProgramPicker: () => void
  openSetup: () => void
  openPeriod: () => void
  openRefund: () => void
  openFollow: () => void
  /** Shows the lobby for mainnet or the testnet; the choice stays in the address so a reload keeps it. */
  chooseNetwork: (release: Release) => void
  /** Opens a transaction receipt; the release names its chain and defaults to the open fund's. */
  inspect: (hash: string, release?: Release) => void
  openItem: (item: Pick<Reservation, 'lane' | 'id'>) => void
  /** Opens the team picker for a new request. */
  openNewRequest: () => void
  requestAction: (action: Action) => void
  programActions: ProgramAction[]
}

const TreasuryContext = createContext<TreasuryState | null>(null)

export function useTreasury() {
  const state = useContext(TreasuryContext)
  if (!state) throw new Error('useTreasury must be used inside the treasury workspace.')
  return state
}

/** The page names the workspace shows in the breadcrumb and the browser tab. */
const PAGES: Record<string, string> = {
  '': 'Overview',
  map: 'Treasury Map',
  'for-me': 'For me',
  plan: 'Plan',
  teams: 'Teams',
  requests: 'Requests',
  transactions: 'Transactions',
  members: 'Members',
  check: 'Spending check',
  settings: 'Settings',
  playground: 'Demo',
}

export function workspacePath(release: Release, id: string, path = '/treasury', extra?: Record<string, string>) {
  const params = new URLSearchParams({ program: id, release, ...extra })
  return `${path}?${params}`
}

export function teamsOf(program: Program, roles: ProgramRoles): Team[] {
  return programPolicies(program).map(({ lane, path }) => {
    const kind = roles[lane]?.kind ?? knownPolicyKind(program.release, lane, path)
    const info = policyInfo(lane, kind)
    return { lane, kind, title: info.title, item: info.item, rule: info.rule }
  })
}

/**
 * The frame around every treasury page: the fund's data, the wallet and the dialogs.
 * `fund` is the fund named by the link, or undefined in the lobby and the demo. `seed` is the copy of it that came with
 * the page, and `requests` are its latest requests with their decisions. The lobby fills the window, and every other
 * page sits inside the sidebar.
 */
export function TreasuryWorkspace({ fund, seed, requests, children }: {
  fund?: { release: string; id: string }
  seed?: Fund
  requests?: RequestDetails[]
  children: ReactNode
}) {
  const router = useRouter()
  const pathname = usePagePath()
  const params = usePageQuery()
  const playground = pathname.startsWith('/treasury/playground')
  const lobby = !fund && !playground
  const fromProgram = playground ? params.get('program') : null
  const fromRelease = playground ? params.get('release') : null
  const returning = isPositiveInt64(fromProgram) && isRelease(fromRelease)
  // The lobby shows one network at a time: mainnet unless the link asks for the testnet.
  const lobbyNetwork = lobby ? params.get('network') : null
  const lobbyRelease: Release = lobbyNetwork === 'testnet' ? TESTNET_RELEASE : lobbyNetwork === 'mainnet' ? 'mainnet' : CURRENT_RELEASE
  const id = fund?.id ?? (returning ? fromProgram : lobby ? defaultProgramFor(lobbyRelease) : DEFAULT_PROGRAM)
  const version = fund?.release ?? (returning ? fromRelease : lobby ? lobbyRelease : CURRENT_RELEASE)
  const release = isRelease(version) ? version : CURRENT_RELEASE
  const chain = networkOf(release)
  const validId = isPositiveInt64(id) && isRelease(version)
  const itemId = params.get('item')
  const itemLane = params.get('lane') ?? ''
  const hasItem = isPositiveInt64(itemId) && (hasDynamicLanes(release) ? isPolicyLane(itemLane) : isLane(itemLane))
  const programKey = `${release}:${id}`
  const [revision, setRevision] = useState(0)
  const [inboxRevision, setInboxRevision] = useState(0)
  const viewingInbox = pathname === '/treasury/for-me'
  const poll = useCallback(() => setRevision((current) => current + 1), [])
  const refresh = useCallback(() => {
    readLive()
    poll()
    setInboxRevision((current) => current + 1)
  }, [poll])
  const {
    data: workspace,
    loading,
    error,
    status: errorStatus,
    roles,
    rolesLoading,
    rolesError,
  } = useFund(fund && validId ? fundQuery({ id, release }) : null, revision, seed)
  // Before any dialog renders, so a link straight to a request also opens with everything in it.
  useMemo(() => {
    for (const request of requests ?? []) rememberSeed(itemQuery({ id, release }, request.reservation), request)
  }, [requests, id, release])
  const setupParam = params.get('setup')
  const setupTemplate = lobby && setupParam ? getSetupTemplate(setupParam)?.id : undefined
  const account = useWalletAccount()
  const [overlay, setOverlay] = useState<Overlay | undefined>(() =>
    setupTemplate ? { type: 'setup', template: setupTemplate } : undefined,
  )
  const [settled, setSettled] = useState(0)
  const { receipts, track } = useReceipts(useCallback(() => {
    forgetAnswers()
    refresh()
    setSettled((current) => current + 1)
  }, [refresh]))
  const checkWallet = useRef(false)
  const program = workspace?.program
  const policies = program ? programPolicies(program) : []
  const [resolvedSponsor, setResolvedSponsor] = useState<{ address: string; realm?: string }>()
  const sponsorAddress = program?.sponsor
  const sponsorHint = program?.sponsorRealm
  const sponsorRealm = hasMultiAsset(release) && resolvedSponsor?.address === sponsorAddress ? resolvedSponsor?.realm : undefined
  const address = account?.address
  const signer = account && account.chainId === chain.chainId ? account.address : undefined
  const href = useCallback(
    (path = '/treasury', extra?: Record<string, string>) => workspacePath(release, id, path, extra),
    [release, id],
  )

  // What the visitor is likely to open next is fetched while nothing else is going on. A failed preload is tried again
  // when its dialog opens.
  useEffect(() => whenIdle(() => {
    for (const dialog of DIALOGS) dialog.preload().catch(() => {})
    if (!playground) prepareTreasuryRead(directoryQuery(release))
  }), [playground, release])
  const [inboxReady, setInboxReady] = useState(false)
  useEffect(() => {
    if (fund && signer) return whenIdle(() => setInboxReady(true))
  }, [fund, signer])
  const inbox = useTreasuryRead<WalletInbox>(
    fund && signer && (inboxReady || viewingInbox) ? inboxQuery(release, signer, validId ? id : undefined) : null,
    inboxRevision,
    { keepStale: true, remember: true },
  )

  useEffect(() => {
    if (!setupTemplate) return
    setOverlay((current) =>
      current?.type === 'setup' && current.template === setupTemplate
        ? current
        : { type: 'setup', template: setupTemplate },
    )
  }, [setupTemplate])

  // Old links named a section of the single treasury page. Send them to the page that now holds it.
  useLayoutEffect(() => {
    if (pathname !== '/treasury') return
    const hash = window.location.hash
    if (hash === '#live-spending-check') router.replace(href('/treasury/check'), { scroll: false })
    else if (hash === '#activity') {
      const lane = params.get('lane')
      router.replace(lane && !params.get('item') ? href(`/treasury/teams/${encodeURIComponent(lane)}`) : href('/treasury/requests'))
    }
  }, [pathname, params, href, router])

  useEffect(() => {
    if (!sponsorAddress) return
    let current = true
    void verifiedSponsorRealm({ release, sponsor: sponsorAddress, sponsorRealm: sponsorHint })
      .then((realm) => { if (current) setResolvedSponsor({ address: sponsorAddress, realm }) })
      .catch(() => { if (current) setResolvedSponsor({ address: sponsorAddress }) })
    return () => { current = false }
  }, [release, sponsorAddress, sponsorHint])

  useEffect(() => {
    checkWallet.current = isWalletRemembered()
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
      if (mounted && checkWallet.current && current === request) setWalletAccount(next)
    }
    const update = () => void refreshWallet()
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== WALLET_SESSION_KEY) return
      const remembered = isWalletRemembered()
      checkWallet.current = remembered
      if (!remembered) setWalletAccount(undefined)
      else void refreshWallet()
    }
    update()
    window.addEventListener('focus', update)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', update)
    return () => {
      mounted = false
      window.clearTimeout(timer)
      window.removeEventListener('focus', update)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  const failure: ProgramFailure | undefined = !validId
    ? 'invalid'
    : program || !error
      ? undefined
      : errorStatus === 404 ? 'missing' : errorStatus === 400 ? 'invalid' : 'unavailable'

  // A fund the chain did not answer for is asked again too, so its page fills in by itself once the node is back.
  const polls = program?.status === 'active' || program?.status === 'issuance_closed' || failure === 'unavailable'
  useEffect(() => {
    if (!polls) return
    let ticks = 0
    const interval = window.setInterval(() => {
      if (document.hidden) return
      poll()
      ticks += 1
      if (viewingInbox || ticks % 4 === 0) setInboxRevision((current) => current + 1)
    }, 15_000)
    return () => window.clearInterval(interval)
  }, [polls, poll, viewingInbox])

  // The machine that answers can be a block behind the one that confirmed the transaction, so look again after one.
  useEffect(() => {
    if (!settled) return
    const timers = [2_000, 6_000].map((wait) => window.setTimeout(refresh, wait))
    return () => { for (const timer of timers) window.clearTimeout(timer) }
  }, [settled, refresh])

  function updateAccount(next?: WalletAccount) {
    checkWallet.current = Boolean(next)
    setWalletRemembered(Boolean(next))
    setWalletAccount(next)
  }

  // An open item or setup deep link lives in the URL, so closing it removes the param. Only the query changes, so this
  // goes around the router and never waits for the server.
  const closeDialog = () => {
    setOverlay(undefined)
    if (hasItem) {
      window.history.replaceState(null, '', href(pathname))
    } else if (params.has('setup')) {
      const next = new URLSearchParams(params.toString())
      next.delete('setup')
      const query = next.toString()
      window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname)
    }
  }

  function selectProgram(nextRelease: Release, value: string) {
    setOverlay(undefined)
    if (!lobby && nextRelease === release && value === id && !hasItem) refresh()
    // A team page belongs to one program, so a new program starts at its overview.
    else router.push(workspacePath(nextRelease, value, pathname.startsWith('/treasury/teams/') ? '/treasury' : pathname), { scroll: lobby })
  }

  function requestAction(action: Action) {
    setOverlay(
      account && account.chainId === chain.chainId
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
  const canAdd = sponsor && program && hasDynamicLanes(program.release) &&
    program.status === 'draft' && policies.length < MAX_POLICIES
  const canQueueAdd = sponsor && program && hasEarmarks(program.release) &&
    program.status === 'active' && (policies.length + (program.pendingPolicies?.length ?? 0)) < MAX_POLICIES
  const standardCalls = canAdd ? standardPoliciesBatch(program) : []
  const canQuickAdd = standardCalls.length > 0
  const pendingDraftTransaction = canQuickAdd && receipts.some((receipt) =>
    receipt.release === program?.release && receipt.program === program.id && receipt.method === 'AddPolicy' && receipt.status === 'submitted',
  )
  const quickAddStatus = pendingDraftTransaction
    ? `Waiting for ${chain.short} confirmation.`
    : canQuickAdd && loading ? 'Refreshing the draft teams…' : undefined

  async function quickAddPolicies() {
    if (!canQuickAdd || quickAddStatus || !program || !account) return
    if (account.chainId !== chain.chainId) {
      setOverlay({ type: 'wallet', returnToProgram: programKey })
      return
    }
    completeAction(await signBatch(standardCalls, account.address))
  }

  const policyToConfigure = sponsor && (program?.status === 'draft' || (program && hasEarmarks(program.release) && program.status === 'active'))
    ? policies.find((policy) => !policy.registered && !policy.retired)?.lane
    : undefined
  const openWallet = () => setOverlay({ type: 'wallet' })
  const openSetup = (setupRelease?: SetupRelease) => setOverlay({ type: 'setup', release: setupRelease })
  const openPolicy = (lane: PolicyLane) => setOverlay({ type: 'policy', key: programKey, lane })
  const create = () => requestAction(createProgram(release))

  const programActions: ProgramAction[] = !signer
    ? []
    : [
      policyToConfigure && program
        ? { label: `Set up ${policyInfo(policyToConfigure).title}`, icon: 'arrow' as const, onClick: () => openPolicy(policyToConfigure), primary: true }
        : canFund && program
          ? { label: program.status === 'draft' ? 'Add money and open' : 'Add money', icon: 'wallet' as const, onClick: () => requestAction(fundProgram(program)), primary: true }
          : canAdd && program
            ? { label: 'Add a team', icon: 'plus' as const, onClick: () => requestAction(addPolicy(program)), primary: true }
            : { label: 'Create a fund', icon: 'plus' as const, onClick: create, primary: true },
      ...(canAdd && program && (canFund || policyToConfigure)
        ? [{ label: 'Add a team', icon: 'plus' as const, onClick: () => requestAction(addPolicy(program)) }]
        : []),
      ...(canQueueAdd && program
        ? [{ label: program.govDelay === '0' ? 'Add a team' : 'Queue a team', icon: 'plus' as const, onClick: () => requestAction(queueAddPolicy(program)) }]
        : []),
      ...(canFund || policyToConfigure || canAdd ? [{ label: 'New fund', icon: 'plus' as const, onClick: create }] : []),
    ]

  const context = program && { program, height: workspace.height, address, sponsorRealm, onAction: requestAction, onClose: closeDialog, revision }
  const visibleOverlay = overlay && (!('key' in overlay) || overlay.key === programKey) ? overlay : undefined
  const teams = program ? teamsOf(program, roles) : []

  const state: TreasuryState = {
    id,
    release,
    validId,
    programKey,
    workspace,
    program,
    teams,
    loading,
    error,
    failure,
    revision,
    inbox,
    refresh,
    account,
    address,
    signer,
    roles,
    rolesLoading,
    rolesError,
    sponsorRealm,
    href,
    openWallet,
    openPolicy,
    openProgram: () => setOverlay({ type: 'program', key: programKey }),
    openProgramPicker: () => setOverlay({ type: 'select' }),
    openSetup: () => openSetup(),
    openPeriod: () => setOverlay({ type: 'period', key: programKey }),
    openRefund: () => setOverlay({ type: 'refund', key: programKey }),
    openFollow: () => setOverlay({ type: 'follow', key: programKey }),
    chooseNetwork: (next) => {
      const query = new URLSearchParams(window.location.search)
      if (next === CURRENT_RELEASE) query.delete('network')
      else query.set('network', next === 'mainnet' ? 'mainnet' : 'testnet')
      const search = query.toString()
      window.history.replaceState(null, '', search ? `${pathname}?${search}` : pathname)
    },
    inspect: (hash, proofRelease) => setOverlay({ type: 'proof', hash, release: proofRelease ?? release }),
    openItem: (item) => window.history.pushState(null, '', href(pathname, { lane: item.lane, item: item.id })),
    openNewRequest: () => setOverlay({ type: 'request', key: programKey }),
    requestAction,
    programActions,
  }

  const section = pathname.replace(/^\/treasury\/?/, '').split('/')
  const page = section[0] ?? ''
  const teamLane = page === 'teams' && section[1] ? decodeURIComponent(section[1]) : undefined
  const team = teamLane ? teams.find((entry) => entry.lane === teamLane) : undefined
  const current = (path: string) => pathname === path
  // Matches the overview heading, so a missing fund does not show "Fund #99" in the tab.
  const programName =
    program?.title || (program ? `Fund #${program.id}` : failure && failure !== 'unavailable' ? 'Fund not found' : validId ? `Fund #${id}` : 'Treasury')
  const pageName = team?.title ?? (teamLane ? policyInfo(teamLane).title : PAGES[page] ?? 'Overview')

  useEffect(() => {
    document.title = lobby ? 'Treasury · Earmarked' : playground ? 'Demo · Earmarked' : `${pageName} · ${programName} · Earmarked`
  }, [lobby, pageName, programName, playground])

  const demo = returning || (fund && validId && !failure)
    ? href('/treasury/playground')
    : '/treasury/playground'
  const navigation: WorkspaceNavigation = {
    personal: {
      href: href('/treasury/for-me'), label: 'For me', icon: <Icon name="inbox" />,
      current: viewingInbox, dock: Boolean(signer), badge: inbox.error ? undefined : inbox.data?.needsYou?.length,
    },
    switcher: playground ? (
      <ShellCard
        icon={<Icon name="bank" />}
        title={returning ? `Back to Fund #${id}` : `Open live Fund #${id}`}
        subtitle={releasePlace(release)}
        href={href()}
      />
    ) : (
      <ShellCard
        icon={<Icon name="layers" />}
        title={programName}
        subtitle={<span className="mono">{failure ? 'No fund loaded' : `Fund #${id} · ${chain.short}`}</span>}
        trailing={<Icon name="chevronUpDown" size={16} />}
        onClick={state.openProgramPicker}
        aria-haspopup="dialog"
        aria-label={`Switch fund. Open: ${programName}`}
      />
    ),
    settings: { href: href('/treasury/settings'), label: 'Settings', icon: <Icon name="settings" />, current: current('/treasury/settings') },
    groups: [
      [
        { href: href('/treasury'), label: 'Overview', icon: <Icon name="bank" />, current: current('/treasury'), dock: true },
        { href: href('/treasury/map'), label: 'Treasury Map', icon: <MapIcon />, current: current('/treasury/map') },
      ],
      [
        { href: href('/treasury/plan'), label: 'Budget plan', short: 'Plan', icon: <Icon name="kanban" />, current: current('/treasury/plan'), dock: true },
        { href: href('/treasury/check'), label: 'Spending check', icon: <Icon name="fileCheck" />, current: current('/treasury/check') },
        { href: href('/treasury/requests'), label: 'Requests', icon: <Icon name="list" />, current: current('/treasury/requests'), dock: true },
        { href: href('/treasury/transactions'), label: 'Transactions', icon: <Icon name="receipt" />, current: current('/treasury/transactions') },
      ],
      [
        {
          href: href('/treasury/teams'), label: 'Teams', icon: <Icon name="users" />, current: current('/treasury/teams'), dock: true,
          children: teams.map(({ lane, kind, title }) => ({
            href: href(`/treasury/teams/${encodeURIComponent(lane)}`), label: title,
            icon: <Medallion mark={teamMark(lane, kind)} />, current: teamLane === lane,
          })),
        },
        {
          href: href('/treasury/members'), label: hasEarmarks(release) ? 'Members & donors' : 'Members',
          icon: <Icon name="shieldKey" />, current: current('/treasury/members'),
        },
      ],
    ],
    shortcuts: [
      { href: demo, label: 'Guided demo', short: 'Demo', icon: <Icon name="play" />, badge: '2 min', current: playground, dock: !signer },
      { href: '/ai', label: 'Connect your AI', icon: <Icon name="code" />, external: true },
    ],
    resources: [
      { href: '/check', label: 'Recorded check', icon: <Icon name="clock" />, external: true },
      { href: DOCS_URL, label: 'Docs', icon: <Icon name="book" />, external: true },
      { href: '/updates', label: 'Updates', icon: <Icon name="list" />, external: true },
    ],
  }
  const walletStatus = signer ? `Connected · ${chain.name}` : address ? `Switch to ${chain.short} to sign` : 'Connect Adena wallet'

  return (
    <TreasuryContext.Provider value={state}>
      {lobby ? children : (
      <WorkspaceShell
        navigation={navigation}
        homeHref="/treasury"
        homeLabel="Earmarked home: all funds"
        breadcrumb={playground
          ? [{ label: 'Resources' }, { label: 'Demo' }]
          : page === ''
            ? [{ label: 'Overview' }]
            : [
              { label: programName, href: href('/treasury') },
              ...(teamLane ? [{ label: 'Teams', href: href('/treasury/teams') }] : []),
              { label: pageName },
            ]}
        status={playground ? <Status tone="violet">Local sandbox</Status> : (() => {
          const pill = onyxStatusPill({
            failure,
            error,
            hasProgram: Boolean(program),
            height: workspace?.height,
            release,
          })
          return (
            <>
              <span className="dash-live" title={pill.title}>
                <Status tone={pill.tone}>{pill.label}</Status>
              </span>
              {validId && (
                <button
                  type="button"
                  className="button button-outline button-small dash-follow-trigger"
                  aria-haspopup="dialog"
                  onClick={state.openFollow}
                >
                  <Icon name="inbox" size={14} /> Follow this fund
                </button>
              )}
              <button
                type="button"
                className="icon-button dash-refresh"
                aria-label="Refresh fund"
                title="Refresh fund"
                disabled={loading}
                data-loading={loading || undefined}
                onClick={refresh}
              >
                <Icon name="refresh" size={17} />
              </button>
            </>
          )
        })()}
        actions={
          <button
            className="nav-wallet"
            onClick={openWallet}
            type="button"
            aria-haspopup="dialog"
            data-connected={address ? '' : undefined}
            aria-label={address ? undefined : walletStatus}
            aria-description={address ? walletStatus : undefined}
            title={walletStatus}
          >
            <Icon name={address && !signer ? 'alert' : 'wallet'} size={16} />
            <span className={address ? 'mono' : undefined}>{address ? shortenAddress(address) : 'Connect'}</span>
          </button>
        }
      >
        {!playground && program && error && (
          <div className="workspace-stale" role="status">
            <Icon name="clock" size={17} />
            <p>
              {chain.short} did not answer the last refresh.{' '}
              {workspace.height !== '0' ? `Showing the fund as of block ${formatAmount(workspace.height)}.` : 'Showing the last reading.'}
            </p>
            <button type="button" className="quiet-link" disabled={loading} onClick={refresh}>
              {loading ? 'Refreshing…' : 'Refresh now'}
            </button>
          </div>
        )}
        {!playground && program && !isOfficialFund(program.release, program.id) && program.sponsor !== address && (
          <div className="workspace-community" role="note">
            <Icon name="info" size={17} />
            <p>
              <strong>Community fund.</strong> Anyone can open a fund on {chain.short}. This one is run by{' '}
              <span className="mono" title={program.sponsor}>{shortenAddress(program.sponsor)}</span>, not the Earmarked
              team. Check who that is before you add money.
            </p>
          </div>
        )}
        {!playground && receipts[0] && (
          <ReceiptCard receipt={receipts[0]} release={release} program={id} onOpen={selectProgram} onInspect={state.inspect} live />
        )}
        {!playground && receipts.length > 1 && (
          <details className="receipt-list">
            <summary>Recent transaction receipts ({receipts.length - 1})</summary>
            {receipts.slice(1).map((item, index) => (
              <ReceiptCard key={item.hash ?? index} receipt={item} release={release} program={id} onOpen={selectProgram} onInspect={state.inspect} />
            ))}
          </details>
        )}
        {children}
      </WorkspaceShell>
      )}
      {visibleOverlay?.type === 'select' && (
        <SelectProgramDialog
          current={lobby ? '' : id}
          release={release}
          address={address}
          onSelect={selectProgram}
          onCreate={openSetup}
          onClose={closeDialog}
        />
      )}
      {visibleOverlay?.type === 'setup' && (
        <SetupWizard
          key={`${visibleOverlay.release ?? ''}:${visibleOverlay.template ?? 'default'}`}
          release={visibleOverlay.release ?? (hasOpenFunding(release) ? release : 'mainnet')}
          account={account}
          onAccount={updateAccount}
          onComplete={completeAction}
          onClose={closeDialog}
          initialTemplate={visibleOverlay.template}
        />
      )}
      {visibleOverlay?.type === 'wallet' && (
        <WalletDialog
          account={account}
          release={release}
          onAccount={updateAccount}
          onClose={() => setOverlay(
            visibleOverlay.returnToProgram === programKey ? { type: 'program', key: programKey }
              : visibleOverlay.returnToRequest === programKey ? { type: 'request', key: programKey }
                : undefined,
          )}
          onReady={(next) => {
            if (visibleOverlay.after && (!visibleOverlay.address || visibleOverlay.address === next.address)) {
              setOverlay({ type: 'action', action: visibleOverlay.after, account: next })
            } else if (visibleOverlay.returnToProgram === programKey) {
              setOverlay({ type: 'program', key: programKey })
            } else if (visibleOverlay.returnToRequest === programKey) {
              setOverlay({ type: 'request', key: programKey })
            } else setOverlay(undefined)
          }}
        />
      )}
      {visibleOverlay?.type === 'request' && program && (
        <NewRequestDialog
          program={program}
          options={requestOptions(program, teams, roles, signer, rolesLoading)}
          connected={Boolean(address)}
          signer={signer}
          onChoose={({ team, details }) => { if (details) requestAction(submitItem(program, team.lane, details)) }}
          onConnect={() => setOverlay({ type: 'wallet', returnToRequest: programKey })}
          onClose={closeDialog}
        />
      )}
      {visibleOverlay?.type === 'action' && (
        <ActionDialog action={visibleOverlay.action} account={visibleOverlay.account} release={release} onComplete={completeAction} onClose={closeDialog} />
      )}
      {visibleOverlay?.type === 'program' && context && (
        <ProgramDialog
          {...context}
          onPolicy={openPolicy}
          onQuickAddPolicies={canQuickAdd ? quickAddPolicies : undefined}
          quickAddStatus={quickAddStatus}
        />
      )}
      {visibleOverlay?.type === 'period' && program && <PeriodDialog program={program} onClose={closeDialog} />}
      {visibleOverlay?.type === 'follow' && validId && (
        <FollowDialog
          programId={id}
          programTitle={program?.title}
          release={release}
          address={address}
          onClose={closeDialog}
        />
      )}
      {visibleOverlay?.type === 'policy' && context && <PolicyDialog {...context} roles={roles} lane={visibleOverlay.lane} />}
      {!visibleOverlay && hasItem && context && workspace && (
        <ItemDialog
          key={`${programKey}:${itemLane}:${itemId}`}
          {...context}
          roles={roles}
          lane={itemLane}
          itemId={itemId}
          listed={workspace.activity[itemLane]?.items?.find((item) => item.id === itemId)}
          height={workspace.height}
          onWallet={openWallet}
        />
      )}
      {visibleOverlay?.type === 'refund' && context && workspace.refund && (
        <RefundDialog {...context} refund={workspace.refund} />
      )}
      {visibleOverlay?.type === 'proof' && <ProofDrawer hash={visibleOverlay.hash} release={visibleOverlay.release} onClose={closeDialog} />}
    </TreasuryContext.Provider>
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
  onInspect: (hash: string, release: Release) => void
  live?: boolean
}) {
  const receiptChain = networkOf(receipt.release)
  const created = receipt.method === 'CreateProgram' && receipt.status === 'confirmed' ? receipt.program : undefined
  return (
    <div className="receipt" role={live ? 'status' : undefined} data-status={receipt.status}>
      <span className={`candy-tile candy-${receipt.status === 'confirmed' ? 'green' : receipt.status === 'submitted' ? 'amber' : 'red'} receipt-medallion`}>
        <Icon name={receipt.status === 'confirmed' ? 'check' : receipt.status === 'submitted' ? 'clock' : 'alert'} />
      </span>
      <span>
        {receipt.status === 'confirmed'
          ? 'Transaction confirmed.'
          : receipt.status === 'submitted'
            ? `Transaction submitted. Waiting for ${receiptChain.short} confirmation.`
            : (receipt.error ?? `${receiptChain.short} rejected the transaction.`)}
        {receipt.hash && receipt.status !== 'submitted' && (
          <ProofLink className="quiet-link" hash={receipt.hash} release={receipt.release} onInspect={onInspect}>
            Inspect transaction receipt <Icon name="receipt" size={14} />
          </ProofLink>
        )}
        {receipt.hash && receipt.status === 'submitted' && (
          <a className="quiet-link" href={transactionLink(receipt.hash, receipt.release)} target="_blank" rel="noreferrer">
            View transaction <Icon name="external" size={14} />
          </a>
        )}
      </span>
      {created && (receipt.release !== release || created !== program) && (
        <button type="button" className="button button-outline button-small" onClick={() => onOpen(receipt.release, created)}>
          Open fund #{created}
        </button>
      )}
    </div>
  )
}

/** Shown in place of a program page when no program can be read. */
export function ProgramUnavailable() {
  const { failure, id, release, error, refresh, openProgramPicker, loading } = useTreasury()
  if (!failure) return null
  if (failure === 'unavailable') {
    return (
      <div role="alert" className="problem-state" data-tone="warning">
        <span className="problem-state-icon"><Icon name="alert" /></span>
        <div className="problem-state-copy">
          <p className="problem-state-title">This fund can&apos;t be read right now.</p>
          <p>{error ?? `${networkOf(release).short} is temporarily unavailable. Try again.`} Nothing on chain changes while this page waits.</p>
          <div className="problem-state-actions">
            <button type="button" className="button button-small" disabled={loading} onClick={refresh}>
              <Icon name="refresh" size={16} /> {loading ? 'Retrying…' : 'Retry'}
            </button>
            <Link href="/treasury/playground" className="quiet-link fx-arrow">
              Try it in the demo <Icon name="arrow" size={15} />
            </Link>
          </div>
        </div>
      </div>
    )
  }
  // A missing default program has no better program to offer; a malformed link always does.
  const onDemo = failure === 'missing' && id === DEFAULT_PROGRAM && release === CURRENT_RELEASE
  return (
    <div role="alert" className="problem-state" data-tone="info">
      <span className="problem-state-icon"><Icon name={failure === 'missing' ? 'search' : 'info'} /></span>
      <div className="problem-state-copy">
        <p className="problem-state-title">
          {failure === 'missing'
            ? `There is no Fund #${id}${release === CURRENT_RELEASE ? '' : release === TESTNET_RELEASE ? ' on the Onyx testnet' : ' among the older funds'}.`
            : "This link doesn't name a fund."}
        </p>
        <p>
          {failure === 'missing'
            ? `${releasePlace(release)} has no record of it. Check the number in the link, or pick a fund from the list.`
            : 'Check the fund number in the link, or pick a fund from the list.'}
        </p>
        <div className="problem-state-actions">
          <button type="button" className="button button-small" aria-haspopup="dialog" onClick={openProgramPicker}>
            <Icon name="layers" size={16} /> Pick a fund
          </button>
          {!onDemo && (
            <Link href={programURL(CURRENT_RELEASE, DEFAULT_PROGRAM)} className="quiet-link fx-arrow">
              Open the live fund <Icon name="arrow" size={15} />
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
