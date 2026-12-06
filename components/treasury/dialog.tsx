'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Icon } from '@/components/ui'
import { shortenAddress } from '@/lib/budget'

export function Dialog({
  title,
  children,
  onClose,
  busy = false,
  className = '',
}: {
  title: string
  children: ReactNode
  onClose: () => void
  busy?: boolean
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const node = ref.current
    node?.showModal()
    return () => {
      if (node?.open) node.close()
    }
  }, [])

  function dismiss() {
    if (busy) return
    ref.current?.close()
    onClose()
  }

  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        dismiss()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss()
      }}
    >
      <div className="dialog-body">
        <div className="dialog-header">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close dialog"
            onClick={dismiss}
            disabled={busy}
          >
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Address({ address, copyLabel = 'Copy value', short = false }: { address: string; copyLabel?: string; short?: boolean }) {
  const [copied, setCopied] = useState(false)
  return (
    <span className="address-line">
      <code className="mono" title={short ? address : undefined}>{short ? shortenAddress(address) : address}</code>
      <button
        type="button"
        className="icon-button"
        aria-label={copied ? 'Copied' : copyLabel}
        title={copied ? 'Copied' : copyLabel}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(address)
            setCopied(true)
          } catch {
            setCopied(false)
          }
        }}
      >
        <Icon name={copied ? 'check' : 'copy'} size={16} />
      </button>
    </span>
  )
}
