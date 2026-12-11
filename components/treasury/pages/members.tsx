'use client'

import { useState } from 'react'
import { Avatar } from '@/components/avatar'
import { usePageQuery } from '@/components/page-query'
import { Icon, PolicyTile, policyTile } from '@/components/ui'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import { hasEarmarks, shortenAddress, type ProgramRoles, type Workspace } from '@/lib/budget'
import { donorsQuery } from '@/lib/treasury-queries'
import { fundPeople } from '../attention'
import { Address } from '../dialog'
import { DonorDirectoryPanel } from '../earmarks'
import { prepareOnIntent } from '../read'
import { RolePreview } from '../role-preview'
import { Skeleton } from '../states'
import { useTreasury, type Team } from '../workspace'
import { PanelHeading, ProgramMeta, ProgramPage, useProgramEyebrow } from './common'
import { TeamMembers } from './team-members'

type MembersView = 'team' | 'person' | 'donors'

/** Everyone in the fund once each, with all their roles across teams and what the latest requests pay them. */
function PeopleList({ workspace, teams, roles, signer, loading }: {
  workspace: Workspace
  teams: Team[]
  roles: ProgramRoles
  signer?: string
  loading: boolean
}) {
  const unit = programAssetUnit(workspace.program)
  const people = fundPeople(workspace, teams, roles)
  // The connected wallet finds itself first; the rest keep the treasurer-first order.
  const ordered = signer ? [...people].sort((a, b) => Number(b.address === signer) - Number(a.address === signer)) : people
  const spread = people.filter((person) => new Set(person.roles.flatMap(({ team }) => (team ? [team.lane] : []))).size > 1).length
  return (
    <section className="dashboard-panel" aria-labelledby="people-title">
      <PanelHeading id="people-title" title="Everyone in this fund">
        <span className="label-mono">{people.length} {people.length === 1 ? 'person' : 'people'}</span>
      </PanelHeading>
      {loading && <Skeleton label="Reading team members…" />}
      <ul className="people-list">
        {ordered.map((person) => {
          const you = person.address === signer
          return (
            <li key={person.address} className="person-row" data-you={you || undefined}>
              <Avatar address={person.address} size={36} />
              <div className="person-main">
                <div className="person-head">
                  <Address address={person.address} copyLabel="Copy address" short />
                  {you && <span className="dash-yours">You</span>}
                  {person.roles.length > 1 && <small className="muted">{person.roles.length} roles</small>}
                </div>
                <ul className="person-roles" aria-label={`Roles of ${shortenAddress(person.address)}`}>
                  {person.roles.map(({ role, team }) => (
                    <li key={`${role}:${team?.lane ?? 'fund'}`} className="person-role">
                      <span className={`person-role-dot candy-${team ? policyTile(team.lane, team.kind).color : 'ink'}`} aria-hidden />
                      {role} <small>{team ? team.title : 'Whole fund'}</small>
                    </li>
                  ))}
                  {person.payee && (
                    <li className="person-role" data-payee="">
                      <Icon name="wallet" size={13} />
                      Payee{' '}
                      <small>
                        {person.payee.requests} {person.payee.requests === 1 ? 'request' : 'requests'}
                        {person.payee.paid > 0n && ` · ${formatReadableAmount(person.payee.paid.toString(), unit)} paid`}
                        {person.payee.waiting > 0n && ` · ${formatReadableAmount(person.payee.waiting.toString(), unit)} not paid yet`}
                      </small>
                    </li>
                  )}
                </ul>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="dash-rule muted">
        {spread > 0 && `${spread} ${spread === 1 ? 'person holds roles' : 'people hold roles'} in more than one team. `}
        Payees come from each team&apos;s latest requests.
      </p>
    </section>
  )
}

export function MembersPage() {
  const { program, release, teams, roles, rolesLoading, rolesError, workspace, signer, revision, openProgram, openRefund, requestAction, href } = useTreasury()
  const eyebrow = useProgramEyebrow()
  const params = usePageQuery()
  const isV5 = hasEarmarks(release)
  const byParam = params.get('by')
  const [chosen, setChosen] = useState<MembersView>()
  const view = chosen ?? (byParam === 'donors' && isV5 ? 'donors' : byParam === 'person' ? 'person' : 'team')
  const initialEarmark = params.get('earmark') ?? 'general'
  const initialDonor = params.get('donor') ?? ''

  // The view lives in the link too, so a shared link opens the same list.
  function updateQuery(changes: Record<string, string | null>) {
    const url = new URL(window.location.href)
    for (const [key, value] of Object.entries(changes)) {
      if (value) url.searchParams.set(key, value)
      else url.searchParams.delete(key)
    }
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
  }

  function show(next: MembersView) {
    setChosen(next)
    updateQuery({
      by: next === 'team' ? null : next,
      ...(next !== 'donors' ? { earmark: null, donor: null } : {}),
    })
  }

  return (
    <ProgramPage
      eyebrow={eyebrow}
      title="Members"
      description="Who asks, who approves and who gets paid. Onyx enforces every role, so nobody can skip a step."
      meta={<ProgramMeta />}
    >
      {(current) => (
        <div className="dash-stack">
          <div className="activity-tabs members-view" role="group" aria-label="Show members">
            <button type="button" aria-pressed={view === 'team'} onClick={() => show('team')}>
              <Icon name="layers" size={15} /> By team
            </button>
            <button type="button" aria-pressed={view === 'person'} onClick={() => show('person')}>
              <Icon name="users" size={15} /> By person
            </button>
            {hasEarmarks(current.program.release) && (
              <button
                type="button"
                aria-pressed={view === 'donors'}
                onClick={() => show('donors')}
                {...prepareOnIntent(donorsQuery(current.program, initialEarmark === 'general' ? '' : initialEarmark))}
              >
                <Icon name="wallet" size={15} /> Donors
              </button>
            )}
          </div>
          {view === 'donors' && hasEarmarks(current.program.release) ? (
            <DonorDirectoryPanel
              program={current.program}
              teams={teams}
              initialEarmark={initialEarmark}
              initialDonor={initialDonor}
              signer={signer}
              revision={revision}
              onAction={requestAction}
              onSelectDonor={(donor) => updateQuery({ by: 'donors', donor })}
              onSelectEarmark={(earmark) => updateQuery({ by: 'donors', earmark })}
            />
          ) : view === 'person' ? (
            <PeopleList workspace={current} teams={teams} roles={roles} signer={signer} loading={rolesLoading} />
          ) : (
            <div className="dash-member-grid">
              <section className="dashboard-panel" aria-labelledby="members-sponsor">
                <div className="dashboard-heading">
                  <h2 id="members-sponsor" className="dash-team-title"><span className="candy-tile candy-green"><Icon name="bank" /></span>Whole fund</h2>
                </div>
                <dl className="dash-members">
                  <div className="dash-member" data-you={current.program.sponsor === signer || undefined}>
                    <dt>
                      <Avatar address={current.program.sponsor} size={30} />
                      <span className="dash-member-role">
                        <strong>Treasurer</strong>
                        {current.program.sponsor === signer && <span className="dash-yours">You</span>}
                        <small>
                          {hasEarmarks(current.program.release)
                            ? 'Opens the fund, sets up teams, and manages safety controls'
                            : 'Puts money in, picks each team’s people and gets back what is left'}
                        </small>
                      </span>
                    </dt>
                    <dd><Address address={current.program.sponsor} copyLabel="Copy treasurer address" short /></dd>
                  </div>
                </dl>
                <p className="dash-rule muted">
                  {program && hasEarmarks(program.release)
                    ? 'Anyone can add money to the general fund or earmark it for a team. Unspent money goes back pro rata to the people who gave it.'
                    : program?.release === '4'
                      ? 'Anyone can add money to an open fund. Changes to the rules wait out a safety delay first.'
                      : 'Only the treasurer can add money or change the rules.'}
                </p>
              </section>
              {teams.map((team) => (
                <section key={team.lane} className="dashboard-panel" aria-labelledby={`members-${team.lane}`}>
                  <div className="dashboard-heading">
                    <h2 id={`members-${team.lane}`} className="dash-team-title"><PolicyTile lane={team.lane} kind={team.kind} />{team.title}</h2>
                  </div>
                  <TeamMembers team={team} />
                </section>
              ))}
            </div>
          )}
          {workspace && program && (
            <RolePreview
              key={`${program.release}:${program.id}:${signer ?? 'observer'}`}
              workspace={workspace}
              roles={roles}
              loading={rolesLoading}
              error={rolesError}
              connectedAddress={signer}
              onProgram={openProgram}
              onRefund={openRefund}
              itemHref={(item) => href('/treasury/members', { lane: item.lane, item: item.id })}
            />
          )}
        </div>
      )}
    </ProgramPage>
  )
}
