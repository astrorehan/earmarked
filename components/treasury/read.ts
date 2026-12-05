'use client'

import { useEffect, useRef, useState } from 'react'
import { programPolicies, type PolicyDetails, type Program, type ProgramRoles } from '@/lib/budget'

export const TREASURY_READ_TIMEOUT_MS = 12_000

const onyxUnavailableMessage = 'Onyx is temporarily unavailable. Try again.'

/** A failed treasury read. `status` is the HTTP status when the route answered, so callers can tell a program
 * Onyx does not have (404) or a malformed link (400) from Onyx not answering at all. */
export class TreasuryReadError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'TreasuryReadError'
  }
}

function isAbortError(error: unknown) {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
}

export async function readTreasury<T>(query: string, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, TREASURY_READ_TIMEOUT_MS)
  const abort = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', abort, { once: true })
  }

  try {
    const response = await fetch(`/api/treasury?${query}`, { signal: controller.signal, cache: 'no-store' })
    // A proxy or a crashed route can answer with an HTML or plain-text page instead of JSON.
    const body: unknown = await response.json().catch(() => undefined)
    const message = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
      ? body.error
      : undefined
    if (!response.ok) {
      throw new TreasuryReadError(
        message ?? (response.status >= 500 ? onyxUnavailableMessage : 'The treasury could not be loaded.'),
        response.status,
      )
    }
    if (body === undefined) throw new TreasuryReadError(onyxUnavailableMessage, response.status)
    return body as T
  } catch (error) {
    if (timedOut || signal?.aborted || isAbortError(error)) throw new TreasuryReadError(onyxUnavailableMessage)
    if (error instanceof TreasuryReadError) throw error
    // fetch rejects with a TypeError when the network is down or the server cannot be reached.
    throw new TreasuryReadError(onyxUnavailableMessage)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

/**
 * Reads one treasury view and re-reads it whenever `revision` changes. With `keepStale`, a failed re-read keeps the
 * last answer for the same query next to the error, so a dashboard that polls does not blank out on one bad poll.
 */
export function useTreasuryRead<T>(query: string | null, revision = 0, options?: { keepStale?: boolean }) {
  return useTreasuryRequest<T>(query, revision, readTreasury, options?.keepStale)
}

function useTreasuryRequest<T>(
  query: string | null,
  revision: number,
  read: (query: string, signal: AbortSignal) => Promise<T>,
  keepStale = false,
) {
  const [state, setState] = useState<{
    query: string
    revision: number
    data?: T
    error?: string
    status?: number
  }>()
  const requestToken = useRef(0)

  useEffect(() => {
    const token = ++requestToken.current
    if (query === null) {
      setState(undefined)
      return
    }
    const controller = new AbortController()
    const isCurrent = () => !controller.signal.aborted && requestToken.current === token
    read(query, controller.signal).then(
      (data) => {
        if (isCurrent()) setState({ query, revision, data })
      },
      (error: Error) => {
        if (!isCurrent()) return
        setState((current) => ({
          query,
          revision,
          data: keepStale && current?.query === query ? current.data : undefined,
          error: error.message,
          status: error instanceof TreasuryReadError ? error.status : undefined,
        }))
      },
    )
    return () => controller.abort()
  }, [query, revision, read, keepStale])

  const match = state?.query === query ? state : undefined
  const loading = query !== null && match?.revision !== revision
  // A stale answer keeps its error through the next re-read, so a page that polls an unreachable Onyx keeps saying
  // so instead of hiding the notice for every request in flight.
  const showError = !loading || (keepStale && match?.data !== undefined)
  return {
    data: match?.data,
    error: showError ? match?.error : undefined,
    status: showError ? match?.status : undefined,
    loading,
  }
}

const emptyRoles: ProgramRoles = Object.create(null)

async function readProgramRoles(query: string, signal: AbortSignal) {
  const params = new URLSearchParams(query)
  const lanes = params.getAll('lane')
  params.delete('lane')
  const answers = await Promise.allSettled(lanes.map((lane) =>
    readTreasury<PolicyDetails>(`${params}&lane=${lane}`, signal),
  ))
  const roles: ProgramRoles = Object.create(null)
  let error: string | undefined
  for (const [index, answer] of answers.entries()) {
    if (answer.status === 'fulfilled') roles[lanes[index]] = answer.value
    else error ??= answer.reason.message
  }
  return { roles, error }
}

export function useProgramRoles(program: Program | undefined, revision: number) {
  const lanes = program && programPolicies(program).filter((policy) => policy.registered)
  const query = program && lanes?.length
    ? `view=policy&program=${program.id}&release=${program.release}${lanes.map(({ lane }) => `&lane=${lane}`).join('')}`
    : null
  const { data, loading, error } = useTreasuryRequest(query, revision, readProgramRoles)
  return {
    roles: data?.roles ?? emptyRoles,
    loading,
    error: error ?? data?.error,
  }
}
