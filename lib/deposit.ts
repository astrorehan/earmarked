import { bech32 } from 'bech32'
import { isBankDenom } from './assets'
import {
  explorerPath,
  isPolicyLane,
  isPositiveInt64,
  networkOf,
  realms,
  type OpenRelease,
} from './budget'
import { isAddress } from './wallet'

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

/** Pure FIPS-180-4 SHA-256 so package addresses derive synchronously in both Node and browsers. */
function sha256(bytes: Uint8Array): Uint8Array {
  let h0 = 0x6a09e667
  let h1 = 0xbb67ae85
  let h2 = 0x3c6ef372
  let h3 = 0xa54ff53a
  let h4 = 0x510e527f
  let h5 = 0x9b05688c
  let h6 = 0x1f83d9ab
  let h7 = 0x5be0cd19

  const bitLen = BigInt(bytes.length) * 8n
  const padLen = ((bytes.length + 9 + 63) >> 6) << 6
  const padded = new Uint8Array(padLen)
  padded.set(bytes)
  padded[bytes.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setBigUint64(padLen - 8, bitLen, false)

  const w = new Uint32Array(64)
  for (let offset = 0; offset < padLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false)
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3)
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }
    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4
    let f = h5
    let g = h6
    let h = h7
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
      const ch = (e & f) ^ (~e & g)
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const t2 = (S0 + maj) >>> 0
      h = g
      g = f
      f = e
      e = (d + t1) >>> 0
      d = c
      c = b
      b = a
      a = (t1 + t2) >>> 0
    }
    h0 = (h0 + a) >>> 0
    h1 = (h1 + b) >>> 0
    h2 = (h2 + c) >>> 0
    h3 = (h3 + d) >>> 0
    h4 = (h4 + e) >>> 0
    h5 = (h5 + f) >>> 0
    h6 = (h6 + g) >>> 0
    h7 = (h7 + h) >>> 0
  }

  const out = new Uint8Array(32)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, h0, false)
  outView.setUint32(4, h1, false)
  outView.setUint32(8, h2, false)
  outView.setUint32(12, h3, false)
  outView.setUint32(16, h4, false)
  outView.setUint32(20, h5, false)
  outView.setUint32(24, h6, false)
  outView.setUint32(28, h7, false)
  return out
}

const SUBPATH_SEGMENT = /^[a-z0-9](?:[a-z0-9_.-]*[a-z0-9])?$/

/**
 * Derives the bech32 address of a Gno package or synthesized sub-realm path.
 * Mirrors `chain.PackageAddress(path)` = `bech32("g", sha256("pkgPath:" + path)[:20])`.
 */
export function packageAddress(path: string): string {
  if (!path) throw new Error('Package path cannot be empty.')
  const bytes = sha256(new TextEncoder().encode(`pkgPath:${path}`)).subarray(0, 20)
  return bech32.encode('g', bech32.toWords(bytes))
}

/**
 * Mirrors `chain.DerivePkgSubAddr(pkgPath, subpath)` = `PackageAddress(pkgPath + "#" + subpath)`.
 * Enforces Gno's subpath grammar so it can never derive an address `cur.Sub` would reject.
 */
export function derivePkgSubAddr(pkgPath: string, subpath: string): string {
  if (!subpath) throw new Error('Subpath cannot be empty.')
  if (pkgPath.includes('#')) throw new Error('Host package path cannot contain #.')
  if (pkgPath.length + 1 + subpath.length > 256) throw new Error('Synthesized package path exceeds 256 bytes.')
  if (!subpath.split('/').every((segment) => SUBPATH_SEGMENT.test(segment))) {
    throw new Error('Subpath segments must be lowercase letters or digits with _ . - inside.')
  }
  return packageAddress(`${pkgPath}#${subpath}`)
}

/**
 * Computes the `deposit/v6` subpath for one (fund, earmark, refund address) triple:
 * `<programID>/general/<refundTo>` or `<programID>/<lane>.lane/<refundTo>`.
 */
