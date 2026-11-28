'use client'

import { useEffect, useState } from 'react'

export async function readTreasury<T>(query: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/treasury?${query}`, { signal, cache: 'no-store' })
  const body = await response.json()
  if (!response.ok) throw new Error(body.error ?? 'The treasury could not be loaded.')
  return body
}

export function useTreasuryRead<T>(query: string | null, revision = 0) {
  const [state, setState] = useState<{
    query: string
    revision: number
    data?: T
    error?: string
  }>()

  useEffect(() => {
    if (query === null) return
    const controller = new AbortController()
    readTreasury<T>(query, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ query, revision, data })
      },
      (error: Error) => {
        if (!controller.signal.aborted) setState({ query, revision, error: error.message })
      },
    )
    return () => controller.abort()
  }, [query, revision])

  const match = state?.query === query ? state : undefined
  const loading = query !== null && match?.revision !== revision
  return { data: match?.data, error: loading ? undefined : match?.error, loading }
}
