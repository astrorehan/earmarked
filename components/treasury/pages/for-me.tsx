'use client'

import Link from 'next/link'
import { type ReactNode } from 'react'
import { BrandImage, Icon, PolicyTile, Status } from '@/components/ui'
import { WorkspacePage } from '@/components/workspace/shell'
import { createProgram } from '@/lib/actions'
import { TESTNET_RELEASE, releasePlace, hasOpenFunding, chainName, CURRENT_RELEASE, hasEarmarks, shortenAddress, STATUS_LABELS } from '@/lib/budget'
import type { InboxItem } from '@/lib/inbox'
import { itemQuery } from '@/lib/treasury-queries'
import { programAttention, rolesOf } from '../attention'
import { DonorReceiptPanel } from '../earmarks'
import { PersonalFeedPanel } from '../follow-dialog'
import { prepareOnIntent } from '../read'
import { EmptyState, Skeleton } from '../states'
import { ProgramUnavailable, useTreasury, workspacePath } from '../workspace'
import { AttentionList, PanelHeading, ProgramActions } from './common'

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
  const { openItem, openRefund, openProgram, openPolicy, id, release } = useTreasury()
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
          const item = entry.open === 'item' && entry.teamLane && entry.itemId
            ? { lane: entry.teamLane, id: entry.itemId }
            : undefined
          const open = () => {
            if (item) openItem(item)
            else if (entry.open === 'refund') openRefund()
            else if (entry.open === 'policy' && entry.teamLane) openPolicy(entry.teamLane)
            else openProgram()
          }
          return (
            <li key={entry.key}>
              <button
                type="button"
                className="dash-attention-row"
                data-tone={entry.tone}
                aria-haspopup="dialog"
                onClick={open}
                {...item && prepareOnIntent(itemQuery({ id, release }, item))}
              >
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
  const { program, workspace, teams, roles, signer, account, openWallet, openFollow, release, id, failure, inbox, revision, refresh, requestAction } = useTreasury()
  if (!signer) {
    const waiting = workspace ? programAttention(workspace, teams, roles) : []
    return (
      <WorkspacePage eyebrow="For me" title="Waiting for you" description="Approvals, blocks and payments waiting for your wallet, in every fund it belongs to.">
        <div className="dash-stack">
          <div className="dashboard-panel dash-connect">
            <span className="dash-connect-mark"><BrandImage brand="adena" size={30} /></span>
            <div>
              <h2>{account ? `Switch your wallet to ${chainName(release)}` : 'Connect a wallet to see your work'}</h2>
              <p className="muted">
                Earmarked reads your roles from {chainName(release)}: treasurer, requester, approver, guardian or payee. Nothing is stored
                anywhere else.
              </p>
            </div>
            <button type="button" className="button" aria-haspopup="dialog" onClick={openWallet}>
              <BrandImage brand="adena" size={18} /> {account ? `Switch to ${chainName(release)}` : 'Connect Adena'}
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
                    <small>Ask, approve, block and collect in your browser. Nothing is sent to the chain.</small>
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
  // The chain names this wallet in no current fund: offer creating one instead of stranger fund actions.
  const firstFund = hasOpenFunding(release) && Boolean(inbox.data?.noFunds)
  return (
    <WorkspacePage
      eyebrow="For me"
      title="Waiting for you"
      description={<>Signed in as <span className="mono">{shortenAddress(signer)}</span>. Checked across all of your funds on {releasePlace(release)}.</>}
      actions={firstFund ? undefined : <ProgramActions />}
    >
      <div className="dash-stack">
        {firstFund && (
          <div className="dashboard-panel dash-connect">
            <span className="dash-connect-mark"><Icon name="layers" size={28} /></span>
            <div>
              <h2>You don&apos;t have a fund yet</h2>
              <p className="muted">
                No fund on {chainName(release)} names this wallet. Create one and you become its treasurer, or ask a treasurer to add you
                to a team. Until then you can look around {program?.title || `Fund #${id}`} as a guest.
              </p>
            </div>
            <button type="button" className="button" aria-haspopup="dialog" onClick={() => requestAction(createProgram(hasOpenFunding(release) ? release : CURRENT_RELEASE))}>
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
            <Skeleton label={`Checking your funds on ${chainName(release)}…`} />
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
          <PanelHeading id="programs-title" title={release === CURRENT_RELEASE || release === TESTNET_RELEASE ? 'Your funds' : `Your version ${release} funds`}>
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
                <p className="dash-rule muted">Showing your most recent funds on {chainName(release)}.</p>
              )}
            </>
          ) : (
            <p className="muted">{release === CURRENT_RELEASE || release === TESTNET_RELEASE ? 'No fund names this wallet yet.' : `No version ${release} fund names this wallet.`}</p>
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