export function depositSubpath(programID: string, earmark: string, refundTo: string): string {
  if (!isPositiveInt64(programID)) throw new Error('Program ID must be a positive integer.')
  if (earmark !== '' && !isPolicyLane(earmark, '6')) throw new Error('Choose a valid team name or empty for the general fund.')
  if (!isAddress(refundTo)) throw new Error('invalid Gno address')
  const slug = earmark ? `${earmark}.lane` : 'general'
  return `${programID}/${slug}/${refundTo}`
}

/** Checks that a refund address is a valid Gno address outside the Earmarked deposit and treasury realms. */
export function validateRefundAddress(refundTo: string, release: OpenRelease = '6'): string | undefined {
  if (!isAddress(refundTo)) return 'invalid Gno address'
  const paths = realms(release)
  if (refundTo === packageAddress(paths.deposit) || refundTo === packageAddress(paths.treasury)) {
    return 'refund address must be outside Earmarked'
  }
  return undefined
}

/**
 * Pure off-chain derivation of `deposit/v6.DepositAddress(programID, earmark, refundTo)`.
 * Equals `chain.DerivePkgSubAddr(realms(release).deposit, depositSubpath(programID, earmark, refundTo))`.
 */
export function depositAddress(
  programID: string,
  earmark: string,
  refundTo: string,
  release: OpenRelease = '6',
): string {
  const err = validateRefundAddress(refundTo, release)
  if (err) throw new Error(err)
  return derivePkgSubAddr(realms(release).deposit, depositSubpath(programID, earmark, refundTo))
}

/** Link to the deposit address page on the gnoweb of the fund's chain (`:<id>/<lane or general>/<refundTo>`). */
export function depositExplorerPath(
  programID: string,
  earmark: string,
  refundTo: string,
  release: OpenRelease,
): string {
  return explorerPath(release, realms(release).deposit, `${programID}/${earmark || 'general'}/${refundTo}`)
}

/** Link to the fund's deposit buckets overview page on the gnoweb of its chain (`:<id>`). */
export function depositFundExplorerPath(programID: string, release: OpenRelease): string {
  return explorerPath(release, realms(release).deposit, programID)
}

/**
 * The gas a plain bank transfer is sent with. Our three mainnet transfers to deposit addresses burned at most 1.24M
 * gas with these settings; the fee is 0.01 GNOT, five times the chain's price, so a busier block still takes it.
 */
export const DEPOSIT_SEND_GAS = { gasFee: 10_000, gasWanted: 2_000_000 } as const

/** Ready-to-copy `gnokey maketx send` command for funding a plain-transfer deposit address. */
export function gnokeyDepositSendCommand({
  to,
  release,
  amount = '1000000',
  denom = 'ugnot',
  from = '<your-key>',
}: {
  to: string
  /** The fund's release, which names the chain the coins are sent on. */
  release: OpenRelease
  amount?: string
  denom?: string
  from?: string
}): string {
  if (!isAddress(to)) throw new Error('invalid Gno address')
  if (!isPositiveInt64(amount)) throw new Error('Enter a positive deposit amount.')
  if (!isBankDenom(denom) || denom.startsWith('grc20:')) {
    throw new Error('Deposit addresses accept native bank coins only.')
  }
  const quote = (value: string) => (/^[a-zA-Z0-9_./-]+$/.test(value)
    ? value
    : `'${value.replaceAll("'", `'"'"'`)}'`)
  return [
    'gnokey maketx send',
    `-remote ${networkOf(release).rpcUrl}`,
    `-chainid ${networkOf(release).chainId}`,
    `-to ${quote(to)}`,
    `-send ${quote(`${amount}${denom}`)}`,
    `-gas-fee ${DEPOSIT_SEND_GAS.gasFee}ugnot`,
    `-gas-wanted ${DEPOSIT_SEND_GAS.gasWanted}`,
    '-broadcast=true',
    quote(from),
  ].join(' ')
}
