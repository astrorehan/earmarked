'use client'

import Link from 'next/link'
import { useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
import { Avatar } from '@/components/avatar'
import { CoinAmount } from '@/components/budget-card'
import { GnotCoin } from '@/components/coin'
import { Icon, PolicyTile, Status } from '@/components/ui'
import { canTeamAcceptRequests, formatPlanInput, parsePlanAmount, planFundFit, submitItem, type Action } from '@/lib/actions'
import { formatReadableAmount, programAssetUnit, readableUnit } from '@/lib/assets'
import {
  chainName,
  findPolicy, percentageOf, shortenAddress,
  type PolicyDetails, type Program, type Reservation, type Workspace,
} from '@/lib/budget'
import {
  encodePlan, importPlan, MAX_PLAN_LINES, newLineId, PLAN_STATUS_LABELS, planToCSV, planTotals, requestStatus,
  type ImportResult, type PlanLine, type PlanMatch, type PlanStatus,
} from '@/lib/plan'
import { itemQuery } from '@/lib/treasury-queries'
import { isAddress } from '@/lib/wallet'
import { Dialog } from '../dialog'
import { usePlan, type PlanSource } from '../plan-store'
import { prepareOnIntent } from '../read'
import { useTreasury, type Team } from '../workspace'
import { NoTeams, PanelHeading, ProgramMeta, ProgramPage } from './common'

type Scope = 'now' | 'next' | 'all'
/** What a line offers next, shown beside where it is: Ask now for the team's requester, otherwise a check of the amount. */
type LineAsk = { node: ReactNode; replacesStatus: boolean }

const STATUS_TONE: Record<PlanStatus, 'muted' | 'amber' | 'violet' | 'green' | 'red'> = {
  // The same colours as the fund balance: waiting is violet, ready to collect amber, paid green.
  planned: 'muted', waiting: 'violet', approved: 'amber', paid: 'green', declined: 'red',
}

function inScope(period: number, scope: Scope, current: number) {
  return scope === 'all' || period === (scope === 'now' ? current : current + 1)
}

function periodLabel(period: number, current: number) {
  if (period === current) return 'This period'
  if (period === current + 1) return 'Next period'
  if (period === current - 1) return 'Last period'
  return period > current ? `In ${period - current} periods` : `Period ${period} · past`
}

/** Memos are one public line on chain; these characters are refused there. */
const memoFor = (item: string) => item.replace(/[|[\]<>]/g, ' ').replace(/\s+/g, ' ').trim()

function sum(values: string[]) {
  return values.reduce((total, value) => total + BigInt(value), 0n)
}

/** The submit form for a team, already filled with the plan line's amount and name. */
function askAction(program: Program, team: Team, details: PolicyDetails, line: PlanLine): Action {
  const action = submitItem(program, team.lane, details)
  return {
    ...action,
    description: `${action.description} The amount and memo come from your plan, so the plan line can follow this request.`,
    fields: action.fields?.map((field) => field.name === 'amount'
      ? { ...field, defaultValue: line.amount }
      : field.name === 'memo' ? { ...field, defaultValue: memoFor(line.item) } : field),
  }
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function blurOnEnter(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'Enter') event.currentTarget.blur()
  if (event.key === 'Escape') {
    event.currentTarget.value = event.currentTarget.defaultValue
    event.currentTarget.blur()
  }
}

/** A person as the plan names them: you, a short address, or the name someone typed. */
function personLabel(owner: string | undefined, signer?: string) {
  if (!owner) return ''
  if (signer && owner === signer) return 'You'
  return isAddress(owner) ? shortenAddress(owner) : owner
}

export function PlanPage() {
  const { program, teams, roles, signer, href, requestAction, openItem, programKey, workspace, id, release } = useTreasury()
  const plan = usePlan(programKey, workspace, teams, roles)
  const [scope, setScope] = useState<Scope>('now')
  const [importing, setImporting] = useState(false)
  const [notice, setNotice] = useState('')
  const [focusId, setFocusId] = useState<string>()
  const noticeTimer = useRef<number>(undefined)

  const readOnly = plan.source === 'link'
  const say = (text: string) => {
    setNotice(text)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(''), 6000)
  }
  const change = (line: PlanLine) => plan.save(plan.lines.map((entry) => (entry.id === line.id ? line : entry)))
  const remove = (id: string) => plan.save(plan.lines.filter((entry) => entry.id !== id))
  const add = (line: Omit<PlanLine, 'id'>, focus = false) => {
    if (plan.lines.length >= MAX_PLAN_LINES) return say(`A plan holds up to ${MAX_PLAN_LINES} lines.`)
    const id = newLineId(plan.lines)
    plan.save([...plan.lines, { id, ...line }])
    if (focus) setFocusId(id)
  }

  async function share() {
    const url = `${window.location.origin}${window.location.pathname}${window.location.search}#plan=${encodePlan(plan.lines)}`
    try {
      await navigator.clipboard.writeText(url)
      say('Link copied. The plan travels inside the link, so whoever opens it sees this exact plan.')
    } catch {
      window.prompt('Copy this link to share the plan', url)
    }
  }

  const fileName = `earmarked-plan-fund-${program?.id ?? 'draft'}.csv`
  const planUnit = program ? programAssetUnit(program) : 'ugnot'

  return (
    <ProgramPage
      eyebrow="Plan"
      title="Spending plan"
      description="Write down what each team expects to spend, like you would in a spreadsheet. Every line then follows its request on chain, from asked to paid."
      meta={<ProgramMeta />}
      loading="Reading the fund…"
      actions={
        <>
          <button type="button" className="button button-outline button-small" aria-haspopup="dialog" onClick={() => setImporting(true)}>
            <Icon name="upload" size={16} /> Import from a sheet
          </button>
          <button type="button" className="button button-outline button-small" onClick={() => download(fileName, planToCSV(plan.matched.lines, planUnit))}>
            <Icon name="download" size={16} /> Download CSV
          </button>
          <button type="button" className="button button-small" onClick={share}>
            <Icon name="link" size={16} /> Copy share link
          </button>
        </>
      }
    >
      {(current) => {
        if (teams.length === 0) return <div className="dashboard-panel"><NoTeams /></div>
        const period = Number(current.program.period)
        const unit = programAssetUnit(current.program)
        const active = current.program.status === 'active'
        const shown = plan.matched.lines.filter(({ line }) => inScope(line.period, scope, period))
        const unplanned = plan.matched.unplanned.filter((item) => inScope(Number(item.period), scope, period))
        const counts = {
          now: plan.lines.filter((line) => line.period === period).length,
          next: plan.lines.filter((line) => line.period === period + 1).length,
          all: plan.lines.length,
        }
        const scopePeriod = scope === 'all' ? undefined : scope === 'now' ? period : period + 1
        return (
          <div className="dash-stack plan">
            <SourceBanner
              source={plan.source}
              hasSaved={plan.hasSaved}
              onKeep={() => plan.save(plan.lines)}
              onClose={plan.closeLink}
              onEmpty={() => plan.save([])}
              onReset={plan.reset}
            />
            {notice && <p className="plan-notice" role="status"><Icon name="check" size={16} /> {notice}</p>}

            <div className="plan-scope" role="group" aria-label="Which period to show">
              {(['now', 'next', 'all'] as const).map((key) => (
                <button key={key} type="button" className="plan-chip" aria-pressed={scope === key} onClick={() => setScope(key)}>
                  {key === 'now' ? 'This period' : key === 'next' ? 'Next period' : 'Everything'}
                  <span className="plan-chip-count">{counts[key]}</span>
                </button>
              ))}
            </div>

            <PlanSummary matches={shown} workspace={current} unit={unit} scope={scope} />

            {teams.map((team) => (
              <TeamPlan
                key={team.lane}
                team={team}
                rows={shown.filter(({ line }) => line.team === team.lane)}
                workspace={current}
                details={roles[team.lane]}
                scopePeriod={scopePeriod}
                unit={unit}
                readOnly={readOnly}
                focusId={focusId}
                onFocused={() => setFocusId(undefined)}
                onChange={change}
                onRemove={remove}
                onAdd={() => add({ item: '', team: team.lane, period: scopePeriod ?? period, amount: '0', owner: roles[team.lane]?.submitter }, true)}
                renderAsk={(line, status) => {
                  const details = roles[team.lane]
                  const policy = findPolicy(current.program, team.lane)
                  const teamOpen = canTeamAcceptRequests(current.program, policy, team.kind)
                  const askable = active && line.period === period && (status === 'planned' || status === 'declined') && line.amount !== '0'
                  if (!askable) return null
                  if (teamOpen && details && signer && signer === details.submitter) {
                    return {
                      // For the requester, a line nobody asked for yet is still with them, so Ask now says where it is.
                      replacesStatus: status === 'planned',
                      node: (
                        <button type="button" className="button button-small plan-ask" aria-haspopup="dialog" onClick={() => requestAction(askAction(current.program, team, details, line))}>
                          <Icon name="handCoins" size={15} /> Ask now
                        </button>
                      ),
                    }
                  }
                  return {
                    replacesStatus: false,
                    node: (
                      <Link className="quiet-link plan-check" href={href('/treasury/check', { amount: line.amount, checkLane: team.lane })}>
                        Will it fit?
                      </Link>
                    ),
                  }
                }}
                onOpenRequest={openItem}
                signer={signer}
              />
            ))}

            {unplanned.length > 0 && (
              <section className="dashboard-panel plan-unplanned" aria-labelledby="unplanned-title">
                <PanelHeading id="unplanned-title" title="Asked for, but not in the plan" />
                <p className="muted plan-lede">
                  These requests are on {chainName(release)}, but no plan line has the same name as their memo. Add them so the plan tells the whole story.
                </p>
                <ul className="plan-unplanned-list">
                  {unplanned.map((item) => {
                    const team = teams.find((entry) => entry.lane === item.lane)
                    if (!team) return null
                    const status = requestStatus(item)
                    return (
                      <li key={`${item.lane}:${item.id}`} className="plan-unplanned-row">
                        <PolicyTile lane={team.lane} kind={team.kind} />
                        <button
                          type="button"
                          className="plan-unplanned-name"
                          aria-haspopup="dialog"
                          onClick={() => openItem(item)}
                          {...prepareOnIntent(itemQuery({ id, release }, item))}
                        >
                          <strong>{item.memo || `${team.item} #${item.id}`}</strong>
                          <small>{team.title} · {periodLabel(Number(item.period), period).toLowerCase()}</small>
                        </button>
                        <Status tone={STATUS_TONE[status]}>{PLAN_STATUS_LABELS[status]}</Status>
                        <CoinAmount value={item.amount} unit={unit} className="plan-unplanned-amount" />
                        {!readOnly && (
                          <button
                            type="button"
                            className="button button-outline button-small"
                            onClick={() => add({
                              item: item.memo || `${team.item} #${item.id}`,
                              team: team.lane,
                              period: Number(item.period),
                              amount: item.amount,
                              owner: roles[team.lane]?.submitter,
                            })}
                          >
                            <Icon name="plus" size={15} /> Add to plan
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

            <aside className="plan-how" aria-label="How the plan works">
              <div>
                <Icon name="table" size={18} />
                <p><strong>Plan in the open.</strong> One line per thing a team expects to pay for. Paste rows from Google Sheets or Excel, or download the plan as a CSV.</p>
              </div>
              <div>
                <Icon name="link" size={18} />
                <p><strong>Lines follow requests.</strong> When a request&apos;s memo uses the same words as a line, the line shows where that money is: waiting, approved or paid.</p>
              </div>
              <div>
                <Icon name="lock" size={18} />
                <p><strong>Nothing here goes on chain.</strong> The plan stays in this browser. Share it as a link or a file; the chain only sees the requests.</p>
              </div>
            </aside>

            {importing && (
              <ImportDialog
                teams={teams}
                period={period}
                unit={unit}
                lines={plan.lines}
                onClose={() => setImporting(false)}
                onImport={(next, result, mode) => {
                  plan.save(next)
                  setImporting(false)
                  say(`${mode === 'replace' ? 'Replaced the plan with' : 'Added'} ${result.lines.length} ${result.lines.length === 1 ? 'line' : 'lines'}${result.skipped ? `, skipped ${result.skipped}` : ''}.`)
                }}
              />
            )}
          </div>
        )
      }}
    </ProgramPage>
  )
}

function SourceBanner({ source, hasSaved, onKeep, onClose, onEmpty, onReset }: {
  source: PlanSource
  hasSaved: boolean
  onKeep: () => void
  onClose: () => void
  onEmpty: () => void
  onReset: () => void
}) {
  if (source === 'example') {
    return (
      <div className="plan-banner" data-source="example">
        <span className="plan-banner-icon" aria-hidden><Icon name="edit" size={18} /></span>
        <p>
          <strong>An example to start from.</strong> It lists this fund&apos;s real requests and one upcoming line per team.
          Change anything and it becomes your plan, saved in this browser.
        </p>
        <button type="button" className="quiet-link" onClick={onEmpty}>Start empty</button>
      </div>
    )
  }
  if (source === 'link') {
    return (
      <div className="plan-banner" data-source="link">
        <span className="plan-banner-icon" aria-hidden><Icon name="link" size={18} /></span>
        <p>
          <strong>A plan someone shared with you.</strong> You can read it here.{' '}
          {hasSaved ? 'Keeping it replaces the plan saved in this browser.' : 'Keep it to edit it.'}
        </p>
        <span className="plan-banner-actions">
          <button type="button" className="button button-small" onClick={onKeep}>Keep this plan</button>
          <button type="button" className="quiet-link" onClick={onClose}>Close it</button>
        </span>
      </div>
    )
  }
  return (
    <p className="plan-saved muted">
      <Icon name="check" size={15} /> Saved in this browser.{' '}
      <button type="button" className="quiet-link" onClick={onReset}>Start over from the example</button>
    </p>
  )
}

function PlanSummary({ matches, workspace, unit, scope }: { matches: PlanMatch[]; workspace: Workspace; unit: string; scope: Scope }) {
  const totals = planTotals(matches)
  const floor = BigInt(workspace.program.reserveFloor ?? '0')
  const fit = planFundFit(workspace.program, matches)
  const short = scope !== 'next' && fit.short
  // Requests can ask for more than their line planned, so the bar spans whichever is larger.
  const scale = Number(totals.asked + totals.toAsk > totals.planned ? totals.asked + totals.toAsk : totals.planned)
  const share = (value: bigint) => (scale > 0 ? (100 * Number(value)) / scale : 0)
  const waiting = totals.asked - totals.paid
  const tiles = [
    { key: 'planned', icon: 'table', label: 'Planned', value: totals.planned },
    { key: 'asked', icon: 'handCoins', label: 'Asked on chain', value: totals.asked },
    { key: 'paid', icon: 'wallet', label: 'Paid out', value: totals.paid },
    { key: 'to-ask', icon: 'clock', label: 'Still to ask', value: totals.toAsk },
  ] as const
  return (
    <section className="dashboard-panel plan-summary" aria-label="Plan totals">
      <dl className="plan-tiles">
        {tiles.map(({ key, icon, label, value }) => (
          <div key={key} className="plan-tile" data-tile={key}>
            <dt><span className="plan-tile-icon" aria-hidden><Icon name={icon} size={16} /></span>{label}</dt>
            <dd><CoinAmount value={value.toString()} unit={unit} /></dd>
          </div>
        ))}
      </dl>
      {totals.planned > 0n && (
        <div className="plan-progress" aria-hidden>
          <span className="plan-progress-paid" style={{ width: `${share(totals.paid)}%` }} />
          <span className="plan-progress-asked" style={{ width: `${share(waiting)}%` }} />
        </div>
      )}
      <p className="plan-fit" data-short={short || undefined}>
        <Icon name={short ? 'alert' : 'safe'} size={16} />
        {short ? (
          <span>
            The plan still needs{' '}
            <strong>{formatReadableAmount((fit.earmarked > 0n ? fit.toAskGeneral : totals.toAsk).toString(), unit)}</strong>
            {fit.earmarked > 0n ? ' from the general fund' : ''}, but only{' '}
            <strong>{formatReadableAmount(fit.free.toString(), unit)}</strong> is free to spend. Add money, or move some lines to the next period.
          </span>
        ) : (
          <span>
            The fund has <strong>{formatReadableAmount(fit.free.toString(), unit)}</strong> free{' '}
            {fit.earmarked > 0n ? 'in the general fund' : 'to spend'}
            {fit.earmarked > 0n ? <>, <strong>{formatReadableAmount(fit.earmarked.toString(), unit)}</strong> earmarked for specific teams</> : null}
            {floor > 0n ? <>, plus <strong>{formatReadableAmount(fit.protectedReserve.toString(), unit)}</strong> kept as the emergency reserve</> : null}.
          </span>
        )}
      </p>
    </section>
  )
}

function TeamPlan({
  team, rows, workspace, details, scopePeriod, unit, readOnly, focusId, onFocused, onChange, onRemove, onAdd, renderAsk,
  onOpenRequest, signer,
}: {
  team: Team
  rows: PlanMatch[]
  workspace: Workspace
  details?: PolicyDetails
  scopePeriod?: number
  unit: string
  readOnly: boolean
  focusId?: string
  onFocused: () => void
  onChange: (line: PlanLine) => void
  onRemove: (id: string) => void
  onAdd: () => void
  renderAsk: (line: PlanLine, status: PlanStatus) => LineAsk | null
  onOpenRequest: (item: Reservation) => void
  signer?: string
}) {
  const period = Number(workspace.program.period)
  const policy = findPolicy(workspace.program, team.lane)
  const planned = sum(rows.map(({ line }) => line.amount))
  const budget = policy?.registered ? BigInt(policy.periodCap) : 0n
  const perPeriod = scopePeriod !== undefined && budget > 0n
  const over = perPeriod && planned > budget
  const headingId = `plan-team-${team.lane}`
  return (
    <section className="dashboard-panel plan-team" aria-labelledby={headingId} data-lane={team.kind}>
      <div className="plan-team-head">
        <PolicyTile lane={team.lane} kind={team.kind} />
        <span className="plan-team-name">
          <h2 id={headingId}>{team.title}</h2>
          <small>{details ? <>Asks: {details.submitter ? personLabel(details.submitter, signer) : 'Anyone'}</> : team.rule}</small>
        </span>
        <span className="plan-team-budget" data-over={over || undefined}>
          <span className="plan-team-figures">
            <CoinAmount value={planned.toString()} unit={unit} />
            {perPeriod ? <small>planned of <CoinAmount value={budget.toString()} unit={unit} /> budget</small> : <small>planned</small>}
          </span>
          {perPeriod && (
            <progress className="policy-meter" value={percentageOf(planned.toString(), budget.toString())} max={100} aria-label={`${team.title}: share of the budget per period that is planned`} />
          )}
          {over && <small className="plan-over"><Icon name="alert" size={14} /> {formatReadableAmount((planned - budget).toString(), unit)} over this team&apos;s budget</small>}
        </span>
      </div>
      {rows.length > 0 ? (
        <table className="plan-table">
          <colgroup>
            <col className="plan-col-what" />
            <col className="plan-col-who" />
            <col className="plan-col-when" />
            <col className="plan-col-amount" />
            <col className="plan-col-state" />
            <col className="plan-col-actions" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">What</th>
              <th scope="col">Who</th>
              <th scope="col">When</th>
              <th scope="col" className="plan-num">Amount</th>
              <th scope="col">Where it is</th>
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <PlanRow
                key={row.line.id}
                match={row}
                period={period}
                unit={unit}
                readOnly={readOnly}
                focus={focusId === row.line.id}
                onFocused={onFocused}
                onChange={onChange}
                onRemove={() => onRemove(row.line.id)}
                ask={renderAsk(row.line, row.status)}
                onOpenRequest={onOpenRequest}
                signer={signer}
              />
            ))}
          </tbody>
        </table>
      ) : (
        <p className="plan-empty muted">
          Nothing planned {scopePeriod === undefined ? 'yet' : scopePeriod === period ? 'for this period' : 'for the next period'}.
        </p>
      )}
      {!readOnly && (
        <button type="button" className="quiet-link plan-add" onClick={onAdd}>
          <Icon name="plus" size={15} /> Add a line
        </button>
      )}
    </section>
  )
}

function PlanRow({ match, period, unit, readOnly, focus, onFocused, onChange, onRemove, ask, onOpenRequest, signer }: {
  match: PlanMatch
  period: number
  unit: string
  readOnly: boolean
  focus: boolean
  onFocused: () => void
  onChange: (line: PlanLine) => void
  onRemove: () => void
  ask: LineAsk | null
  onOpenRequest: (item: Reservation) => void
  signer?: string
}) {
  const { line, status, request } = match
  const { id, release } = useTreasury()
  const [badAmount, setBadAmount] = useState(false)
  const inGnot = unit === 'ugnot'
  const unitLabel = readableUnit(unit)
  const displayAmount = formatPlanInput(line.amount, unit)
  const owner = personLabel(line.owner, signer)
  const periods = [...new Set([line.period, period, period + 1, period + 2, period + 3])].sort((a, b) => a - b)
  const label = line.item || 'this line'

  function commit(key: 'item' | 'owner') {
    return (event: FocusEvent<HTMLInputElement>) => {
      const value = event.currentTarget.value.trim()
      if (key === 'owner') {
        // The field shows a short label; only a real edit replaces the full address behind it.
        if (value === owner || value === (line.owner ?? '')) return
        onChange({ ...line, owner: value || undefined })
      } else if (value !== line.item) {
        onChange({ ...line, item: value })
      }
    }
  }

  function commitAmount(event: FocusEvent<HTMLInputElement>) {
    const amount = parsePlanAmount(event.currentTarget.value, unit)
    if (amount === null) {
      setBadAmount(true)
      return
    }
    setBadAmount(false)
    if (amount !== line.amount) onChange({ ...line, amount })
    else event.currentTarget.value = line.amount === '0' ? '' : formatPlanInput(line.amount, unit)
  }

  return (
    <tr className="plan-row" data-status={status}>
      <td className="plan-what" data-label="What">
        <input
          key={line.item}
          className="plan-input"
          defaultValue={line.item}
          placeholder="What is it for?"
          aria-label={`What it is for: ${label}`}
          maxLength={80}
          readOnly={readOnly}
          autoFocus={focus}
          onFocus={focus ? onFocused : undefined}
          onBlur={commit('item')}
          onKeyDown={blurOnEnter}
        />
      </td>
      <td className="plan-who" data-label="Who">
        <span className="plan-who-cell">
          {line.owner ? <Avatar address={line.owner} size={22} /> : <span className="plan-who-blank" aria-hidden><Icon name="user" size={13} /></span>}
          <input
            key={line.owner ?? ''}
            className="plan-input"
            defaultValue={owner}
            placeholder="Name or address"
            aria-label={`Who handles ${label}`}
            maxLength={80}
            readOnly={readOnly}
            onFocus={(event) => { if (line.owner && owner !== line.owner) event.currentTarget.value = line.owner }}
            onBlur={commit('owner')}
            onKeyDown={blurOnEnter}
          />
        </span>
      </td>
      <td className="plan-when" data-label="When">
        <select
          className="plan-input"
          value={line.period}
          aria-label={`When ${label} is due`}
          disabled={readOnly}
          onChange={(event) => onChange({ ...line, period: Number(event.target.value) })}
        >
          {periods.map((value) => <option key={value} value={value}>{periodLabel(value, period)}</option>)}
        </select>
      </td>
      <td className="plan-num plan-amount" data-label="Amount">
        <span className="plan-amount-field" data-invalid={badAmount || undefined}>
          {inGnot && <GnotCoin />}
          <input
            key={`${unit}:${line.amount}`}
            className="plan-input"
            style={{ width: `calc(${Math.max(4, displayAmount.length)}ch + 1.15rem)` }}
            defaultValue={line.amount === '0' ? '' : displayAmount}
            placeholder={inGnot ? '0.00' : '0'}
            inputMode={inGnot ? 'decimal' : 'numeric'}
            aria-label={`Amount for ${label}, in ${unitLabel}`}
            aria-invalid={badAmount || undefined}
            readOnly={readOnly}
            onBlur={commitAmount}
            onKeyDown={blurOnEnter}
          />
          <span className="plan-amount-unit" aria-hidden>{unitLabel}</span>
        </span>
        {badAmount && (
          <small className="plan-amount-error" role="alert">
            {inGnot ? 'Use GNOT, like 1.5' : `Enter a whole number of ${unitLabel}`}
          </small>
        )}
      </td>
      <td className="plan-state" data-label="Where it is">
        <span className="plan-state-cell">
          {ask?.replacesStatus ? (
            <span className="sr-only">{PLAN_STATUS_LABELS[status]}.</span>
          ) : request ? (
            <button
              type="button"
              className="plan-request"
              aria-haspopup="dialog"
              onClick={() => onOpenRequest(request)}
              title={`Open request #${request.id}`}
              {...prepareOnIntent(itemQuery({ id, release }, request))}
            >
              <Status tone={STATUS_TONE[status]}>{PLAN_STATUS_LABELS[status]}</Status>
              <span className="mono">#{request.id}</span>
            </button>
          ) : (
            <Status tone={STATUS_TONE[status]}>{PLAN_STATUS_LABELS[status]}</Status>
          )}
          {ask?.node}
        </span>
      </td>
      <td className="plan-actions">
        {!readOnly && (
          <button type="button" className="icon-button plan-remove" aria-label={`Remove ${label} from the plan`} title="Remove from the plan" onClick={onRemove}>
            <Icon name="trash" size={16} />
          </button>
        )}
      </td>
    </tr>
  )
}

function ImportDialog({ teams, period, unit, lines, onClose, onImport }: {
  teams: Team[]
  period: number
  unit: string
  lines: PlanLine[]
  onClose: () => void
  onImport: (lines: PlanLine[], result: ImportResult, mode: 'add' | 'replace') => void
}) {
  const [text, setText] = useState('')
  const [problems, setProblems] = useState<string[]>([])
  const fileInput = useRef<HTMLInputElement>(null)
  const unitLabel = readableUnit(unit)

  function run(mode: 'add' | 'replace') {
    const result = importPlan(text, teams, period, mode === 'add' ? lines : [], unit)
    if (result.lines.length === 0) {
      setProblems(result.problems.length > 0 ? result.problems : ['No rows could be read.'])
      return
    }
    onImport(mode === 'add' ? [...lines, ...result.lines] : result.lines, result, mode)
  }

  return (
    <Dialog title="Import from a sheet" onClose={onClose}>
      <p className="dialog-intro">
        Copy rows from Google Sheets or Excel and paste them below, or choose a CSV file. A header row is optional.
      </p>
      <div className="plan-columns" aria-label="Columns, in this order">
        {['What', 'Team', 'Who', 'Period', `Amount (${unitLabel})`].map((column) => <span key={column}>{column}</span>)}
      </div>
      <p className="muted plan-columns-note">
        Team is a team name like {teams.slice(0, 2).map((team) => `“${team.title}”`).join(' or ')}. Period is “this”, “next” or a number; blank means this period.
      </p>
      <label className="form-field">
        <span>Rows</span>
        <textarea
          className="plan-paste"
          value={text}
          rows={7}
          spellCheck={false}
          placeholder={`Docs sprint\t${teams[0]?.title ?? 'Maintenance'}\tAyu\tthis\t${unit === 'ugnot' ? '1.5' : '500'}`}
          onChange={(event) => {
            setText(event.target.value)
            setProblems([])
          }}
        />
      </label>
      <input
        ref={fileInput}
        type="file"
        accept=".csv,.tsv,text/csv,text/tab-separated-values,text/plain"
        hidden
        onChange={async (event) => {
          const file = event.target.files?.[0]
          if (file) setText(await file.text())
          event.target.value = ''
        }}
      />
      {problems.length > 0 && (
        <ul className="form-error plan-problems" role="alert">
          {problems.map((problem) => <li key={problem}>{problem}</li>)}
        </ul>
      )}
      <div className="dialog-shortcuts">
        <button type="button" className="button button-small button-outline" onClick={() => fileInput.current?.click()}>
          <Icon name="upload" size={15} /> Choose a CSV file
        </button>
        <span className="plan-import-actions">
          <button type="button" className="button button-small button-outline" disabled={!text.trim() || lines.length === 0} onClick={() => run('replace')}>
            Replace the plan
          </button>
          <button type="button" className="button button-small" disabled={!text.trim()} onClick={() => run('add')}>
            Add to the plan
          </button>
        </span>
      </div>
    </Dialog>
  )
}
