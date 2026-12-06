'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { findPolicy, type ProgramRoles, type Reservation, type Workspace } from '@/lib/budget'
import { decodePlan, encodePlan, examplePlan, matchPlan, type PlanLine } from '@/lib/plan'
import type { Team } from './workspace'

/** Where the plan on screen came from: this browser, a shared link, or the example built from the fund. */
export type PlanSource = 'saved' | 'link' | 'example'

const storageKey = (programKey: string) => `earmarked-plan:${programKey}`
const PLAN_EVENT = 'earmarked-plan-changed'

function readSaved(programKey: string): PlanLine[] | null {
  try {
    const raw = localStorage.getItem(storageKey(programKey))
    if (!raw) return null
    return decodePlan(raw)
  } catch {
    return null
  }
}

/** Every request the workspace has read, across teams. */
export function workspaceRequests(workspace: Workspace, teams: Team[]): Reservation[] {
  return teams.flatMap((team) => workspace.activity[team.lane]?.items ?? [])
}

export function fundExample(workspace: Workspace, teams: Team[], roles: ProgramRoles) {
  const { program } = workspace
  return examplePlan(
    teams.map((team) => ({
      lane: team.lane,
      kind: team.kind,
      item: team.item,
      periodCap: findPolicy(program, team.lane)?.periodCap ?? '0',
      owner: roles[team.lane]?.submitter,
    })),
    workspaceRequests(workspace, teams),
    Number(program.period),
  )
}

/**
 * The plan for one fund. It opens from a shared link when the address carries one, otherwise from this browser, and
 * otherwise as an example built from the fund's own requests. Editing an example or a shared plan saves it here.
 */
export function usePlan(programKey: string, workspace: Workspace | undefined, teams: Team[], roles: ProgramRoles) {
  const [state, setState] = useState<{ key: string; lines: PlanLine[]; source: PlanSource; hasSaved: boolean } | null>(null)

  const load = useCallback(() => {
    const shared = typeof window !== 'undefined' ? /[#&]plan=([A-Za-z0-9_-]+)/.exec(window.location.hash)?.[1] : undefined
    const fromLink = shared ? decodePlan(shared) : null
    const saved = readSaved(programKey)
    if (fromLink) return setState({ key: programKey, lines: fromLink, source: 'link', hasSaved: saved !== null })
    if (saved) return setState({ key: programKey, lines: saved, source: 'saved', hasSaved: true })
    setState(null)
  }, [programKey])

  useEffect(() => {
    load()
    const onStorage = (event: StorageEvent) => { if (event.key === storageKey(programKey)) load() }
    window.addEventListener('storage', onStorage)
    window.addEventListener(PLAN_EVENT, load)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(PLAN_EVENT, load)
    }
  }, [load, programKey])

  const example = useMemo(
    () => (workspace && teams.length > 0 ? fundExample(workspace, teams, roles) : []),
    [workspace, teams, roles],
  )
  const current = state?.key === programKey ? state : null
  const lines = current?.lines ?? example
  const source: PlanSource = current?.source ?? 'example'

  const save = useCallback((next: PlanLine[]) => {
    try {
      // Saved plans use the same compact form as shared links.
      localStorage.setItem(storageKey(programKey), encodePlan(next))
    } catch {
      /* The plan still works for this visit without storage. */
    }
    if (window.location.hash.includes('plan=')) {
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    }
    setState({ key: programKey, lines: next, source: 'saved', hasSaved: true })
    window.dispatchEvent(new Event(PLAN_EVENT))
  }, [programKey])

  /** Forgets the plan saved in this browser, so the example shows again. */
  const reset = useCallback(() => {
    try {
      localStorage.removeItem(storageKey(programKey))
    } catch {
      /* Nothing was stored. */
    }
    if (window.location.hash.includes('plan=')) {
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    }
    setState(null)
    window.dispatchEvent(new Event(PLAN_EVENT))
  }, [programKey])

  /** Puts a shared plan away without saving it, back to this browser's own plan. */
  const closeLink = useCallback(() => {
    history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    load()
  }, [load])

  const requests = useMemo(() => (workspace ? workspaceRequests(workspace, teams) : []), [workspace, teams])
  const matched = useMemo(() => matchPlan(lines, requests), [lines, requests])
  return { lines, source, hasSaved: current?.hasSaved ?? false, save, reset, closeLink, matched, requests }
}
