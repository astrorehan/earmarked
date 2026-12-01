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

export function sampleReceiptFile() {
  return new File(
    ['Shared Budget sample receipt\nReference SB-DEMO-01\nWork: project maintenance and supplies\n'],
    'shared-budget-sample-receipt.txt',
    { type: 'text/plain' },
  )
}
