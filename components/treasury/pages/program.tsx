'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { CoinAmount } from '@/components/budget-card'
import { BrandImage, Icon, PolicyTile, Status } from '@/components/ui'
import { WorkspacePage } from '@/components/workspace/shell'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import {
  explorerPath,
  formatAmount,
  formatBlocksDuration,
  knownPolicyKind,
  policyInfo,
  programPolicies,
  realms,
  shortenAddress,
  STATUS_LABELS,
  type WalletPrograms,
} from '@/lib/budget'
import { Activity } from '../activity'
import { programAttention, rolesOf } from '../attention'
import { Address } from '../dialog'
import { HistoryPanel } from '../history'
import { useTreasuryRead } from '../read'
import { RolePreview } from '../role-preview'
import { Sandbox } from '../sandbox'
import { LiveSpendingCheck } from '../spending-check'
import { EmptyState, Skeleton } from '../states'
import { useTreasury, workspacePath } from '../workspace'
import { AttentionList, PanelHeading, ProgramActions, ProgramMeta, ProgramPage } from './common'
import { TeamMembers } from './teams'

/** The block range in which the program could reserve funds. Onyx reports an unset close height as "0". */
function issuance(start: string, closed: string | undefined, end: string) {
  const closedEarly = closed && closed !== '0'
  const last = closedEarly ? closed : end
  if (last === '0') return <>From block <span className="mono">{formatAmount(start)}</span>, open-ended</>
  return (
    <>
      Blocks <span className="mono">{formatAmount(start)}</span> to <span className="mono">{formatAmount(last)}</span>
      {closedEarly ? ' · closed by the sponsor' : ''}
    </>
  )
}

/** The eyebrow on a program sub-page: the open program, since the title already names the page. */
function useProgramEyebrow() {
  const { program, id } = useTreasury()
  return program?.title || `Program #${id}`
}

