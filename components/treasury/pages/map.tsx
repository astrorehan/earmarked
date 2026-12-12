'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '@/components/ui'
import { formatAmount, type Workspace } from '@/lib/budget'
import { MapIcon } from '../map-icon'
import { MapCanvas } from '../map/canvas'
import { fundGraph, teamId, type MapLink, type MapMode, type MapNode, type PaymentFilter } from '../map/graph'
import { MapInspector } from '../map/inspector'
import { useMapSpend } from '../map/spend'
import { useMapDonors } from '../map/use-donors'
import { useTreasury } from '../workspace'
import { ProgramPage, useProgramEyebrow } from './common'
import '../map/map.css'

const modes = [
  { key: 'network', label: 'Network', icon: <MapIcon size={16} /> },
  { key: 'money', label: 'Money flow', icon: <Icon name="coins" size={16} /> },
  { key: 'governance', label: 'Governance', icon: <Icon name="shield" size={16} /> },
] as const

const legend: Record<MapLink['kind'], string> = {
  team: 'Team', role: 'Role', donation: 'Contribution', pending: 'Unpaid', paid: 'Paid',
}

function FundMap({ workspace }: { workspace: Workspace }) {
  const { teams, roles, rolesError, revision, href } = useTreasury()
  const { program } = workspace
  const [mode, setMode] = useState<MapMode>('network')
  const [lane, setLane] = useState('')
  const [filter, setFilter] = useState<PaymentFilter>('all')
  const [selection, setSelection] = useState('fund')
  const [expanded, setExpanded] = useState(false)
  const section = useRef<HTMLElement>(null)
  const donors = useMapDonors(program, revision)
  const graph = useMemo(() => fundGraph(workspace, teams, roles, donors.pages, mode, lane, filter),
    [workspace, teams, roles, donors.pages, mode, lane, filter])
  const selected = graph.nodes.find((node) => node.id === selection) ?? graph.nodes[0]
  const check = useMapSpend(program, selected.kind === 'team' ? selected.team.lane : undefined)
  const hasMore = Object.values(workspace.activity).some((page) => page.next !== null)
  const moreDonors = donors.pages.some((page) => page.next !== null)

  function chooseTeam(next: string) {
    setLane(next)
    setSelection(next ? teamId(next) : 'fund')
  }

  function select(node: MapNode) {
    setSelection(node.id)
  }

  useEffect(() => {
    const change = () => setExpanded(document.fullscreenElement === section.current)
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.fullscreenElement) setExpanded(false)
    }
    document.addEventListener('fullscreenchange', change)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('fullscreenchange', change)
      document.removeEventListener('keydown', escape)
    }
  }, [])

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else if (!expanded && document.fullscreenEnabled && section.current) {
      void section.current.requestFullscreen().catch(() => setExpanded(true))
    } else setExpanded(!expanded)
  }

  return (
    <section className="tmap" aria-label="Treasury Map" data-expanded={expanded || undefined} ref={section}>
      <div className="tmap-toolbar">
        <div className="activity-tabs members-view" role="group" aria-label="Map view" data-mode={mode}>
          {modes.map((view) => (
            <button key={view.key} type="button" aria-pressed={mode === view.key} onClick={() => setMode(view.key)}>
              {view.icon} {view.label}
            </button>
          ))}
        </div>
        <div className="tmap-filters">
          {mode === 'money' && (
            <select value={filter} aria-label="Payment status" onChange={(event) => setFilter(event.target.value as PaymentFilter)}>
              <option value="all">All requests</option>
              <option value="reserved">Reserved</option>
              <option value="claimable">Ready to collect</option>
              <option value="paid">Paid</option>
            </select>
          )}
          <select aria-label="Filter by team" value={lane} onChange={(event) => chooseTeam(event.target.value)}>
            <option value="">All teams</option>
            {teams.map((team) => <option key={team.lane} value={team.lane}>{team.title}</option>)}
          </select>
          <button type="button" className="ws-icon-btn" aria-label={expanded ? 'Exit fullscreen' : 'Fullscreen map'} onClick={toggleFullscreen}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={expanded ? 'M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6' : 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6'} />
            </svg>
          </button>
        </div>
      </div>
      <div className="tmap-body">
        <MapCanvas
          view={`${mode}:${lane}:${filter}`}
          graph={graph}
          selected={selected}
          verdict={check?.verdict}
          onSelect={select}
          onFocusTeam={(next) => chooseTeam(next === lane ? '' : next)}
        />
        <MapInspector key={`${mode}:${selected.id}`} workspace={workspace} graph={graph} selected={selected} mode={mode} onSelect={select} check={check} />
      </div>
      <div className="tmap-footer">
        <ul aria-label="Connection types">
          {Object.entries(legend).map(([key, label]) => graph.links.some((link) => link.kind === key) && (
            <li key={key}><span data-wire={key} />{label}</li>
          ))}
        </ul>
        {workspace.height !== '0' && <span>Block {formatAmount(workspace.height)}</span>}
      </div>
      {rolesError && mode !== 'money' && <p className="tmap-note">Some team roles could not be loaded.</p>}
      {mode !== 'governance' && (donors.failed || moreDonors) && (
        <p className="tmap-note">
          {donors.failed ? 'Some contributions could not be loaded.' : 'Showing the first page of donors for each fund or earmark.'}{' '}
          <Link className="quiet-link" href={href('/treasury/members', { by: 'donors' })}>Donor directory</Link>
        </p>
      )}
      {mode !== 'governance' && (program.pruned || hasMore) && (
        <p className="tmap-note">
          {program.pruned ? 'Request records were cleared.' : 'Only recent requests are mapped.'}{' '}
          <Link className="quiet-link" href={href('/treasury/transactions')}>See transactions</Link>
        </p>
      )}
    </section>
  )
}

export function TreasuryMapPage() {
  const eyebrow = useProgramEyebrow()
  return (
    <ProgramPage eyebrow={eyebrow} title="Treasury Map" description="Select a coin to trace its connections. Pick a team to test a payment.">
      {(workspace) => <FundMap key={`${workspace.program.release}:${workspace.program.id}`} workspace={workspace} />}
    </ProgramPage>
  )
}
