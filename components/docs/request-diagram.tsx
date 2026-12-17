import { Fragment, isValidElement, type CSSProperties, type ReactElement } from 'react'
import { Icon, type IconName } from '@/components/ui'
import type { Flow } from './flows'

type Tone = 'mint' | 'violet' | 'amber' | 'muted'
type Point = { icon: IconName; title: string; text: string; tone: Tone }
// An array in one column is a set of parallel paths, e.g. a vote from each reviewer.
type Stage = Point | Point[] | ReactElement

function point(icon: IconName, title: string, text: string, tone: Tone = 'mint'): Point {
  return { icon, title, text, tone }
}

function Node({ item }: { item: Point }) {
  return (
    <div className="lx-node" data-color={item.tone}>
      <strong>{item.title}</strong>
      <span className="lx-orb"><Icon name={item.icon} size={27} /></span>
      <span>{item.text}</span>
    </div>
  )
}

function Branches({ items }: { items: Point[] }) {
  return (
    <div className="lx-branches" style={{ '--count': items.length } as CSSProperties}>
      {items.map((item) => (
        <div key={item.title} data-color={item.tone}>
          <Icon name={item.icon} size={18} />
          <strong>{item.title}</strong>
          <span>{item.text}</span>
        </div>
      ))}
    </div>
  )
}

// Each curve meets the centre of its row. The same paths transpose on narrow panels, where the rows become columns.
function Wire({ from, to }: { from: Stage; to: Stage }) {
  const paths = Array.isArray(from) ? from : Array.isArray(to) ? to : [to]
  return (
    <div className="lx-wire" aria-hidden>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <g>
          {paths.map((item, i) => {
            const offset = (i + 0.5) * 100 / paths.length
            const a = Array.isArray(from) ? offset : 50
            const b = Array.isArray(to) ? offset : 50
            const curve = `M0 ${a} C50 ${a} 50 ${b} 100 ${b}`
            const tone = isValidElement(item) ? 'mint' : item.tone
            return (
              <g key={i} data-color={tone}>
                <path d={curve} />
                {tone !== 'muted' && (
                  <path className="lx-bead" d="M0 0h0.01" style={{ offsetPath: `path("${curve}")` }} />
                )}
              </g>
            )
          })}
        </g>
      </svg>
    </div>
  )
}

function quorum(outcome: string, grant: boolean): Stage[] {
  const partial = outcome === 'partial'
  const split = outcome === 'deadlock'
  const expired = outcome === 'expired'
  const rejected = outcome === 'rejected'
  const failed = split || expired || rejected
  const votes = [1, 2, 3].map((seat) => {
    const reviewer = `Reviewer ${seat}`
    if (seat === 3 && split) return point('lock', reviewer, grant ? 'Ineligible' : 'Recipient', 'muted')
    if (expired || seat === 3) return point('user', reviewer, 'No vote', 'muted')
    if (rejected || (split && seat === 2)) return point('close', reviewer, 'Reject', 'amber')
    return point('tick', reviewer, partial ? (seat === 1 ? '50,000' : '60,000') : 'Approve')
  })
  const decision = expired ? point('clock', 'Deadline', 'Anyone can expire', 'amber')
    : split ? point('alert', '1–1 split', grant ? 'Anyone can resolve' : 'No quorum', 'amber')
      : rejected ? point('close', '2 rejections', 'Quorum reached', 'amber')
        : point('badgeCheck', '2 approvals', partial ? 'Lowest amount' : 'Quorum reached')

  return [
    grant ? point('handCoins', 'Applicant', partial ? 'Asks for 60,000' : 'Requests a grant', 'violet')
      : point('layers', 'Coordinator', 'Files a milestone', 'violet'),
    votes,
    decision,
    failed ? point('refresh', 'Treasury', 'Funds released')
      : grant ? point('coins', 'Applicant', partial ? '50,000 ugnot' : 'Full grant paid')
        : point('coins', 'Recipient', '500,000 ugnot'),
  ]
}

