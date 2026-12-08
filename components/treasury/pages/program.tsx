'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { Avatar } from '@/components/avatar'
import { CoinAmount } from '@/components/budget-card'
import { BrandImage, Icon, PolicyTile, policyTile, Status } from '@/components/ui'
import { WorkspacePage } from '@/components/workspace/shell'
import { acceptSponsorTransfer, createProgram, policyExplorerSuffix, proposeSponsorTransfer, registerFromRegistry } from '@/lib/actions'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import {
  CURRENT_RELEASE,
  explorerPath,
  formatAmount,
  formatBlocksDuration,
  hasEarmarks,
  hasMultiAsset,
  hasOpenFunding,
  knownPolicyKind,
  policyInfo,
  programPolicies,
  realms,
  shortenAddress,
  STATUS_LABELS,
  type ProgramRoles,
  type ProgramStatus,
  type Workspace,
} from '@/lib/budget'
import type { InboxItem, WalletInbox } from '@/lib/inbox'
import { Activity } from '../activity'
import { fundPeople, programAttention, rolesOf } from '../attention'
import { Address } from '../dialog'
import { DonorDirectoryPanel, DonorReceiptPanel } from '../earmarks'
import { PersonalFeedPanel } from '../follow-dialog'
import { HistoryPanel } from '../history'
import { useTreasuryRead } from '../read'
import { RolePreview } from '../role-preview'
import { LiveSpendingCheck } from '../spending-check'
import { EmptyState, Skeleton } from '../states'
import { ProgramUnavailable, useTreasury, workspacePath, type Team } from '../workspace'
import { AttentionList, NewRequestButton, PanelHeading, ProgramActions, ProgramMeta, ProgramPage, useNewRequest } from './common'
import { TeamMembers } from './teams'

/** How long the fund takes requests, in time. The exact blocks stay in the tooltip. Onyx reports an unset close
 * height as "0". */
function issuance(start: string, closed: string | undefined, end: string, height: string, status?: ProgramStatus) {
  if (status === 'draft' && end === '0') return <span>Starts when the fund opens</span>
  const closedEarly = closed && closed !== '0'
  const last = closedEarly ? closed : end
  const blocks = last === '0' ? `From block ${formatAmount(start)}` : `Blocks ${formatAmount(start)} to ${formatAmount(last)}`
  const text = closedEarly ? 'Closed early by the treasurer'
    : last === '0' ? 'No end date'
      : height !== '0' && BigInt(last) > BigInt(height) ? `For ${formatBlocksDuration((BigInt(last) - BigInt(height)).toString())} more`
        : height !== '0' ? 'Closed' : `Until block ${formatAmount(last)}`
  return <span title={blocks}>{text}</span>
}

/** The eyebrow on a program sub-page: the open program, since the title already names the page. */
function useProgramEyebrow() {
  const { program, id } = useTreasury()
  return program?.title || `Fund #${id}`
}

export function RequestsPage() {
  const { revision, address, roles, openItem, openRefund, openPolicy, href, program } = useTreasury()
  const eyebrow = useProgramEyebrow()
  const request = useNewRequest()
  return (
    <ProgramPage
      eyebrow={eyebrow}
      title="Requests"
      description="Every request for money, team by team. Open one to see who approved it, its receipt and whether it was paid."
      meta={<ProgramMeta />}
      actions={program?.status === 'active' ? (
        <>
          <Link href={href('/treasury/check')} className="button button-outline button-small">
            <Icon name="fileCheck" size={16} /> Check a spend
          </Link>
          {request && <NewRequestButton request={request} />}
        </>
      ) : undefined}
    >
      {(workspace) => (
        <section className="dashboard-panel activity-section" id="activity" aria-label="Requests by team">
          <Activity
            key={`${workspace.program.release}:${workspace.program.id}`}
            workspace={workspace}
            revision={revision}
            address={address}
            policy={roles}
            onItem={openItem}
            onRefund={openRefund}
            onPolicy={openPolicy}
          />
        </section>
      )}
    </ProgramPage>
  )
}

