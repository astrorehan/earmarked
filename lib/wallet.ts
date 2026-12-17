import { bech32 } from 'bech32'
import { hasEarmarks, hasMultiAsset, isNonNegativeInt64, isPositiveInt64, networkOf, normalizeHash, realms, type Program, type Release } from './budget'
import { isBankDenom } from './assets'

export type Call = {
  realm: string
  method: string
  args: string[]
  amount?: string
  denom?: string
  release: Release
  program?: string
}
export type WalletAccount = { address: string; chainId: string }

export type TokenFundingState = {
  asset: string
  allowance: string
  spender: string
  tokenRealm?: string
  approvalMethod?: 'Approve' | 'Allow'
}

export function tokenFundingCalls(call: Call, asset: string, state: TokenFundingState): Call[] {
  const amount = hasEarmarks(call.release) && call.method === 'FundToken' ? call.args[2] : call.args[1]
  if (!hasMultiAsset(call.release) || (call.method !== 'OpenToken' && call.method !== 'FundToken') ||
    state.asset !== asset || !isNonNegativeInt64(state.allowance) || !isPositiveInt64(amount)) {
    throw new Error('The token funding details changed. Reopen the action to refresh them.')
  }
  if (BigInt(state.allowance) >= BigInt(amount)) return [call]
  if (!state.tokenRealm || !isOnyxRealmPath(state.tokenRealm) || !state.approvalMethod || !isAddress(state.spender)) {
    throw new Error(`Approve ${amount} units of ${asset} for ${state.spender} through the token realm, then try again.`)
  }
  return [{ realm: state.tokenRealm, method: state.approvalMethod, args: [state.spender, amount], release: call.release }, call]
}

const lightMethods = new Set([
  'Vote', 'Decide', 'DecidePartial', 'Review', 'ReviewPartial', 'Approve', 'ApprovePartial', 'Reject',
  'Veto', 'Withdraw', 'Redeem', 'Return', 'Rescue',
  'Expire', 'Settle', 'ResolveDeadlock', 'FreezeLane', 'QueueUnfreezeLane', 'ExecuteUnfreezeLane',
  'RetirePolicy', 'ExecuteAddPolicy', 'ExecuteLimits',
  // stipends/v6: a quorum vote measured 11.1M gas on Onyx; PayDue (24M) keeps the default budget.
  'ApproveSchedule', 'RejectSchedule', 'StopSchedule',
])

export function gasForCall({ method }: Pick<Call, 'method'>) {
  if (lightMethods.has(method) || method.startsWith('Cancel')) {
    return { gasFee: 28_000, gasWanted: 24_000_000, maxDeposit: '500000ugnot' }
  }
  if (method === 'PruneClosed') {
    return { gasFee: 35_000, gasWanted: 30_000_000, maxDeposit: '500000ugnot' }
  }
  return { gasFee: 42_000, gasWanted: 36_000_000, maxDeposit: '2000000ugnot' }
}

function attachedCoins(call: Call) {
  if (call.amount === undefined) return ''
  const multiAsset = hasMultiAsset(call.release)
  const denom = call.denom ?? (multiAsset ? undefined : 'ugnot')
  if (!isPositiveInt64(call.amount) || !denom || !isBankDenom(denom) || (multiAsset && denom.startsWith('grc20:')))
    throw new Error('Enter a positive amount of the program’s bank asset.')
  return `${call.amount}${denom}`
}

export function gnokeyCommand(call: Call, address: string) {
  const { gasFee, gasWanted, maxDeposit } = gasForCall(call)
  const network = networkOf(call.release)
  const send = attachedCoins(call)
  // Free-form text must reach gnokey as one literal argument in a POSIX shell.
  const quote = (value: string) => /^[a-zA-Z0-9_./-]+$/.test(value)
    ? value
    : `'${value.replaceAll("'", `'"'"'`)}'`
  return [
    'gnokey maketx call',
    `-remote ${network.rpcUrl}`,
    `-chainid ${network.chainId}`,
    `-pkgpath ${quote(call.realm)}`,
    `-func ${quote(call.method)}`,
    ...call.args.map((arg) => `-args ${quote(arg)}`),
    `-gas-fee ${gasFee}ugnot`,
    `-gas-wanted ${gasWanted}`,
    `-max-deposit ${maxDeposit}`,
    ...(send ? [`-send ${quote(send)}`] : []),
    '-broadcast=true',
    quote(address),
  ].join(' ')
}

export type Receipt = {
  hash?: string
  program?: string
  release: Release
  method: string
  error?: string
  checked?: boolean
  status: 'submitted' | 'confirmed' | 'rejected'
}
type Response<T> = { status: 'success' | 'failure'; type: string; message?: string; data?: T }
type ChainEvent = { type?: string; pkg_path?: string; attrs?: { key: string; value: string }[] }
type TxResult = {
  hash?: string
  txhash?: string
  txHash?: string
  height?: string | number
  error?: unknown
  log?: string
  check_tx?: { ResponseBase?: { Error?: unknown }; error?: unknown }
  deliver_tx?: {
    ResponseBase?: { Error?: unknown; Events?: unknown }
    error?: unknown
    events?: ChainEvent[]
  }
  deliverTx?: { error?: unknown; events?: ChainEvent[] }
}

