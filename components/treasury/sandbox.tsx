'use client'

import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CoinAmount, LedgerOverview } from '@/components/budget-card'
import { Icon, Status } from '@/components/ui'
import { formatAmount, formatGnot, isNonNegativeInt64, isPositiveInt64, percentageOf, STATUS_LABELS } from '@/lib/budget'
import { evidenceCommitment } from '@/lib/evidence'
import {
  attemptSandbox,
  checkSandboxSpend,
  createSandbox,
  sandboxLedger,
  sandboxPeriod,
  SANDBOX_CHALLENGE_BLOCKS,
  SANDBOX_LANES,
  SANDBOX_MAX_HOLD,
  SANDBOX_POLICIES,
  SANDBOX_REVIEWERS,
  SANDBOX_ROLES,
  type SandboxCommand,
  type SandboxItem,
  type SandboxLane,
  type SandboxRole,
} from '@/lib/sandbox'
import {
  runSandboxScenario,
  sampleSandboxDigest,
  SANDBOX_PROGRAM_ID,
  SANDBOX_SAMPLE_NONCE,
  SANDBOX_SCENARIO_STEPS,
  SANDBOX_SCENARIOS,
  type SandboxScenario,
} from '@/lib/sandbox-scenarios'
import { SPEND_LIMITS } from '@/lib/spending'
import { EvidenceBanner, EvidenceInput } from './evidence'
import { QuorumStepper } from './quorum'
import { EmptyState } from './states'

const iconByLane = { maintenance: 'layers', reimbursements: 'receipt', optimistic: 'flash' } as const
const candyByLane = { maintenance: 'violet', reimbursements: 'amber', optimistic: 'teal' } as const
const evidenceField = { name: 'digest', label: 'Proof digest' }
const decisionField = { name: 'commitment', label: 'Evidence commitment' }
const itemKey = ({ lane, id }: SandboxItem) => `${lane}:${id}`
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
/** Where a sandbox result is shown: next to the control that produced it. */
type FeedbackSlot = 'scenarios' | 'controls' | 'submit' | 'item'
const roleGroups = {
  Governance: ['observer', 'sponsor'],
  Maintenance: ['coordinator', ...SANDBOX_REVIEWERS],
  Reimbursements: ['clerk', 'finance'],
  Emergency: ['proposer', 'guardian', 'guardian2'],
  Recipient: ['recipient'],
} satisfies Record<string, SandboxRole[]>

function ItemBadge({ item }: { item: SandboxItem }) {
  const tone = { reserved: 'violet', approved: 'green', rejected: 'red', expired: 'amber', canceled: 'muted' } as const
  return (
    <Status tone={tone[item.status]}>
      {item.paid ? 'Paid' : item.status === 'canceled' ? 'Canceled' : STATUS_LABELS[item.status]}
    </Status>
  )
}

