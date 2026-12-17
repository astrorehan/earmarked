'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CoinAmount } from '@/components/budget-card'
import { Icon, PolicyTile, Status } from '@/components/ui'
import { fundProgram, redeemStake, type Action } from '@/lib/actions'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import {
  chainName,
  explorerPath,
  formatAmount,
  hasEarmarks,
  hasOpenFunding,
  isExitWindowOpen,
  policyInfo,
  programPolicies,
  realms,
  shortenAddress,
  type Bucket,
  type DonorListPage,
  type DonorReceipt,
  type Policy,
  type Program,
  type ProgramStatus,
  type Release,
  type Stake,
  type Workspace,
} from '@/lib/budget'
import { donorsQuery } from '@/lib/treasury-queries'
import { isAddress } from '@/lib/wallet'
import { DepositAddressesPanel } from './deposit-addresses'
import { Address } from './dialog'
import { useTreasuryRead } from './read'
import { EmptyState, Skeleton } from './states'
import type { Team } from './workspace'

function bucketLabel(earmark: string, teams?: Team[]) {
  if (!earmark) return 'General fund'
  return teams?.find((team) => team.lane === earmark)?.title ?? policyInfo(earmark).title
}

function formatShare(shareBps: number) {
  return `${(shareBps / 100).toFixed(2)}%`
}

export function PolicyTags({
  policy,
  height,
  status = 'active',
  release = '5',
}: {
  policy: Policy
  height: string
  status?: ProgramStatus
  release?: Release
}) {
  const exitOpen = hasEarmarks(release) && isExitWindowOpen(policy, status)
  const capsReady = Boolean(exitOpen && height !== '0' && BigInt(height) >= BigInt(policy.pendingCapsETA!))
  const unfreezeQueued = Boolean(policy.frozen && policy.pendingUnfreezeETA && policy.pendingUnfreezeETA !== '0')
  if (!policy.frozen && !policy.retired && !exitOpen) return null
  return (
    <span className="earmark-tags">
      {policy.frozen && <Status tone="red">Frozen</Status>}
      {unfreezeQueued && (
        <Status tone="amber">Unfreeze queued · block {formatAmount(policy.pendingUnfreezeETA!)}</Status>
      )}
      {policy.retired && <Status tone="muted">Retired</Status>}
      {exitOpen && (
        <Status tone="amber">
          {capsReady
            ? 'Exit window · ready to apply'
            : `Exit window · until block ${formatAmount(policy.pendingCapsETA!)}`}
        </Status>
      )}
    </span>
  )
}

