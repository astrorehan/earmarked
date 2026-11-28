'use client'

import { useState } from 'react'
import type { Action, Field } from '@/lib/actions'
import { evidenceCommitment, generateNonce, proofDigest } from '@/lib/evidence'
import { Icon } from '@/components/ui'

export function EvidenceInput({
  context,
  field,
  disabled,
}: {
  context: NonNullable<Action['evidence']>
  field: Field
  disabled: boolean
}) {
  const [manual, setManual] = useState(false)
  const [file, setFile] = useState<File>()
  const [nonce, setNonce] = useState('')
  const [digest, setDigest] = useState('')
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const [copied, setCopied] = useState(false)
  const verifying = Boolean(context.item && context.commitment)

  async function calculate() {
    if (!file) return
    setError('')
    setDigest('')
    setCopied(false)
    setWorking(true)
    try {
      if (!globalThis.crypto?.subtle)
        throw new Error('Open the treasury through HTTPS to process a proof file.')
      const salt = verifying ? nonce.trim() : generateNonce()
      const proof = await proofDigest(file, salt)
      setNonce(salt)
      if (context.item && context.commitment) {
        const commitment = await evidenceCommitment(
          context.program,
          context.lane,
          context.item,
          proof,
        )
        if (commitment !== context.commitment)
          throw new Error('The file and nonce do not match the Onyx commitment.')
        setDigest(commitment)
      } else {
        setDigest(proof)
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The proof could not be processed.')
    } finally {
      setWorking(false)
    }
  }

  function toggleMode() {
    setManual((mode) => !mode)
    setDigest('')
    setError('')
    setCopied(false)
  }

  return (
    <fieldset className="evidence-fields" disabled={disabled || working}>
      <legend>{verifying ? 'Verify the proof' : 'Proof commitment'}</legend>
      {manual ? (
        <label className="form-field">
          <span>{verifying ? 'Commitment verified outside this app' : field.label}</span>
          <input name={field.name} maxLength={64} required spellCheck={false} autoComplete="off" />
        </label>
      ) : (
        <>
          <p className="muted">Proof files and nonces stay in this browser.</p>
          <label className="form-field">
            <span>Original proof file (up to 25 MB)</span>
            <input
              type="file"
              onChange={(event) => {
                setFile(event.target.files?.[0])
                setDigest('')
                setError('')
                setCopied(false)
              }}
            />
          </label>
          {verifying && (
            <label className="form-field">
              <span>Nonce shared by the submitter</span>
              <input
                value={nonce}
                maxLength={64}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => {
                  setNonce(event.target.value)
                  setDigest('')
                  setError('')
                }}
              />
            </label>
          )}
          <input type="hidden" name={field.name} value={digest} />
          <button
            type="button"
            className="button button-outline button-small"
            disabled={!file || (verifying && !nonce)}
            onClick={() => void calculate()}
          >
            {working
              ? 'Checking proof…'
              : verifying
                ? 'Verify file and nonce'
                : 'Generate proof digest'}
          </button>
          {digest &&
            (verifying ? (
              <p role="status" className="proof-match">
                <Icon name="check" size={16} /> Matches the Onyx commitment.
              </p>
            ) : (
              <div className="proof-result">
                <label className="form-field">
                  <span>Nonce to share privately with the original file</span>
                  <input value={nonce} readOnly onFocus={(event) => event.target.select()} />
                </label>
                <code>{digest}</code>
                <button
                  type="button"
                  className="quiet-link"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(nonce)
                      setCopied(true)
                    } catch {
                      setError('Select the nonce above to copy it.')
                    }
                  }}
                >
                  <Icon name="copy" size={15} /> {copied ? 'Nonce copied' : 'Copy nonce'}
                </button>
              </div>
            ))}
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="quiet-link" onClick={toggleMode}>
        {manual
          ? 'Use an original proof file'
          : verifying
            ? 'Use an externally verified commitment'
            : 'Enter a digest manually'}
      </button>
    </fieldset>
  )
}