function expense(outcome: string): Stage[] {
  const submit = point('receipt', 'Submitter', 'Files an expense', 'violet')
  const reserve = point('bank', 'Treasury', 'Reserves funds')
  if (outcome === 'partial') return [
    submit,
    point('bank', 'Treasury', 'Holds 250,000'),
    point('fileCheck', 'Finance', 'Approves 200,000'),
    [point('coins', 'Recipient', '200,000 ugnot'), point('refresh', 'Earmark', '50,000 ugnot', 'violet')],
  ]
  if (outcome === 'paid') return [
    submit, reserve, point('fileCheck', 'Finance', 'Checks the receipt'), point('coins', 'Recipient', '300,000 ugnot'),
  ]
  const stop = outcome === 'rejected' ? point('close', 'Finance', 'Rejects the claim', 'amber')
    : outcome === 'expired' ? point('clock', 'Anyone', 'Expires the hold', 'amber')
      : point('close', 'Submitter', 'Cancels the claim', 'amber')
  return [submit, reserve, stop, point('refresh', 'Treasury', 'Funds released')]
}

function ReviewWindow({ outcome }: { outcome: string }) {
  const settled = outcome === 'settled'
  return (
    <div className="lx-window" data-color={settled ? 'mint' : 'amber'}>
      <strong><Icon name="shield" size={17} /> Guardian review</strong>
      <div className="lx-ticks" aria-hidden><span /></div>
      <span>{settled ? 'Window closed' : outcome === 'vetoed' ? 'Veto during review' : 'Proposal canceled'}</span>
    </div>
  )
}

function emergency(outcome: string): Stage[] {
  const stages: Stage[] = [
    point('flash', 'Proposer', 'Requests funds', 'violet'),
    <ReviewWindow key="window" outcome={outcome} />,
  ]
  if (outcome === 'settled') return [
    ...stages, point('badgeCheck', 'Anyone', 'Settles the request'), point('coins', 'Recipient', '150,000 ugnot'),
  ]
  return [
    ...stages,
    outcome === 'vetoed' ? point('shieldAlert', 'Guardian', 'Vetoes the request', 'amber')
      : point('close', 'Proposer', 'Cancels the request', 'amber'),
    point('refresh', 'Treasury', 'Funds released'),
  ]
}

const amount = (value: number) => value.toLocaleString('en-US')

// Both bars use the same scale, including when the request exceeds the available room.
function Limits({ request, limit, label }: { request: number; limit: number; label: string }) {
  const max = Math.max(request, limit)
  return (
    <div className="lx-limits">
      {['Requested', label].map((name, i) => {
        const value = i === 0 ? request : limit
        return (
          <div key={name} data-color={i === 0 ? request > limit ? 'amber' : 'violet' : 'mint'}>
            <strong>{name}</strong><span>{amount(value)} ugnot</span>
            <div><span style={{ width: `${100 * value / max}%` }} /></div>
          </div>
        )
      })}
    </div>
  )
}

function agent(outcome: string): Stage[] {
  const veto = outcome === 'vetoed'
  const blocked = outcome === 'refused'
  const checks: Stage[] = [
    point('code', 'AI agent', 'Checks a spend', 'violet'),
    <Limits key="cap" request={blocked ? 80000 : veto ? 45000 : 40000} limit={50000} label="Item cap" />,
  ]
  if (blocked) return [...checks, point('shieldAlert', 'Blocked', 'Nothing reserved', 'amber')]
  if (veto) return [
    ...checks, point('shieldAlert', 'Guardian veto', 'Missing invoice', 'amber'), point('refresh', 'Earmark', '45,000 returned'),
  ]
  return [...checks, point('shield', 'No veto', '30 blocks pass'), point('coins', 'Payee', '40,000 ugnot')]
}

function stipends(outcome: string): Stage[] {
  if (outcome === 'rejected') return [
    point('clock', 'Proposer', 'Sets a schedule', 'violet'),
    point('close', 'Approvers', 'Reject the schedule', 'amber'),
    point('bank', 'Treasury', 'No funds held'),
  ]
  const early = outcome === 'early'
  const stopped = outcome === 'stopped'
  return [
    point('users', 'Approvers', 'Agree once', 'violet'),
    <div className="lx-schedule" key="payments">
      <strong>20,000 ugnot every 30 blocks</strong>
      <div>
        {[1, 2, 3].map((n) => {
          const paid = !early && n === 1
          const canceled = stopped && n > 1
          return (
            <div key={n} data-color={paid ? 'mint' : canceled ? 'muted' : 'violet'}>
              <Icon name={paid ? 'check' : canceled ? 'close' : 'clock'} size={23} />
              <strong>+{n * 30}</strong>
              {paid ? 'Paid' : canceled ? 'Stopped' : 'Scheduled'}
            </div>
          )
        })}
      </div>
    </div>,
    early ? point('clock', 'Too early', 'Wait until due', 'amber')
      : stopped ? point('pause', 'Treasurer', 'Stops the schedule', 'amber')
        : point('wallet', 'Payee', 'Collects each payment'),
  ]
}

