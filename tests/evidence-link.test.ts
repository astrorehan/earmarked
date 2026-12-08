import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  evidenceCommitment,
  linkProofDigest,
  MAX_LINK_BYTES,
  normalizePublicLink,
  publicLinkFromMemo,
} from '../lib/evidence'

test('normalizePublicLink accepts short https links and is stable when applied twice', () => {
  const link = normalizePublicLink('  https://github.com/astrorehan/earmarked/issues/12  ')
  assert.equal(link, 'https://github.com/astrorehan/earmarked/issues/12')
  assert.equal(normalizePublicLink(link), link)
  assert.equal(normalizePublicLink('https://hackmd.io'), 'https://hackmd.io/')
  assert.equal(normalizePublicLink(normalizePublicLink('https://hackmd.io')), 'https://hackmd.io/')
})

test('normalizePublicLink refuses links an on-chain memo cannot hold', () => {
  assert.throws(() => normalizePublicLink(''), /Paste a public link/)
  assert.throws(() => normalizePublicLink('github.com/x'), /starts with https/)
  assert.throws(() => normalizePublicLink('http://example.com/a'), /https:\/\/ link/)
  assert.throws(() => normalizePublicLink('https://user:pw@example.com/'), /user name or password/)
  assert.throws(() => normalizePublicLink('https://localhost/x'), /public link/)
  assert.throws(() => normalizePublicLink('https://example.com/a|b'), /characters an on-chain memo/)
  assert.throws(() => normalizePublicLink(`https://example.com/${'a'.repeat(MAX_LINK_BYTES)}`), /at most 80 characters/)
})

test('publicLinkFromMemo only returns a memo that is exactly one canonical link', () => {
  assert.equal(publicLinkFromMemo('https://gist.github.com/a/b'), 'https://gist.github.com/a/b')
  assert.equal(publicLinkFromMemo('Onyx RPC hosting'), undefined)
  assert.equal(publicLinkFromMemo('https://example.com'), undefined) // not canonical: the app always stores the trailing slash
  assert.equal(publicLinkFromMemo('see https://example.com/'), undefined)
  assert.equal(publicLinkFromMemo(undefined), undefined)
})

test('a link fingerprint has no secret, so a reviewer recomputes the on-chain commitment from the memo', async () => {
  const applicant = await linkProofDigest('https://github.com/you/project/issues/12')
  assert.match(applicant, /^[0-9a-f]{64}$/)
  const onChain = await evidenceCommitment('4', 'tooling', '3', applicant)
  const reviewer = await evidenceCommitment('4', 'tooling', '3', await linkProofDigest(publicLinkFromMemo('https://github.com/you/project/issues/12')!))
  assert.equal(reviewer, onChain)
  const other = await evidenceCommitment('4', 'tooling', '3', await linkProofDigest('https://github.com/you/project/issues/13'))
  assert.notEqual(other, onChain)
})
