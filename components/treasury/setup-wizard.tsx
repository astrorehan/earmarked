'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useId, useMemo, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { Icon } from '@/components/ui'
import { formatReadableAmount, readableUnit } from '@/lib/assets'
import {
  ADENA_URL,
  chainName,
  CURRENT_RELEASE,
  formatGnot,
  hasOpenFunding,
  isPositiveInt64,
  MAX_POLICIES,
  networkOf,
  policyInfo,
  SITE_URL,
  TESTNET_RELEASE,
  transactionLink,
  type Release,
} from '@/lib/budget'
import {
  buildSetupCalls,
  cloneTemplatePlan,
  createBlankTeam,
  estimateSetupBatchBudget,
  parseAddressList,
  predictNextProgramId,
  SETUP_TEMPLATES,
  TEAM_KIND_COPY,
  validateSetupPlan,
  type SetupPlan,
  type SetupRelease,
  type SetupTeamKind,
  type SetupTeamPlan,
  type SetupTemplateId,
} from '@/lib/setup-plan'
import {
  adena,
  connectWallet,
  gnokeyCommand,
  isAddress,
  setWalletRemembered,
  signBatch,
  switchNetwork,
  type Receipt,
  type WalletAccount,
} from '@/lib/wallet'
import { Dialog } from './dialog'
import { Medallion, teamMark, type CoinMark } from './medallion'
import { readTreasury, useTreasuryRead } from './read'

type WizardStep = 'template' | 'basics' | 'teams' | 'review' | 'pending' | 'done'

type PendingSetupTransaction = {
  receipt: Receipt
  hash: string
  predictedId: string
  release: SetupRelease
  opensFund: boolean
}

export type SetupTransactionLookup = {
  status: 'submitted' | 'confirmed' | 'rejected'
  id: string | null
  error?: string
}

export type SetupTransactionOutcome =
  | { kind: 'pending' }
  | { kind: 'confirmed'; id: string }
  | { kind: 'failed'; error?: string; checkRace: boolean }

export const SETUP_POLL_INITIAL_MS = 1_000
export const SETUP_POLL_MAX_MS = 15_000

/** Backoff between transaction confirmation checks: 1 s, 2 s, 4 s, 8 s, then 15 s. */
export function setupPollDelay(attempt: number): number {
  return Math.min(SETUP_POLL_INITIAL_MS * 2 ** Math.max(0, attempt), SETUP_POLL_MAX_MS)
}

/** Turns a transaction status lookup into a wizard outcome without ever falling back to a predicted ID. */
export function resolveSetupTransaction(
  result: SetupTransactionLookup,
  release: SetupRelease,
): SetupTransactionOutcome {
  if (result.status === 'submitted') return { kind: 'pending' }
  if (result.status === 'confirmed') {
    if (isPositiveInt64(result.id)) return { kind: 'confirmed', id: result.id }
    return {
      kind: 'failed',
      error: `The transaction was confirmed on ${chainName(release)}, but no fund number was returned. Check your recent funds before retrying.`,
      checkRace: false,
    }
  }
  return { kind: 'failed', error: result.error, checkRace: true }
}

/** Honest headline and one-line summary for the confirmed done step (live fund vs saved draft). */
export function setupDoneCopy(opensFund: boolean, programId: string, release: SetupRelease) {
  const place = networkOf(release).name
  return opensFund
    ? {
        title: 'Your fund is live',
        summary: `Fund #${programId} was created on ${place}.`,
      }
    : {
        title: 'Your draft is ready',
        summary: `Fund #${programId} is saved as a draft on ${place}. Add an opening deposit to open it for requests.`,
      }
}

const TEMPLATE_MARKS: Record<SetupTemplateId, CoinMark> = {
  'hackathon-prize-pool': 'trophy',
  'hackathon-team': 'crew',
  'oss-project-budget': 'branch',
  'gno-grant-program': 'hall',
  'open-micro-grants': 'open_grants',
  'sub-dao-ai-agent': 'agent',
}

const STEP_ORDER: readonly { id: Exclude<WizardStep, 'pending' | 'done'>; label: string }[] = [
  { id: 'template', label: 'Template' },
  { id: 'basics', label: 'Basics' },
  { id: 'teams', label: 'Teams' },
  { id: 'review', label: 'Review' },
]

const TEAM_KIND_OPTIONS: readonly SetupTeamKind[] = [
  'maintenance',
  'reimbursements',
  'open_grants',
  'escalation',
  'optimistic',
  'stipends',
]

function shareBaseOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '')
  }
  return SITE_URL
}

/** The networks a new fund can go on: mainnet, or the testnet's current release. */
const SETUP_NETWORKS: readonly SetupRelease[] = ['mainnet', TESTNET_RELEASE]

function buildFundPath(id: string, release: Release): string {
  return `/treasury?program=${encodeURIComponent(id)}&release=${encodeURIComponent(release)}`
}

function buildTeamPath(id: string, teamSlug: string, release: Release): string {
  return `/treasury/teams/${encodeURIComponent(teamSlug)}?program=${encodeURIComponent(id)}&release=${encodeURIComponent(release)}`
}

/** One line on who decides, shown next to the team's budget before signing. */
function approvalLine(team: SetupTeamPlan): string {
  switch (team.kind) {
    case 'maintenance':
    case 'open_grants':
      return `${team.quorum} of ${team.reviewers.filter(Boolean).length} reviewers approve`
    case 'stipends':
      return `${team.quorum} of ${team.approvers.filter(Boolean).length} approvers agree`
    case 'reimbursements':
      return 'The finance approver decides'
    case 'escalation':
      return 'Bigger payments need more approvals'
    case 'optimistic':
      return `A guardian can veto for ${team.challengeDays} ${team.challengeDays === 1 ? 'day' : 'days'}`
  }
}

/** An emptied number input stays empty and fails validation instead of turning into 0. */
function readNumber(value: string): number {
  return value.trim() === '' ? Number.NaN : Number(value)
}