function deposit(outcome: string): Stage[] {
  if (outcome === 'returned') return [
    point('bank', 'Fund closes', 'Unused balance', 'violet'),
    point('refresh', 'Deposit address', 'Redeems its share'),
    point('wallet', 'Refund address', '50,000 ugnot'),
  ]
  const swept = outcome === 'swept'
  const rescue = outcome === 'rescued'
  return [
    point('wallet', 'Donor or DAO', rescue ? 'Sends wrong coin' : 'Bank transfer', 'violet'),
    point('inbox', 'Deposit address', rescue ? 'Anyone can rescue' : 'Anyone can sweep'),
    [
      point('bank', 'Fund', swept ? '200,000 ugnot' : rescue ? 'Wrong coin' : 'Closed', swept ? 'mint' : 'muted'),
      point('wallet', 'Refund address', swept ? 'Unused' : 'Coins returned', swept ? 'muted' : 'mint'),
    ],
  ]
}

// The earmarked case uses the recorded v6 Fund #3 balance. 510,000 available less 310,000
// restricted to other lanes and a 100,000 reserve floor leaves 100,000 for Maintenance.
function spendingCheck(outcome: string): Stage[] {
  const allowed = outcome === 'allowed'
  const earmarked = outcome === 'earmarked'
  const shared = outcome === 'shared'
  const lane = allowed ? 'Emergency' : earmarked ? 'Maintenance' : 'Reimbursements'
  const request = earmarked ? 300000 : shared ? 200000 : 150000
  return [
    point('search', lane, 'Spending check', 'violet'),
    <Limits key="room" request={request} limit={allowed ? 200000 : 100000} label="Spendable" />,
    allowed ? point('check', 'Allowed', '50,000 left')
      : point('shieldAlert', 'Blocked', earmarked ? 'Other earmarks' : shared ? 'Shared balance' : 'Reserve floor', 'amber'),
  ]
}

function closing(outcome: string): Stage[] {
  if (outcome === 'prune') return [
    point('bank', 'Treasury', 'All claims paid', 'violet'),
    point('trash', 'Sponsor', 'Prunes records'),
    point('wallet', 'Sponsor', '4.0068 GNOT back'),
  ]
  return [
    point('lock', 'Sponsor', 'Closes issuance', 'violet'),
    point('bank', 'Anyone', 'Finalizes the fund'),
    outcome === 'redeem' ? [
      point('wallet', 'Sponsor', '440,000 ugnot'),
      point('receipt', 'Expense donor', '100,000 ugnot'),
      point('flash', 'Emergency donor', '50,000 ugnot'),
    ] : outcome === 'claims' ? point('coins', 'Recipient', '600,000 ugnot')
      : point('wallet', 'Sponsor', '50,000 ugnot'),
  ]
}

const diagrams: Record<Flow['id'], (outcome: string) => Stage[]> = {
  maintenance: (outcome) => quorum(outcome, false),
  'open-grants': (outcome) => quorum(outcome, true),
  reimbursements: expense,
  emergency,
  agent,
  stipends,
  deposit,
  check: spendingCheck,
  close: closing,
}

export function RequestDiagram({ flow, outcome }: { flow: Flow; outcome: string }) {
  const stages = diagrams[flow.id](outcome)
  const route = flow.routes[outcome]
  return (
    <figure className="lx-diagram" aria-label={`${route.from.text}. ${route.to.text}.`}>
      {stages.map((stage, i) => (
        <Fragment key={i}>
          {i > 0 && <Wire from={stages[i - 1]} to={stage} />}
          {Array.isArray(stage) ? <Branches items={stage} /> : isValidElement(stage) ? stage : <Node item={stage} />}
        </Fragment>
      ))}
    </figure>
  )
}