type AdenaProvider = {
  AddEstablish: (name: string) => Promise<Response<null>>
  GetAccount: () => Promise<Response<{ address: string; chainId: string }>>
  GetNetwork: () => Promise<Response<{ chainId: string }>>
  AddNetwork: (network: {
    chainId: string
    chainName: string
    rpcUrl: string
  }) => Promise<Response<null>>
  SwitchNetwork: (chainId: string) => Promise<Response<null>>
  DoContract: (
    params: {
      messages: {
        type: '/vm.m_call'
        value: {
          caller: string
          send: string
          max_deposit: string
          pkg_path: string
          func: string
          args: string[]
        }
      }[]
      gasFee: number
      gasWanted: number
      commit: true
      networkInfo: { chainId: string; rpcUrl: string }
    },
    options?: { isVisibleResult: boolean },
  ) => Promise<Response<TxResult>>
}

export function adena() {
  return (window as Window & { adena?: AdenaProvider }).adena
}

function requireWallet() {
  const wallet = adena()
  if (!wallet) throw new Error('Install or enable Adena in this browser to sign transactions.')
  return wallet
}

function check<T>(response: Response<T>, fallback: string) {
  if (response.status !== 'success') throw new Error(response.message || fallback)
  return response.data
}

export function isAddress(input: string) {
  if (!/^g1[0-9a-z]{38}$/.test(input)) return false
  const decoded = bech32.decodeUnsafe(input)
  return decoded?.prefix === 'g' && decoded.words.length === 32
}