export function TransactionsPage() {
  const { revision, roles, inspect, href } = useTreasury()
  const eyebrow = useProgramEyebrow()
  return (
    <ProgramPage
      eyebrow={eyebrow}
      title="Transactions"
      description="Everything anyone signed on this fund, newest first, read from Onyx. Open a receipt to see exactly what moved."
      meta={<ProgramMeta />}
      loading="Reading transactions…"
    >
      {(workspace) => (
        <section className="dashboard-panel" aria-label="Fund transactions">
          <HistoryPanel
            program={workspace.program}
            revision={revision}
            roles={roles}
            onInspect={inspect}
            itemHref={(item) => href('/treasury/transactions', { lane: item.lane, item: item.id })}
          />
        </section>
      )}
    </ProgramPage>
  )
}

export function CheckPage() {
  const { revision } = useTreasury()
  const params = useSearchParams()
  const field = (key: string) => {
    const values = params.getAll(key)
    return values.length > 1 ? '' : values[0] ?? null
  }
  const amount = field('amount')
  const lane = field('checkLane')
  const eyebrow = useProgramEyebrow()
  return (
    <ProgramPage
      eyebrow={<>Spending check · {eyebrow}</>}
      title="Will it fit?"
      description="Try an amount before anyone asks for it. Onyx checks it against the team's limit per request, its budget for this period, what the shared fund has left and the emergency reserve, without signing anything."
      meta={<ProgramMeta />}
    >
      {(workspace) => (
        <LiveSpendingCheck
          key={JSON.stringify([workspace.program.release, workspace.program.id, amount, lane])}
          program={workspace.program}
          height={workspace.height}
          revision={revision}
          initialAmount={amount}
          initialLane={lane}
        />
      )}
    </ProgramPage>
  )
}

