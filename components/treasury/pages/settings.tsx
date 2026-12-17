'use client'

import Link from 'next/link'
import { CoinAmount } from '@/components/budget-card'
import { Icon, Status } from '@/components/ui'
import {
  acceptSponsorTransfer,
  policyExplorerSuffix,
  proposeSponsorTransfer,
  registerFromRegistry,
} from '@/lib/actions'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import {
  chainName,
  type Release,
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
  STATUS_LABELS,
  type ProgramStatus,
} from '@/lib/budget'
import { Address } from '../dialog'
import { useTreasury, type Team } from '../workspace'
import { PanelHeading, ProgramMeta, ProgramPage, useProgramEyebrow } from './common'

/** How long the fund takes requests, in time. The exact blocks stay in the tooltip. Onyx reports an unset close
 * height as "0". */
function issuance(start: string, closed: string | undefined, end: string, height: string, release: Release, status?: ProgramStatus) {
  if (status === 'draft' && end === '0') return <span>Starts when the fund opens</span>
  const closedEarly = closed && closed !== '0'
  const last = closedEarly ? closed : end
  const blocks = last === '0' ? `From block ${formatAmount(start)}` : `Blocks ${formatAmount(start)} to ${formatAmount(last)}`
  const text = closedEarly ? 'Closed early by the treasurer'
    : last === '0' ? 'No end date'
      : height !== '0' && BigInt(last) > BigInt(height) ? `For ${formatBlocksDuration((BigInt(last) - BigInt(height)).toString(), release)} more`
        : height !== '0' ? 'Closed' : `Until block ${formatAmount(last)}`
  return <span title={blocks}>{text}</span>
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
                <a href={explorerPath(release, realms(release).treasury, current.id)} className="quiet-link" target="_blank" rel="noreferrer">
                  View on {chainName(current.release)} <Icon name="external" size={15} />
                </a>
              </PanelHeading>
              <dl className="dash-facts dash-facts-list">
                <div><dt>Address</dt><dd><Address address={current.sponsor} copyLabel="Copy treasurer address" short /></dd></div>
                {sponsorRealm && <div><dt>Acts through the DAO realm</dt><dd><a className="quiet-link mono" href={explorerPath(current.release, sponsorRealm)} target="_blank" rel="noreferrer">{sponsorRealm.replace(/^gno\.land/, '')}</a></dd></div>}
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
                <div><dt>Currency</dt><dd className="mono" title={unit === 'ugnot' ? 'Stored on chain as ugnot (1 GNOT = 1,000,000 ugnot)' : undefined}>{unit === 'ugnot' ? 'GNOT' : current.assetSymbol ?? unit}</dd></div>
                <div>
                  <dt>Emergency reserve</dt>
                  <dd>
                    <CoinAmount value={floor} unit={unit} />
                    {current.pendingFloorETA && current.pendingFloorETA !== '0' && (
                      <small className="muted" title={`From block ${formatAmount(current.pendingFloorETA)}`}> Changing to {formatReadableAmount(current.pendingFloor ?? '0', unit)}</small>
                    )}
                  </dd>
                </div>
                <div><dt>Each budget period</dt><dd title={`${formatAmount(current.periodBlocks)} blocks`}>{formatBlocksDuration(current.periodBlocks, current.release)}</dd></div>
                <div><dt>Longest wait for a decision</dt><dd title={`${formatAmount(current.maxHoldBlocks)} blocks`}>{formatBlocksDuration(current.maxHoldBlocks, current.release)}</dd></div>
                <div><dt>Takes requests</dt><dd>{issuance(current.startHeight, current.issueClosedHeight, current.issueEndHeight, workspace.height, current.release, current.status)}</dd></div>
                {current.govDelay !== undefined && <div><dt>Safety delay on changes</dt><dd title={`${formatAmount(current.govDelay)} blocks`}>{current.govDelay === '0' ? 'None' : formatBlocksDuration(current.govDelay, current.release)}</dd></div>}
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
                          <a className="quiet-link" href={explorerPath(current.release, policy.path, policyExplorerSuffix(current, policy, policy.lane))} target="_blank" rel="noreferrer">
                            Team rules on {chainName(current.release)} <Icon name="external" size={14} />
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