/** The local simulation. Without `intro`, the page around it supplies the title. */
export function Sandbox({ intro = true }: { intro?: boolean }) {
  const [state, setState] = useState(createSandbox)
  const [actor, setActor] = useState<SandboxRole>('coordinator')
  const [lane, setLane] = useState<SandboxLane>('maintenance')
  const [amount, setAmount] = useState('600000')
  const [blocks, setBlocks] = useState('5')
  const [floorInput, setFloorInput] = useState<string>()
  const [activeScenario, setActiveScenario] = useState<SandboxScenario>()
  const [useSample, setUseSample] = useState(true)
  const [selected, setSelected] = useState<string>()
  const [busyAt, setBusyAt] = useState<FeedbackSlot>()
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean; at: FeedbackSlot }>()
  const busy = busyAt !== undefined
  const pending = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  const period = sandboxPeriod(state)
  const item = state.items.find((entry) => itemKey(entry) === selected) ?? state.items.at(-1)
  const check = isPositiveInt64(amount) ? checkSandboxSpend(state, lane, BigInt(amount)) : null
  const floorValue = floorInput ?? String(state.reserveFloor)
  const canPrune = state.status === 'closed' && state.balance.claimable === 0n && state.balance.reserved === 0n && !state.pruned

  function apply(command: SandboxCommand, at: FeedbackSlot) {
    const result = attemptSandbox(state, actor, command)
    setState(result.state)
    setFeedback(result.error
      ? { text: result.error, error: true, at }
      : { text: result.state.events.at(-1)!.label, at })
    return !result.error
  }

  async function withEvidence(at: FeedbackSlot, task: () => Promise<void>) {
    if (pending.current) return
    pending.current = true
    setBusyAt(at)
    setFeedback(undefined)
    try {
      await task()
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : 'The sample receipt could not be processed.', error: true, at })
    } finally {
      pending.current = false
      setBusyAt(undefined)
    }
  }

  function chooseActor(role: SandboxRole) {
    setActor(role)
    // A result belongs to the role that produced it.
    setFeedback(undefined)
  }

  function chooseItem(key: string) {
    setSelected(key)
    setFeedback((current) => current?.at === 'item' ? undefined : current)
  }

  function notice(at: FeedbackSlot) {
    return (
      <div className="sandbox-feedback">
        {busyAt === at && <p role="status" className="muted">Hashing sample evidence…</p>}
        {feedback?.at === at && (
          <p className={feedback.error ? 'form-error' : 'sandbox-notice'} role={feedback.error ? 'alert' : 'status'}>
            {feedback.text}
          </p>
        )}
      </div>
    )
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!isPositiveInt64(amount)) {
      setFeedback({ text: 'Enter a positive whole amount in ugnot.', error: true, at: 'submit' })
      return
    }
    const form = new FormData(event.currentTarget)
    void withEvidence('submit', async () => {
      const digest = useSample ? await sampleSandboxDigest() : String(form.get('digest') ?? '')
      if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('Generate or enter a proof digest.')
      const id = state.nextId[lane]
      const commitment = await evidenceCommitment(SANDBOX_PROGRAM_ID, lane, String(id), digest)
      apply({
        type: 'reserve',
        lane,
        recipient: form.get('recipient') as SandboxRole,
        amount: BigInt(amount),
        hold: Number(form.get('hold')),
        memo: String(form.get('memo') ?? ''),
        commitment,
      }, 'submit')
      setSelected(`${lane}:${id}`)
    })
  }

  function runScenario(scenario: SandboxScenario) {
    void withEvidence('scenarios', async () => {
      const next = await runSandboxScenario(scenario)
      setState(next)
      setActor('observer')
      setSelected(undefined)
      setFloorInput(undefined)
      setActiveScenario(scenario)
      setFeedback({ text: next.events.at(-1)?.label ?? 'Scenario completed', at: 'scenarios' })
    })
  }

  function updateFloor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = floorValue.trim()
    if (!isNonNegativeInt64(value)) {
      setFeedback({ text: 'Enter a valid non-negative reserve floor in ugnot.', error: true, at: 'controls' })
      return
    }
    if (apply({ type: 'updateFloor', floor: BigInt(value) }, 'controls')) setFloorInput(undefined)
  }

  function reset() {
    setState(createSandbox())
    setActor('coordinator')
    setLane('maintenance')
    setAmount('600000')
    setBlocks('5')
    setFloorInput(undefined)
    setActiveScenario(undefined)
    setUseSample(true)
    setSelected(undefined)
    formRef.current?.reset()
    setFeedback({ text: 'Sandbox reset', at: 'scenarios' })
  }

  return (
    <div className="sandbox">
      {intro && <header className="sandbox-heading">
        <span className="sandbox-badge">
          <Icon name="flash" size={16} /> Local simulation · mirrors the treasury.gno v3 rules · no wallet needed
        </span>
        <h1 className="text-display">Interactive sandbox</h1>
        <p className="muted">Try three spending policies on one 1.00 GNOT fund. Switch roles to submit, review, challenge, or withdraw.</p>
      </header>}
      <div className="workspace-grid">
        <section className="dashboard-panel overview-panel" aria-labelledby="sandbox-balance">
          <div className="dashboard-heading">
            <h2 id="sandbox-balance">Sandbox balance</h2>
            <div className="sandbox-balance-status">
              <Status tone={state.status === 'active' ? 'green' : 'muted'}>{STATUS_LABELS[state.status]}</Status>
              {state.pruned && <Status>Pruned</Status>}
            </div>
          </div>
          <LedgerOverview balance={sandboxLedger(state)} reserveFloor={String(state.reserveFloor)} />
          <span className="overview-mark" aria-hidden><span /></span>
        </section>
        <section className="dashboard-panel sandbox-policies" aria-label="Sandbox spending policies">
          <div className="dashboard-heading"><h2>Teams</h2></div>
          {SANDBOX_LANES.map((key) => {
            const policy = SANDBOX_POLICIES[key]
            const used = String(state.usage[key][period] ?? 0n)
            return (
              <div className="policy-row" data-lane={key} key={key}>
                <div className="policy-row-heading">
                  <span className={`candy-tile candy-${candyByLane[key]}`}><Icon name={iconByLane[key]} /></span>
                  <span className="policy-text">
                    <strong>{policy.title}</strong>
                    <small>{key === 'maintenance'
                      ? '2 of 3 reviewers · self-review blocked'
                      : key === 'reimbursements'
                        ? 'Clerk submits · finance decides'
                        : `Guardian veto · settle after ${SANDBOX_CHALLENGE_BLOCKS} blocks · can use reserve`}</small>
                  </span>
                </div>
                <div className="policy-usage">
                  <div className="policy-cap-amounts">
                    <span>Period {period} cap</span>
                    <span>{formatAmount(used)} / {formatAmount(String(policy.periodCap))} ugnot</span>
                  </div>
                  <progress className="policy-meter" aria-label={`${policy.title} period usage`} value={percentageOf(used, String(policy.periodCap))} max={100} />
                </div>
              </div>
            )
          })}
        </section>
      </div>

      <fieldset className="sandbox-controls" disabled={busy}>
        <legend className="sr-only">Sandbox controls</legend>
        <section className="dashboard-panel" aria-labelledby="sandbox-scenarios">
          <div className="dashboard-heading"><h2 id="sandbox-scenarios">Guided scenarios</h2></div>
          <p className="muted">Each scenario starts with a fresh fund.</p>
          <div className="sandbox-scenarios">
            {(Object.entries(SANDBOX_SCENARIOS) as [SandboxScenario, string][]).map(([key, label]) => (
              <button type="button" className="button button-outline button-small" key={key} aria-pressed={activeScenario === key} onClick={() => runScenario(key)}>
                {label} <Icon name="arrow" size={15} />
              </button>
            ))}
            <button type="button" className="quiet-link" onClick={reset}><Icon name="refresh" size={15} /> Reset sandbox</button>
          </div>
          {notice('scenarios')}
          {activeScenario && (
            <section className="sandbox-walkthrough" aria-labelledby="sandbox-walkthrough-title">
              <h3 id="sandbox-walkthrough-title">Scenario walkthrough</h3>
              <ol>
                {SANDBOX_SCENARIO_STEPS[activeScenario].map((step) => <li key={step}>{step}</li>)}
              </ol>
            </section>
          )}
        </section>

        <section className="dashboard-panel sandbox-role-panel" aria-labelledby="sandbox-roles">
          <div className="dashboard-heading">
            <h2 id="sandbox-roles">Act as {SANDBOX_ROLES[actor]}</h2>
            <span className="label-mono">Block {formatAmount(String(state.height))}</span>
          </div>
          <div className="sandbox-role-groups" role="group" aria-label="Sandbox roles">
            {Object.entries(roleGroups).map(([group, roles]) => (
              <div className="sandbox-role-group" role="group" aria-label={group} key={group}>
                <p className="label-mono" aria-hidden="true">{group}</p>
                <div className="activity-tabs sandbox-roles">
                  {roles.map((key) => (
                    <button type="button" key={key} aria-pressed={actor === key} onClick={() => chooseActor(key)}>{SANDBOX_ROLES[key]}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="sandbox-clock">
            <label className="form-field">
              <span>Blocks to advance</span>
              <input type="number" min="1" step="1" value={blocks} onChange={(event) => setBlocks(event.target.value)} />
            </label>
            <button type="button" className="button button-outline button-small" onClick={() => apply({ type: 'advance', blocks: Number(blocks) }, 'controls')}>
              <Icon name="clock" size={16} /> Advance blocks
            </button>
            {state.status === 'active' && (
              <button type="button" className="button button-outline button-small" onClick={() => apply({ type: 'close' }, 'controls')}>Close issuance</button>
            )}
            {state.status === 'issuance_closed' && (
              <button type="button" className="button button-outline button-small" onClick={() => apply({ type: 'finalize' }, 'controls')}>Finalize program</button>
            )}
            {state.refund && !state.refund.paid && (
              <button type="button" className="button button-outline button-small" onClick={() => apply({ type: 'refund' }, 'controls')}>Withdraw sponsor refund</button>
            )}
            {canPrune && (
              <button type="button" className="button button-outline button-small" onClick={() => apply({ type: 'prune' }, 'controls')}>Prune closed records</button>
            )}
          </div>
          {state.status === 'active' && (
            <div className="sandbox-ledger-actions">
              <button type="button" className="button button-outline button-small" onClick={() => apply({ type: 'fund', amount: 250_000n }, 'controls')}>
                <Icon name="plus" size={16} /> Top up (+0.25 GNOT)
              </button>
              <form className="sandbox-floor" onSubmit={updateFloor}>
                <label className="form-field">
                  <span>Reserve floor (ugnot)</span>
                  <input inputMode="numeric" value={floorValue} maxLength={19} required onChange={(event) => setFloorInput(event.target.value)} />
                </label>
                <button type="submit" className="button button-outline button-small">Update reserve floor</button>
              </form>
            </div>
          )}
          {notice('controls')}
        </section>

        <div className="sandbox-work">
          <section className="dashboard-panel" aria-labelledby="sandbox-submit">
            <div className="dashboard-heading"><h2 id="sandbox-submit">Submit a request</h2></div>
            <form className="dialog-form" onSubmit={submit} ref={formRef}>
              <div className="spend-fields">
                <label className="form-field">
                  <span>Team</span>
                  <select value={lane} onChange={(event) => setLane(event.target.value as SandboxLane)}>
                    {SANDBOX_LANES.map((key) => <option key={key} value={key}>{SANDBOX_POLICIES[key].title}</option>)}
                  </select>
                </label>
                <label className="form-field">
                  <span>Sandbox recipient</span>
                  <select name="recipient" defaultValue="recipient">
                    {Object.entries(SANDBOX_ROLES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                </label>
                <label className="form-field">
                  <span>Amount (ugnot)</span>
                  <input type="number" min="1" step="1" value={amount} required onChange={(event) => setAmount(event.target.value)} />
                </label>
                <label className="form-field">
                  <span>Hold length (blocks)</span>
                  <input name="hold" type="number" min="1" max={SANDBOX_MAX_HOLD} step="1" defaultValue="20" required />
                </label>
              </div>
              {check && (
                <p className="sandbox-limit-hint muted">
                  {check.bindingConstraint
                    ? `${capitalize(SPEND_LIMITS[check.bindingConstraint].error)} · max ${formatAmount(String(check.maxAllowed))} ugnot`
                    : `Fits the lane limits · ${formatGnot(amount)}`}
                </p>
              )}
              <label className="form-field">
                <span>Memo (optional)</span>
                <input name="memo" maxLength={80} />
              </label>
              <label className="spend-reserve">
                <input type="checkbox" checked={useSample} onChange={(event) => setUseSample(event.target.checked)} />
                <span>Use a sample receipt commitment</span>
              </label>
              {!useSample && (
                <EvidenceInput context={{ program: SANDBOX_PROGRAM_ID, lane }} field={evidenceField} disabled={busy} />
              )}
              <RoleSwitch actor={actor} roles={[SANDBOX_POLICIES[lane].submitter]} onActor={chooseActor}>
                Only the {SANDBOX_ROLES[SANDBOX_POLICIES[lane].submitter].toLowerCase()} submits {SANDBOX_POLICIES[lane].item.toLowerCase()}s.
              </RoleSwitch>
              <button type="submit" className="button button-wide">Submit {SANDBOX_POLICIES[lane].item.toLowerCase()}</button>
              {notice('submit')}
            </form>
          </section>
          <section className="dashboard-panel sandbox-items" aria-labelledby="sandbox-items">
            <div className="dashboard-heading"><h2 id="sandbox-items">Reservations and claims</h2></div>
            {item ? (
              <>
                <div className="sandbox-item-list" role="group" aria-label="Choose a sandbox item">
                  {state.items.map((entry) => (
                    <button
                      key={itemKey(entry)}
                      type="button"
                      className="sandbox-item-row"
                      aria-pressed={entry === item}
                      onClick={() => chooseItem(itemKey(entry))}
                    >
                      <span>{SANDBOX_POLICIES[entry.lane].item} #{entry.id}</span>
                      <ItemBadge item={entry} />
                    </button>
                  ))}
                </div>
                <SandboxItemActions
                  key={itemKey(item)}
                  item={item}
                  height={state.height}
                  busy={busy}
                  actor={actor}
                  onActor={chooseActor}
                  onAction={(command) => apply(command, 'item')}
                  notice={notice('item')}
                />
              </>
            ) : (
              <EmptyState icon="layers" title={state.pruned ? 'Closed reservation records were pruned.' : 'No sandbox reservations yet.'}>
                {!state.pruned && <p>Submit a request or choose a guided scenario.</p>}
              </EmptyState>
            )}
          </section>
        </div>
      </fieldset>

      <section className="dashboard-panel sandbox-events" id="activity" aria-labelledby="sandbox-log">
        <div className="dashboard-heading"><h2 id="sandbox-log">Sandbox event log</h2></div>
        {/* The list scrolls inside this box so its timeline line and dots stay whole at the edge. */}
        <div className="sandbox-log">
          <ol className="history-list" reversed>
            {state.events.slice().reverse().map((event, index) => (
              <li className="sandbox-event history-transaction" data-blocked={event.blocked || undefined} key={state.events.length - index}>
                <div>
                  <strong>{event.label}</strong>
                  {event.detail && <p>{event.detail}</p>}
                  <small className="label-mono">Block {formatAmount(String(event.height))} · {SANDBOX_ROLES[event.actor]}</small>
                </div>
                {event.amount !== undefined && <CoinAmount value={String(event.amount)} />}
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  )
}

/** Who can take an item's next step, when only some roles can. */
function nextStep(item: SandboxItem, height: number): { roles: SandboxRole[]; rule: string } | undefined {
  if (item.status === 'approved') {
    return item.paid ? undefined : { roles: [item.recipient], rule: 'Only the recipient withdraws an approved claim.' }
  }
  if (item.status !== 'reserved' || height >= item.deadline) return undefined
  if (item.lane === 'maintenance') {
    const roles = SANDBOX_REVIEWERS.filter((role) => role !== item.recipient && !item.votes[role])
    return roles.length ? { roles, rule: 'Two matching reviewer votes decide a milestone, and nobody reviews their own.' } : undefined
  }
  if (item.lane === 'reimbursements') return { roles: ['finance'], rule: 'The finance officer decides expenses.' }
  if (item.challengeEnd !== undefined && height < item.challengeEnd) {
    return {
      roles: ['guardian', 'guardian2'],
      rule: `A guardian can veto until block ${formatAmount(String(item.challengeEnd))}. After that anyone can settle.`,
    }
  }
  return undefined
}

/** Names the role a step needs and switches to it in place, so nobody has to scroll back up to the role picker. */
function RoleSwitch({ actor, roles, onActor, children }: {
  actor: SandboxRole
  roles: readonly SandboxRole[]
  onActor: (role: SandboxRole) => void
  children: ReactNode
}) {
  const ready = roles.includes(actor)
  return (
    <div className="sandbox-handoff" data-ready={ready || undefined}>
      <p>
        <strong>{ready ? `Acting as ${SANDBOX_ROLES[actor]}.` : `${SANDBOX_ROLES[actor]} can't take this step.`}</strong>{' '}
        {children}
      </p>
      <div className="sandbox-handoff-roles" role="group" aria-label="Act as">
        {roles.map((role) => (
          <button type="button" key={role} aria-pressed={actor === role} onClick={() => onActor(role)}>
            {actor === role && <Icon name="check" size={14} />}
            {SANDBOX_ROLES[role]}
          </button>
        ))}
      </div>
    </div>
  )
}

function SandboxItemActions({ item, height, busy, actor, onActor, onAction, notice }: {
  item: SandboxItem
  height: number
  busy: boolean
  actor: SandboxRole
  onActor: (role: SandboxRole) => void
  onAction: (command: SandboxCommand) => void
  notice: ReactNode
}) {
  const [reason, setReason] = useState('')
  const { lane, id } = item
  const pending = item.status === 'reserved'
  const expired = height >= item.deadline
  const step = nextStep(item, height)
  const roleSwitch = step && (
    <RoleSwitch actor={actor} roles={step.roles} onActor={onActor}>{step.rule}</RoleSwitch>
  )
  function vote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const button = (event.nativeEvent as SubmitEvent).submitter
    onAction({
      type: 'vote', lane, id,
      approve: !(button instanceof HTMLButtonElement && button.value === 'reject'),
      commitment: String(new FormData(event.currentTarget).get('commitment') ?? ''),
    })
  }
  return (
    <div className="sandbox-item-detail">
      <div className="sandbox-item-facts">
        <div>
          <strong>{SANDBOX_POLICIES[lane].item} #{id}</strong>
          <p className="muted">{SANDBOX_ROLES[item.recipient]} · Deadline {formatAmount(String(item.deadline))}</p>
        </div>
        <CoinAmount value={String(item.amount)} />
      </div>
      {item.memo && <p>{item.memo}</p>}
      {lane === 'maintenance' && (
        <QuorumStepper
          resolved={!pending || expired}
          slots={SANDBOX_REVIEWERS.map((role) => ({ vote: item.votes[role], blocked: role === item.recipient }))}
        />
      )}
      {item.challengeEnd !== undefined && (
        <p className="sandbox-challenge">
          <Icon name="clock" size={17} />
          {height < item.challengeEnd
            ? `Challenge window ends at block ${formatAmount(String(item.challengeEnd))}`
            : `Challenge window closed at block ${formatAmount(String(item.challengeEnd))}`}
        </p>
      )}
      {pending && roleSwitch}
      {pending && !expired && lane !== 'optimistic' ? (
        <form className="dialog-form" onSubmit={vote}>
          <EvidenceInput
            context={{ program: SANDBOX_PROGRAM_ID, lane, item: String(id), commitment: item.commitment }}
            field={decisionField}
            disabled={busy}
            sampleNonce={SANDBOX_SAMPLE_NONCE}
          />
          <div className="dialog-shortcuts">
            <button type="submit" value="approve" className="button button-small">{lane === 'maintenance' ? 'Vote to approve' : 'Approve expense'}</button>
            <button type="submit" value="reject" className="button button-small button-outline">{lane === 'maintenance' ? 'Vote to reject' : 'Reject expense'}</button>
          </div>
        </form>
      ) : <EvidenceBanner label="Item commitment" value={item.commitment} />}
      {pending && !expired && lane === 'optimistic' && (
        <div className="dialog-form">
          {item.commitment && (
            <details className="advanced-settings proposal-evidence">
              <summary>Verify off-chain receipt before vetoing</summary>
              <EvidenceInput
                context={{ program: SANDBOX_PROGRAM_ID, lane, item: String(id), commitment: item.commitment }}
                disabled={busy}
                sampleNonce={SANDBOX_SAMPLE_NONCE}
              />
            </details>
          )}
          <label className="form-field">
            <span>Veto reason</span>
            <input value={reason} maxLength={80} onChange={(event) => setReason(event.target.value)} />
          </label>
          <div className="dialog-shortcuts">
            <button type="button" className="button button-small button-outline" onClick={() => onAction({ type: 'veto', lane, id, reason })}>Veto proposal</button>
            <button type="button" className="button button-small" onClick={() => onAction({ type: 'settle', lane, id })}>Settle proposal</button>
          </div>
        </div>
      )}
      {!pending && roleSwitch}
      <div className="dialog-shortcuts">
        {pending && expired && (
          <button type="button" className="button button-small" onClick={() => onAction({ type: 'expire', lane, id })}>Expire hold</button>
        )}
        {pending && !expired && (
          <button type="button" className="quiet-link" onClick={() => onAction({ type: 'cancel', lane, id })}>Cancel hold</button>
        )}
        {item.status === 'approved' && !item.paid && (
          <button type="button" className="button button-small" onClick={() => onAction({ type: 'withdraw', lane, id })}>Withdraw payment</button>
        )}
      </div>
      {notice}
    </div>
  )
}
