'use client'

import { useEffect, useState } from 'react'
import {
  needsConfirmation,
  reconcileReceipt,
  restoreReceipts,
  type TransactionLookup,
} from '@/lib/receipts'
import type { Receipt } from '@/lib/wallet'
import { readTreasury } from './read'

/** Onyx makes a block about every 4.5 seconds, so a transaction is usually in one within the first few tries. */
function pauseBefore(attempt: number) {
  if (document.hidden) return 15_000
  return attempt < 10 ? 700 : attempt < 20 ? 2_000 : attempt < 30 ? 7_500 : 15_000
}

const storageKey = 'earmarked-receipts'
// Receipts saved before the rename to Earmarked.
const legacyStorageKey = 'shared-budget-receipts'

export function useReceipts(onSettled: () => void) {
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    try {
      setReceipts(restoreReceipts(localStorage.getItem(storageKey) ?? localStorage.getItem(legacyStorageKey)))
      localStorage.removeItem(legacyStorageKey)
    } catch {
      /* Receipts can still be tracked in this tab. */
    }
    setLoaded(true)
  }, [])

  useEffect(() => {
    if (!loaded) return
    try {
      localStorage.setItem(storageKey, JSON.stringify(receipts.filter((receipt) => receipt.hash)))
    } catch {
      /* Storage is optional. */
    }
  }, [loaded, receipts])

  useEffect(() => {
    const pending = receipts.filter(needsConfirmation)
    if (pending.length === 0) return
    const controller = new AbortController()
    let timer: number
    let attempts = 0

    async function check() {
      const updated = await Promise.all(
        pending.map(async (receipt) => {
          try {
            const result = await readTreasury<TransactionLookup>(
              `view=transaction&release=${receipt.release}&hash=${receipt.hash}`,
              controller.signal,
            )
            return reconcileReceipt(receipt, result)
          } catch {
            return receipt
          }
        }),
      )
      if (controller.signal.aborted) return
      const changes = updated.filter((receipt, index) => receipt !== pending[index])
      if (changes.length) {
        const byHash = new Map(changes.map((receipt) => [receipt.hash, receipt]))
        setReceipts((current) => current.map((receipt) => byHash.get(receipt.hash) ?? receipt))
        onSettled()
      } else {
        timer = window.setTimeout(check, pauseBefore(attempts++))
      }
    }

    timer = window.setTimeout(check, 0)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [onSettled, receipts])

  function track(receipt: Receipt) {
    setReceipts((current) =>
      [receipt, ...current.filter((item) => !receipt.hash || receipt.hash !== item.hash)].slice(
        0,
        12,
      ),
    )
    if (receipt.status !== 'submitted') onSettled()
  }

  return { receipts, track }
}
