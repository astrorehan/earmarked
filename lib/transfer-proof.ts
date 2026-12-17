import { createHash } from 'node:crypto'
import { bech32 } from 'bech32'
import { isBankDenom, isProgramAsset, isTokenAsset } from './assets'
import { hasMultiAsset, isPositiveInt64, realms, RELEASES, type ProofEvent, type ProofTransfer } from './budget'
import { isAddress, isOnyxRealmPath } from './wallet'

const grc20Path = 'gno.land/p/nt/grc20/v0'
// Mainnet runs release 6's treasury at the same path, so one entry per contract version covers both chains: the
// caller reads the events of one chain's transaction, and the version alone decides how they are read.
const treasuryReleases = new Map(RELEASES.filter((release) => release !== 'mainnet').map((release) => [realms(release).treasury, release]))

export function realmAddress(path: string) {
  const bytes = createHash('sha256').update(`pkgPath:${path}`).digest().subarray(0, 20)
  return bech32.encode('g', bech32.toWords(bytes))
}

export function tokenOrigin(id: string) {
  const path = /^(.*)\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/.exec(id)?.[1]
  if (!path) return
  const [realm, subpath] = path.split('#', 2)
  if (isOnyxRealmPath(realm)) return { realm, subpath }
}

type Movement = { index: number; transfer: ProofTransfer }
type LedgerMovement = Movement & { path: string; program?: string }
type ResolveAsset = (path: string, program: string) => Promise<string | undefined>
type ResolveToken = (path: string, asset: string) => Promise<string | undefined>

function memoLookup(resolve: ResolveAsset) {
  const pending = new Map<string, Promise<string | undefined>>()
  return (path: string, id: string) => {
    const key = `${path}:${id}`
    const existing = pending.get(key)
    if (existing) return existing
    const request = resolve(path, id).catch(() => undefined)
    pending.set(key, request)
    return request
  }
}

function directMatch(movement: Movement, candidates: Movement[]) {
  // The released treasury emits its ledger event immediately after moving funds.
  const preceding = candidates.filter(({ index }) => index === movement.index - 1)
  if (preceding.length === 1) return preceding[0]
  const assets = new Set(candidates.map(({ transfer }) => `${transfer.source}:${transfer.denom}`))
  if (assets.size === 1) return candidates.find(({ index }) => index < movement.index) ?? candidates[0]
}

export async function eventTransfers(events: ProofEvent[], resolveAsset: ResolveAsset, resolveToken: ResolveToken) {
  const observed: Movement[] = []
  const ledger: LedgerMovement[] = []
  const assets = new Map<string, string>()
  const tokens = new Map<string, string>()
  const getAsset = memoLookup(resolveAsset)
  const getToken = memoLookup(resolveToken)

  for (const [index, event] of events.entries()) {
    const attrs = Object.fromEntries(event.attrs.map(({ key, value }) => [key, value]))
    const path = event.pkg_path ?? ''
    if (!path && /^(?:\/bank\.|bank[./])?transfer(?:event)?$/i.test(event.type)) {
      const sender = attrs.from ?? attrs.sender
      const recipient = attrs.to ?? attrs.recipient
      if (!isAddress(sender ?? '') || !isAddress(recipient ?? '')) continue
      for (const coin of (attrs.coins ?? attrs.amount ?? '').split(',')) {
        const match = /^(\d+)(.+)$/.exec(coin.trim())
        if (match && isPositiveInt64(match[1]) && isBankDenom(match[2])) {
          observed.push({ index, transfer: { source: 'bank', amount: match[1], denom: match[2], sender, recipient } })
        }
      }
      continue
    }
    if (path === grc20Path && event.type === 'Transfer') {
      const { from: sender, to: recipient, value: amount, token } = attrs
      if (isPositiveInt64(amount) && tokenOrigin(token ?? '') && isAddress(sender ?? '') && isAddress(recipient ?? '')) {
        observed.push({ index, transfer: { source: 'grc20', amount, denom: token, sender, recipient } })
      }
      continue
    }

    const release = treasuryReleases.get(path)
    if (!release) continue
    const { amount, program, asset } = attrs
    const funding = event.type === 'ProgramOpened' || event.type === 'ProgramFunded'
    const multiAsset = hasMultiAsset(release)
    if (multiAsset) {
      if (event.type === 'TokenRegistered' && isTokenAsset(`grc20:${attrs.key ?? ''}`) && tokenOrigin(attrs.token ?? '')) {
        tokens.set(`${path}:grc20:${attrs.key}`, attrs.token)
      }
      if (!isPositiveInt64(program)) continue
      if ((event.type === 'ProgramCreated' || funding) && isProgramAsset(asset ?? '')) {
        assets.set(`${path}:${program}`, asset)
      }
    }
    const withdrawal = event.type === 'Withdrawn' || event.type === 'Redeemed'
    if (!(funding || withdrawal) || !isPositiveInt64(amount)) continue
    const account = event.type === 'Redeemed'
      ? attrs.donor
      : withdrawal
        ? attrs.recipient
        : attrs.funder ?? attrs.sender ?? attrs.from ?? attrs.sponsor
    if (!account || !isAddress(account)) continue
    const treasury = realmAddress(path)
    ledger.push({
      index, path, program,
      transfer: {
        source: 'ledger', amount,
        denom: !multiAsset ? 'ugnot' : isProgramAsset(asset ?? '') ? asset : undefined,
        sender: withdrawal ? treasury : account,
        recipient: withdrawal ? account : treasury,
      },
    })
  }

  const sameMovement = (left: ProofTransfer, right: ProofTransfer) =>
    left.amount === right.amount && left.sender === right.sender && left.recipient === right.recipient
  const settlements = await Promise.all(ledger.map(async (movement) => {
    const { transfer, path, program } = movement
    const value = transfer.denom ?? (program && (assets.get(`${path}:${program}`) ?? await getAsset(path, program)))
    const denom = value && isProgramAsset(value) ? value : undefined
    const candidates = observed.filter((entry) => sameMovement(transfer, entry.transfer))
    const tokenId = denom && isTokenAsset(denom) && candidates.some((entry) => entry.transfer.source === 'grc20')
      ? tokens.get(`${path}:${denom}`) ?? await getToken(path, denom)
      : undefined
    return { movement, candidates, denom, tokenId }
  }))

  const matched = new Set<Movement>()
  const unmatched: Movement[] = []
  // Assign evidence with a verified asset first, so an unknown payout cannot consume it.
  const verified = (entry: typeof settlements[number]) => Boolean(entry.denom && (!isTokenAsset(entry.denom) || entry.tokenId))
  settlements.sort((a, b) => Number(verified(b)) - Number(verified(a)))
  for (const settlement of settlements) {
    const { movement, denom, tokenId } = settlement
    const candidates = settlement.candidates.filter((candidate) => !matched.has(candidate))
    const token = denom && isTokenAsset(denom)
    const eligible = candidates.filter(({ transfer }) => {
      if (!denom) return true
      if (token) return transfer.source === 'grc20' && (!tokenId || transfer.denom === tokenId)
      return transfer.source === 'bank' && transfer.denom === denom
    })
    const actual = token && !tokenId
      ? eligible.find(({ index }) => index === movement.index - 1)
      : directMatch(movement, eligible)
    if (actual) {
      matched.add(actual)
      if (tokenId) actual.transfer.denom = denom
    } else {
      unmatched.push({ index: movement.index, transfer: { ...movement.transfer, denom } })
    }
  }
  return [...observed, ...unmatched.sort((a, b) => a.index - b.index)].map(({ transfer }) => transfer)
}
