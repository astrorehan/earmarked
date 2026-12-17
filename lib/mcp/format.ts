import { formatReadableAmount, isBankDenom, programAssetUnit } from '../assets'
import {
  CURRENT_RELEASE,
  hasDynamicLanes,
  hasMultiAsset,
  isLane,
  isPolicyLane,
  isPositiveInt64,
  isRelease,
  networkOf,
  RELEASES,
  type Program,
  type Release,
  type SpendConstraint,
} from '../budget'
import { OnyxError } from '../onyx'
import { buildSignUrl, SITE_URL as SIGN_SITE_URL } from '../sign-link'
import { PLAIN_SPEND_LIMITS } from '../spending'
import { gnokeyCommand, isAddress, type Call } from '../wallet'

export type ToolResult<T extends Record<string, unknown> = Record<string, unknown>> = {
  content: { type: 'text'; text: string }[]
  structuredContent?: T
  isError?: boolean
}

export const SPEND_CONSTRAINT_EXPLANATIONS: Record<
  SpendConstraint,
  { label: string; explanation: string }
> = {
  item_cap: {
    label: PLAIN_SPEND_LIMITS.item_cap?.label ?? 'Limit per request',
    explanation: 'Exceeds this team’s limit per request.',
  },
  period_cap: {
    label: PLAIN_SPEND_LIMITS.period_cap?.label ?? 'Budget per period',
    explanation: 'Exceeds this team’s remaining budget for this period.',
  },
  reserve_floor: {
    label: PLAIN_SPEND_LIMITS.reserve_floor?.label ?? 'Emergency reserve floor',
    explanation: 'Blocked by the fund’s protected emergency reserve floor.',
  },
  shared_balance: {
    label: PLAIN_SPEND_LIMITS.shared_balance?.label ?? 'Shared balance',
    explanation: 'Not enough unallocated funds remain in the fund.',
  },
  earmarked_elsewhere: {
    label: 'Earmarked for other teams',
    explanation: 'Free money exists in the fund, but it is earmarked for other teams.',
  },
  lane_frozen: {
    label: 'Team frozen',
    explanation: 'This team is frozen by the sponsor and cannot reserve or approve funds.',
  },
  lane_retired: {
    label: 'Team retired',
    explanation: 'This team is retired and no longer accepts new requests.',
  },
  exit_window: {
    label: 'Exit window',
    explanation: 'This team is paused while a limit change is queued. New requests and earmarked deposits wait until someone applies the change or the treasurer cancels it. Earmark donors can take their share back meanwhile.',
  },
}

export function resolveRelease(release?: string): Release {
  if (release === undefined || release.trim() === '') return CURRENT_RELEASE
  const trimmed = release.trim()
  if (!isRelease(trimmed)) {
    throw new Error(`Invalid release "${release}". Choose "mainnet" for Gno.land mainnet, or one of ${RELEASES.filter((value) => value !== 'mainnet').join(', ')} for the Onyx testnet.`)
  }
  return trimmed
}

export function requireProgramId(fund: string): string {
  const value = fund.trim()
  if (!isPositiveInt64(value)) {
    throw new Error('Enter a valid positive fund ID.')
  }
  return value
}

export function requireItemId(item: string): string {
  const value = item.trim()
  if (!isPositiveInt64(value)) {
    throw new Error('Enter a valid positive request item ID.')
  }
  return value
}

export function requireAmount(amount: string, label = 'amount'): string {
  const value = amount.trim()
  if (!isPositiveInt64(value)) {
    throw new Error(`Enter a positive integer ${label} in raw asset units (for example, ugnot).`)
  }
  return value
}

export function requireTeam(team: string, release: Release): string {
  const value = team.trim()
  const valid = hasDynamicLanes(release) ? isPolicyLane(value, release) : isLane(value)
  if (!valid) {
    throw new Error(`Enter a valid team name for release ${release}: it starts with a lowercase letter and uses lowercase letters, digits, - or _, as listed by get_fund.`)
  }
  return value
}

export function programUnit(program?: Pick<Program, 'release' | 'asset'>): string {
  return program ? programAssetUnit(program) : 'ugnot'
}

export function readableAmount(amount: string, unit = 'ugnot'): string {
  try {
    return formatReadableAmount(amount, unit)
  } catch {
    return `${amount} ${unit}`
  }
}