export function RequestsPage() {
  const { revision, address, roles, openItem, openRefund, openPolicy, href, program } = useTreasury()
  const eyebrow = useProgramEyebrow()
  return (
    <ProgramPage
      eyebrow={eyebrow}
      title="Requests"
      description="Every milestone, expense and proposal that reserved funds, by team. Open one to see its votes, evidence and payout."
      meta={<ProgramMeta />}
      actions={program?.status === 'active' ? (
        <Link href={href('/treasury/check')} className="button button-outline button-small">
          <Icon name="fileCheck" size={16} /> Check a spend
        </Link>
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
      description="Every signed call on this program, newest first, decoded from Onyx. Open a receipt to see the bank transfer and events."
      meta={<ProgramMeta />}
      loading="Reading transactions…"
    >
      {(workspace) => (
        <section className="dashboard-panel" aria-label="Program transactions">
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
      description="Check an amount against a team's item cap, its period budget, the shared balance and the reserve floor. Onyx runs the same check a reservation would, without signing anything."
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
  const { program, sponsorRealm, release, openProgram, openRefund, signer, roles, href } = useTreasury()
  const sponsor = Boolean(program && signer === program.sponsor && !sponsorRealm)
  const eyebrow = useProgramEyebrow()
  return (
    <ProgramPage
      eyebrow={eyebrow}
      title="Program settings"
      description="The rules this program was opened with. Sensitive changes on Treasury v4 wait out the governance delay before they apply."
      meta={<ProgramMeta />}
      actions={
        <button type="button" className={sponsor ? 'button button-small' : 'button button-outline button-small'} aria-haspopup="dialog" onClick={openProgram}>
          <Icon name="settings" size={16} /> {sponsor ? 'Manage program' : 'Program actions'}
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
              <PanelHeading id="settings-sponsor" title="Sponsor">
                <a href={explorerPath(realms(release).treasury, current.id)} className="quiet-link" target="_blank" rel="noreferrer">
                  View on Onyx <Icon name="external" size={15} />
                </a>
              </PanelHeading>
              <dl className="dash-facts dash-facts-list">
                <div><dt>Address</dt><dd><Address address={current.sponsor} copyLabel="Copy sponsor address" /></dd></div>
                {sponsorRealm && <div><dt>Sponsor realm</dt><dd><a className="quiet-link mono" href={explorerPath(sponsorRealm)} target="_blank" rel="noreferrer">{sponsorRealm.replace(/^gno\.land/, '')}</a></dd></div>}
                {current.pendingSponsor && <div><dt>Pending sponsor</dt><dd><Address address={current.pendingSponsor} copyLabel="Copy pending sponsor address" /></dd></div>}
                <div><dt>Status</dt><dd>{STATUS_LABELS[current.status]}{current.pruned ? ' · pruned' : ''}</dd></div>
                {refund && (
                  <div>
                    <dt>Sponsor refund</dt>
                    <dd className="dash-refund">
                      <CoinAmount value={refund.amount} unit={unit} />
                      <Status tone={refund.paid ? 'green' : 'violet'}>{refund.paid ? 'Withdrawn' : 'Ready to withdraw'}</Status>
                      {signer && signer === refund.recipient && !refund.paid ? (
                        <button type="button" className="button button-small" aria-haspopup="dialog" onClick={openRefund}>
                          Withdraw refund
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
            </section>
            <section className="dashboard-panel" aria-labelledby="settings-rules">
              <PanelHeading id="settings-rules" title="Funding rules" />
              <dl className="dash-facts dash-facts-list">
                <div><dt>Asset</dt><dd className="mono">{current.assetSymbol ?? unit}</dd></div>
                <div>
                  <dt>Protected reserve floor</dt>
                  <dd>
                    <CoinAmount value={floor} unit={unit} />
                    {current.pendingFloorETA && current.pendingFloorETA !== '0' && (
                      <small className="muted"> Queued: <span className="mono">{formatAmount(current.pendingFloor ?? '0')}</span> from block <span className="mono">{formatAmount(current.pendingFloorETA)}</span></small>
                    )}
                  </dd>
                </div>
                <div><dt>Period length</dt><dd>{formatBlocksDuration(current.periodBlocks)} · <span className="mono">{formatAmount(current.periodBlocks)}</span> blocks</dd></div>
                <div><dt>Longest hold</dt><dd>{formatBlocksDuration(current.maxHoldBlocks)} · <span className="mono">{formatAmount(current.maxHoldBlocks)}</span> blocks</dd></div>
                <div><dt>Issuance</dt><dd>{issuance(current.startHeight, current.issueClosedHeight, current.issueEndHeight)}</dd></div>
                {current.govDelay !== undefined && <div><dt>Governance delay</dt><dd>{current.govDelay === '0' ? 'None' : `${formatBlocksDuration(current.govDelay)} · ${formatAmount(current.govDelay)} blocks`}</dd></div>}
              </dl>
            </section>
            </div>
            <section className="dashboard-panel" aria-labelledby="settings-teams">
              <PanelHeading id="settings-teams" title="Team policies" />
              <dl className="dash-facts dash-facts-list">
                {programPolicies(current).map((policy) => {
                  const info = policyInfo(policy.lane, roles[policy.lane]?.kind ?? knownPolicyKind(current.release, policy.lane, policy.path))
                  return (
                    <div key={policy.lane}>
                      <dt><Link className="quiet-link" href={href(`/treasury/teams/${encodeURIComponent(policy.lane)}`)}>{info.title}</Link></dt>
                      <dd>
                        Item cap <span className="mono">{formatReadableAmount(policy.itemCap, unit)}</span> · period cap{' '}
                        <span className="mono">{formatReadableAmount(policy.periodCap, unit)}</span>
                        {policy.canBreachFloor ? ' · can draw on the reserve floor' : ''}
                        {!policy.registered && ' · setup needed'}
                        <small>
                          <a className="quiet-link" href={explorerPath(policy.path, current.id)} target="_blank" rel="noreferrer">
                            Policy contract on Onyx <Icon name="external" size={14} />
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

export function MembersPage() {
  const { program, teams, roles, rolesLoading, rolesError, workspace, signer, openProgram, openRefund, href } = useTreasury()
  const eyebrow = useProgramEyebrow()
  return (
    <ProgramPage
      eyebrow={eyebrow}
      title="Members and permissions"
      description="Who holds each role, and what every role can and cannot do. The realms enforce these rules on Onyx."
      meta={<ProgramMeta />}
    >
      {(current) => (
        <div className="dash-stack">
          <div className="dash-member-grid">
            <section className="dashboard-panel" aria-labelledby="members-sponsor">
              <div className="dashboard-heading">
                <h2 id="members-sponsor" className="dash-team-title"><span className="candy-tile candy-green"><Icon name="bank" /></span>Program</h2>
              </div>
              <dl className="dash-members">
                <div className="dash-member" data-you={current.program.sponsor === signer || undefined}>
                  <dt>
                    <strong>Sponsor</strong>
                    {current.program.sponsor === signer && <span className="dash-yours">You</span>}
                    <small>Funds the program, assigns roles and withdraws the refund</small>
                  </dt>
                  <dd><Address address={current.program.sponsor} copyLabel="Copy sponsor address" short /></dd>
                </div>
              </dl>
              <p className="dash-rule muted">
                {program?.release === '4'
                  ? 'Anyone can add funds to an active program. Sensitive changes wait out the governance delay.'
                  : 'Only the sponsor can fund this program or change its policies.'}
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

export function ForMePage() {
  const { program, workspace, teams, roles, signer, account, openWallet, release, id, failure } = useTreasury()
  const programs = useTreasuryRead<WalletPrograms>(
    signer ? `view=wallet-programs&release=${release}&address=${signer}` : null,
  )
  if (!signer) {
    const waiting = workspace ? programAttention(workspace, teams, roles) : []
    return (
      <WorkspacePage eyebrow="For me" title="Waiting for you" description="Votes, decisions, vetoes and withdrawals that your wallet can sign, across the programs it belongs to.">
        <div className="dash-stack">
          <div className="dashboard-panel dash-connect">
            <span className="dash-connect-mark"><BrandImage brand="adena" size={30} /></span>
            <div>
              <h2>{account ? 'Switch your wallet to Onyx' : 'Connect a wallet to see your work'}</h2>
              <p className="muted">
                Earmarked reads your roles from Onyx: sponsor, coordinator, reviewer, clerk, finance officer, proposer, guardian
                or recipient. Nothing is stored anywhere else.
              </p>
            </div>
            <button type="button" className="button" aria-haspopup="dialog" onClick={openWallet}>
              <BrandImage brand="adena" size={18} /> {account ? 'Switch to Onyx' : 'Connect Adena'}
            </button>
          </div>
          <div className="dash-overview-grid">
            <section className="dashboard-panel dash-attention" aria-labelledby="guest-waiting-title">
              <PanelHeading id="guest-waiting-title" title={program?.title ? `Waiting on ${program.title}` : 'Waiting on this program'}>
                {waiting.length > 0 && <span className="dash-count">{waiting.length}</span>}
              </PanelHeading>
              {failure ? <p className="muted">This program can&apos;t be read right now.</p> : !workspace ? <Skeleton label="Reading the program…" /> : (
                <AttentionList
                  items={waiting}
                  limit={5}
                  empty={<EmptyState icon="check" title="Nothing is waiting on this program." />}
                />
              )}
            </section>
            <section className="dashboard-panel" aria-labelledby="guest-try-title">
              <PanelHeading id="guest-try-title" title="No wallet yet?" />
              <ul className="dash-role-list">
                <li>
                  <span className="candy-tile candy-violet"><Icon name="flash" /></span>
                  <span>
                    <Link className="quiet-link fx-arrow" href="/treasury/playground">Try every role in the playground <Icon name="arrow" size={15} /></Link>
                    <small>Submit, vote, veto and withdraw in your browser. Nothing is sent to Onyx.</small>
                  </span>
                </li>
                <li>
                  <span className="candy-tile candy-green"><Icon name="shieldKey" /></span>
                  <span>
                    <Link className="quiet-link fx-arrow" href={workspacePath(release, id, '/treasury/members')}>Preview permissions by role <Icon name="arrow" size={15} /></Link>
                    <small>See what each role on this program can sign, and why.</small>
                  </span>
                </li>
              </ul>
            </section>
          </div>
        </div>
      </WorkspacePage>
    )
  }
  const attention = workspace ? programAttention(workspace, teams, roles, signer).filter((entry) => entry.yours) : []
  const held = workspace ? rolesOf(signer, workspace, teams, roles) : []
  const otherPrograms = (programs.data?.ids ?? []).filter((value) => value !== id)
  return (
    <WorkspacePage
      eyebrow="For me"
      title="Waiting for you"
      description={<>Signed in as <span className="mono">{shortenAddress(signer)}</span>. Everything here is read from Onyx.</>}
      actions={<ProgramActions />}
    >
      <div className="dash-stack">
        <section className="dashboard-panel" aria-labelledby="mine-title">
          <PanelHeading id="mine-title" title={program?.title ? `On ${program.title}` : 'On this program'} />
          {failure ? <p className="muted">This program can&apos;t be read right now.</p> : !workspace ? <Skeleton label="Reading the program…" /> : (
            <AttentionList
              items={attention}
              empty={
                <EmptyState icon="check" title="Nothing needs your signature here.">
                  <p>{held.length ? 'Your roles on this program have nothing waiting.' : 'Your wallet holds no role on this program.'}</p>
                </EmptyState>
              }
            />
          )}
        </section>
        <div className="dash-overview-grid">
          <section className="dashboard-panel" aria-labelledby="roles-title">
            <PanelHeading id="roles-title" title="Your roles here" />
            {held.length ? (
              <ul className="dash-role-list">
                {held.map(({ role, team }) => (
                  <li key={`${role}:${team?.lane ?? 'program'}`}>
                    {team ? <PolicyTile lane={team.lane} kind={team.kind} /> : <span className="candy-tile candy-green"><Icon name="bank" /></span>}
                    <span><strong>{role}</strong><small>{team ? team.title : 'Whole program'}</small></span>
                  </li>
                ))}
              </ul>
            ) : <p className="muted">No role on this program. Recipients see their payments under Requests.</p>}
          </section>
          <section className="dashboard-panel" aria-labelledby="programs-title">
            <PanelHeading id="programs-title" title={`Your programs on Treasury v${release}`} />
            {programs.loading ? <Skeleton label="Finding your programs…" /> : programs.error ? (
              <p className="muted">{programs.error}</p>
            ) : otherPrograms.length ? (
              <ul className="dash-program-list">
                {otherPrograms.map((value) => (
                  <li key={value}>
                    <Link className="quiet-link fx-arrow" href={workspacePath(release, value, '/treasury/for-me')}>
                      Program <span className="mono">#{value}</span> <Icon name="arrow" size={15} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="muted">No other program on v{release} names this wallet.</p>}
          </section>
        </div>
      </div>
    </WorkspacePage>
  )
}

export function PlaygroundPage() {
  return (
    <WorkspacePage
      eyebrow="Resources · Local simulation"
      title="Playground"
      description="Try three spending teams on one 1.00 GNOT fund. Switch roles to submit, review, challenge or withdraw. Everything runs in your browser under the treasury.gno v3 rules, with no wallet and nothing sent to Onyx."
    >
      <Sandbox intro={false} />
    </WorkspacePage>
  )
}
