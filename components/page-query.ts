'use client'

import { useSearchParams } from 'next/navigation'
import { useSyncExternalStore } from 'react'

const noQuery = new URLSearchParams()
const never = () => () => {}

/** False in the stored HTML and in the render that takes it over, true from then on. */
export function useHydrated() {
  return useSyncExternalStore(never, () => true, () => false)
}

/**
 * The query in the address bar. A stored page is the same for every query, so this is empty until React has taken the
 * page over, and the first render always matches the HTML.
 */
export function usePageQuery() {
  const query = useSearchParams()
  return useHydrated() ? query : noQuery
}