export function toolSuccess<T extends Record<string, unknown>>(summary: string, data: T): ToolResult<T> {
  return {
    content: [
      { type: 'text', text: summary },
      { type: 'text', text: JSON.stringify(data, null, 2) },
    ],
    structuredContent: data,
  }
}

export function toolError(message: string): ToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: message }],
  }
}

export function formatError(error: unknown): string {
  if (error instanceof OnyxError) {
    // Tell the model how to fix the call, not only that it failed.
    if (error.message === 'This team does not exist in this fund.') return `${error.message} Call get_fund to list its teams.`
    if (/^This record could not be found on /.test(error.message)) {
      return `${error.message} Check the release (mainnet or a testnet release), the fund ID with list_funds, and team names or item IDs with get_fund or list_requests.`
    }
    if (/^This transaction could not be found on /.test(error.message)) {
      return `${error.message} Check that the hash is a committed transaction on that chain (64 hex characters) and that the release names the right chain.`
    }
    return error.message
  }
  if (error instanceof Error && error.message) return error.message
  return 'The request could not be completed.'
}

export function resolveRequestLocalOrigin(requestUrl?: string): string | undefined {
  if (!requestUrl) return undefined
  try {
    const parsed = new URL(requestUrl)
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return parsed.origin
    }
  } catch {
    return undefined
  }
  return undefined
}

export function resolveSignBase(options: { mode?: 'http' | 'stdio'; requestUrl?: string; siteUrl?: string } = {}): string {
  const envUrl = process.env.EARMARKED_SITE_URL?.trim()
  if (envUrl) return envUrl.replace(/\/+$/, '')
  if (options.siteUrl?.trim()) return options.siteUrl.trim().replace(/\/+$/, '')
  if (options.mode === 'http') {
    const localOrigin = resolveRequestLocalOrigin(options.requestUrl)
    if (localOrigin) return localOrigin
  }
  return SIGN_SITE_URL
}

export function appendSignLine(summary: string, signUrl?: string): string {
  if (!signUrl) return summary
  return `${summary}\nOpen ${signUrl} to review and sign with Adena.`
}

export function buildTxlinkUrl(call: Call, paramNames: string[]): string {
  const path = call.realm.startsWith('gno.land')
    ? call.realm.slice('gno.land'.length)
    : `/${call.realm.replace(/^\/+/, '')}`
  const params = new URLSearchParams()
  for (let i = 0; i < call.args.length; i++) {
    const key = paramNames[i]
    if (key) params.append(key, call.args[i])
  }
  if (call.amount !== undefined) {
    const denom = call.denom ?? (hasMultiAsset(call.release) ? undefined : 'ugnot')
    if (denom && isBankDenom(denom)) {
      params.append('.send', `${call.amount}${denom}`)
    }
  }
  const query = params.toString()
  return `${networkOf(call.release).explorerUrl}${path}$help&func=${encodeURIComponent(call.method)}${query ? `&${query}` : ''}`
}

export type PreparedCallData = {
  release: Release
  fund?: string
  realm: string
  method: string
  args: string[]
  amount?: string
  denom?: string
  gnokeyCommand: string
  txlinkUrl: string
  signUrl?: string
}

export function formatUnsignedCall<T extends Record<string, unknown> = Record<string, never>>(
  call: Call,
  paramNames: string[],
  caller?: string,
  extra?: T,
  siteUrl?: string,
): PreparedCallData & T {
  const trimmedCaller = caller?.trim()
  const signerLabel = trimmedCaller || '<your-address>'
  const signUrl = buildSignUrl(call, {
    ...(trimmedCaller && isAddress(trimmedCaller) && { signer: trimmedCaller }),
    base: resolveSignBase({ siteUrl }),
  })
  return {
    release: call.release,
    ...(call.program && { fund: call.program }),
    realm: call.realm,
    method: call.method,
    args: call.args,
    ...(call.amount !== undefined && { amount: call.amount }),
    ...(call.denom !== undefined && { denom: call.denom }),
    gnokeyCommand: gnokeyCommand(call, signerLabel),
    txlinkUrl: buildTxlinkUrl(call, paramNames),
    ...(signUrl && { signUrl }),
    ...(extra as T),
  }
}