function Field({
  id,
  label,
  note,
  error,
  action,
  children,
}: {
  id: string
  label: string
  note?: string
  error?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="wizard-field">
      <div className="wizard-field-head">
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      {children}
      {error ? (
        <p className="wizard-inline-error" id={`${id}-note`} role="alert">
          {error}
        </p>
      ) : (
        note && (
          <p className="wizard-hint" id={`${id}-note`}>
            {note}
          </p>
        )
      )}
    </div>
  )
}

function ValueField({
  id,
  label,
  note,
  error,
  unit,
  onValue,
  ...input
}: {
  id: string
  label: string
  note?: string
  error?: string
  unit?: string
  onValue: (value: string) => void
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'onChange'>) {
  const describedBy = [unit && `${id}-unit`, (error || note) && `${id}-note`].filter(Boolean).join(' ')
  return (
    <Field id={id} label={label} note={note} error={error}>
      <span className="wizard-input">
        <input
          {...input}
          id={id}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy || undefined}
          onChange={(event) => onValue(event.target.value)}
        />
        {unit && (
          <span className="wizard-unit" id={`${id}-unit`}>
            {unit}
          </span>
        )}
      </span>
    </Field>
  )
}

/** Rarely changed settings stay folded, and unfold on their own when one of them needs fixing. */
function MoreSettings({ needsAttention, children }: { needsAttention: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(needsAttention)
  useEffect(() => {
    if (needsAttention) setOpen(true)
  }, [needsAttention])
  return (
    <details className="wizard-more" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        More settings <Icon name="chevron" size={16} />
      </summary>
      <div className="wizard-more-body">{children}</div>
    </details>
  )
}

function AddressField({
  id,
  label,
  note,
  value,
  error,
  walletAddress,
  onChange,
}: {
  id: string
  label: string
  note: string
  value: string
  error?: string
  walletAddress?: string
  onChange: (next: string) => void
}) {
  return (
    <Field
      id={id}
      label={label}
      note={note}
      error={error}
      action={
        walletAddress && value.trim() !== walletAddress ? (
          <button type="button" className="wizard-self-btn" onClick={() => onChange(walletAddress)}>
            Use my wallet
          </button>
        ) : undefined
      }
    >
      <input
        id={id}
        className="mono"
        type="text"
        value={value}
        placeholder="g1…"
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        maxLength={64}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={`${id}-note`}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  )
}

function ReviewersField({
  id,
  label,
  note,
  reviewers,
  error,
  onChange,
}: {
  id: string
  label: string
  note: string
  reviewers: string[]
  error?: string
  onChange: (next: string[]) => void
}) {
  const [text, setText] = useState(() => reviewers.filter(Boolean).join('\n'))
  const validCount = parseAddressList(text).filter(isAddress).length

  return (
    <Field
      id={id}
      label={label}
      note={note}
      error={error}
      action={validCount > 0 ? <span className="wizard-count">{validCount} added</span> : undefined}
    >
      <textarea
        id={id}
        value={text}
        rows={3}
        placeholder="One g1 address per line"
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={`${id}-note`}
        onChange={(event) => {
          const nextText = event.target.value
          setText(nextText)
          onChange(parseAddressList(nextText))
        }}
      />
    </Field>
  )
}

export function SetupWizard({
  account: initialAccount,
  onAccount,
  onComplete,
  onCreated,
  onNavigate,
  onClose,
  initialTemplate = 'oss-project-budget',
  release: initialRelease = hasOpenFunding(CURRENT_RELEASE) ? CURRENT_RELEASE : 'mainnet',
}: {
  account?: WalletAccount
  /** The network the fund starts on; the review step can switch it before signing. */
  release?: SetupRelease
  onAccount?: (account?: WalletAccount) => void
  onComplete?: (receipt: Receipt) => void
  /** The fund exists now. It opens when the visitor is done with the links to share. */
  onCreated?: (path: string) => void
  onNavigate?: (path: string) => void
  onClose: () => void
  initialTemplate?: SetupTemplateId
}) {
  const baseId = useId()
  const [step, setStep] = useState<WizardStep>('template')
  const [selectedTemplate, setSelectedTemplate] = useState<SetupTemplateId>(initialTemplate)
  const [plan, setPlan] = useState<SetupPlan>(() => cloneTemplatePlan(initialTemplate))
  const [customAsset, setCustomAsset] = useState(false)
  const [addingTeam, setAddingTeam] = useState(false)
  const [showErrors, setShowErrors] = useState<Record<'basics' | 'teams', boolean>>({
    basics: false,
    teams: false,
  })
  const [account, setAccount] = useState<WalletAccount | undefined>(initialAccount)
  const [installed, setInstalled] = useState(false)
  const [walletBusy, setWalletBusy] = useState(false)
  const [signing, setSigning] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [latestRevision, setLatestRevision] = useState(0)
  const [resultReceipt, setResultReceipt] = useState<Receipt>()
  const [createdProgramId, setCreatedProgramId] = useState<string>()
  const [createdOpensFund, setCreatedOpensFund] = useState(false)
  const [pendingTx, setPendingTx] = useState<PendingSetupTransaction>()
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [network, setNetwork] = useState<SetupRelease>(initialRelease)
  const chain = networkOf(network)
  const pendingRef = useRef(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const onCreatedRef = useRef(onCreated)
  onCreatedRef.current = onCreated

  useEffect(() => {
    setAccount(initialAccount)
  }, [initialAccount])

  // Each step starts at its question, scrolled to the top, for sighted and screen reader users alike.
  useEffect(() => {
    headingRef.current?.closest('dialog')?.scrollTo({ top: 0 })
    headingRef.current?.focus({ preventScroll: true })
  }, [step])

  useEffect(() => {
    const check = () => setInstalled(Boolean(adena()))
    check()
    window.addEventListener('focus', check)
    return () => window.removeEventListener('focus', check)
  }, [])

  // Read LatestProgramID when reviewing so the summary shows the expected fund number.
  const latestRead = useTreasuryRead<{ id: string }>(
    step === 'review' ? `view=latest&release=${network}` : null,
    latestRevision,
  )

  const predictedIdForReview = useMemo(() => {
    if (latestRead.data?.id !== undefined) {
      try {
        return predictNextProgramId(latestRead.data.id)
      } catch {
        return '1'
      }
    }
    return '1'
  }, [latestRead.data?.id])

  const validation = useMemo(() => validateSetupPlan(plan, network), [plan, network])
  const asset = plan.asset.trim() || 'ugnot'
  const unitLabel = readableUnit(asset)
  const basicsValid = Object.keys(validation.basicsErrors).length === 0
  const teamsValid = Object.keys(validation.teamsErrors).length === 0
  const onChain = account?.chainId === chain.chainId

  const previewBuild = useMemo(() => {
    if (!validation.valid) return null
    try {
      return buildSetupCalls(plan, predictedIdForReview, network)
    } catch {
      return null
    }
  }, [plan, predictedIdForReview, validation.valid, network])

  function applyTemplate(id: SetupTemplateId) {
    setSelectedTemplate(id)
    setPlan(cloneTemplatePlan(id))
    setCustomAsset(false)
    setShowErrors({ basics: false, teams: false })
    setSubmitError('')
  }

  function updateTeam(index: number, updater: (team: SetupTeamPlan) => SetupTeamPlan) {
    setPlan((current) => ({
      ...current,
      teams: current.teams.map((entry, i) => (i === index ? updater(entry) : entry)),
    }))
  }

  function addTeam(kind: SetupTeamKind) {
    setAddingTeam(false)
    setPlan((current) => {
      if (current.teams.length >= MAX_POLICIES) return current
      const blank = createBlankTeam(
        kind,
        current.teams.map((team) => team.lane),
        current.maxHoldDays,
      )
      return { ...current, teams: [...current.teams, blank] }
    })
  }

  function removeTeam(index: number) {
    setPlan((current) => {
      if (current.teams.length <= 1) return current
      return { ...current, teams: current.teams.filter((_, i) => i !== index) }
    })
  }

  function goToStep(next: Exclude<WizardStep, 'pending' | 'done'>) {
    setSubmitError('')
    if (next === 'teams' && !basicsValid) {
      setShowErrors((prev) => ({ ...prev, basics: true }))
      setStep('basics')
      return
    }
    if (next === 'review') {
      if (!basicsValid) {
        setShowErrors((prev) => ({ ...prev, basics: true }))
        setStep('basics')
        return
      }
      if (!teamsValid) {
        setShowErrors((prev) => ({ ...prev, teams: true }))
        setStep('teams')
        return
      }
      setLatestRevision((value) => value + 1)
    }
    setStep(next)
  }

  async function handleConnectWallet() {
    setSubmitError('')
    setWalletBusy(true)
    try {
      const next = account ? await switchNetwork(network) : await connectWallet()
      setWalletRemembered(true)
      setAccount(next)
      onAccount?.(next)
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Adena could not be connected.')
    } finally {
      setWalletBusy(false)
    }
  }

  function finishCreated(receipt: Receipt, finalId: string, txRelease: SetupRelease, didOpenFund: boolean) {
    setPendingTx(undefined)
    setResultReceipt({ ...receipt, program: finalId, status: 'confirmed' })
    setCreatedProgramId(finalId)
    setCreatedOpensFund(didOpenFund)
    setStep('done')
    onCreatedRef.current?.(buildFundPath(finalId, txRelease))
  }

  async function reportSetupFailure(
    txRelease: SetupRelease,
    predictedId: string,
    errorMessage?: string,
    checkRace = true,
    signal?: AbortSignal,
  ) {
    setLatestRevision((value) => value + 1)
    const txChain = networkOf(txRelease)
    let raceNote = ''
    if (checkRace) {
      const refreshed = await readTreasury<{ id: string }>(`view=latest&release=${txRelease}`, signal).catch(() => undefined)
      if (signal?.aborted) return
      const freshNext = refreshed ? predictNextProgramId(refreshed.id) : undefined
      if (freshNext && freshNext !== predictedId) {
        raceNote = ` Another fund was created on ${txChain.short} while signing. The next fund number is now #${freshNext} — press sign again to retry.`
      }
    }
    setPendingTx(undefined)
    setStep('review')
    setSubmitError(
      `${errorMessage ?? `${txChain.short} rejected the transaction. Nothing was created.`}${raceNote}`,
    )
  }

  useEffect(() => {
    if (!pendingTx) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let attempts = 0
    const { receipt, hash, predictedId, release: txRelease, opensFund: didOpenFund } = pendingTx

    async function poll() {
      try {
        const result = await readTreasury<SetupTransactionLookup>(
          `view=transaction&release=${txRelease}&hash=${hash}`,
          controller.signal,
        )
        if (controller.signal.aborted) return
        const outcome = resolveSetupTransaction(result, txRelease)
        if (outcome.kind === 'confirmed') {
          finishCreated(receipt, outcome.id, txRelease, didOpenFund)
          return
        }
        if (outcome.kind === 'failed') {
          await reportSetupFailure(txRelease, predictedId, outcome.error, outcome.checkRace, controller.signal)
          return
        }
      } catch {
        if (controller.signal.aborted) return
      }
      timer = setTimeout(() => void poll(), setupPollDelay(attempts++))
    }

    timer = setTimeout(() => void poll(), setupPollDelay(attempts++))
    return () => {
      if (timer !== undefined) clearTimeout(timer)
      controller.abort()
    }
  }, [pendingTx])

  async function handleSign() {
    if (!account || account.chainId !== chain.chainId || pendingRef.current) return
    if (!validation.valid) {
      setShowErrors({ basics: true, teams: true })
      setStep(basicsValid ? 'teams' : 'basics')
      return
    }
    setSubmitError('')
    pendingRef.current = true
    setSigning(true)
    try {
      // Always read the latest fund ID right before signing so our predicted ID matches chain state.
      const latest = await readTreasury<{ id: string }>(`view=latest&release=${network}`)
      const predictedId = predictNextProgramId(latest.id)
      const built = buildSetupCalls(plan, predictedId, network)

      // Adena does not expose a multi-message simulation endpoint in the browser. We rely on
      // Gno's transaction atomicity: if another fund is created between LatestProgramID() and
      // block inclusion, AddPolicy/Configure fail and roll back CreateProgram with zero partial state.
      const receipt = await signBatch(built.calls, account.address)

      if (receipt.status === 'rejected') {
        await reportSetupFailure(network, predictedId, receipt.error)
        return
      }

      if (receipt.status === 'submitted') {
        if (!receipt.hash) {
          await reportSetupFailure(
            network,
            predictedId,
            'Adena returned no transaction hash. Check your recent funds before retrying.',
            false,
          )
          return
        }
        setPendingTx({ receipt, hash: receipt.hash, predictedId, release: network, opensFund: built.opensFund })
        setStep('pending')
        return
      }

      const finalId = receipt.program ?? predictedId
      finishCreated(receipt, finalId, network, built.opensFund)
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'The transaction could not be signed.')
    } finally {
      pendingRef.current = false
      setSigning(false)
    }
  }

  function finishAndClose() {
    if (resultReceipt) {
      onComplete?.(resultReceipt)
    } else if (pendingTx) {
      // Closed while the chain was still including it: the workspace keeps checking the receipt on its chain.
      onComplete?.(pendingTx.receipt)
    }
    onClose()
    if (createdProgramId) onNavigate?.(buildFundPath(createdProgramId, network))
  }

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
    } catch {
      setCopiedKey(null)
    }
  }

  const origin = shareBaseOrigin()
  const shareLinks = useMemo(() => {
    if (!createdProgramId) return []
    const fundUrl = `${origin}${buildFundPath(createdProgramId, network)}`
    return [
      {
        key: 'fund',
        label: `${plan.title.trim() || `Fund #${createdProgramId}`} overview`,
        url: fundUrl,
      },
      ...plan.teams.map((team) => ({
        key: `team-${team.lane}`,
        label: `${policyInfo(team.lane, team.kind).title} team`,
        url: `${origin}${buildTeamPath(createdProgramId, team.lane.trim().toLowerCase(), network)}`,
      })),
    ]
  }, [createdProgramId, origin, plan.teams, plan.title, network])

  const stepIndex = STEP_ORDER.findIndex((item) => item.id === step)
  const budget = previewBuild?.budget ?? estimateSetupBatchBudget([])
  const opensFund = previewBuild?.opensFund ?? false
  const locked = signing || walletBusy
  const amountMode = asset === 'ugnot' ? 'decimal' : 'numeric'
  const basicsError = (key: string) => (showErrors.basics ? validation.basicsErrors[key] : undefined)

  const heading = (text: string) => (
    <h3 className="wizard-question" ref={headingRef} tabIndex={-1}>
      {text}
    </h3>
  )

  const doneCopy = createdProgramId ? setupDoneCopy(createdOpensFund, createdProgramId, network) : undefined

  return (
    <Dialog
      title={
        step === 'done' && doneCopy
          ? doneCopy.title
          : step === 'pending' && pendingTx
            ? `Waiting for ${chainName(pendingTx.release)}`
            : 'Create a fund'
      }
      onClose={finishAndClose}
      busy={locked}
      className={`setup-wizard-dialog${step === 'done' || step === 'pending' ? ' is-done' : ''}`}
    >
      {step !== 'done' && step !== 'pending' && (
        <ol className="wizard-stepper" aria-label="Fund setup steps">
          {STEP_ORDER.map((item, idx) => (
            <li key={item.id}>
              <button
                type="button"
                className="wizard-step-btn"
                aria-current={item.id === step ? 'step' : undefined}
                data-done={idx < stepIndex ? 'true' : undefined}
                disabled={locked}
                onClick={() => goToStep(item.id)}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ol>
      )}

      {step === 'template' && (
        <div className="wizard-section">
          {heading('What is the fund for?')}
          <div className="wizard-templates" role="group" aria-label="Fund templates">
            {SETUP_TEMPLATES.map((template, index) => (
              <button
                key={template.id}
                type="button"
                className="wizard-template-card"
                style={{ animationDelay: `${index * 42}ms` }}
                aria-pressed={selectedTemplate === template.id}
                onClick={() => applyTemplate(template.id)}
              >
                <span className="wizard-template-top" aria-hidden>
                  <Medallion mark={TEMPLATE_MARKS[template.id]} />
                  <span className="wizard-template-check">
                    <Icon name="tick" size={14} />
                  </span>
                </span>
                <strong>{template.label}</strong>
                <span className="wizard-template-summary">{template.summary}</span>
              </button>
            ))}
          </div>
          <div className="wizard-footer">
            <button type="button" className="button" onClick={() => goToStep('basics')}>
              Continue <Icon name="arrow" size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 'basics' && (
        <div className="wizard-section">
          {heading('Name it and set the pace')}

          <div className="wizard-card">
            <ValueField
              id={`${baseId}-title`}
              label="Fund name"
              type="text"
              value={plan.title}
              maxLength={80}
              error={basicsError('title')}
              onValue={(title) => setPlan((current) => ({ ...current, title }))}
            />
            <ValueField
              id={`${baseId}-deposit`}
              label="Opening deposit"
              note="Enter 0 to add money later."
              unit={unitLabel}
              type="text"
              inputMode={amountMode}
              value={plan.initialDeposit ?? ''}
              error={basicsError('initialDeposit')}
              onValue={(initialDeposit) => setPlan((current) => ({ ...current, initialDeposit }))}
            />
            <div className="wizard-grid-2">
              <ValueField
                id={`${baseId}-period`}
                label="Budgets reset every"
                unit="days"
                type="number"
                min={1}
                step="any"
                value={Number.isFinite(plan.periodDays) ? plan.periodDays : ''}
                error={basicsError('periodDays')}
                onValue={(value) => setPlan((current) => ({ ...current, periodDays: readNumber(value) }))}
              />
              <ValueField
                id={`${baseId}-issue`}
                label="Takes requests for"
                unit="days"
                type="number"
                min={1}
                step="any"
                value={Number.isFinite(plan.issueDays) ? plan.issueDays : ''}
                error={basicsError('issueDays')}
                onValue={(value) => setPlan((current) => ({ ...current, issueDays: readNumber(value) }))}
              />
            </div>

            <MoreSettings
              needsAttention={['asset', 'reserveFloor', 'maxHoldDays', 'govDelayDays'].some((key) => basicsError(key))}
            >
              <div className="wizard-grid-2">
                <Field id={`${baseId}-asset-mode`} label="Asset">
                  <select
                    id={`${baseId}-asset-mode`}
                    value={customAsset ? 'custom' : 'gnot'}
                    onChange={(event) => {
                      const isCustom = event.target.value === 'custom'
                      setCustomAsset(isCustom)
                      if (!isCustom) setPlan((current) => ({ ...current, asset: 'ugnot' }))
                    }}
                  >
                    <option value="gnot">GNOT</option>
                    <option value="custom">Another coin or token</option>
                  </select>
                </Field>
                <ValueField
                  id={`${baseId}-floor`}
                  label="Reserve floor"
                  note="Kept back unless a team may spend it."
                  unit={unitLabel}
                  type="text"
                  inputMode={amountMode}
                  value={plan.reserveFloor}
                  error={basicsError('reserveFloor')}
                  onValue={(reserveFloor) => setPlan((current) => ({ ...current, reserveFloor }))}
                />
              </div>
              {customAsset && (
                <ValueField
                  id={`${baseId}-asset`}
                  label="Coin denom or GRC20 key"
                  className="mono"
                  type="text"
                  placeholder="grc20:t…"
                  value={plan.asset}
                  error={basicsError('asset')}
                  onValue={(value) => setPlan((current) => ({ ...current, asset: value }))}
                />
              )}
              <div className="wizard-grid-2">
                <ValueField
                  id={`${baseId}-hold`}
                  label="Longest review"
                  note="After that, held money is released."
                  unit="days"
                  type="number"
                  min={1}
                  step="any"
                  value={Number.isFinite(plan.maxHoldDays) ? plan.maxHoldDays : ''}
                  error={basicsError('maxHoldDays')}
                  onValue={(value) => setPlan((current) => ({ ...current, maxHoldDays: readNumber(value) }))}
                />
                <ValueField
                  id={`${baseId}-gov`}
                  label="Delay on rule changes"
                  note="Enter 0 for no delay."
                  unit="days"
                  type="number"
                  min={0}
                  step="any"
                  value={Number.isFinite(plan.govDelayDays) ? plan.govDelayDays : ''}
                  error={basicsError('govDelayDays')}
                  onValue={(value) => setPlan((current) => ({ ...current, govDelayDays: readNumber(value) }))}
                />
              </div>
            </MoreSettings>
          </div>

          <div className="wizard-footer">
            <button type="button" className="button wizard-back" onClick={() => setStep('template')}>
              Back
            </button>
            <button type="button" className="button" onClick={() => goToStep('teams')}>
              Continue <Icon name="arrow" size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 'teams' && (
        <div className="wizard-section">
          {heading('Who spends, and who approves?')}

          {showErrors.teams && validation.teamsErrors.teams && (
            <p className="form-error" role="alert">{validation.teamsErrors.teams}</p>
          )}

          {plan.teams.map((team, index) => {
            const id = `${baseId}-${index}`
            const err = (key: string) => (showErrors.teams ? validation.teamsErrors[`teams.${index}.${key}`] : undefined)
            const ruleCopy = TEAM_KIND_COPY[team.kind]
            const teamTitle = team.lane.trim() ? policyInfo(team.lane.trim(), team.kind).title : ruleCopy.label
            const approvals = (people: string[], min: number, label = 'Approvals needed') => (
              <ValueField
                id={`${id}-quorum`}
                label={label}
                unit={people.filter(Boolean).length > 0 ? `of ${people.filter(Boolean).length}` : undefined}
                type="number"
                min={min}
                max={7}
                value={'quorum' in team && Number.isFinite(team.quorum) ? team.quorum : ''}
                error={err('quorum')}
                onValue={(value) => updateTeam(index, (t) => ('quorum' in t ? { ...t, quorum: readNumber(value) } : t))}
              />
            )

            return (
              <section className="wizard-card" key={`${team.kind}-${index}`} aria-label={teamTitle}>
                <div className="wizard-team-head">
                  <Medallion mark={teamMark(team.lane, team.kind)} />
                  <div>
                    <h4>{teamTitle}</h4>
                    <p className="wizard-hint">{ruleCopy.ruleSentence}</p>
                  </div>
                  {plan.teams.length > 1 && (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Remove ${teamTitle}`}
                      title="Remove team"
                      onClick={() => removeTeam(index)}
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  )}
                </div>

                <div className="wizard-grid-2">
                  <ValueField
                    id={`${id}-pcap`}
                    label="Budget per period"
                    unit={unitLabel}
                    type="text"
                    inputMode={amountMode}
                    value={team.periodCap}
                    error={err('periodCap')}
                    onValue={(periodCap) => updateTeam(index, (t) => ({ ...t, periodCap }))}
                  />
                  <ValueField
                    id={`${id}-icap`}
                    label="Limit per request"
                    unit={unitLabel}
                    type="text"
                    inputMode={amountMode}
                    value={team.itemCap}
                    error={err('itemCap')}
                    onValue={(itemCap) => updateTeam(index, (t) => ({ ...t, itemCap }))}
                  />
                </div>

                {team.kind === 'maintenance' && (
                  <>
                    <AddressField
                      id={`${id}-coord`}
                      label="Coordinator"
                      note="Files the payment requests."
                      value={team.coordinator}
                      error={err('coordinator')}
                      walletAddress={account?.address}
                      onChange={(value) => updateTeam(index, (t) => (t.kind === 'maintenance' ? { ...t, coordinator: value } : t))}
                    />
                    <ReviewersField
                      id={`${id}-rev`}
                      label="Reviewers"
                      note="2 to 7 people. Nobody votes on their own payout."
                      reviewers={team.reviewers}
                      error={err('reviewers')}
                      onChange={(reviewers) => updateTeam(index, (t) => (t.kind === 'maintenance' ? { ...t, reviewers } : t))}
                    />
                    {approvals(team.reviewers, 2)}
                  </>
                )}

                {team.kind === 'reimbursements' && (
                  <div className="wizard-grid-2">
                    <AddressField
                      id={`${id}-clerk`}
                      label="Requester"
                      note="Files the expenses."
                      value={team.clerk}
                      error={err('clerk')}
                      walletAddress={account?.address}
                      onChange={(value) => updateTeam(index, (t) => (t.kind === 'reimbursements' ? { ...t, clerk: value } : t))}
                    />
                    <AddressField
                      id={`${id}-fin`}
                      label="Finance approver"
                      note="Must be someone else."
                      value={team.financeOfficer}
                      error={err('financeOfficer')}
                      walletAddress={account?.address}
                      onChange={(value) => updateTeam(index, (t) => (t.kind === 'reimbursements' ? { ...t, financeOfficer: value } : t))}
                    />
                  </div>
                )}

                {team.kind === 'escalation' && (
                  <>
                    <AddressField
                      id={`${id}-req`}
                      label="Requester"
                      note="Files the payment requests."
                      value={team.requester}
                      error={err('requester')}
                      walletAddress={account?.address}
                      onChange={(value) => updateTeam(index, (t) => (t.kind === 'escalation' ? { ...t, requester: value } : t))}
                    />
                    <div className="wizard-grid-2">
                      <AddressField
                        id={`${id}-petty`}
                        label="Tier 1 approver"
                        note="Decides small requests alone."
                        value={team.pettyApprover}
                        error={err('pettyApprover')}
                        walletAddress={account?.address}
                        onChange={(value) => updateTeam(index, (t) => (t.kind === 'escalation' ? { ...t, pettyApprover: value } : t))}
                      />
                      <ValueField
                        id={`${id}-plim`}
                        label="Tier 1 limit"
                        unit={unitLabel}
                        type="text"
                        inputMode={amountMode}
                        value={team.pettyLimit}
                        error={err('pettyLimit')}
                        onValue={(pettyLimit) => updateTeam(index, (t) => (t.kind === 'escalation' ? { ...t, pettyLimit } : t))}
                      />
                    </div>
                    <div className="wizard-grid-2">
                      <AddressField
                        id={`${id}-escfin`}
                        label="Finance approver"
                        note="Decides tier 2, co-approves tier 3."
                        value={team.financeOfficer}
                        error={err('financeOfficer')}
                        walletAddress={account?.address}
                        onChange={(value) => updateTeam(index, (t) => (t.kind === 'escalation' ? { ...t, financeOfficer: value } : t))}
                      />
                      <ValueField
                        id={`${id}-slim`}
                        label="Tier 2 limit"
                        unit={unitLabel}
                        type="text"
                        inputMode={amountMode}
                        value={team.standardLimit}
                        error={err('standardLimit')}
                        onValue={(standardLimit) => updateTeam(index, (t) => (t.kind === 'escalation' ? { ...t, standardLimit } : t))}
                      />
                    </div>
                    <ReviewersField
                      id={`${id}-escrev`}
                      label="Tier 3 reviewers"
                      note="2 to 7 people for anything above tier 2."
                      reviewers={team.reviewers}
                      error={err('reviewers')}
                      onChange={(reviewers) => updateTeam(index, (t) => (t.kind === 'escalation' ? { ...t, reviewers } : t))}
                    />
                    {approvals(team.reviewers, 2, 'Tier 3 approvals needed')}
                  </>
                )}

                {team.kind === 'optimistic' && (
                  <>
                    <AddressField
                      id={`${id}-prop`}
                      label="Proposer"
                      note="For example, your AI agent's wallet."
                      value={team.proposer}
                      error={err('proposer')}
                      walletAddress={account?.address}
                      onChange={(value) => updateTeam(index, (t) => (t.kind === 'optimistic' ? { ...t, proposer: value } : t))}
                    />
                    <div className="wizard-grid-2">
                      <AddressField
                        id={`${id}-g1`}
                        label="First guardian"
                        note="Can veto any proposal."
                        value={team.guardian1}
                        error={err('guardian1')}
                        walletAddress={account?.address}
                        onChange={(value) => updateTeam(index, (t) => (t.kind === 'optimistic' ? { ...t, guardian1: value } : t))}
                      />
                      <AddressField
                        id={`${id}-g2`}
                        label="Second guardian"
                        note="Can veto too, as a backup."
                        value={team.guardian2}
                        error={err('guardian2')}
                        walletAddress={account?.address}
                        onChange={(value) => updateTeam(index, (t) => (t.kind === 'optimistic' ? { ...t, guardian2: value } : t))}
                      />
                    </div>
                    <ValueField
                      id={`${id}-ch`}
                      label="Time to veto"
                      note={`Shorter than the longest review (${plan.maxHoldDays} days).`}
                      unit="days"
                      type="number"
                      min={0.01}
                      step="any"
                      value={Number.isFinite(team.challengeDays) ? team.challengeDays : ''}
                      error={err('challengeDays')}
                      onValue={(value) => updateTeam(index, (t) => (t.kind === 'optimistic' ? { ...t, challengeDays: readNumber(value) } : t))}
                    />
                  </>
                )}

                {team.kind === 'open_grants' && (
                  <>
                    <ReviewersField
                      id={`${id}-ogrev`}
                      label="Committee reviewers"
                      note="1 to 7 people. Nobody votes on their own application."
                      reviewers={team.reviewers}
                      error={err('reviewers')}
                      onChange={(reviewers) => updateTeam(index, (t) => (t.kind === 'open_grants' ? { ...t, reviewers } : t))}
                    />
                    {approvals(team.reviewers, 1)}
                  </>
                )}

                {team.kind === 'stipends' && (
                  <>
                    <ReviewersField
                      id={`${id}-stapp`}
                      label="Approvers"
                      note="1 to 7 people. Nobody votes on their own payment."
                      reviewers={team.approvers}
                      error={err('approvers')}
                      onChange={(approvers) => updateTeam(index, (t) => (t.kind === 'stipends' ? { ...t, approvers } : t))}
                    />
                    {approvals(team.approvers, 1)}
                  </>
                )}

                <MoreSettings needsAttention={['lane', 'maxOpen', 'maxHoldDays'].some((key) => err(key))}>
                  <ValueField
                    id={`${id}-name`}
                    label="Team name"
                    note="Lowercase letters, digits, - or _."
                    type="text"
                    value={team.lane}
                    maxLength={32}
                    spellCheck={false}
                    autoCapitalize="off"
                    error={err('lane')}
                    onValue={(lane) => updateTeam(index, (t) => ({ ...t, lane }))}
                  />
                  {team.kind === 'open_grants' && (
                    <div className="wizard-grid-2">
                      <ValueField
                        id={`${id}-ogopen`}
                        label="Open applications at once"
                        type="number"
                        min={1}
                        max={50}
                        value={Number.isFinite(team.maxOpen) ? team.maxOpen : ''}
                        error={err('maxOpen')}
                        onValue={(value) => updateTeam(index, (t) => (t.kind === 'open_grants' ? { ...t, maxOpen: readNumber(value) } : t))}
                      />
                      <ValueField
                        id={`${id}-oghold`}
                        label="Longest review"
                        unit="days"
                        type="number"
                        min={1}
                        step="any"
                        value={Number.isFinite(team.maxHoldDays) ? team.maxHoldDays : ''}
                        error={err('maxHoldDays')}
                        onValue={(value) => updateTeam(index, (t) => (t.kind === 'open_grants' ? { ...t, maxHoldDays: readNumber(value) } : t))}
                      />
                    </div>
                  )}
                  <label className="action-checkbox">
                    <input
                      type="checkbox"
                      checked={team.canBreachFloor}
                      onChange={(event) => updateTeam(index, (t) => ({ ...t, canBreachFloor: event.target.checked }))}
                    />
                    <span>May spend the reserve floor</span>
                  </label>
                </MoreSettings>
              </section>
            )
          })}

          {plan.teams.length < MAX_POLICIES &&
            (addingTeam ? (
              <div className="wizard-kinds" role="group" aria-label="Choose how the new team approves payments">
                {TEAM_KIND_OPTIONS.map((kind) => (
                  <button key={kind} type="button" className="wizard-kind" onClick={() => addTeam(kind)}>
                    <Medallion mark={teamMark(TEAM_KIND_COPY[kind].defaultLane, kind)} />
                    <span>{TEAM_KIND_COPY[kind].label}</span>
                  </button>
                ))}
              </div>
            ) : (
              <button type="button" className="wizard-add" onClick={() => setAddingTeam(true)}>
                <Icon name="plus" size={16} /> Add another team
              </button>
            ))}

          <div className="wizard-footer">
            <button type="button" className="button wizard-back" onClick={() => setStep('basics')}>
              Back
            </button>
            <button type="button" className="button" onClick={() => goToStep('review')}>
              Continue <Icon name="arrow" size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 'review' && previewBuild && (
        <div className="wizard-section">
          {heading('Check it, then sign once')}

          <div className="wizard-card">
            <div className="wizard-review-fund">
              <strong>{plan.title.trim()}</strong>
              <span className="wizard-hint">
                Takes requests for {plan.issueDays} {plan.issueDays === 1 ? 'day' : 'days'}
              </span>
            </div>
            <ul className="wizard-review-teams">
              {plan.teams.map((team) => (
                <li key={team.lane}>
                  <Medallion mark={teamMark(team.lane, team.kind)} />
                  <div>
                    <strong>{policyInfo(team.lane.trim(), team.kind).title}</strong>
                    <span className="wizard-hint">
                      {approvalLine(team)}, up to {team.itemCap} {unitLabel} each
                      {team.canBreachFloor && '. May spend the reserve floor'}
                    </span>
                  </div>
                  <div>
                    <strong>
                      {team.periodCap} {unitLabel}
                    </strong>
                    <span className="wizard-hint">
                      every {plan.periodDays} {plan.periodDays === 1 ? 'day' : 'days'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="wizard-network" role="radiogroup" aria-label="Network">
            {SETUP_NETWORKS.map((option) => {
              const optionChain = networkOf(option)
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={network === option}
                  className="wizard-network-option"
                  disabled={locked}
                  onClick={() => {
                    setNetwork(option)
                    setSubmitError('')
                    setLatestRevision((value) => value + 1)
                  }}
                >
                  <strong>{optionChain.testnet ? 'Testnet' : 'Mainnet'}</strong>
                  <small>{optionChain.testnet ? 'Free test GNOT' : 'Real GNOT'}</small>
                </button>
              )
            })}
          </div>
          <p className="wizard-hint">
            {chain.testnet
              ? `${chain.name}: the same contracts with free GNOT from the faucet. Good for a dry run.`
              : `${chain.name}: the deposit, fee and storage below are paid in real GNOT.`}
          </p>

          <dl className="wizard-costs">
            <div>
              <dt>Opening deposit</dt>
              <dd>
                {opensFund ? formatReadableAmount(budget.openingDepositRaw, budget.openingDenom) : 'None, stays a draft'}
              </dd>
            </div>
            {Number(plan.reserveFloor) > 0 && (
              <div>
                <dt>Reserve floor</dt>
                <dd>
                  {plan.reserveFloor} {unitLabel}
                </dd>
              </div>
            )}
            <div>
              <dt>Network fee</dt>
              <dd>{formatGnot(budget.gasFeeUgnot)}</dd>
            </div>
            <div>
              <dt>Storage deposit, refundable</dt>
              <dd>Up to {formatGnot(budget.maxStorageDepositUgnot)}</dd>
            </div>
          </dl>

          <details className="wizard-more">
            <summary>
              See the {previewBuild.calls.length} on-chain messages <Icon name="chevron" size={16} />
            </summary>
            <div className="wizard-more-body">
              <p className="wizard-hint">They run as one transaction. If one fails, nothing is created.</p>
              <ol className="wizard-calls">
                {previewBuild.calls.map((call, idx) => (
                  <li key={idx}>
                    <code className="mono">
                      {call.realm.split('/').slice(-2).join('/')}.{call.method}
                    </code>
                  </li>
                ))}
              </ol>
              {account && (
                <code className="wizard-cli mono">
                  {previewBuild.calls.map((call) => gnokeyCommand(call, account.address)).join(' &&\n')}
                </code>
              )}
            </div>
          </details>

          {submitError && (
            <div className="wizard-callout" data-tone="error" role="alert">
              <Icon name="alert" size={17} />
              <span>
                {submitError}
                {/insufficient|storage deposit/i.test(submitError) && chain.faucetUrl && (
                  <>
                    {' '}
                    <a className="quiet-link" href={chain.faucetUrl} target="_blank" rel="noreferrer">
                      Get test GNOT <Icon name="external" size={14} />
                    </a>
                  </>
                )}
              </span>
            </div>
          )}

          <div className="wizard-footer">
            <button type="button" className="button wizard-back" disabled={locked} onClick={() => setStep('teams')}>
              Back
            </button>
            {!account ? (
              installed ? (
                <button type="button" className="button" disabled={walletBusy} onClick={() => void handleConnectWallet()}>
                  <Icon name="wallet" size={16} />
                  {walletBusy ? 'Waiting for Adena…' : 'Connect Adena to create'}
                </button>
              ) : (
                <a href={ADENA_URL} className="button" target="_blank" rel="noreferrer">
                  Get Adena to create <Icon name="external" size={16} />
                </a>
              )
            ) : !onChain ? (
              <button type="button" className="button" disabled={walletBusy} onClick={() => void handleConnectWallet()}>
                <Icon name="refresh" size={16} />
                {walletBusy ? 'Switching network…' : `Switch Adena to ${chain.short}`}
              </button>
            ) : (
              <button type="button" className="button" disabled={signing} onClick={() => void handleSign()}>
                <Icon name="wallet" size={16} />
                {signing ? 'Waiting for Adena…' : opensFund ? 'Sign and open the fund' : 'Sign and create the fund'}
              </button>
            )}
          </div>
        </div>
      )}

      {step === 'pending' && pendingTx && (
        <div className="wizard-section">
          <h3 className="wizard-question" ref={headingRef} tabIndex={-1}>
            Transaction sent
          </h3>
          <p className="wizard-hint" role="status">
            Waiting for {networkOf(pendingTx.release).name} to include it in a block. Your share links will appear here once it confirms.{' '}
            <a className="quiet-link" href={transactionLink(pendingTx.hash, pendingTx.release)} target="_blank" rel="noreferrer">
              View transaction <Icon name="external" size={14} />
            </a>
          </p>
          <div className="wizard-footer">
            <button type="button" className="button wizard-back" onClick={finishAndClose}>
              Close
            </button>
          </div>
        </div>
      )}

      {step === 'done' && createdProgramId && doneCopy && (
        <div className="wizard-section">
          <p className="wizard-hint" role="status">
            {doneCopy.summary}{' '}
            {resultReceipt?.hash && (
              <a className="quiet-link" href={transactionLink(resultReceipt.hash, network)} target="_blank" rel="noreferrer">
                View transaction <Icon name="external" size={14} />
              </a>
            )}
          </p>

          <div className="wizard-card">
            <h3 className="wizard-share-title" ref={headingRef} tabIndex={-1}>
              Share these links with your approvers
            </h3>
            <ul className="wizard-share-list">
              {shareLinks.map((entry) => (
                <li key={entry.key}>
                  <span title={entry.url}>{entry.label}</span>
                  <button type="button" className="wizard-self-btn" onClick={() => void copyText(entry.key, entry.url)}>
                    <Icon name={copiedKey === entry.key ? 'tick' : 'copy'} size={14} />
                    {copiedKey === entry.key ? 'Copied' : 'Copy link'}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="wizard-footer">
            <button
              type="button"
              className="button wizard-back"
              onClick={() =>
                void copyText('all', shareLinks.map((entry) => `${entry.label}: ${entry.url}`).join('\n'))
              }
            >
              {copiedKey === 'all' ? 'Copied all' : 'Copy all links'}
            </button>
            <button type="button" className="button" onClick={finishAndClose}>
              Open Fund #{createdProgramId} <Icon name="arrow" size={16} />
            </button>
          </div>
        </div>
      )}
    </Dialog>
  )
}

/**
 * The address names the new fund as soon as it exists, so a reload opens it. Going there replaces the workspace and this
 * dialog with it, so that waits until the dialog is closed.
 */
export function SetupWizardWithRouter(props: Omit<Parameters<typeof SetupWizard>[0], 'onCreated' | 'onNavigate'>) {
  const router = useRouter()
  return (
    <SetupWizard
      {...props}
      onCreated={(path) => {
        window.history.pushState(null, '', path)
        router.prefetch(path)
      }}
      onNavigate={(path) => router.push(path)}
    />
  )
}
