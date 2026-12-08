const noncePattern = /^[a-f0-9]{64}$/
export const MAX_PROOF_BYTES = 25 * 1024 * 1024

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function digest(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
}

export function generateNonce() {
  return hex(crypto.getRandomValues(new Uint8Array(32)))
}

export async function proofDigest(file: Blob, nonce: string) {
  if (!noncePattern.test(nonce))
    throw new Error('Enter the 64-character lowercase nonce from the submitter.')
  if (file.size === 0 || file.size > MAX_PROOF_BYTES)
    throw new Error('Choose a proof file between 1 byte and 25 MB.')
  const bytes = new Uint8Array(32 + file.size)
  for (let i = 0; i < 32; i++) bytes[i] = Number.parseInt(nonce.slice(i * 2, i * 2 + 2), 16)
  bytes.set(new Uint8Array(await file.arrayBuffer()), 32)
  return digest(bytes)
}

export function evidenceCommitment(program: string, lane: string, item: string, proof: string) {
  return digest(
    new TextEncoder().encode(`shared-budget/v1\n${program}\n${lane}\n${item}\n${proof}\n`),
  )
}

/** On-chain memos hold at most 80 printable UTF-8 bytes and refuse these Markdown characters (budget.RequireMemo). */
export const MAX_LINK_BYTES = 80
const memoForbidden = /[|[\]<>]/
const LINK_PROOF_PREFIX = 'earmarked-link/v1\n'

/**
 * Checks a public evidence link and returns its canonical form, the exact text that goes into the memo.
 * The same function runs on the reviewer's side, so the canonical form must be stable when applied twice.
 */
export function normalizePublicLink(raw: string): string {
  const text = raw.trim()
  if (!text) throw new Error('Paste a public link.')
  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw new Error('Paste a full link that starts with https://.')
  }
  if (url.protocol !== 'https:') throw new Error('Use an https:// link.')
  if (url.username || url.password) throw new Error('Remove the user name or password from the link.')
  if (!url.hostname.includes('.')) throw new Error('Use a public link, not a local address.')
  const link = url.href
  if (memoForbidden.test(link) || /[\s\p{C}]/u.test(link)) {
    throw new Error('The link has characters an on-chain memo cannot hold. Use a shorter link without | [ ] < >.')
  }
  if (new TextEncoder().encode(link).length > MAX_LINK_BYTES) {
    throw new Error(`Use a link of at most ${MAX_LINK_BYTES} characters so it fits in the on-chain memo, such as a GitHub issue or gist.`)
  }
  return link
}

/** Returns the memo's link when the memo is exactly one valid public link. */
export function publicLinkFromMemo(memo?: string): string | undefined {
  if (!memo || !/^https:\/\//.test(memo.trim())) return undefined
  try {
    const link = normalizePublicLink(memo)
    return link === memo.trim() ? link : undefined
  } catch {
    return undefined
  }
}

/** Proof digest for a public link. It has no secret code, so anyone holding the memo can check it. */
export async function linkProofDigest(raw: string) {
  return digest(new TextEncoder().encode(`${LINK_PROOF_PREFIX}${normalizePublicLink(raw)}`))
}

export function sampleReceiptFile() {
  return new File(
    ['Earmarked sample receipt\nReference EM-DEMO-01\nWork: project maintenance and supplies\n'],
    'earmarked-sample-receipt.txt',
    { type: 'text/plain' },
  )
}