export function SettingsPage() {
  const { program, sponsorRealm, release, openProgram, openRefund, requestAction, signer, roles, href } = useTreasury()
  const sponsor = Boolean(program && signer === program.sponsor && !sponsorRealm)
  const eyebrow = useProgramEyebrow()
  return (
    <ProgramPage
      eyebrow={eyebrow}
      title="Fund settings"
      description={hasMultiAsset(release) && program?.govDelay && program.govDelay !== '0'
        ? hasEarmarks(release)
          ? 'The rules this fund was opened with. Budget, reserve, new-team and unfreeze changes wait out a safety delay, then anyone can apply them.'
          : 'The rules this fund was opened with. Budget and reserve changes wait out a safety delay, then anyone can apply them.'
        : 'The rules this fund was opened with.'}
      meta={<ProgramMeta />}
      actions={
        <button type="button" className={sponsor ? 'button button-small' : 'button button-outline button-small'} aria-haspopup="dialog" onClick={openProgram}>
          <Icon name="settings" size={16} /> {sponsor ? 'Manage fund' : 'Fund details'}
        </button>
      }
    >
      {(workspace) => {
        const current = workspace.program
        const unit = programAssetUnit(current)
        const floor = current.reserveFloor ?? '0'
        const refund = workspace.refund
        return (
          <div className="dash-stack">
            <div className="dash-settings-grid">
            <section className="dashboard-panel" aria-labelledby="settings-sponsor">
              <PanelHeading id="settings-sponsor" title="Treasurer">
                <a href={explorerPath(realms(release).treasury, current.id)} className="quiet-link" target="_blank" rel="noreferrer">
                  View on Onyx <Icon name="external" size={15} />
                </a>
              </PanelHeading>
              <dl className="dash-facts dash-facts-list">
                <div><dt>Address</dt><dd><Address address={current.sponsor} copyLabel="Copy treasurer address" short /></dd></div>
                {sponsorRealm && <div><dt>Acts through the DAO realm</dt><dd><a className="quiet-link mono" href={explorerPath(sponsorRealm)} target="_blank" rel="noreferrer">{sponsorRealm.replace(/^gno\.land/, '')}</a></dd></div>}
                {current.pendingSponsor && <div><dt>New treasurer, not yet accepted</dt><dd><Address address={current.pendingSponsor} copyLabel="Copy new treasurer address" short /></dd></div>}
                <div><dt>Status</dt><dd>{STATUS_LABELS[current.status]}{current.pruned ? ' · old records cleared' : ''}</dd></div>
                {refund && (
                  <div>
                    <dt>Leftover money</dt>
                    <dd className="dash-refund">
                      <CoinAmount value={refund.amount} unit={unit} />
                      <Status tone={refund.paid ? 'green' : 'violet'}>{refund.paid ? 'Collected' : 'Ready to collect'}</Status>
                      {signer && signer === refund.recipient && !refund.paid ? (
                        <button type="button" className="button button-small" aria-haspopup="dialog" onClick={openRefund}>
                          Collect leftover
                        </button>
                      ) : (
                        <button type="button" className="quiet-link" aria-haspopup="dialog" onClick={openRefund}>
                          Details
                        </button>
                      )}
                    </dd>
                  </div>
                )}
              </dl>
              {hasEarmarks(current.release) && (sponsor || (signer && current.pendingSponsor === signer)) && (
                <div className="dialog-shortcuts">
                  {signer && current.pendingSponsor === signer && (
                    <button
                      type="button"
                      className="button button-small"
                      aria-haspopup="dialog"
                      onClick={() => requestAction(acceptSponsorTransfer(current))}
                    >
                      Accept treasurer role
                    </button>
                  )}
                  {sponsor && (
                    <button
                      type="button"
                      className="button button-outline button-small"
                      aria-haspopup="dialog"
                      onClick={() => requestAction(proposeSponsorTransfer(current))}
                    >
                      Transfer treasurer role
                    </button>
                  )}
                </div>
              )}
              {hasOpenFunding(current.release) && signer && (
                <div className="dialog-shortcuts">
                  <button
                    type="button"
                    className="button button-outline button-small"
                    aria-haspopup="dialog"
                    onClick={() => requestAction(registerFromRegistry(current.release))}
                  >
                    Register grc20reg token
                  </button>
                </div>
              )}
            </section>
            <section className="dashboard-panel" aria-labelledby="settings-rules">
              <PanelHeading id="settings-rules" title="Money rules" />
              <dl className="dash-facts dash-facts-list">
                <div><dt>Currency</dt><dd className="mono" title={unit === 'ugnot' ? 'Stored on Onyx as ugnot (1 GNOT = 1,000,000 ugnot)' : undefined}>{unit === 'ugnot' ? 'GNOT' : current.assetSymbol ?? unit}</dd></div>
                <div>
                  <dt>Emergency reserve</dt>
                  <dd>
                    <CoinAmount value={floor} unit={unit} />
                    {current.pendingFloorETA && current.pendingFloorETA !== '0' && (
                      <small className="muted" title={`From block ${formatAmount(current.pendingFloorETA)}`}> Changing to {formatReadableAmount(current.pendingFloor ?? '0', unit)}</small>
                    )}
                  </dd>
                </div>
                <div><dt>Each budget period</dt><dd title={`${formatAmount(current.periodBlocks)} blocks`}>{formatBlocksDuration(current.periodBlocks)}</dd></div>
                <div><dt>Longest wait for a decision</dt><dd title={`${formatAmount(current.maxHoldBlocks)} blocks`}>{formatBlocksDuration(current.maxHoldBlocks)}</dd></div>
                <div><dt>Takes requests</dt><dd>{issuance(current.startHeight, current.issueClosedHeight, current.issueEndHeight, workspace.height, current.status)}</dd></div>
                {current.govDelay !== undefined && <div><dt>Safety delay on changes</dt><dd title={`${formatAmount(current.govDelay)} blocks`}>{current.govDelay === '0' ? 'None' : formatBlocksDuration(current.govDelay)}</dd></div>}
              </dl>
            </section>
            </div>
            <section className="dashboard-panel" aria-labelledby="settings-teams">
              <PanelHeading id="settings-teams" title="Team budgets" />
              <dl className="dash-facts dash-facts-list">
                {programPolicies(current).map((policy) => {
                  const info = policyInfo(policy.lane, roles[policy.lane]?.kind ?? knownPolicyKind(current.release, policy.lane, policy.path))
                  return (
                    <div key={policy.lane}>
                      <dt><Link className="quiet-link" href={href(`/treasury/teams/${encodeURIComponent(policy.lane)}`)}>{info.title}</Link></dt>
                      <dd>
                        Up to <span className="mono">{formatReadableAmount(policy.itemCap, unit)}</span> per request ·{' '}
                        <span className="mono">{formatReadableAmount(policy.periodCap, unit)}</span> per period
                        {policy.canBreachFloor ? ' · may use the emergency reserve' : ''}
                        {!policy.registered && ' · needs setting up'}
                        {policy.frozen && ' · frozen'}
                        {policy.retired && ' · retired'}
                        <small>
                          <a className="quiet-link" href={explorerPath(policy.path, policyExplorerSuffix(current, policy, policy.lane))} target="_blank" rel="noreferrer">
                            Team rules on Onyx <Icon name="external" size={14} />
                          </a>
                        </small>
                      </dd>
                    </div>
                  )
                })}
              </dl>
            </section>
          </div>
        )
      }}
    </ProgramPage>
  )
}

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
  const params = useSearchParams()
  const isV5 = hasEarmarks(release)
  const byParam = params.get('by')
  const [view, setView] = useState<MembersView>(
    byParam === 'donors' && isV5 ? 'donors' : byParam === 'person' ? 'person' : 'team',
  )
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
    setView(next)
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
              <button type="button" aria-pressed={view === 'donors'} onClick={() => show('donors')}>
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

