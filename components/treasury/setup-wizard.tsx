'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Icon, PolicyTile, Status } from '@/components/ui'
import { formatReadableAmount, readableUnit } from '@/lib/assets'
import {
  ADENA_URL,
  CHAIN_ID,
  FAUCET_URL,
  formatGnot,
  MAX_POLICIES,
  policyInfo,
  SITE_URL,
  transactionLink,
  type Release,
} from '@/lib/budget'
import { formatBlocksPreview } from '@/lib/fund-presets'
import {
  buildSetupCalls,
  cloneTemplatePlan,
  createBlankTeam,
  daysToBlocks,
  estimateSetupBatchBudget,
  parseAddressList,
  predictNextProgramId,
  SETUP_RELEASE,
  SETUP_TEMPLATES,
  TEAM_KIND_COPY,
  validateSetupPlan,
  type SetupPlan,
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
  switchToOnyx,
  type Receipt,
  type WalletAccount,
} from '@/lib/wallet'
import { Dialog } from './dialog'
import { readTreasury, useTreasuryRead } from './read'

type WizardStep = 'template' | 'basics' | 'teams' | 'review' | 'done'

const STEP_ORDER: readonly { id: Exclude<WizardStep, 'done'>; label: string }[] = [
  { id: 'template', label: 'Template' },
  { id: 'basics', label: 'Basics' },
  { id: 'teams', label: 'Teams' },
  { id: 'review', label: 'Review & sign' },
]

const TEAM_KIND_OPTIONS: readonly SetupTeamKind[] = [
  'maintenance',
  'reimbursements',
  'open_grants',
  'escalation',
  'optimistic',
  'stipends',
]

function templateMessageCount(plan: SetupPlan): number {
  const openCount = (plan.initialDeposit ?? '').trim() && (plan.initialDeposit ?? '').trim() !== '0' ? 1 : 0
  return 1 + plan.teams.length * 2 + openCount
}

function shareBaseOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '')
  }
  return SITE_URL
}

function buildFundPath(id: string, release: Release = SETUP_RELEASE): string {
  return `/treasury?program=${encodeURIComponent(id)}&release=${encodeURIComponent(release)}`
}

function buildTeamPath(id: string, teamSlug: string, release: Release = SETUP_RELEASE): string {
  return `/treasury/teams/${encodeURIComponent(teamSlug)}?program=${encodeURIComponent(id)}&release=${encodeURIComponent(release)}`
}

