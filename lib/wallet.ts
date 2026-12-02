import { bech32 } from 'bech32'
import { CHAIN_ID, isPositiveInt64, normalizeHash, realms, RPC_URL, type Release } from './budget'

export type Call = {
  realm: string
  method: string
  args: string[]
  amount?: string
  release: Release
  program?: string
}
export type WalletAccount = { address: string; chainId: string }

const lightMethods = new Set(['Vote', 'Decide', 'Veto', 'Withdraw', 'Expire', 'Settle'])

function gasForCall({ method }: Call) {
  if (lightMethods.has(method) || method.startsWith('Cancel')) {
    return { gasFee: 28_000, gasWanted: 24_000_000, maxDeposit: '500000ugnot' }
  }
  if (method === 'PruneClosed') {
    return { gasFee: 35_000, gasWanted: 30_000_000, maxDeposit: '500000ugnot' }
  }
  return { gasFee: 42_000, gasWanted: 36_000_000, maxDeposit: '2000000ugnot' }
}

export function gnokeyCommand(call: Call, address: string) {
  const { gasFee, gasWanted, maxDeposit } = gasForCall(call)
  // Free-form text must reach gnokey as one literal argument in a POSIX shell.
  const quote = (value: string) => /^[a-zA-Z0-9_./-]+$/.test(value)
    ? value
    : `'${value.replaceAll("'", `'"'"'`)}'`
  return [
    'gnokey maketx call',
    `-remote ${RPC_URL}`,
    `-chainid ${CHAIN_ID}`,
    `-pkgpath ${call.realm}`,
    `-func ${call.method}`,
    ...call.args.map((arg) => `-args ${quote(arg)}`),
    `-gas-fee ${gasFee}ugnot`,
    `-gas-wanted ${gasWanted}`,
    `-max-deposit ${maxDeposit}`,
    ...(call.amount ? [`-send ${call.amount}ugnot`] : []),
    '-broadcast=true',
    address,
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

export async function readWallet(): Promise<WalletAccount> {
  const wallet = requireWallet()
  const account = check(await wallet.GetAccount(), 'Unlock Adena and connect your wallet.')
  if (!account?.address || !isAddress(account.address))
    throw new Error('Select a Gno.land account in Adena.')
  return { address: account.address, chainId: account.chainId }
}

export async function connectWallet() {
  const response = await requireWallet().AddEstablish('Shared Budget')
  if (response.type !== 'ALREADY_CONNECTED') check(response, 'Adena connection was declined.')
  return readWallet()
}

export async function switchToOnyx() {
  const wallet = requireWallet()
  let result = await wallet.SwitchNetwork(CHAIN_ID)
  if (result.type === 'UNADDED_NETWORK') {
    check(
      await wallet.AddNetwork({ chainId: CHAIN_ID, chainName: 'Onyx Testnet', rpcUrl: RPC_URL }),
      'Onyx could not be added.',
    )
    result = await wallet.SwitchNetwork(CHAIN_ID)
  }
  if (result.type !== 'REDUNDANT_CHANGE_REQUEST') check(result, 'Switch to Onyx in Adena.')
  return readWallet()
}

export async function signCall(call: Call, expectedAddress: string): Promise<Receipt> {
  return signBatch([call], expectedAddress)
}

export async function signBatch(calls: Call[], expectedAddress: string): Promise<Receipt> {
  const receiptCall = calls.find(({ method }) => method === 'CreateProgram') ?? calls[0]
  if (!receiptCall) throw new Error('Choose at least one action to sign.')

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
        send: call.amount ? `${call.amount}ugnot` : '',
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
  const network = check(await wallet.GetNetwork(), 'Select Onyx in Adena.')
  if (network?.chainId !== CHAIN_ID) throw new Error('Switch Adena to Onyx before signing.')
  const account = await readWallet()
  if (account.address !== expectedAddress || account.chainId !== CHAIN_ID) {
    throw new Error('The wallet account changed. Reopen this action with the active account.')
  }

  const response = await wallet.DoContract(
    {
      messages,
      gasFee,
      gasWanted,
      commit: true,
      networkInfo: { chainId: CHAIN_ID, rpcUrl: RPC_URL },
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
        : 'Onyx rejected the transaction. Refresh the program and review its current state.'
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
