'use client'

import { useEffect, useRef, useState } from 'react'
import type { Field } from '@/lib/actions'
import {
  evidenceCommitment,
  generateNonce,
  linkProofDigest,
  MAX_LINK_BYTES,
  normalizePublicLink,
  proofDigest,
  publicLinkFromMemo,
  sampleReceiptFile,
} from '@/lib/evidence'
import { Icon } from '@/components/ui'
import { Address } from './dialog'

export type EvidenceContext = {
  program: string
  lane: string
  item?: string
  commitment?: string
  /** Start with the public-link mode, for requests that anyone may read, such as grant applications. */
  preferLink?: boolean
  /** The item's on-chain memo. When it is a public link, reviewers check that link without a secret code. */
  memo?: string
}

type Mode = 'link' | 'file'

export function EvidenceBanner({ label, value, verified = false }: {
  label: string
  value: string
  verified?: boolean
}) {
  return (
    <div className="evidence-banner" data-verified={verified || undefined}>
      <span className={`candy-tile ${verified ? 'candy-green' : 'candy-violet'}`}>
        <Icon name={verified ? 'badgeCheck' : 'fileCheck'} />
      </span>
      <div>
        <p className="label-mono">SHA-256 evidence</p>
        <strong role={verified ? 'status' : undefined}>{label}</strong>
        <Address key={value} address={value} copyLabel="Copy evidence hash" />
      </div>
    </div>
  )
}

/** Puts the link into the form's memo field so it is stored on chain with the request. */
function fillMemo(form: HTMLFormElement | null | undefined, link: string) {
  const memo = form?.elements.namedItem('memo')
  if (!(memo instanceof HTMLInputElement) || memo.value === link) return false
  memo.value = link
  memo.dispatchEvent(new Event('input', { bubbles: true }))
  memo.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}