function AddressField({
  id,
  label,
  roleHelp,
  value,
  error,
  disabled,
  walletAddress,
  onChange,
}: {
  id: string
  label: string
  roleHelp: string
  value: string
  error?: string
  disabled?: boolean
  walletAddress?: string
  onChange: (next: string) => void
}) {
  return (
    <div className="wizard-field">
      <div className="wizard-field-head">
        <label htmlFor={id}>{label}</label>
        {walletAddress && value.trim() !== walletAddress && (
          <button
            type="button"
            className="wizard-self-btn"
            disabled={disabled}
            onClick={() => onChange(walletAddress)}
          >
            Use my wallet
          </button>
        )}
      </div>
      <input
        id={id}
        className="mono"
        type="text"
        value={value}
        disabled={disabled}
        placeholder="g1..."
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        maxLength={64}
        aria-invalid={error ? 'true' : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      <p className="wizard-hint">{roleHelp}</p>
      {error && (
        <p className="wizard-inline-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function ReviewersField({
  id,
  label,
  roleHelp,
  reviewers,
  minCount,
  error,
  disabled,
  onChange,
}: {
  id: string
  label: string
  roleHelp: string
  reviewers: string[]
  minCount: number
  error?: string
  disabled?: boolean
  onChange: (next: string[]) => void
}) {
  const [text, setText] = useState(() => reviewers.filter(Boolean).join('\n'))
  const parsed = parseAddressList(text)
  const validCount = parsed.filter(isAddress).length

  return (
    <div className="wizard-field">
      <div className="wizard-field-head">
        <label htmlFor={id}>{label}</label>
        <small className="wizard-hint">
          {validCount} valid {validCount === 1 ? 'address' : 'addresses'} (min {minCount}, max 7)
        </small>
      </div>
      <textarea
        id={id}
        value={text}
        disabled={disabled}
        placeholder={'Paste g1 addresses, one per line or separated by commas'}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        aria-invalid={error ? 'true' : undefined}
        onChange={(event) => {
          const nextText = event.target.value
          setText(nextText)
          onChange(parseAddressList(nextText))
        }}
      />
      <p className="wizard-hint">{roleHelp}</p>
      {error && (
        <p className="wizard-inline-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export function SetupWizard({
  account: initialAccount,
  onAccount,
  onComplete,
  onNavigate,
  onClose,
  initialTemplate = 'oss-project-budget',
}: {
  account?: WalletAccount
  onAccount?: (account?: WalletAccount) => void
  onComplete?: (receipt: Receipt) => void
  onNavigate?: (path: string) => void
  onClose: () => void
  initialTemplate?: SetupTemplateId
}) {
  const baseId = useId()
  const [step, setStep] = useState<WizardStep>('template')
  const [selectedTemplate, setSelectedTemplate] = useState<SetupTemplateId>(initialTemplate)
  const [plan, setPlan] = useState<SetupPlan>(() => cloneTemplatePlan(initialTemplate))
  const [customAsset, setCustomAsset] = useState(false)
  const [newTeamKind, setNewTeamKind] = useState<SetupTeamKind>('open_grants')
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
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const pendingRef = useRef(false)

  useEffect(() => {
    setAccount(initialAccount)
  }, [initialAccount])

  useEffect(() => {
    const check = () => setInstalled(Boolean(adena()))
    check()
    window.addEventListener('focus', check)
    return () => window.removeEventListener('focus', check)
  }, [])

  // Read LatestProgramID when reviewing so the summary shows the expected fund number.
  const latestRead = useTreasuryRead<{ id: string }>(
    step === 'review' ? `view=latest&release=${SETUP_RELEASE}` : null,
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

  const validation = useMemo(() => validateSetupPlan(plan), [plan])
  const asset = plan.asset.trim() || 'ugnot'
  const unitLabel = readableUnit(asset)
  const basicsValid = Object.keys(validation.basicsErrors).length === 0
  const teamsValid = Object.keys(validation.teamsErrors).length === 0
  const onOnyx = account?.chainId === CHAIN_ID

  const previewBuild = useMemo(() => {
    if (!validation.valid) return null
    try {
      return buildSetupCalls(plan, predictedIdForReview)
    } catch {
      return null
    }
  }, [plan, predictedIdForReview, validation.valid])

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

  function addTeam() {
    setPlan((current) => {
      if (current.teams.length >= MAX_POLICIES) return current
      const blank = createBlankTeam(
        newTeamKind,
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

  function goToStep(next: Exclude<WizardStep, 'done'>) {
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
      const next = account ? await switchToOnyx() : await connectWallet()
      setWalletRemembered(true)
      setAccount(next)
      onAccount?.(next)
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Adena could not be connected.')
    } finally {
      setWalletBusy(false)
    }
  }

  async function handleSign() {
    if (!account || account.chainId !== CHAIN_ID || pendingRef.current) return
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
      const latest = await readTreasury<{ id: string }>(`view=latest&release=${SETUP_RELEASE}`)
      const predictedId = predictNextProgramId(latest.id)
      const built = buildSetupCalls(plan, predictedId)

      // Adena does not expose a multi-message simulation endpoint in the browser. We rely on
      // Gno's transaction atomicity: if another fund is created between LatestProgramID() and
      // block inclusion, AddPolicy/Configure fail and roll back CreateProgram with zero partial state.
      const receipt = await signBatch(built.calls, account.address)

      if (receipt.status === 'rejected') {
        // Re-read LatestProgramID so the user can retry immediately with a fresh predicted ID.
        setLatestRevision((value) => value + 1)
        const refreshed = await readTreasury<{ id: string }>(`view=latest&release=${SETUP_RELEASE}`).catch(() => undefined)
        const freshNext = refreshed ? predictNextProgramId(refreshed.id) : undefined
        const raceNote =
          freshNext && freshNext !== predictedId
            ? ` Another fund was created on Onyx while signing. The next fund number is now #${freshNext} — press sign again to retry.`
            : ''
        setSubmitError(
          `${receipt.error ?? 'Onyx rejected the transaction. Nothing was created.'}${raceNote}`,
        )
        return
      }

      const finalId = receipt.program ?? predictedId
      setResultReceipt({ ...receipt, program: finalId })
      setCreatedProgramId(finalId)
      setStep('done')

      // Navigate the workspace behind the modal to the new fund immediately.
      const fundPath = buildFundPath(finalId)
      if (onNavigate) onNavigate(fundPath)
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
    }
    if (createdProgramId && !onNavigate && typeof window !== 'undefined') {
      window.location.assign(buildFundPath(createdProgramId))
      return
    }
    onClose()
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
    const fundUrl = `${origin}${buildFundPath(createdProgramId)}`
    return [
      {
        key: 'fund',
        label: `${plan.title.trim() || `Fund #${createdProgramId}`} (Fund overview)`,
        url: fundUrl,
      },
      ...plan.teams.map((team) => ({
        key: `team-${team.lane}`,
        label: `${policyInfo(team.lane, team.kind).title} team`,
        url: `${origin}${buildTeamPath(createdProgramId, team.lane.trim().toLowerCase())}`,
      })),
    ]
  }, [createdProgramId, origin, plan.teams, plan.title])

  const stepIndex = STEP_ORDER.findIndex((item) => item.id === step)
  const budget = previewBuild?.budget ?? estimateSetupBatchBudget([])
  const opensFund = previewBuild?.opensFund ?? false

  return (
    <Dialog
      title={step === 'done' ? 'Your fund is live' : 'Create a fund'}
      onClose={finishAndClose}
      busy={signing || walletBusy}
      className="setup-wizard-dialog"
    >
      {step !== 'done' && (
        <ol className="wizard-stepper" aria-label="Fund setup steps">
          {STEP_ORDER.map((item, idx) => {
            const isCurrent = item.id === step
            const isDone = idx < stepIndex
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className="wizard-step-btn"
                  aria-current={isCurrent ? 'step' : undefined}
                  data-done={isDone ? 'true' : undefined}
                  disabled={signing || walletBusy}
                  onClick={() => goToStep(item.id)}
                >
                  <span className="wizard-step-num">{isDone ? '✓' : idx + 1}</span>
                  <span className="wizard-step-label">{item.label}</span>
                </button>
              </li>
            )
          })}
        </ol>
      )}

      {step === 'template' && (
        <div className="wizard-section">
          <p className="dialog-intro">
            Pick a starting template. You can adjust every budget, duration, and team before signing once.
          </p>
          <div className="wizard-templates" role="group" aria-label="Fund templates">
            {SETUP_TEMPLATES.map((template) => {
              const msgCount = templateMessageCount(template.plan)
              return (
                <button
                  key={template.id}
                  type="button"
                  className="wizard-template-card"
                  aria-pressed={selectedTemplate === template.id}
                  onClick={() => applyTemplate(template.id)}
                >
                  <span className="wizard-template-head">
                    <span className="wizard-template-title">
                      <span className="wizard-template-audience label-mono">{template.audience}</span>
                      <strong>{template.label}</strong>
                    </span>
                    <Status tone={selectedTemplate === template.id ? 'green' : 'muted'}>
                      1 signature · {msgCount} messages
                    </Status>
                  </span>
                  <span className="wizard-template-tagline">{template.tagline}</span>
                  <p className="wizard-template-summary">{template.summary}</p>
                </button>
              )
            })}
          </div>
          <div className="wizard-footer">
            <button type="button" className="button button-outline" onClick={onClose}>
              Cancel
            </button>
            <div className="wizard-footer-end">
              <button type="button" className="button" onClick={() => goToStep('basics')}>
                Next: Fund details <Icon name="arrow" size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 'basics' && (
        <div className="wizard-section">
          <p className="dialog-intro">
            Name your fund and set its timing in days. All amounts are in {unitLabel}.
          </p>

          <div className="wizard-field">
            <label htmlFor={`${baseId}-title`}>Fund name</label>
            <input
              id={`${baseId}-title`}
              type="text"
              value={plan.title}
              maxLength={80}
              aria-invalid={showErrors.basics && validation.basicsErrors.title ? 'true' : undefined}
              onChange={(event) => setPlan((current) => ({ ...current, title: event.target.value }))}
            />
            {showErrors.basics && validation.basicsErrors.title && (
              <p className="wizard-inline-error" role="alert">{validation.basicsErrors.title}</p>
            )}
          </div>

          <div className="wizard-grid-2">
            <div className="wizard-field">
              <label htmlFor={`${baseId}-asset-mode`}>Asset</label>
              <select
                id={`${baseId}-asset-mode`}
                value={customAsset ? 'custom' : 'gnot'}
                onChange={(event) => {
                  const isCustom = event.target.value === 'custom'
                  setCustomAsset(isCustom)
                  if (!isCustom) setPlan((current) => ({ ...current, asset: 'ugnot' }))
                }}
              >
                <option value="gnot">GNOT (default)</option>
                <option value="custom">Other bank coin or GRC20 token</option>
              </select>
              {customAsset && (
                <input
                  className="mono"
                  type="text"
                  aria-label="Custom asset denomination or GRC20 key"
                  placeholder="grc20:t..."
                  value={plan.asset}
                  aria-invalid={showErrors.basics && validation.basicsErrors.asset ? 'true' : undefined}
                  onChange={(event) => setPlan((current) => ({ ...current, asset: event.target.value }))}
                />
              )}
              {showErrors.basics && validation.basicsErrors.asset && (
                <p className="wizard-inline-error" role="alert">{validation.basicsErrors.asset}</p>
              )}
            </div>

            <div className="wizard-field">
              <label htmlFor={`${baseId}-floor`}>Reserve floor ({unitLabel})</label>
              <input
                id={`${baseId}-floor`}
                type="text"
                inputMode={asset === 'ugnot' ? 'decimal' : 'numeric'}
                value={plan.reserveFloor}
                aria-invalid={showErrors.basics && validation.basicsErrors.reserveFloor ? 'true' : undefined}
                onChange={(event) => setPlan((current) => ({ ...current, reserveFloor: event.target.value }))}
              />
              <p className="wizard-hint">Protected general balance that routine teams cannot spend.</p>
              {showErrors.basics && validation.basicsErrors.reserveFloor && (
                <p className="wizard-inline-error" role="alert">{validation.basicsErrors.reserveFloor}</p>
              )}
            </div>
          </div>

          <div className="wizard-grid-2">
            <div className="wizard-field">
              <label htmlFor={`${baseId}-period`}>Budget period (days)</label>
              <input
                id={`${baseId}-period`}
                type="number"
                min={1}
                step="any"
                value={Number.isFinite(plan.periodDays) ? plan.periodDays : ''}
                aria-invalid={showErrors.basics && validation.basicsErrors.periodDays ? 'true' : undefined}
                onChange={(event) => setPlan((current) => ({ ...current, periodDays: Number(event.target.value) }))}
              />
              <p className="wizard-hint">
                How often team caps reset.{daysToBlocks(plan.periodDays) ? ` (${formatBlocksPreview(daysToBlocks(plan.periodDays)!)})` : ''}
              </p>
              {showErrors.basics && validation.basicsErrors.periodDays && (
                <p className="wizard-inline-error" role="alert">{validation.basicsErrors.periodDays}</p>
              )}
            </div>

            <div className="wizard-field">
              <label htmlFor={`${baseId}-issue`}>Takes requests for (days)</label>
              <input
                id={`${baseId}-issue`}
                type="number"
                min={1}
                step="any"
                value={Number.isFinite(plan.issueDays) ? plan.issueDays : ''}
                aria-invalid={showErrors.basics && validation.basicsErrors.issueDays ? 'true' : undefined}
                onChange={(event) => setPlan((current) => ({ ...current, issueDays: Number(event.target.value) }))}
              />
              <p className="wizard-hint">
                How long the fund accepts new requests before closing.
              </p>
              {showErrors.basics && validation.basicsErrors.issueDays && (
                <p className="wizard-inline-error" role="alert">{validation.basicsErrors.issueDays}</p>
              )}
            </div>
          </div>

          <div className="wizard-grid-2">
            <div className="wizard-field">
              <label htmlFor={`${baseId}-hold`}>Longest review window (days)</label>
              <input
                id={`${baseId}-hold`}
                type="number"
                min={1}
                step="any"
                value={Number.isFinite(plan.maxHoldDays) ? plan.maxHoldDays : ''}
                aria-invalid={showErrors.basics && validation.basicsErrors.maxHoldDays ? 'true' : undefined}
                onChange={(event) => setPlan((current) => ({ ...current, maxHoldDays: Number(event.target.value) }))}
              />
              <p className="wizard-hint">Longest time a pending request can hold money.</p>
              {showErrors.basics && validation.basicsErrors.maxHoldDays && (
                <p className="wizard-inline-error" role="alert">{validation.basicsErrors.maxHoldDays}</p>
              )}
            </div>

            <div className="wizard-field">
              <label htmlFor={`${baseId}-gov`}>Safety delay on changes (days)</label>
              <input
                id={`${baseId}-gov`}
                type="number"
                min={0}
                step="any"
                value={Number.isFinite(plan.govDelayDays) ? plan.govDelayDays : ''}
                aria-invalid={showErrors.basics && validation.basicsErrors.govDelayDays ? 'true' : undefined}
                onChange={(event) => setPlan((current) => ({ ...current, govDelayDays: Number(event.target.value) }))}
              />
              <p className="wizard-hint">Wait before cap or team changes take effect (0 for immediate).</p>
              {showErrors.basics && validation.basicsErrors.govDelayDays && (
                <p className="wizard-inline-error" role="alert">{validation.basicsErrors.govDelayDays}</p>
              )}
            </div>
          </div>

          <div className="wizard-field">
            <label htmlFor={`${baseId}-deposit`}>Opening deposit ({unitLabel}, optional)</label>
            <input
              id={`${baseId}-deposit`}
              type="text"
              inputMode={asset === 'ugnot' ? 'decimal' : 'numeric'}
              value={plan.initialDeposit ?? ''}
              aria-invalid={showErrors.basics && validation.basicsErrors.initialDeposit ? 'true' : undefined}
              onChange={(event) => setPlan((current) => ({ ...current, initialDeposit: event.target.value }))}
            />
            <p className="wizard-hint">
              Add an opening deposit to open the fund in the same signature, or enter 0 to save as a configured draft and fund later.
            </p>
            {showErrors.basics && validation.basicsErrors.initialDeposit && (
              <p className="wizard-inline-error" role="alert">{validation.basicsErrors.initialDeposit}</p>
            )}
          </div>

          <div className="wizard-footer">
            <button type="button" className="button button-outline" onClick={() => setStep('template')}>
              Back
            </button>
            <div className="wizard-footer-end">
              <button type="button" className="button" onClick={() => goToStep('teams')}>
                Next: Teams &amp; people <Icon name="arrow" size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 'teams' && (
        <div className="wizard-section">
          <p className="dialog-intro">
            Set each team&apos;s caps in {unitLabel} and assign the g1 addresses for its roles. Every team is added and configured in the same signature.
          </p>

          {showErrors.teams && validation.teamsErrors.teams && (
            <p className="form-error" role="alert">{validation.teamsErrors.teams}</p>
          )}

          {plan.teams.map((team, index) => {
            const prefix = `teams.${index}`
            const err = (key: string) => (showErrors.teams ? validation.teamsErrors[`${prefix}.${key}`] : undefined)
            const ruleCopy = TEAM_KIND_COPY[team.kind]
            const teamTitle = team.lane.trim() ? policyInfo(team.lane.trim(), team.kind).title : ruleCopy.label

            return (
              <section className="wizard-team-card" key={`${team.kind}-${index}`}>
                <div className="wizard-team-head">
                  <div className="wizard-team-title">
                    <PolicyTile lane={team.lane || team.kind} kind={team.kind} />
                    <div>
                      <h3>{teamTitle}</h3>
                      <p className="wizard-team-rule">{ruleCopy.ruleSentence}</p>
                    </div>
                  </div>
                  {plan.teams.length > 1 && (
                    <button
                      type="button"
                      className="button button-outline button-small"
                      onClick={() => removeTeam(index)}
                    >
                      <Icon name="trash" size={14} /> Remove
                    </button>
                  )}
                </div>

                <div className="wizard-grid-2">
                  <div className="wizard-field">
                    <label htmlFor={`${baseId}-${index}-name`}>Team name</label>
                    <input
                      id={`${baseId}-${index}-name`}
                      type="text"
                      value={team.lane}
                      maxLength={32}
                      spellCheck={false}
                      autoCapitalize="off"
                      aria-invalid={err('lane') ? 'true' : undefined}
                      onChange={(event) => updateTeam(index, (t) => ({ ...t, lane: event.target.value }))}
                    />
                    <p className="wizard-hint">Lowercase letters, digits, - or _.</p>
                    {err('lane') && <p className="wizard-inline-error" role="alert">{err('lane')}</p>}
                  </div>

                  <div className="wizard-field">
                    <span className="wizard-field-label">Reserve floor access</span>
                    <label className="action-checkbox" style={{ marginTop: '0.35rem' }}>
                      <input
                        type="checkbox"
                        checked={team.canBreachFloor}
                        onChange={(event) => updateTeam(index, (t) => ({ ...t, canBreachFloor: event.target.checked }))}
                      />
                      <span>May draw from the reserve floor</span>
                    </label>
                  </div>
                </div>

                <div className="wizard-grid-2">
                  <div className="wizard-field">
                    <label htmlFor={`${baseId}-${index}-pcap`}>Budget per period ({unitLabel})</label>
                    <input
                      id={`${baseId}-${index}-pcap`}
                      type="text"
                      inputMode={asset === 'ugnot' ? 'decimal' : 'numeric'}
                      value={team.periodCap}
                      aria-invalid={err('periodCap') ? 'true' : undefined}
                      onChange={(event) => updateTeam(index, (t) => ({ ...t, periodCap: event.target.value }))}
                    />
                    {err('periodCap') && <p className="wizard-inline-error" role="alert">{err('periodCap')}</p>}
                  </div>

                  <div className="wizard-field">
                    <label htmlFor={`${baseId}-${index}-icap`}>Limit per request ({unitLabel})</label>
                    <input
                      id={`${baseId}-${index}-icap`}
                      type="text"
                      inputMode={asset === 'ugnot' ? 'decimal' : 'numeric'}
                      value={team.itemCap}
                      aria-invalid={err('itemCap') ? 'true' : undefined}
                      onChange={(event) => updateTeam(index, (t) => ({ ...t, itemCap: event.target.value }))}
                    />
                    {err('itemCap') && <p className="wizard-inline-error" role="alert">{err('itemCap')}</p>}
                  </div>
                </div>

                {team.kind === 'maintenance' && (
                  <>
                    <AddressField
                      id={`${baseId}-${index}-coord`}
                      label="Coordinator"
                      roleHelp="Submits milestone payment requests and proof."
                      value={team.coordinator}
                      error={err('coordinator')}
                      walletAddress={account?.address}
                      onChange={(value) => updateTeam(index, (t) => (t.kind === 'maintenance' ? { ...t, coordinator: value } : t))}
                    />
                    <ReviewersField
                      id={`${baseId}-${index}-rev`}
                      label="Reviewers (2–7)"
                      roleHelp="Vote to approve or reject milestones. Nobody can vote on their own payout."
                      reviewers={team.reviewers}
                      minCount={2}
                      error={err('reviewers')}
                      onChange={(reviewers) => updateTeam(index, (t) => (t.kind === 'maintenance' ? { ...t, reviewers } : t))}
                    />
                    <div className="wizard-field">
                      <label htmlFor={`${baseId}-${index}-quorum`}>Approvals needed</label>
                      <input
                        id={`${baseId}-${index}-quorum`}
                        type="number"
                        min={2}
                        max={7}
                        value={team.quorum}
                        aria-invalid={err('quorum') ? 'true' : undefined}
                        onChange={(event) =>
                          updateTeam(index, (t) =>
                            t.kind === 'maintenance' ? { ...t, quorum: Number(event.target.value) } : t,
                          )
                        }
                      />
                      {err('quorum') && <p className="wizard-inline-error" role="alert">{err('quorum')}</p>}
                    </div>
                  </>
                )}

                {team.kind === 'reimbursements' && (
                  <div className="wizard-grid-2">
                    <AddressField
                      id={`${baseId}-${index}-clerk`}
                      label="Requester"
                      roleHelp="Submits expenses and receipts."
                      value={team.clerk}
                      error={err('clerk')}
                      walletAddress={account?.address}
                      onChange={(value) => updateTeam(index, (t) => (t.kind === 'reimbursements' ? { ...t, clerk: value } : t))}
                    />
                    <AddressField
                      id={`${baseId}-${index}-fin`}
                      label="Finance approver"
                      roleHelp="Approves in full, approves less with a note, or rejects (must differ from requester)."
                      value={team.financeOfficer}
                      error={err('financeOfficer')}
                      walletAddress={account?.address}
                      onChange={(value) => updateTeam(index, (t) => (t.kind === 'reimbursements' ? { ...t, financeOfficer: value } : t))}
                    />
                  </div>
                )}

                {team.kind === 'escalation' && (
                  <>
                    <div className="wizard-grid-2">
                      <AddressField
                        id={`${baseId}-${index}-req`}
                        label="Requester"
                        roleHelp="Submits operational payment requests."
                        value={team.requester}
                        error={err('requester')}
                        walletAddress={account?.address}
                        onChange={(value) => updateTeam(index, (t) => (t.kind === 'escalation' ? { ...t, requester: value } : t))}
                      />
                      <AddressField
                        id={`${baseId}-${index}-petty`}
                        label="Tier 1 approver"
                        roleHelp="Decides small requests up to the Tier 1 limit."
                        value={team.pettyApprover}
                        error={err('pettyApprover')}
                        walletAddress={account?.address}
                        onChange={(value) => updateTeam(index, (t) => (t.kind === 'escalation' ? { ...t, pettyApprover: value } : t))}
                      />
                    </div>
                    <AddressField
                      id={`${baseId}-${index}-escfin`}
                      label="Finance approver (Tiers 2 & 3)"
                      roleHelp="Decides Tier 2 requests and co-approves Tier 3 requests."
                      value={team.financeOfficer}
                      error={err('financeOfficer')}
                      walletAddress={account?.address}
                      onChange={(value) => updateTeam(index, (t) => (t.kind === 'escalation' ? { ...t, financeOfficer: value } : t))}
                    />
                    <ReviewersField
                      id={`${baseId}-${index}-escrev`}
                      label="Tier 3 reviewers (2–7)"
                      roleHelp="Co-approve large or split payments above the Tier 2 limit by quorum."
                      reviewers={team.reviewers}
                      minCount={2}
                      error={err('reviewers')}
                      onChange={(reviewers) => updateTeam(index, (t) => (t.kind === 'escalation' ? { ...t, reviewers } : t))}
                    />
                    <div className="wizard-grid-2">
                      <div className="wizard-field">
                        <label htmlFor={`${baseId}-${index}-plim`}>Tier 1 limit ({unitLabel})</label>
                        <input
                          id={`${baseId}-${index}-plim`}
                          type="text"
                          inputMode={asset === 'ugnot' ? 'decimal' : 'numeric'}
                          value={team.pettyLimit}
                          aria-invalid={err('pettyLimit') ? 'true' : undefined}
                          onChange={(event) => updateTeam(index, (t) => (t.kind === 'escalation' ? { ...t, pettyLimit: event.target.value } : t))}
                        />
                        {err('pettyLimit') && <p className="wizard-inline-error" role="alert">{err('pettyLimit')}</p>}
                      </div>
                      <div className="wizard-field">
                        <label htmlFor={`${baseId}-${index}-slim`}>Tier 2 limit ({unitLabel})</label>
                        <input
                          id={`${baseId}-${index}-slim`}
                          type="text"
                          inputMode={asset === 'ugnot' ? 'decimal' : 'numeric'}
                          value={team.standardLimit}
                          aria-invalid={err('standardLimit') ? 'true' : undefined}
                          onChange={(event) => updateTeam(index, (t) => (t.kind === 'escalation' ? { ...t, standardLimit: event.target.value } : t))}
                        />
                        {err('standardLimit') && <p className="wizard-inline-error" role="alert">{err('standardLimit')}</p>}
                      </div>
                    </div>
                    <div className="wizard-field">
                      <label htmlFor={`${baseId}-${index}-escq`}>Tier 3 approvals needed</label>
                      <input
                        id={`${baseId}-${index}-escq`}
                        type="number"
                        min={2}
                        max={7}
                        value={team.quorum}
                        aria-invalid={err('quorum') ? 'true' : undefined}
                        onChange={(event) => updateTeam(index, (t) => (t.kind === 'escalation' ? { ...t, quorum: Number(event.target.value) } : t))}
                      />
                      {err('quorum') && <p className="wizard-inline-error" role="alert">{err('quorum')}</p>}
                    </div>
                  </>
                )}

                {team.kind === 'optimistic' && (
                  <>
                    <AddressField
                      id={`${baseId}-${index}-prop`}
                      label="Proposer"
                      roleHelp="Submits proposals (for example, an AI agent or on-call responder)."
                      value={team.proposer}
                      error={err('proposer')}
                      walletAddress={account?.address}
                      onChange={(value) => updateTeam(index, (t) => (t.kind === 'optimistic' ? { ...t, proposer: value } : t))}
                    />
                    <div className="wizard-grid-2">
                      <AddressField
                        id={`${baseId}-${index}-g1`}
                        label="First guardian"
                        roleHelp="Can veto any proposal during the review window."
                        value={team.guardian1}
                        error={err('guardian1')}
                        walletAddress={account?.address}
                        onChange={(value) => updateTeam(index, (t) => (t.kind === 'optimistic' ? { ...t, guardian1: value } : t))}
                      />
                      <AddressField
                        id={`${baseId}-${index}-g2`}
                        label="Second guardian"
                        roleHelp="Backup guardian who can also veto during the review window."
                        value={team.guardian2}
                        error={err('guardian2')}
                        walletAddress={account?.address}
                        onChange={(value) => updateTeam(index, (t) => (t.kind === 'optimistic' ? { ...t, guardian2: value } : t))}
                      />
                    </div>
                    <div className="wizard-field">
                      <label htmlFor={`${baseId}-${index}-ch`}>Guardian review window (days)</label>
                      <input
                        id={`${baseId}-${index}-ch`}
                        type="number"
                        min={0.01}
                        step="any"
                        value={Number.isFinite(team.challengeDays) ? team.challengeDays : ''}
                        aria-invalid={err('challengeDays') ? 'true' : undefined}
                        onChange={(event) => updateTeam(index, (t) => (t.kind === 'optimistic' ? { ...t, challengeDays: Number(event.target.value) } : t))}
                      />
                      <p className="wizard-hint">Must be shorter than the fund&apos;s longest review window ({plan.maxHoldDays} days).</p>
                      {err('challengeDays') && <p className="wizard-inline-error" role="alert">{err('challengeDays')}</p>}
                    </div>
                  </>
                )}

                {team.kind === 'open_grants' && (
                  <>
                    <ReviewersField
                      id={`${baseId}-${index}-ogrev`}
                      label="Committee reviewers (1–7)"
                      roleHelp="Review public applications and approve in full, in part, or reject."
                      reviewers={team.reviewers}
                      minCount={1}
                      error={err('reviewers')}
                      onChange={(reviewers) => updateTeam(index, (t) => (t.kind === 'open_grants' ? { ...t, reviewers } : t))}
                    />
                    <div className="wizard-grid-2">
                      <div className="wizard-field">
                        <label htmlFor={`${baseId}-${index}-ogq`}>Approvals needed</label>
                        <input
                          id={`${baseId}-${index}-ogq`}
                          type="number"
                          min={1}
                          max={7}
                          value={team.quorum}
                          aria-invalid={err('quorum') ? 'true' : undefined}
                          onChange={(event) => updateTeam(index, (t) => (t.kind === 'open_grants' ? { ...t, quorum: Number(event.target.value) } : t))}
                        />
                        {err('quorum') && <p className="wizard-inline-error" role="alert">{err('quorum')}</p>}
                      </div>
                      <div className="wizard-field">
                        <label htmlFor={`${baseId}-${index}-ogopen`}>Max open applications</label>
                        <input
                          id={`${baseId}-${index}-ogopen`}
                          type="number"
                          min={1}
                          max={50}
                          value={team.maxOpen}
                          aria-invalid={err('maxOpen') ? 'true' : undefined}
                          onChange={(event) => updateTeam(index, (t) => (t.kind === 'open_grants' ? { ...t, maxOpen: Number(event.target.value) } : t))}
                        />
                        {err('maxOpen') && <p className="wizard-inline-error" role="alert">{err('maxOpen')}</p>}
                      </div>
                    </div>
                    <div className="wizard-field">
                      <label htmlFor={`${baseId}-${index}-oghold`}>Max review window per application (days)</label>
                      <input
                        id={`${baseId}-${index}-oghold`}
                        type="number"
                        min={1}
                        step="any"
                        value={Number.isFinite(team.maxHoldDays) ? team.maxHoldDays : ''}
                        aria-invalid={err('maxHoldDays') ? 'true' : undefined}
                        onChange={(event) => updateTeam(index, (t) => (t.kind === 'open_grants' ? { ...t, maxHoldDays: Number(event.target.value) } : t))}
                      />
                      <p className="wizard-hint">At most the fund&apos;s longest review window ({plan.maxHoldDays} days).</p>
                      {err('maxHoldDays') && <p className="wizard-inline-error" role="alert">{err('maxHoldDays')}</p>}
                    </div>
                  </>
                )}

                {team.kind === 'stipends' && (
                  <>
                    <ReviewersField
                      id={`${baseId}-${index}-stapp`}
                      label="Approvers (1–7)"
                      roleHelp="Propose recurring payments and agree to each schedule once. Nobody votes on a schedule that pays them."
                      reviewers={team.approvers}
                      minCount={1}
                      error={err('approvers')}
                      onChange={(approvers) => updateTeam(index, (t) => (t.kind === 'stipends' ? { ...t, approvers } : t))}
                    />
                    <div className="wizard-field">
                      <label htmlFor={`${baseId}-${index}-stq`}>Approvals needed</label>
                      <input
                        id={`${baseId}-${index}-stq`}
                        type="number"
                        min={1}
                        max={7}
                        value={team.quorum}
                        aria-invalid={err('quorum') ? 'true' : undefined}
                        onChange={(event) => updateTeam(index, (t) => (t.kind === 'stipends' ? { ...t, quorum: Number(event.target.value) } : t))}
                      />
                      <p className="wizard-hint">Schedules are proposed after the fund opens. Each payment must still fit this team&apos;s limits when it runs.</p>
                      {err('quorum') && <p className="wizard-inline-error" role="alert">{err('quorum')}</p>}
                    </div>
                  </>
                )}
              </section>
            )
          })}

          {plan.teams.length < MAX_POLICIES && (
            <div className="wizard-add-team">
              <select
                aria-label="Choose a team rule to add"
                value={newTeamKind}
                onChange={(event) => setNewTeamKind(event.target.value as SetupTeamKind)}
              >
                {TEAM_KIND_OPTIONS.map((kind) => (
                  <option key={kind} value={kind}>{TEAM_KIND_COPY[kind].label}</option>
                ))}
              </select>
              <button type="button" className="button button-outline button-small" onClick={addTeam}>
                <Icon name="plus" size={15} /> Add another team
              </button>
            </div>
          )}

          <div className="wizard-footer">
            <button type="button" className="button button-outline" onClick={() => setStep('basics')}>
              Back
            </button>
            <div className="wizard-footer-end">
              <button type="button" className="button" onClick={() => goToStep('review')}>
                Next: Review &amp; sign <Icon name="arrow" size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 'review' && previewBuild && (
        <div className="wizard-section">
          <p className="dialog-intro">
            Everything below runs in one atomic transaction on Onyx. If any step fails, nothing is created.
          </p>

          <div className="wizard-review-box">
            <div className="wizard-metrics">
              <div className="wizard-metric">
                <span>Messages in 1 signature</span>
                <strong>{budget.messageCount} calls</strong>
              </div>
              <div className="wizard-metric">
                <span>Refundable storage deposit cap</span>
                <strong>Up to {formatGnot(budget.maxStorageDepositUgnot)}</strong>
              </div>
              <div className="wizard-metric">
                <span>Gas fee</span>
                <strong>{formatGnot(budget.gasFeeUgnot)}</strong>
              </div>
              <div className="wizard-metric">
                <span>Opening deposit</span>
                <strong>
                  {opensFund
                    ? formatReadableAmount(budget.openingDepositRaw, budget.openingDenom)
                    : '0 (saved as ready draft)'}
                </strong>
              </div>
            </div>

            <ol className="wizard-summary-list">
              {previewBuild.summaryLines.map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ol>
          </div>

          <div className="wizard-callout">
            <Icon name="shield" size={17} />
            <span>
              Your wallet only locks the actual storage Onyx uses; any unused share of the{' '}
              {formatGnot(budget.maxStorageDepositUgnot)} cap stays in your balance.
            </span>
          </div>

          <details className="advanced-settings cli-disclosure">
            <summary>Inspect {previewBuild.calls.length} on-chain messages</summary>
            <ol className="wizard-summary-list">
              {previewBuild.calls.map((call, idx) => (
                <li key={idx}>
                  <code className="mono">{call.method}</code> on <code className="mono">{call.realm.split('/').slice(-2).join('/')}</code>
                </li>
              ))}
            </ol>
            {account && (
              <code className="mono">
                {previewBuild.calls.map((call) => gnokeyCommand(call, account.address)).join(' &&\n')}
              </code>
            )}
          </details>

          {submitError && (
            <div className="wizard-callout" data-tone="error" role="alert">
              <Icon name="alert" size={17} />
              <span>
                {submitError}
                {/insufficient|storage deposit/i.test(submitError) && (
                  <>
                    {' '}
                    <a className="quiet-link" href={FAUCET_URL} target="_blank" rel="noreferrer">
                      Get test GNOT <Icon name="external" size={14} />
                    </a>
                  </>
                )}
              </span>
            </div>
          )}

          <div className="wizard-footer">
            <button
              type="button"
              className="button button-outline"
              disabled={signing || walletBusy}
              onClick={() => setStep('teams')}
            >
              Back
            </button>
            <div className="wizard-footer-end">
              {!account ? (
                installed ? (
                  <button
                    type="button"
                    className="button"
                    disabled={walletBusy}
                    onClick={() => void handleConnectWallet()}
                  >
                    <Icon name="wallet" size={16} />
                    {walletBusy ? 'Waiting for Adena…' : 'Connect Adena to create'}
                  </button>
                ) : (
                  <a href={ADENA_URL} className="button" target="_blank" rel="noreferrer">
                    Connect Adena to create <Icon name="external" size={16} />
                  </a>
                )
              ) : !onOnyx ? (
                <button
                  type="button"
                  className="button"
                  disabled={walletBusy}
                  onClick={() => void handleConnectWallet()}
                >
                  <Icon name="refresh" size={16} />
                  {walletBusy ? 'Switching network…' : 'Switch Adena to Onyx'}
                </button>
              ) : (
                <button
                  type="button"
                  className="button"
                  disabled={signing}
                  onClick={() => void handleSign()}
                >
                  <Icon name="wallet" size={16} />
                  {signing
                    ? 'Waiting for Adena…'
                    : opensFund
                      ? 'Create and open fund (1 signature)'
                      : 'Create fund in 1 signature'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {step === 'done' && createdProgramId && (
        <div className="wizard-section">
          <div className="wizard-callout" data-tone="success" role="status">
            <Icon name="check" size={18} />
            <span>
              <strong>
                {resultReceipt?.status === 'confirmed'
                  ? `Fund #${createdProgramId} was created on Onyx.`
                  : `Transaction submitted for Fund #${createdProgramId}.`}
              </strong>{' '}
              {resultReceipt?.hash && (
                <a
                  className="quiet-link"
                  href={transactionLink(resultReceipt.hash)}
                  target="_blank"
                  rel="noreferrer"
                >
                  View transaction <Icon name="external" size={14} />
                </a>
              )}
            </span>
          </div>

          <div className="wizard-field">
            <div className="wizard-field-head">
              <h3>Share these links with your approvers</h3>
              <button
                type="button"
                className="button button-outline button-small"
                onClick={() =>
                  void copyText(
                    'all',
                    shareLinks.map((entry) => `${entry.label}: ${entry.url}`).join('\n'),
                  )
                }
              >
                <Icon name={copiedKey === 'all' ? 'check' : 'copy'} size={14} />
                {copiedKey === 'all' ? 'Copied all' : 'Copy all links'}
              </button>
            </div>
            <p className="wizard-hint">
              Send each reviewer, finance approver, or guardian their team link so they can review requests as soon as they arrive.
            </p>
          </div>

          <ul className="wizard-share-list">
            {shareLinks.map((entry) => (
              <li className="wizard-share-item" key={entry.key}>
                <div className="wizard-share-row">
                  <strong>{entry.label}</strong>
                  <button
                    type="button"
                    className="button button-outline button-small"
                    onClick={() => void copyText(entry.key, entry.url)}
                  >
                    <Icon name={copiedKey === entry.key ? 'check' : 'copy'} size={14} />
                    {copiedKey === entry.key ? 'Copied' : 'Copy link'}
                  </button>
                </div>
                <code className="wizard-share-url mono">{entry.url}</code>
              </li>
            ))}
          </ul>

          <div className="wizard-footer">
            <div className="wizard-footer-end">
              <button type="button" className="button" onClick={finishAndClose}>
                Open Fund #{createdProgramId} <Icon name="arrow" size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  )
}

/** App Router wrapper that navigates the workspace to the new fund as soon as creation succeeds. */
export function SetupWizardWithRouter(props: Omit<Parameters<typeof SetupWizard>[0], 'onNavigate'>) {
  const router = useRouter()
  return <SetupWizard {...props} onNavigate={(path) => router.push(path, { scroll: false })} />
}