export function EarmarksPanel({
  workspace,
  teams,
  signer,
  href,
  onAction,
}: {
  workspace: Workspace
  teams: Team[]
  signer?: string
  href: (path?: string, extra?: Record<string, string>) => string
  onAction: (action: Action) => void
}) {
  const { program, height } = workspace
  if (!hasEarmarks(program.release) || !program.general) return null
  const unit = programAssetUnit(program)
  const policies = programPolicies(program)
  const active = program.status === 'active'
  const buckets: { key: string; title: string; bucket: Bucket; team?: Team; policy?: Policy }[] = [
    { key: '', title: 'General fund', bucket: program.general },
    ...policies.flatMap((policy) => {
      if (!policy.earmark) return []
      const team = teams.find((entry) => entry.lane === policy.lane)
      return [{ key: policy.lane, title: team?.title ?? policyInfo(policy.lane).title, bucket: policy.earmark, team, policy }]
    }),
  ]

  return (
    <section className="dashboard-panel" aria-labelledby="earmarks-title">
      <div className="dashboard-heading">
        <h2 id="earmarks-title">Earmarks</h2>
        <div className="earmark-actions">
          {hasOpenFunding(program.release) && (
            <Link href={`${href('/treasury/members', { by: 'donors' })}#deposit-addresses`} className="quiet-link fx-arrow">
              Deposit addresses <Icon name="arrow" size={15} />
            </Link>
          )}
          <Link href={href('/treasury/members', { by: 'donors' })} className="quiet-link fx-arrow">
            Donor receipts <Icon name="arrow" size={15} />
          </Link>
        </div>
      </div>
      <p className="dash-hint muted">
        Money earmarked for a team can only be spent by that team. Unspent money goes back pro rata to the people who gave it.
      </p>
      <div className="earmark-list">
        {buckets.map(({ key, title, bucket, team, policy }) => (
          <div key={key || 'general'} className="earmark-row">
            <div className="earmark-identity">
              {team ? <PolicyTile lane={team.lane} kind={team.kind} /> : (
                <span className="candy-tile candy-green"><Icon name="bank" /></span>
              )}
              <div className="earmark-title">
                <div className="earmark-title-line">
                  <strong>{title}</strong>
                  {policy && <PolicyTags policy={policy} height={height} status={program.status} release={program.release} />}
                  {bucket.redeemable && <Status tone="green">Redeemable</Status>}
                </div>
                <small className="muted">
                  {bucket.donors} {bucket.donors === 1 ? 'donor' : 'donors'}
                  {bucket.lapsed !== '0' && ` · ${formatReadableAmount(bucket.lapsed, unit)} lapsed to general`}
                </small>
              </div>
            </div>
            <dl className="earmark-metrics">
              <div>
                <dt>Free</dt>
                <dd><CoinAmount value={bucket.balance.available} unit={unit} /></dd>
              </div>
              <div>
                <dt>Contributions</dt>
                <dd><CoinAmount value={bucket.contributed} unit={unit} /></dd>
              </div>
            </dl>
            <div className="earmark-actions">
              {active && signer && !policy?.retired && !(policy && isExitWindowOpen(policy, program.status)) && (
                <button
                  type="button"
                  className="button button-small button-outline"
                  aria-haspopup="dialog"
                  onClick={() => onAction(fundProgram(program, key))}
                >
                  Add money
                </button>
              )}
              <Link
                href={href('/treasury/members', { by: 'donors', earmark: key || 'general' })}
                className="quiet-link"
              >
                Donors <Icon name="arrow" size={14} />
              </Link>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

export function TeamEarmarkSummary({
  program,
  policy,
  height,
  signer,
  href,
  onAction,
}: {
  program: Program
  policy: Policy
  height: string
  signer?: string
  href: (path?: string, extra?: Record<string, string>) => string
  onAction: (action: Action) => void
}) {
  if (!hasEarmarks(program.release) || !policy.earmark) return null
  const unit = programAssetUnit(program)
  const earmark = policy.earmark
  const general = program.general
  const lane = policy.lane ?? ''
  return (
    <section className="dashboard-panel" aria-labelledby="team-earmark-title">
      <div className="dashboard-heading">
        <h2 id="team-earmark-title">Team earmark</h2>
        <div className="earmark-actions">
          <PolicyTags policy={policy} height={height} status={program.status} release={program.release} />
          {earmark.redeemable && <Status tone="green">Redeemable</Status>}
        </div>
      </div>
      <dl className="dash-facts">
        <div>
          <dt>Earmarked free money</dt>
          <dd><CoinAmount value={earmark.balance.available} unit={unit} /></dd>
        </div>
        <div>
          <dt>Live contributions</dt>
          <dd><CoinAmount value={earmark.contributed} unit={unit} /></dd>
        </div>
        <div>
          <dt>Earmark donors</dt>
          <dd>{earmark.donors} {earmark.donors === 1 ? 'donor' : 'donors'}</dd>
        </div>
        {general && (
          <div>
            <dt>General fund free</dt>
            <dd><CoinAmount value={general.balance.available} unit={unit} /></dd>
          </div>
        )}
        {earmark.refunded !== '0' && (
          <div>
            <dt>Redeemed so far</dt>
            <dd><CoinAmount value={earmark.refunded} unit={unit} /></dd>
          </div>
        )}
        {earmark.lapsed !== '0' && (
          <div>
            <dt>Lapsed to general</dt>
            <dd><CoinAmount value={earmark.lapsed} unit={unit} /></dd>
          </div>
        )}
      </dl>
      <p className="dash-rule muted">
        Requests spend this team&apos;s earmarked money first, then draw from the general fund. The emergency reserve protects the general fund only.
      </p>
      <div className="dialog-shortcuts">
        {program.status === 'active' && !policy.retired && !isExitWindowOpen(policy, program.status) && signer && (
          <button
            type="button"
            className="button button-small button-outline"
            aria-haspopup="dialog"
            onClick={() => onAction(fundProgram(program, lane))}
          >
            <Icon name="wallet" size={15} /> Add earmarked money
          </button>
        )}
        <Link
          href={href('/treasury/members', { by: 'donors', earmark: lane })}
          className="quiet-link fx-arrow"
        >
          View earmark donors <Icon name="arrow" size={14} />
        </Link>
      </div>
    </section>
  )
}

/** Redeeming is worth a transaction only when Onyx would pay something back. */
export function canRedeemStake(stake: Pick<Stake, 'redeemable' | 'contributed' | 'estimate'>): boolean {
  return stake.redeemable && stake.contributed !== '0' && stake.estimate !== '0'
}

export function stakeStatus(
  stake: Stake,
  program: Pick<Program, 'status'>,
  policy?: Pick<Policy, 'retired' | 'pendingCapsETA' | 'earmark'>,
): { label: string; tone: 'green' | 'muted' } {
  // A closed bucket reports redeemable while any refund is left, even when this stake's share rounds to 0.
  if (canRedeemStake(stake)) return { label: 'Redeemable now', tone: 'green' }
  if (stake.contributed === '0' && stake.redeemed !== '0') return { label: 'Redeemed', tone: 'muted' }
  const inRedeemState =
    program.status === 'closed' ||
    Boolean(stake.earmark && (policy?.retired || isExitWindowOpen(policy ?? {}, program.status)))
  if (inRedeemState) {
    const holds = Boolean(
      program.status !== 'closed' && policy?.earmark && policy.earmark.balance.reserved !== '0',
    )
    return { label: holds ? 'Waiting on holds' : 'Nothing left', tone: 'muted' }
  }
  return { label: 'Active', tone: 'muted' }
}

export function DonorReceiptPanel({
  program,
  teams,
  donorAddress,
  signer,
  revision,
  onAction,
  title = 'Donor receipt',
  compact = false,
}: {
  program: Program
  teams: Team[]
  donorAddress: string
  signer?: string
  revision: number
  onAction: (action: Action) => void
  title?: string
  compact?: boolean
}) {
  const [copied, setCopied] = useState(false)
  const valid = hasEarmarks(program.release) && isAddress(donorAddress)
  const { data, loading, error } = useTreasuryRead<DonorReceipt>(
    valid ? `view=donor&release=${program.release}&program=${program.id}&address=${donorAddress}` : null,
    revision,
    { remember: true },
  )
  if (!valid) return null
  const unit = programAssetUnit(program)
  const isOwner = Boolean(signer && signer === donorAddress)
  const sharePath = `/treasury/members?${new URLSearchParams({
    program: program.id,
    release: program.release,
    by: 'donors',
    donor: donorAddress,
  })}`

  async function copyReceiptLink() {
    try {
      await navigator.clipboard.writeText(new URL(sharePath, window.location.origin).href)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  const stakes = data?.stakes ?? []
  if (compact && !loading && !error && stakes.length === 0) return null

  return (
    <section className="dashboard-panel" aria-labelledby={`donor-receipt-${donorAddress}`}>
      <div className="dashboard-heading">
        <h2 id={`donor-receipt-${donorAddress}`}>{title}</h2>
        <button type="button" className="quiet-link" onClick={() => void copyReceiptLink()}>
          <Icon name="copy" size={14} /> {copied ? 'Receipt link copied' : 'Share receipt'}
        </button>
      </div>
      {!compact && (
        <div className="earmark-donor-head">
          <Address address={donorAddress} copyLabel="Copy donor address" short />
          {isOwner && <span className="dash-yours">You</span>}
          {hasOpenFunding(program.release) && (
            <a
              className="quiet-link"
              href={explorerPath(program.release, realms(program.release).treasury, `${program.id}/donor/${donorAddress}`)}
              target="_blank"
              rel="noreferrer"
            >
              Donor page on {chainName(program.release)} <Icon name="external" size={14} />
            </a>
          )}
        </div>
      )}
      {loading && !data && <Skeleton label="Reading contributions…" />}
      {error && <p className="form-error" role="alert">{error}</p>}
      {data && stakes.length === 0 && (
        <EmptyState icon="wallet" title="No contributions recorded.">
          <p>{isOwner ? 'This wallet has not put money into this fund yet.' : 'This address has no contributions in this fund.'}</p>
        </EmptyState>
      )}
      {stakes.length > 0 && (
        <ul className="stake-list">
          {stakes.map((stake: Stake) => {
            const label = bucketLabel(stake.earmark, teams)
            const canRedeem = isOwner && canRedeemStake(stake)
            // A retired team's earmark opens for early exits only after its last hold is decided.
            const policy = stake.earmark ? programPolicies(program).find((item) => item.lane === stake.earmark) : undefined
            const waitingOnHolds = Boolean(
              program.status !== 'closed' && !stake.redeemable && stake.contributed !== '0' &&
              policy?.retired && policy.earmark && policy.earmark.balance.reserved !== '0',
            )
            const status = stakeStatus(stake, program, policy)
            return (
              <li key={stake.earmark || 'general'} className="stake-row">
                <div className="stake-head">
                  <strong>{label}</strong>
                  <Status tone={status.tone}>{status.label}</Status>
                </div>
                <dl className="stake-metrics">
                  <div>
                    <dt>Contributed</dt>
                    <dd><CoinAmount value={stake.contributed} unit={unit} /></dd>
                  </div>
                  <div>
                    <dt>Share</dt>
                    <dd className="mono">{formatShare(stake.shareBps)}</dd>
                  </div>
                  <div>
                    <dt>Estimated payout</dt>
                    {/* The chain estimates only what Redeem pays now, which is 0 until the bucket opens for refunds. */}
                    <dd>{status.label === 'Active' ? <span className="muted">Set at close</span> : <CoinAmount value={stake.estimate} unit={unit} />}</dd>
                  </div>
                  <div>
                    <dt>Redeemed</dt>
                    <dd><CoinAmount value={stake.redeemed} unit={unit} /></dd>
                  </div>
                </dl>
                {waitingOnHolds && (
                  <p className="muted">
                    This team is retired, but some of its money is still on hold. Donors can redeem once those requests are decided or expire.
                  </p>
                )}
                {canRedeem && (
                  <button
                    type="button"
                    className="button button-small"
                    aria-haspopup="dialog"
                    onClick={() => onAction(redeemStake(program, stake.earmark, stake.estimate))}
                  >
                    <Icon name="wallet" size={15} /> Redeem
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function DonorDirectoryPanel({
  program,
  teams,
  initialEarmark,
  initialDonor,
  signer,
  revision,
  onAction,
  onSelectDonor,
  onSelectEarmark,
}: {
  program: Program
  teams: Team[]
  initialEarmark: string
  initialDonor: string
  signer?: string
  revision: number
  onAction: (action: Action) => void
  onSelectDonor: (address: string) => void
  onSelectEarmark: (earmark: string) => void
}) {
  const [earmark, setEarmark] = useState(initialEarmark === 'general' ? '' : initialEarmark)
  const [pages, setPages] = useState([0])
  const [donorInput, setDonorInput] = useState(initialDonor || signer || '')
  const [lookupDonor, setLookupDonor] = useState(initialDonor || signer || '')
  const [lookupError, setLookupError] = useState('')
  const receiptRef = useRef<HTMLDivElement>(null)
  const scrolledDonor = useRef('')
  const hasSharedDonor = isAddress(initialDonor)

  useEffect(() => {
    if (!isAddress(initialDonor)) return
    setDonorInput(initialDonor)
    setLookupDonor(initialDonor)
    setLookupError('')
  }, [initialDonor])

  useEffect(() => {
    if (!hasSharedDonor || scrolledDonor.current === initialDonor) return
    scrolledDonor.current = initialDonor
    const node = receiptRef.current
    if (node && typeof node.scrollIntoView === 'function') {
      const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      node.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })
    }
  }, [hasSharedDonor, initialDonor, lookupDonor])

  const offset = pages.at(-1)!
  const unit = programAssetUnit(program)
  const { data, loading, error } = useTreasuryRead<DonorListPage>(
    hasEarmarks(program.release)
      ? donorsQuery(program, earmark, offset)
      : null,
    revision,
    { remember: true },
  )

  const bucketOptions = [
    { value: '', label: 'General fund' },
    ...programPolicies(program).map((policy) => ({
      value: policy.lane,
      label: teams.find((team) => team.lane === policy.lane)?.title ?? policyInfo(policy.lane).title,
    })),
  ]

  function chooseEarmark(next: string) {
    setEarmark(next)
    setPages([0])
    onSelectEarmark(next || 'general')
  }

  function inspectDonor(address: string) {
    setDonorInput(address)
    setLookupDonor(address)
    setLookupError('')
    onSelectDonor(address)
  }

  function submitLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = donorInput.trim()
    if (!isAddress(trimmed)) {
      setLookupError('Enter a valid Gno address starting with g1.')
      return
    }
    inspectDonor(trimmed)
  }

  const receipt = isAddress(lookupDonor) ? (
    <div ref={receiptRef}>
      <DonorReceiptPanel
        program={program}
        teams={teams}
        donorAddress={lookupDonor}
        signer={signer}
        revision={revision}
        onAction={onAction}
        title={lookupDonor === signer ? 'Your contributions' : `Receipt for ${shortenAddress(lookupDonor)}`}
      />
    </div>
  ) : null

  return (
    <div className="dash-stack">
      {hasSharedDonor && receipt}

      {hasOpenFunding(program.release) && (
        <DepositAddressesPanel
          program={program}
          teams={teams}
          signer={signer}
          revision={revision}
          onAction={onAction}
        />
      )}

      <section className="dashboard-panel" aria-labelledby="donor-lookup-title">
        <div className="dashboard-heading">
          <h2 id="donor-lookup-title">Look up a donor receipt</h2>
        </div>
        <form className="period-picker" onSubmit={submitLookup}>
          <label className="form-field">
            <span>Donor address</span>
            <input
              value={donorInput}
              onChange={(event) => {
                setDonorInput(event.target.value)
                setLookupError('')
              }}
              placeholder="g1..."
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          <button type="submit" className="button button-small button-outline">
            View receipt
          </button>
        </form>
        {lookupError && <p className="form-error" role="alert">{lookupError}</p>}
      </section>

      {!hasSharedDonor && receipt}

      <section className="dashboard-panel" aria-labelledby="earmark-donors-title">
        <div className="dashboard-heading">
          <h2 id="earmark-donors-title">Donors by earmark</h2>
        </div>
        <div className="activity-tabs policy-tabs" role="group" aria-label="Earmark bucket">
          {bucketOptions.map((option) => (
            <button
              key={option.value || 'general'}
              type="button"
              aria-pressed={earmark === option.value}
              onClick={() => chooseEarmark(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        {loading && !data && <Skeleton label="Reading donors…" />}
        {error && <p className="form-error" role="alert">{error}</p>}
        {data && data.donors.length === 0 && (
          <EmptyState icon="users" title="No donors in this bucket yet.">
            <p className="muted">Deposits made into this bucket while the fund is active show up here.</p>
          </EmptyState>
        )}
        {data && data.donors.length > 0 && (
          <ul className="donor-list">
            {data.donors.map((entry) => (
              <li key={entry.donor} className="donor-list-row">
                <button
                  type="button"
                  className="quiet-link mono"
                  onClick={() => inspectDonor(entry.donor)}
                >
                  {shortenAddress(entry.donor)}
                  {entry.donor === signer ? ' · You' : ''}
                </button>
                <span className="donor-list-amounts">
                  <small className="muted">Contributed</small>
                  <CoinAmount value={entry.contributed} unit={unit} />
                  {entry.redeemed !== '0' && (
                    <>
                      <small className="muted">· Redeemed</small>
                      <CoinAmount value={entry.redeemed} unit={unit} />
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {(offset > 0 || data?.next != null) && (
          <div className="pagination">
            <button
              type="button"
              className="button button-small button-outline"
              disabled={pages.length === 1 || loading}
              onClick={() => setPages((current) => current.slice(0, -1))}
            >
              Previous
            </button>
            <span className="label-mono">Page {pages.length}</span>
            <button
              type="button"
              className="button button-small button-outline"
              disabled={data?.next == null || loading}
              onClick={() => {
                if (data?.next != null) setPages((current) => [...current, data.next!])
              }}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