export function EvidenceInput({
  context,
  field,
  disabled = false,
  onValueChange,
  sampleNonce,
}: {
  context: EvidenceContext
  field?: Pick<Field, 'name' | 'label'>
  disabled?: boolean
  onValueChange?: () => void
  sampleNonce?: string
}) {
  const verifying = Boolean(context.item && context.commitment)
  const memoLink = verifying ? publicLinkFromMemo(context.memo) : undefined
  const [mode, setMode] = useState<Mode>(context.preferLink || memoLink ? 'link' : 'file')
  const [manual, setManual] = useState(false)
  const [file, setFile] = useState<File>()
  const [link, setLink] = useState(memoLink ?? '')
  const [checkedLink, setCheckedLink] = useState('')
  const [nonce, setNonce] = useState('')
  const [digest, setDigest] = useState('')
  const [error, setError] = useState('')
  const [memoFilled, setMemoFilled] = useState(false)
  const [tampered, setTampered] = useState(false)
  const [working, setWorking] = useState(false)
  const [copied, setCopied] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const fieldset = useRef<HTMLFieldSetElement>(null)
  const autoChecked = useRef(false)
  const sourceWhere = sampleNonce ? 'in the sandbox' : 'on Onyx'

  useEffect(() => {
    onValueChange?.()
  }, [digest, manual, mode, working, onValueChange])

  function clearResult() {
    setError('')
    setDigest('')
    setCheckedLink('')
    setMemoFilled(false)
    setTampered(false)
    setCopied(false)
  }

  async function calculate(selected: File | undefined, salt: string, tamper = false) {
    if (!selected) return
    if (!tamper) clearResult()
    else {
      setError('')
      setTampered(false)
    }
    setWorking(true)
    try {
      if (!globalThis.crypto?.subtle)
        throw new Error('Open the app over HTTPS to read a receipt file.')
      const privateNonce = verifying ? salt.trim() : generateNonce()
      const proof = await proofDigest(selected, privateNonce)
      if (context.item && context.commitment) {
        const commitment = await evidenceCommitment(
          context.program,
          context.lane,
          context.item,
          proof,
        )
        if (commitment !== context.commitment)
          throw new Error(`The file and code do not match the fingerprint ${sourceWhere}.`)
        if (tamper) {
          const byte = new Uint8Array(await selected.slice(0, 1).arrayBuffer())[0]
          const edited = new Blob([new Uint8Array([byte ^ 1]), selected.slice(1)])
          const editedProof = await proofDigest(edited, privateNonce)
          const changed = await evidenceCommitment(context.program, context.lane, context.item, editedProof)
          setTampered(changed !== context.commitment)
          return
        }
        setDigest(commitment)
      } else {
        setDigest(proof)
      }
      setNonce(privateNonce)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The receipt could not be read.')
    } finally {
      setWorking(false)
    }
  }

  async function checkLink(raw: string) {
    clearResult()
    setWorking(true)
    try {
      if (!globalThis.crypto?.subtle)
        throw new Error('Open the app over HTTPS to check a link.')
      const canonical = normalizePublicLink(raw)
      const proof = await linkProofDigest(canonical)
      if (context.item && context.commitment) {
        const commitment = await evidenceCommitment(context.program, context.lane, context.item, proof)
        if (commitment !== context.commitment)
          throw new Error(`This link does not match the fingerprint ${sourceWhere}.`)
        setDigest(commitment)
      } else {
        setDigest(proof)
        setMemoFilled(fillMemo(fieldset.current?.form, canonical) || fieldset.current?.form?.elements.namedItem('memo') instanceof HTMLInputElement)
      }
      setLink(canonical)
      setCheckedLink(canonical)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The link could not be checked.')
    } finally {
      setWorking(false)
    }
  }

  // A reviewer opening a request whose memo is a link gets it checked at once: no file and no code to collect.
  useEffect(() => {
    if (autoChecked.current || !verifying || !memoLink) return
    autoChecked.current = true
    void checkLink(memoLink)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verifying, memoLink])

  function switchMode(next: Mode) {
    if (next === mode) return
    setMode(next)
    clearResult()
  }

  function toggleManual() {
    setManual((value) => !value)
    clearResult()
  }

  function useSample() {
    const selected = sampleReceiptFile()
    if (fileInput.current) fileInput.current.value = ''
    setFile(selected)
    if (!verifying || sampleNonce) void calculate(selected, sampleNonce ?? '')
    else clearResult()
  }

  const legend = verifying
    ? mode === 'link' ? 'Check the public link' : 'Check the receipt'
    : mode === 'link' ? 'Public link' : 'Receipt'

  return (
    <fieldset ref={fieldset} className="evidence-fields" disabled={disabled || working}>
      <legend>{legend}</legend>
      {manual && field ? (
        <label className="form-field">
          <span>{verifying ? 'Fingerprint checked outside this app' : field.label}</span>
          <input name={field.name} maxLength={64} required spellCheck={false} autoComplete="off" />
        </label>
      ) : (
        <>
          <div className="evidence-mode" role="group" aria-label="Kind of evidence">
            <button type="button" aria-pressed={mode === 'link'} onClick={() => switchMode('link')}>
              <Icon name="external" size={15} /> Public link
            </button>
            <button type="button" aria-pressed={mode === 'file'} onClick={() => switchMode('file')}>
              <Icon name="fileCheck" size={15} /> Private file
            </button>
          </div>
          {field && <input type="hidden" name={field.name} value={digest} />}
          {mode === 'link' ? (
            <>
              <p className="muted">
                {verifying
                  ? 'Anyone can check a public link: no file and no secret code.'
                  : 'Point reviewers to a public page that explains the request, such as a GitHub issue, a gist or a HackMD note. The link goes on chain as the memo.'}
              </p>
              <label className="form-field">
                <span>Link (https, up to {MAX_LINK_BYTES} characters)</span>
                <input
                  type="url"
                  inputMode="url"
                  value={link}
                  placeholder="https://github.com/you/project/issues/12"
                  spellCheck={false}
                  autoCapitalize="off"
                  autoComplete="off"
                  onChange={(event) => {
                    setLink(event.target.value)
                    clearResult()
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return
                    event.preventDefault()
                    if (link.trim()) void checkLink(link)
                  }}
                />
              </label>
              <button
                type="button"
                className="button button-outline button-small"
                disabled={!link.trim()}
                onClick={() => void checkLink(link)}
              >
                {working ? 'Checking the link…' : verifying ? 'Check the link' : 'Use this link'}
              </button>
              {digest && checkedLink && (
                <>
                  <EvidenceBanner
                    label={verifying ? `Matches the fingerprint ${sourceWhere}.` : 'Fingerprint made from the link'}
                    value={digest}
                    verified={verifying}
                  />
                  <a className="quiet-link evidence-link" href={checkedLink} target="_blank" rel="noopener noreferrer">
                    <Icon name="external" size={15} /> Open {checkedLink.replace(/^https:\/\//, '')}
                  </a>
                  {!verifying && memoFilled && (
                    <small className="muted">The memo now holds this link, so reviewers can open it from the request.</small>
                  )}
                  {!verifying && !memoFilled && (
                    <small className="muted">Share this link with the reviewers, or put it in the memo.</small>
                  )}
                </>
              )}
              {verifying && !memoLink && !digest && (
                <small className="muted">This request has no link in its memo. Paste the link the requester shared.</small>
              )}
            </>
          ) : (
            <>
              <p className="muted">The receipt file and its code never leave this browser.</p>
              <label className="form-field">
                <span>Receipt file (up to 25 MB)</span>
                <input
                  ref={fileInput}
                  type="file"
                  onChange={(event) => {
                    setFile(event.target.files?.[0])
                    clearResult()
                  }}
                />
              </label>
              {file && <p className="evidence-filename mono muted">{file.name}</p>}
              <button type="button" className="quiet-link" onClick={useSample}>
                <Icon name="fileCheck" size={15} />
                {verifying && sampleNonce ? 'Verify sample receipt' : 'Use sample receipt file'}
              </button>
              {verifying && (
                <label className="form-field">
                  <span>Secret code from the requester</span>
                  <input
                    value={nonce}
                    maxLength={64}
                    spellCheck={false}
                    autoComplete="off"
                    onChange={(event) => {
                      setNonce(event.target.value)
                      clearResult()
                    }}
                  />
                </label>
              )}
              <button
                type="button"
                className="button button-outline button-small"
                disabled={!file || (verifying && !nonce)}
                onClick={() => void calculate(file, nonce)}
              >
                {working
                  ? 'Checking the receipt…'
                  : verifying
                    ? 'Check receipt and code'
                    : 'Make the fingerprint'}
              </button>
              {!working && !file && <small className="muted">Choose a receipt file or use the sample first.</small>}
              {!working && file && verifying && !nonce && (
                <small className="muted">Enter the secret code from the requester to check the file.</small>
              )}
              {verifying && (sampleNonce || (digest && file)) && (
                <button
                  type="button"
                  className="quiet-link"
                  onClick={() => void calculate(file ?? sampleReceiptFile(), file ? nonce : sampleNonce ?? '', true)}
                >
                  Test tampered file mismatch
                </button>
              )}
              {digest &&
                (verifying ? (
                  <EvidenceBanner label={`Matches the fingerprint ${sourceWhere}.`} value={digest} verified />
                ) : (
                  <div className="proof-result">
                    <label className="form-field">
                      <span>Secret code to share with the receipt</span>
                      <input value={nonce} readOnly onFocus={(event) => event.target.select()} />
                    </label>
                    <EvidenceBanner label="Fingerprint made" value={digest} />
                    <button
                      type="button"
                      className="quiet-link"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(nonce)
                          setCopied(true)
                        } catch {
                          setError('Select the code above to copy it.')
                        }
                      }}
                    >
                      <Icon name="copy" size={15} /> {copied ? 'Code copied' : 'Copy code'}
                    </button>
                  </div>
                ))}
            </>
          )}
        </>
      )}
      {tampered && (
        <p role="status" className="proof-mismatch">
          <Icon name="shieldKey" size={16} />
          Tampered file does not match. Changing one byte changed the fingerprint. The original file stays selected.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {field && (
        <button type="button" className="quiet-link" onClick={toggleManual}>
          {manual
            ? 'Use a link or a file'
            : verifying
              ? 'I checked the receipt elsewhere'
              : 'Type the fingerprint instead'}
        </button>
      )}
    </fieldset>
  )
}