function InboxItemList({
  items,
  currentFundId,
  currentRelease,
  showYouBadge,
  empty,
}: {
  items: InboxItem[]
  currentFundId: string
  currentRelease: string
  showYouBadge: boolean
  empty: ReactNode
}) {
  const { openItem, openRefund, openProgram, openPolicy } = useTreasury()
  if (items.length === 0) return <>{empty}</>
  return (
    <ul className="dash-attention-list">
      {items.map((entry) => {
        const sameFund = entry.fundId === currentFundId && entry.release === currentRelease
        const canOpenInline =
          sameFund &&
          ((entry.open === 'item' && Boolean(entry.teamLane && entry.itemId)) ||
            entry.open === 'refund' ||
            (entry.open === 'policy' && Boolean(entry.teamLane)) ||
            entry.open === 'program')
        const copy = (
          <>
            <span className="dash-attention-dot" aria-hidden />
            <span className="dash-attention-copy">
              <strong>
                {entry.title}
                <span className="dash-attention-fund"> · {entry.fundTitle}</span>
              </strong>
              <small>{entry.detail}</small>
            </span>
            {showYouBadge && entry.scope === 'you' && <span className="dash-yours">You</span>}
            <Icon name="arrow" size={15} className="dash-attention-arrow" />
          </>
        )
        if (canOpenInline) {
          const open = () => {
            if (entry.open === 'item' && entry.teamLane && entry.itemId) {
              openItem({ lane: entry.teamLane, id: entry.itemId })
            } else if (entry.open === 'refund') openRefund()
            else if (entry.open === 'policy' && entry.teamLane) openPolicy(entry.teamLane)
            else openProgram()
          }
          return (
            <li key={entry.key}>
              <button type="button" className="dash-attention-row" data-tone={entry.tone} aria-haspopup="dialog" onClick={open}>
                {copy}
              </button>
            </li>
          )
        }
        return (
          <li key={entry.key}>
            <Link href={entry.href} className="dash-attention-row" data-tone={entry.tone}>
              {copy}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

export function ForMePage() {
  const { program, workspace, teams, roles, signer, account, openWallet, openFollow, release, id, failure, revision, refresh, requestAction } = useTreasury()
  const inbox = useTreasuryRead<WalletInbox>(
    signer ? `view=inbox&release=${release}&address=${signer}&program=${id}` : null,
    revision,
    { keepStale: true },
  )
  if (!signer) {
    const waiting = workspace ? programAttention(workspace, teams, roles) : []
    return (
      <WorkspacePage eyebrow="For me" title="Waiting for you" description="Approvals, blocks and payments waiting for your wallet, in every fund it belongs to.">
        <div className="dash-stack">
          <div className="dashboard-panel dash-connect">
            <span className="dash-connect-mark"><BrandImage brand="adena" size={30} /></span>
            <div>
              <h2>{account ? 'Switch your wallet to Onyx' : 'Connect a wallet to see your work'}</h2>
              <p className="muted">
                Earmarked reads your roles from Onyx: treasurer, requester, approver, guardian or payee. Nothing is stored
                anywhere else.
              </p>
            </div>
            <button type="button" className="button" aria-haspopup="dialog" onClick={openWallet}>
              <BrandImage brand="adena" size={18} /> {account ? 'Switch to Onyx' : 'Connect Adena'}
            </button>
          </div>
          <div className="dash-overview-grid">
            <section className="dashboard-panel dash-attention" aria-labelledby="guest-waiting-title">
              <PanelHeading id="guest-waiting-title" title={program?.title ? `Waiting on ${program.title}` : 'Waiting on this fund'}>
                {waiting.length > 0 && <span className="dash-count">{waiting.length}</span>}
              </PanelHeading>
              {failure ? <ProgramUnavailable /> : !workspace ? <Skeleton label="Reading the fund…" /> : (
                <AttentionList
                  items={waiting}
                  limit={5}
                  empty={<EmptyState icon="check" title="Nothing is waiting on this fund." />}
                />
              )}
            </section>
            <section className="dashboard-panel" aria-labelledby="guest-try-title">
              <PanelHeading id="guest-try-title" title="No wallet yet?" />
              <ul className="dash-role-list">
                <li>
                  <span className="candy-tile candy-violet"><Icon name="flash" /></span>
                  <span>
                    <Link className="quiet-link fx-arrow" href="/treasury/playground">Watch the demo, then try every role <Icon name="arrow" size={15} /></Link>
                    <small>Ask, approve, block and collect in your browser. Nothing is sent to Onyx.</small>
                  </span>
                </li>
                <li>
                  <span className="candy-tile candy-green"><Icon name="shieldKey" /></span>
                  <span>
                    <Link className="quiet-link fx-arrow" href={workspacePath(release, id, '/treasury/members')}>See who does what <Icon name="arrow" size={15} /></Link>
                    <small>Every role in this fund, what it can sign, and why.</small>
                  </span>
                </li>
              </ul>
            </section>
          </div>
        </div>
      </WorkspacePage>
    )
  }
  const held = workspace ? rolesOf(signer, workspace, teams, roles) : []
  const needsYou = inbox.data?.needsYou ?? []
  const anyone = inbox.data?.anyone ?? []
  const walletFunds = inbox.data?.funds ?? []
  // Onyx names this wallet in no current fund: offer creating one instead of stranger fund actions.
  const firstFund = release === CURRENT_RELEASE && Boolean(inbox.data?.noFunds)
  return (
    <WorkspacePage
      eyebrow="For me"
      title="Waiting for you"
      description={<>Signed in as <span className="mono">{shortenAddress(signer)}</span>. Checked across all of your funds on Onyx.</>}
      actions={firstFund ? undefined : <ProgramActions />}
    >
      <div className="dash-stack">
        {firstFund && (
          <div className="dashboard-panel dash-connect">
            <span className="dash-connect-mark"><Icon name="layers" size={28} /></span>
            <div>
              <h2>You don&apos;t have a fund yet</h2>
              <p className="muted">
                No fund on Onyx names this wallet. Create one and you become its treasurer, or ask a treasurer to add you
                to a team. Until then you can look around {program?.title || `Fund #${id}`} as a guest.
              </p>
            </div>
            <button type="button" className="button" aria-haspopup="dialog" onClick={() => requestAction(createProgram(CURRENT_RELEASE))}>
              <Icon name="plus" size={18} /> Create a fund
            </button>
          </div>
        )}
        <section className="dashboard-panel dash-attention" aria-labelledby="mine-title">
          <PanelHeading id="mine-title" title="Needs you">
            {needsYou.length > 0 && <span className="dash-count">{needsYou.length}</span>}
          </PanelHeading>
          {inbox.error && !inbox.data ? (
            <EmptyState icon="alert" title="Could not load your inbox right now.">
              <p>{inbox.error}</p>
              <button type="button" className="button button-small" onClick={refresh}>
                <Icon name="refresh" size={15} /> Retry
              </button>
            </EmptyState>
          ) : !inbox.data ? (
            <Skeleton label="Checking your funds on Onyx…" />
          ) : (
            <>
              <InboxItemList
                items={needsYou}
                currentFundId={id}
                currentRelease={release}
                showYouBadge
                empty={
                  <EmptyState icon="check" title="Nothing needs your signature.">
                    <p>{walletFunds.length ? 'Nothing is waiting for your roles across your funds.' : 'Your wallet has no role in any fund yet.'}</p>
                  </EmptyState>
                }
              />
              {inbox.data.indexerError && (
                <p className="dash-rule muted">
                  The transaction index is temporarily unavailable, so only {program?.title || `Fund #${id}`} was checked.
                </p>
              )}
            </>
          )}
        </section>
        <section className="dashboard-panel dash-attention" aria-labelledby="anyone-title">
          <PanelHeading id="anyone-title" title="Anyone can do this">
            {anyone.length > 0 && <span className="dash-count">{anyone.length}</span>}
          </PanelHeading>
          <p className="dash-hint muted">
            Permissionless maintenance any wallet can run: finalize ready proposals, expire timed-out requests, sweep or return deposits, and apply ready changes.
          </p>
          {!inbox.data && !inbox.error ? (
            <Skeleton label="Checking maintenance duties…" />
          ) : (
            <InboxItemList
              items={anyone}
              currentFundId={id}
              currentRelease={release}
              showYouBadge={false}
              empty={<p className="muted">No open maintenance duties right now.</p>}
            />
          )}
        </section>
        <section className="dashboard-panel" aria-labelledby="programs-title">
          <PanelHeading id="programs-title" title={release === CURRENT_RELEASE ? 'Your funds' : `Your version ${release} funds`}>
            {walletFunds.length > 0 && <span className="dash-count">{walletFunds.length}</span>}
          </PanelHeading>
          {!inbox.data && !inbox.error ? (
            <Skeleton label="Finding your funds…" />
          ) : inbox.error && !inbox.data ? (
            <p className="muted">{inbox.error}</p>
          ) : walletFunds.length > 0 ? (
            <>
              <ul className="dash-program-list">
                {walletFunds.map((fund) => (
                  <li key={fund.id}>
                    <Link
                      className="dash-fund-row"
                      href={workspacePath(fund.release, fund.id, '/treasury')}
                      aria-current={fund.id === id ? 'true' : undefined}
                    >
                      <span className="dash-fund-copy">
                        <strong>
                          {fund.title}{' '}
                          <span className="mono muted">#{fund.id}</span>
                          {fund.id === id && <span className="dash-fund-open">Open</span>}
                        </strong>
                        <small>
                          {STATUS_LABELS[fund.status]}
                          {fund.roles.length > 0 && ` · ${fund.roles.map((r) => (r.team ? `${r.role} (${r.team})` : r.role)).join(', ')}`}
                        </small>
                      </span>
                      <span className="dash-fund-status">
                        {fund.error ? (
                          <Status tone="amber">Unavailable</Status>
                        ) : fund.needsYouCount > 0 ? (
                          <Status tone="violet">{fund.needsYouCount} waiting</Status>
                        ) : (
                          <span className="muted">Nothing waiting</span>
                        )}
                      </span>
                      <Icon name="arrow" size={15} className="dash-attention-arrow" />
                    </Link>
                  </li>
                ))}
              </ul>
              {inbox.data?.hasMoreFunds && (
                <p className="dash-rule muted">Showing your most recent funds on Onyx.</p>
              )}
            </>
          ) : (
            <p className="muted">{release === CURRENT_RELEASE ? 'No fund names this wallet yet.' : `No version ${release} fund names this wallet.`}</p>
          )}
        </section>
        <PersonalFeedPanel address={signer} release={release} onOpenGuide={openFollow} />
        {workspace && hasEarmarks(workspace.program.release) && (
          <DonorReceiptPanel
            program={workspace.program}
            teams={teams}
            donorAddress={signer}
            signer={signer}
            revision={revision}
            onAction={requestAction}
            title="Your contributions"
          />
        )}
        <section className="dashboard-panel" aria-labelledby="roles-title">
          <PanelHeading id="roles-title" title={program?.title ? `Your roles on ${program.title}` : 'Your roles here'} />
          {held.length ? (
            <ul className="dash-role-list">
              {held.map(({ role, team }) => (
                <li key={`${role}:${team?.lane ?? 'program'}`}>
                  {team ? <PolicyTile lane={team.lane} kind={team.kind} /> : <span className="candy-tile candy-green"><Icon name="bank" /></span>}
                  <span><strong>{role}</strong><small>{team ? team.title : 'Whole fund'}</small></span>
                </li>
              ))}
            </ul>
          ) : <p className="muted">No role in this fund. Payees find their payments under Requests.</p>}
        </section>
      </div>
    </WorkspacePage>
  )
}
