'use client'

import { useEffect, useRef, useState } from 'react'
import type { Field } from '@/lib/actions'
import { evidenceCommitment, generateNonce, proofDigest, sampleReceiptFile } from '@/lib/evidence'
import { Icon } from '@/components/ui'
import { Address } from './dialog'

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

export function EvidenceInput({
  context,
  field,
  disabled = false,
  onValueChange,
  sampleNonce,
}: {
  context: { program: string; lane: string; item?: string; commitment?: string }
  field?: Pick<Field, 'name' | 'label'>
  disabled?: boolean
  onValueChange?: () => void
  sampleNonce?: string
}) {
  const [manual, setManual] = useState(false)
  const [file, setFile] = useState<File>()
  const [nonce, setNonce] = useState('')
  const [digest, setDigest] = useState('')
  const [error, setError] = useState('')
  const [tampered, setTampered] = useState(false)
  const [working, setWorking] = useState(false)
  const [copied, setCopied] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const verifying = Boolean(context.item && context.commitment)
  const sourceWhere = sampleNonce ? 'in the sandbox' : 'on Onyx'

  useEffect(() => {
    onValueChange?.()
  }, [digest, manual, working, onValueChange])

  function clearResult() {
    setError('')
    setDigest('')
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

  function toggleMode() {
    setManual((mode) => !mode)
    clearResult()
  }

  function useSample() {
    const selected = sampleReceiptFile()
    if (fileInput.current) fileInput.current.value = ''
    setFile(selected)
    if (!verifying || sampleNonce) void calculate(selected, sampleNonce ?? '')
    else clearResult()
  }

  return (
    <fieldset className="evidence-fields" disabled={disabled || working}>
      <legend>{verifying ? 'Check the receipt' : 'Receipt'}</legend>
      {manual && field ? (
        <label className="form-field">
          <span>{verifying ? 'Fingerprint checked outside this app' : field.label}</span>
          <input name={field.name} maxLength={64} required spellCheck={false} autoComplete="off" />
        </label>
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
          {field && <input type="hidden" name={field.name} value={digest} />}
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
          {verifying && (
            <button
              type="button"
              className="quiet-link"
              disabled={!(file && nonce) && !sampleNonce}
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
        <button type="button" className="quiet-link" onClick={toggleMode}>
          {manual
            ? 'Use the receipt file'
            : verifying
              ? 'I checked the receipt elsewhere'
              : 'Type the fingerprint instead'}
        </button>
      )}
    </fieldset>
  )
}
