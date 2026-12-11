'use client'

import { useSyncExternalStore } from 'react'
import type { WalletAccount } from '@/lib/wallet'

// Kept outside React, because opening a fund from the lobby replaces the workspace and must not disconnect the wallet.
let account: WalletAccount | undefined
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function setWalletAccount(next?: WalletAccount) {
  if (next?.address === account?.address && next?.chainId === account?.chainId) return
  account = next
  for (const listener of listeners) listener()
}

/** The connected Adena account, or undefined while there is none. */
export function useWalletAccount() {
  return useSyncExternalStore(subscribe, () => account, () => undefined)
}
