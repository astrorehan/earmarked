'use client'

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  isRelease,
  networkOf,
  programPolicies,
  type Fund,
  type PolicyDetails,
  type Program,
  type ProgramRoles,
  type Workspace,
} from '@/lib/budget'

export const TREASURY_READ_TIMEOUT_MS = 12_000

/** The read names the release, and so the chain that did not answer. Without one the server reads the Onyx testnet. */
function unavailableMessage(query: string) {
  const release = new URLSearchParams(query).get('release') ?? '1'
  return `${isRelease(release) ? networkOf(release).short : 'The chain'} is temporarily unavailable. Try again.`
}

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

/** The edge gives everyone the same answer for a few seconds. For this long after a change, a tab asks Onyx itself. */
const LIVE_MS = 10_000
let liveUntil = 0

/** Makes the next reads go past the answers the edge keeps. */
export function readLive() {
  liveUntil = performance.now() + LIVE_MS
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

  const onyxUnavailableMessage = unavailableMessage(query)
  try {
    const live = performance.now() < liveUntil ? `&live=${Date.now()}` : ''
    const response = await fetch(`/api/treasury?${query}${live}`, { signal: controller.signal, cache: 'no-store' })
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

/** The latest answer to each query in this tab, so something that was open before opens again at once. */
const answers = new Map<string, unknown>()
const MAX_ANSWERS = 80
const preparing = new Map<string, Promise<unknown>>()

function keepAnswer(query: string, data: unknown) {
  answers.delete(query)
  answers.set(query, data)
  if (answers.size > MAX_ANSWERS) answers.delete(answers.keys().next().value!)
}

/** Keeps an answer that came with the page, unless this tab has already asked for itself. */
export function rememberSeed(query: string, data: unknown) {
  if (typeof window !== 'undefined' && !answers.has(query)) keepAnswer(query, data)
}

/** Drops every remembered answer. A confirmed transaction can change any of them. */
export function forgetAnswers() {
  answers.clear()
  preparing.clear()
  readLive()
}

/** Reads a view the visitor is likely to open next. Only views that are read with `remember` use the answer. */
export function prepareTreasuryRead(query: string) {
  if (answers.has(query) || preparing.has(query)) return
  const read = readTreasury(query)
  preparing.set(query, read)
  read.then((data) => { if (preparing.get(query) === read) keepAnswer(query, data) }, () => {})
    .finally(() => { if (preparing.get(query) === read) preparing.delete(query) })
}

/** Long enough that sweeping the mouse across a list does not read every row it crosses. */
const HOVER_MS = 60
let hover: ReturnType<typeof setTimeout> | undefined

/**
 * Handlers for a button or link that opens a view. The view is read when the visitor points at it, so it is usually
 * here before they click.
 */
export function prepareOnIntent(query: string) {
  const prepare = () => {
    clearTimeout(hover)
    prepareTreasuryRead(query)
  }
  return {
    onPointerEnter: (event: PointerEvent) => {
      clearTimeout(hover)
      if (event.pointerType === 'mouse') hover = setTimeout(prepare, HOVER_MS)
      else prepare()
    },
    onPointerLeave: () => clearTimeout(hover),
    onFocus: prepare,
  }
}

type ReadOptions<T> = {
  /** A failed re-read keeps the last answer for the same query next to the error, so a dashboard that polls does not
   * blank out on one bad poll. */
  keepStale?: boolean
  /** Starts from the last answer this tab got to the same query while a fresh one is on its way. Not for figures that
   * decide whether something can be signed. */
  remember?: boolean
  /** The answer the server put in the page. */
  initial?: T
}

/** Reads one treasury view and re-reads it whenever `revision` changes. */
export function useTreasuryRead<T>(query: string | null, revision = 0, options?: ReadOptions<T>) {
  return useTreasuryRequest<T>(query, revision, readTreasury, options)
}

function useTreasuryRequest<T>(
  query: string | null,
  revision: number,
  read: (query: string, signal: AbortSignal) => Promise<T>,
  { keepStale = false, remember = false, initial }: ReadOptions<T> = {},
) {
  const [state, setState] = useState<{
    query: string
    revision: number
    data?: T
    confirmed?: boolean
    error?: string
    status?: number
  }>()
  const requestToken = useRef(0)
  const match = state?.query === query ? state : undefined
  const known = match || query === null ? undefined : remember && answers.has(query) ? answers.get(query) as T : initial
  const knownRef = useRef(known)
  knownRef.current = known

  useEffect(() => {
    const token = ++requestToken.current
    if (query === null) {
      setState(undefined)
      return
    }
    const controller = new AbortController()
    const isCurrent = () => !controller.signal.aborted && requestToken.current === token
    const prepared = remember ? preparing.get(query) as Promise<T> | undefined : undefined
    const answer = prepared ? prepared.catch(() => read(query, controller.signal)) : read(query, controller.signal)
    answer.then(
      (data) => {
        if (!isCurrent()) return
        if (remember) keepAnswer(query, data)
        setState({ query, revision, data, confirmed: true })
      },
      (error: Error) => {
        if (!isCurrent()) return
        setState((current) => ({
          query,
          revision,
          data: !keepStale ? undefined : current?.query === query ? current.data : knownRef.current,
          confirmed: keepStale && current?.query === query && current.confirmed,
          error: error.message,
          status: error instanceof TreasuryReadError ? error.status : undefined,
        }))
      },
    )
    return () => controller.abort()
  }, [query, revision, read, keepStale, remember])

  const loading = query !== null && match?.revision !== revision
  // The error stays through the next re-read, so a page that polls an unreachable Onyx keeps saying so instead of
  // hiding the notice for every request in flight.
  const showError = !loading || keepStale
  return {
    data: match ? match.data : known,
    error: showError ? match?.error : undefined,
    status: showError ? match?.status : undefined,
    loading,
    /** The data is an answer Onyx gave since this view opened, not one that was remembered or came with the page. */
    confirmed: Boolean(match?.confirmed),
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

function useProgramRoles(program: Program | undefined, revision: number) {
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

/** The fund with the people of every team. `seed` is the copy in the page, which is used until a newer one is known. */
export function useFund(query: string | null, revision: number, seed?: Fund) {
  const remembered = query === null ? undefined : answers.get(query) as Fund | undefined
  const newest = remembered && (!seed || BigInt(remembered.height) >= BigInt(seed.height)) ? remembered : seed
  const { data, ...read } = useTreasuryRequest<Workspace & Partial<Fund>>(query, revision, readFund, {
    keepStale: true,
    initial: newest,
  })
  const bundled = data?.roles
  // A workspace can also come without its people. Then each team is asked separately.
  const separate = useProgramRoles(bundled ? undefined : data?.program, revision)
  return {
    ...read,
    data,
    // Team names are free text, so a name like "constructor" must not find something every object has.
    roles: useMemo(() => (bundled ? Object.assign(Object.create(null), bundled) as ProgramRoles : undefined), [bundled])
      ?? separate.roles,
    rolesLoading: !bundled && separate.loading,
    rolesError: bundled ? data.rolesError : separate.error,
  }
}

async function readFund(query: string, signal: AbortSignal) {
  const fund = await readTreasury<Workspace & Partial<Fund>>(query, signal)
  keepAnswer(query, fund)
  return fund
}
