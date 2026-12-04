'use client'

import { useEffect, useRef, useState } from 'react'
import { programPolicies, type PolicyDetails, type Program, type ProgramRoles } from '@/lib/budget'

export const TREASURY_READ_TIMEOUT_MS = 12_000

const onyxUnavailableMessage = 'Onyx is temporarily unavailable. Try again.'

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
    const body = await response.json()
    if (!response.ok) throw new Error(body.error ?? 'The treasury could not be loaded.')
    return body
  } catch (error) {
    if (timedOut || signal?.aborted || isAbortError(error)) throw new Error(onyxUnavailableMessage)
    throw error
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

export function useTreasuryRead<T>(query: string | null, revision = 0) {
  return useTreasuryRequest<T>(query, revision, readTreasury)
}

function useTreasuryRequest<T>(
  query: string | null,
  revision: number,
  read: (query: string, signal: AbortSignal) => Promise<T>,
) {
  const [state, setState] = useState<{
    query: string
    revision: number
    data?: T
    error?: string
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
        if (isCurrent()) setState({ query, revision, error: error.message })
      },
    )
    return () => controller.abort()
  }, [query, revision, read])

  const match = state?.query === query ? state : undefined
  const loading = query !== null && match?.revision !== revision
  return { data: match?.data, error: loading ? undefined : match?.error, loading }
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