export function isOnyxRealmPath(path: string) {
  return path.length <= 256 && /^gno\.land\/r(?:\/[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*){2,}$/.test(path)
}

const exampleDaoRealm = realms('4').treasury.replace('/treasury/v4', '/dao_sponsor/v1')
const exampleDaoAddress = 'g1kfjhxtlnwat26g77ufaek0qne0e22ynghccuvs'

export async function verifiedSponsorRealm({ release, sponsor, sponsorRealm }: Pick<Program, 'release' | 'sponsor' | 'sponsorRealm'>) {
  if (!hasMultiAsset(release)) return
  const path = release === '4' && sponsor === exampleDaoAddress ? exampleDaoRealm : sponsorRealm
  if (!path || !isOnyxRealmPath(path)) return
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pkgPath:${path}`))
  const derived = bech32.encode('g', bech32.toWords(new Uint8Array(digest, 0, 20)))
  if (derived === sponsor) return path
}

export const WALLET_SESSION_KEY = 'earmarked-wallet'

/**
 * Checks whether the user chose to stay connected in this browser.
 * Reads localStorage first so deep links opened in new tabs reconnect silently;
 * falls back to sessionStorage for legacy tabs or test fixtures.
 */
export function isWalletRemembered(storage?: {
  local?: Pick<Storage, 'getItem'> | null
  session?: Pick<Storage, 'getItem'> | null
}): boolean {
  const local = storage ? storage.local : (typeof localStorage !== 'undefined' ? localStorage : null)
  try {
    if (local?.getItem(WALLET_SESSION_KEY) === 'connected') return true
  } catch {
    /* Local storage is optional. */
  }
  const session = storage ? storage.session : (typeof sessionStorage !== 'undefined' ? sessionStorage : null)
  try {
    if (session?.getItem(WALLET_SESSION_KEY) === 'connected') return true
  } catch {
    /* Session storage is optional. */
  }
  return false
}

/**
 * Saves or clears the user's choice to stay connected in localStorage.
 * Disconnecting clears both localStorage and sessionStorage so reloads stay disconnected.
 */
export function setWalletRemembered(
  connected: boolean,
  storage?: {
    local?: Pick<Storage, 'setItem' | 'removeItem'> | null
    session?: Pick<Storage, 'removeItem'> | null
  },
): void {
  const local = storage ? storage.local : (typeof localStorage !== 'undefined' ? localStorage : null)
  try {
    if (connected) local?.setItem(WALLET_SESSION_KEY, 'connected')
    else local?.removeItem(WALLET_SESSION_KEY)
  } catch {
    /* Local storage is optional. */
  }
  if (!connected) {
    const session = storage ? storage.session : (typeof sessionStorage !== 'undefined' ? sessionStorage : null)
    try {
      session?.removeItem(WALLET_SESSION_KEY)
    } catch {
      /* Session storage is optional. */
    }
  }
}

export async function readWallet(): Promise<WalletAccount> {
  const wallet = requireWallet()
  const account = check(await wallet.GetAccount(), 'Unlock Adena and connect your wallet.')
  if (!account?.address || !isAddress(account.address))
    throw new Error('Select a Gno.land account in Adena.')
  return { address: account.address, chainId: account.chainId }
}

export async function connectWallet() {
  const response = await requireWallet().AddEstablish('Earmarked')
  if (response.type !== 'ALREADY_CONNECTED') check(response, 'Adena connection was declined.')
  return readWallet()
}

/** Switches Adena to the chain the release runs on, adding it first if Adena does not know it yet. */
export async function switchNetwork(release: Release) {
  const network = networkOf(release)
  const wallet = requireWallet()
  let result = await wallet.SwitchNetwork(network.chainId)
  if (result.type === 'UNADDED_NETWORK') {
    check(
      await wallet.AddNetwork({ chainId: network.chainId, chainName: network.name, rpcUrl: network.rpcUrl }),
      `${network.short} could not be added.`,
    )
    result = await wallet.SwitchNetwork(network.chainId)
  }
  if (result.type !== 'REDUNDANT_CHANGE_REQUEST') check(result, `Switch to ${network.short} in Adena.`)
  return readWallet()
}

/** True when the wallet is on the chain the release runs on. */
export function isOnChainOf(account: Pick<WalletAccount, 'chainId'> | null | undefined, release: Release) {
  return Boolean(account && account.chainId === networkOf(release).chainId)
}

export async function signCall(call: Call, expectedAddress: string): Promise<Receipt> {
  return signBatch([call], expectedAddress)
}

export async function signBatch(calls: Call[], expectedAddress: string): Promise<Receipt> {
  const receiptCall = calls.find(({ method }) => ['CreateProgram', 'OpenToken', 'FundToken'].includes(method)) ?? calls[0]
  if (!receiptCall) throw new Error('Choose at least one action to sign.')
  const chain = networkOf(receiptCall.release)
  if (calls.some((call) => networkOf(call.release) !== chain)) {
    throw new Error('One signature covers one chain. Sign the mainnet and testnet actions separately.')
  }

  let gasFee = 0
  let gasWanted = 0
  const messages = calls.map((call) => {
    const budget = gasForCall(call)
    gasFee += budget.gasFee
    gasWanted += budget.gasWanted
    return {
      type: '/vm.m_call' as const,
      value: {
        caller: expectedAddress,
        send: attachedCoins(call),
        max_deposit: budget.maxDeposit,
        pkg_path: call.realm,
        func: call.method,
        args: call.args,
      },
    }
  })
  if (!Number.isSafeInteger(gasFee) || !Number.isSafeInteger(gasWanted)) {
    throw new Error('The combined gas exceeds Adena’s supported range.')
  }

  const wallet = requireWallet()
  const network = check(await wallet.GetNetwork(), `Select ${chain.short} in Adena.`)
  if (network?.chainId !== chain.chainId) throw new Error(`Switch Adena to ${chain.short} before signing.`)
  const account = await readWallet()
  if (account.address !== expectedAddress || account.chainId !== chain.chainId) {
    throw new Error('The wallet account changed. Reopen this action with the active account.')
  }

  const response = await wallet.DoContract(
    {
      messages,
      gasFee,
      gasWanted,
      commit: true,
      networkInfo: { chainId: chain.chainId, rpcUrl: chain.rpcUrl },
    },
    { isVisibleResult: false },
  )

  const result = response.data
  const hash = normalizeHash(result?.hash ?? result?.txhash ?? result?.txHash)
  const { program: expectedProgram, release, method } = receiptCall
  const receipt = { hash, program: expectedProgram, release, method }
  if (response.status !== 'success') {
    if (hash && response.type === 'NETWORK_TIMEOUT') return { ...receipt, status: 'submitted' }
    const detail = typeof result?.error === 'string' ? result.error : undefined
    throw new Error(
      result?.log || detail || response.message || 'Adena did not confirm the transaction.',
    )
  }
  const deliver = result?.deliver_tx?.ResponseBase
  const error =
    deliver?.Error ??
    result?.deliver_tx?.error ??
    result?.deliverTx?.error ??
    result?.check_tx?.ResponseBase?.Error ??
    result?.check_tx?.error
  if (error) {
    const reason =
      typeof error === 'object' && 'value' in error && typeof error.value === 'string'
        ? error.value
        : `${chain.short} rejected the transaction. Refresh the fund and review its current state.`
    return { ...receipt, status: 'rejected', error: reason }
  }
  const receivedEvents = deliver?.Events ?? result?.deliver_tx?.events ?? result?.deliverTx?.events
  const events: (ChainEvent | null)[] = Array.isArray(receivedEvents) ? receivedEvents : []
  const creation = events.find(
    (event) => event?.type === 'ProgramCreated' && event.pkg_path === realms(release).treasury,
  )
  const program = Array.isArray(creation?.attrs)
    ? creation.attrs.find((attribute) => attribute?.key === 'program')?.value
    : undefined
  const confirmed = Boolean(deliver || result?.deliverTx || Number(result?.height) > 0)
  if (!hash && !confirmed) throw new Error('Adena returned no transaction receipt.')
  return {
    ...receipt,
    program: isPositiveInt64(program) ? program : expectedProgram,
    status: confirmed ? 'confirmed' : 'submitted',
  }
}
