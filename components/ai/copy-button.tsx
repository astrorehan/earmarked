'use client'

import { useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/ui'

export function CopyButton({
  value,
  label = 'Copy',
  copiedLabel = 'Copied',
  ariaLabel,
  className = '',
}: {
  value: string
  label?: string
  copiedLabel?: string
  ariaLabel?: string
  className?: string
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timerRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    return () => window.clearTimeout(timerRef.current)
  }, [])

  async function handleCopy() {
    window.clearTimeout(timerRef.current)
    try {
      await navigator.clipboard.writeText(value)
      setState('copied')
    } catch {
      setState('failed')
    }
    timerRef.current = window.setTimeout(() => setState('idle'), 2000)
  }

  return (
    <button
      type="button"
      className={`ai-copy-btn ${className}`.trim()}
      onClick={() => void handleCopy()}
      aria-label={ariaLabel ?? label}
      data-copied={state === 'copied' || undefined}
    >
      <Icon name={state === 'copied' ? 'check' : 'copy'} size={15} />
      <span>
        {state === 'copied' ? copiedLabel : state === 'failed' ? 'Copy failed' : label}
      </span>
    </button>
  )
}
