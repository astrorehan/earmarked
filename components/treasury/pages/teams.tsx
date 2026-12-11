'use client'

import { Icon, Status } from '@/components/ui'
import { addPolicy, cancelPendingPolicy, executeAddPolicy, queueAddPolicy } from '@/lib/actions'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import { formatAmount, hasDynamicLanes, hasEarmarks, MAX_POLICIES, policyInfo } from '@/lib/budget'
import { useTreasury } from '../workspace'
import { NoTeams, PanelHeading, ProgramMeta, ProgramPage, TeamCard } from './common'

export function TeamsPage() {
  const { program, teams, href, signer, sponsorRealm, requestAction } = useTreasury()
  const sponsor = Boolean(program && signer === program.sponsor && !sponsorRealm)
  const pending = program?.pendingPolicies ?? []
  const canAdd = Boolean(sponsor && program && hasDynamicLanes(program.release) &&
    program.status === 'draft' && teams.length < MAX_POLICIES)
  const canQueueAdd = Boolean(sponsor && program && hasEarmarks(program.release) &&
    program.status === 'active' && (teams.length + pending.length) < MAX_POLICIES)
  return (
    <ProgramPage
      eyebrow={program?.title || (program ? `Fund #${program.id}` : undefined)}
      title="Spending teams"
      description="Each team spends from the shared fund with its own budget, its own limit per request and its own way of approving. Onyx checks every limit before any money moves."
      meta={<ProgramMeta />}
      actions={canAdd && program ? (
        <button type="button" className="button button-small" aria-haspopup="dialog" onClick={() => requestAction(addPolicy(program))}>
          <Icon name="plus" size={16} /> Add a team
        </button>
      ) : canQueueAdd && program ? (
        <button type="button" className="button button-small" aria-haspopup="dialog" onClick={() => requestAction(queueAddPolicy(program))}>
          <Icon name="plus" size={16} /> {program.govDelay === '0' ? 'Add a team' : 'Queue a team'}
        </button>
      ) : undefined}
    >
      {(workspace) => {
        const queued = workspace.program.pendingPolicies ?? []
        const unit = programAssetUnit(workspace.program)
        return (
          <div className="dash-stack">
            {teams.length > 0 ? (
              <div className="dash-team-grid dash-team-grid-wide">
                {teams.map((team) => (
                  <TeamCard key={team.lane} team={team} workspace={workspace} href={href(`/treasury/teams/${encodeURIComponent(team.lane)}`)} />
                ))}
              </div>
            ) : <div className="dashboard-panel"><NoTeams /></div>}
            {queued.length > 0 && (
              <section className="dashboard-panel" aria-labelledby="queued-teams-title">
                <PanelHeading id="queued-teams-title" title="Queued teams" />
                <ul className="stake-list">
                  {queued.map((entry) => {
                    const ready = workspace.height !== '0' && BigInt(workspace.height) >= BigInt(entry.eta)
                    return (
                      <li key={entry.lane} className="stake-row">
                        <div className="stake-head">
                          <strong>{policyInfo(entry.lane).title}</strong>
                          <Status tone={ready ? 'green' : 'amber'}>
                            {ready ? 'Ready to add' : `Block ${formatAmount(entry.eta)}`}
                          </Status>
                        </div>
                        <p className="muted">
                          {formatReadableAmount(entry.periodCap, unit)} per period · {formatReadableAmount(entry.itemCap, unit)} per request
                          {entry.canBreachFloor ? ' · may use emergency reserve' : ''}
                        </p>
                        <div className="dialog-shortcuts">
                          {ready && signer && workspace.program.status === 'active' && (
                            <button
                              type="button"
                              className="button button-small"
                              aria-haspopup="dialog"
                              onClick={() => requestAction(executeAddPolicy(workspace.program, entry.lane))}
                            >
                              Add team now
                            </button>
                          )}
                          {sponsor && (
                            <button
                              type="button"
                              className="quiet-link"
                              aria-haspopup="dialog"
                              onClick={() => requestAction(cancelPendingPolicy(workspace.program, entry.lane))}
                            >
                              Cancel queued team
                            </button>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
          </div>
        )
      }}
    </ProgramPage>
  )
}
