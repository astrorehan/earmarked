import {
  addPolicy,
  configurePolicy,
  createProgram,
  fundProgram,
  MAX_MEMO_BYTES,
  readFields,
  type Action,
} from './actions'
import { formatReadableAmount, isProgramAsset, isTokenAsset, readableUnit } from './assets'
import {
  isNonNegativeInt64,
  isPolicyLane,
  isPositiveInt64,
  MAX_INT64,
  MAX_POLICIES,
  MAX_SCHEDULE_BLOCKS,
  parseGnotToUgnot,
  policyInfo,
  realms,
  type LanePolicy,
  type Program,
} from './budget'
import { blocksForDuration, DAY_SECONDS, FUND_PRESETS, type FundPreset } from './fund-presets'
import { isAddress, type Call } from './wallet'

export const SETUP_RELEASE = '6' as const

export type SetupTeamKind = 'maintenance' | 'reimbursements' | 'escalation' | 'optimistic' | 'open_grants' | 'stipends'

export type SetupTemplateId =
  | 'hackathon-prize-pool'
  | 'hackathon-team'
  | 'oss-project-budget'
  | 'gno-grant-program'
  | 'open-micro-grants'
  | 'sub-dao-ai-agent'

type TeamBase = {
  lane: string
  kind: SetupTeamKind
  /** Budget per period in GNOT (for ugnot funds) or raw asset units. */
  periodCap: string
  /** Limit per request in GNOT (for ugnot funds) or raw asset units. */
  itemCap: string
  canBreachFloor: boolean
}

export type MaintenanceTeamPlan = TeamBase & {
  kind: 'maintenance'
  coordinator: string
  reviewers: string[]
  quorum: number
}

export type ReimbursementsTeamPlan = TeamBase & {
  kind: 'reimbursements'
  clerk: string
  financeOfficer: string
}

export type EscalationTeamPlan = TeamBase & {
  kind: 'escalation'
  requester: string
  pettyApprover: string
  financeOfficer: string
  reviewers: string[]
  quorum: number
  /** Tier 1 limit in GNOT (for ugnot funds) or raw asset units. */
  pettyLimit: string
  /** Tier 2 limit in GNOT (for ugnot funds) or raw asset units. */
  standardLimit: string
}

export type OptimisticTeamPlan = TeamBase & {
  kind: 'optimistic'
  proposer: string
  guardian1: string
  guardian2: string
  /** Guardian review window in days (fractional days supported, e.g. 0.5 or 1). */
  challengeDays: number
}

export type OpenGrantsTeamPlan = TeamBase & {
  kind: 'open_grants'
  reviewers: string[]
  quorum: number
  maxOpen: number
  /** Maximum review window applicants may ask for, in days. */
  maxHoldDays: number
}

export type StipendsTeamPlan = TeamBase & {
  kind: 'stipends'
  approvers: string[]
  quorum: number
}

export type SetupTeamPlan =
  | MaintenanceTeamPlan
  | ReimbursementsTeamPlan
  | EscalationTeamPlan
  | OptimisticTeamPlan
  | OpenGrantsTeamPlan
  | StipendsTeamPlan

export type SetupPlan = {
  templateId?: SetupTemplateId
  title: string
  /** Bank denom (default 'ugnot') or registered 'grc20:<key>'. */
  asset: string
  /** Reserve floor in GNOT (for ugnot funds) or raw asset units. */
  reserveFloor: string
  periodDays: number
  issueDays: number
  maxHoldDays: number
  govDelayDays: number
  /**
   * Optional opening deposit in GNOT (for ugnot funds) or raw bank units.
   * When positive, treasury/v6 Open is appended so the fund opens in the same signature.
   * When '0' or empty, the batch creates a fully configured draft ready to open later.
   */
  initialDeposit?: string
  teams: SetupTeamPlan[]
}

export type SetupTemplate = {
  id: SetupTemplateId
  audience: string
  label: string
  tagline: string
  summary: string
  plan: SetupPlan
}

export type SetupTeamRuleCopy = {
  label: string
  ruleSentence: string
  defaultLane: string
}

export const TEAM_KIND_COPY: Record<SetupTeamKind, SetupTeamRuleCopy> = {
  maintenance: {
    label: 'Maintenance (quorum)',
    ruleSentence: 'A coordinator submits milestones; a quorum of reviewers approves before payout.',
    defaultLane: 'maintenance',
  },
  reimbursements: {
    label: 'Reimbursements (finance approver)',
    ruleSentence: 'A requester submits expenses; a separate finance approver decides in full or in part.',
    defaultLane: 'reimbursements',
  },
  escalation: {
    label: 'Operations (3-tier matrix)',
    ruleSentence: 'Small payments need one approver; larger or split payments to the same person escalate to a committee.',
    defaultLane: 'operations',
  },
  optimistic: {
    label: 'Guarded / AI agent (challenge window)',
    ruleSentence: 'Proposals pay out after a review window unless a guardian vetoes them in time.',
    defaultLane: 'agent',
  },
  open_grants: {
    label: 'Open grants (public applications)',
    ruleSentence: 'Anyone on Gno.land can apply; a review committee decides by quorum and nobody reviews their own application.',
    defaultLane: 'grants',
  },
  stipends: {
    label: 'Stipends (recurring payments)',
    ruleSentence: 'Approvers agree to a recurring payment once; each payment then comes due on its own and anyone can run it.',
    defaultLane: 'stipends',
  },
}

const INVALID_TEXT = /[^\p{L}\p{M}\p{N}\p{P}\p{S} ]|[|\[\]<>]/u

/** Splits a comma, semicolon, or whitespace-separated list of addresses. */
export function parseAddressList(input: string): string[] {
  return input
    .split(/[\s,;]+/)
    .map((entry) => entry.trim())
    .filter(Boolean)
}

/** Converts days into Onyx blocks using lib/fund-presets.ts blocksForDuration, preserving 0 when allowed. */
export function daysToBlocks(
  days: number,
  options: { allowZero?: boolean; min?: string; max?: string } = {},
): string | null {
  if (!Number.isFinite(days)) return null
  if (days === 0) return options.allowZero ? '0' : null
  if (days < 0) return null
  const seconds = days * DAY_SECONDS
  if (!Number.isFinite(seconds) || seconds <= 0) return null
  return blocksForDuration(seconds, {
    min: options.min ?? '1',
    max: options.max ?? MAX_SCHEDULE_BLOCKS,
  })
}

/** Parses a human amount (GNOT for ugnot funds, whole integer units otherwise) to raw int64 units. */
export function parseSetupAmount(input: string, asset: string, allowZero = false): string | null {
  const cleaned = input.replace(/[,\s]/g, '').trim()
  if (asset === 'ugnot') {
    const text = cleaned.replace(/gnot$/i, '')
    if (!text) return allowZero ? '0' : null
    const ugnot = parseGnotToUgnot(text)
    if (ugnot === null) return null
    return (allowZero ? isNonNegativeInt64(ugnot) : isPositiveInt64(ugnot)) ? ugnot : null
  }
  const suffix = asset.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const text = cleaned.replace(new RegExp(`${suffix}$`, 'i'), '')
  if (!text) return allowZero ? '0' : null
  if (!/^[0-9]+$/.test(text)) return null
  const normalized = text.replace(/^0+(?=\d)/, '')
  return (allowZero ? isNonNegativeInt64(normalized) : isPositiveInt64(normalized)) ? normalized : null
}

function ugnotToGnotString(ugnot: string): string {
  const value = BigInt(ugnot)
  const whole = value / 1_000_000n
  const frac = (value % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '')
  return frac ? `${whole}.${frac}` : whole.toString()
}

function presetById(id: string): FundPreset {
  const found = FUND_PRESETS.find((preset) => preset.id === id)
  if (!found) throw new Error(`Missing fund preset: ${id}`)
  return found
}

const gnoGrantPreset = presetById('gno-grant-program')
const subDaoPreset = presetById('sub-dao-ai-agent')
const openMicroGrantsPreset = presetById('open-micro-grants')

export const SETUP_TEMPLATES: readonly SetupTemplate[] = [
  {
    id: 'hackathon-prize-pool',
    audience: 'Hackathon organizers',
    label: 'Hackathon prize pool',
    tagline: '2 teams · Open applications + Milestone payouts',
    summary: 'Open applications for initial hackathon awards plus a judge-reviewed milestone team for month 3 and month 6 payouts.',
    plan: {
      templateId: 'hackathon-prize-pool',
      title: 'Hackathon prize pool',
      asset: 'ugnot',
      reserveFloor: '0',
      periodDays: 90,
      issueDays: 210,
      maxHoldDays: 14,
      govDelayDays: 1,
      initialDeposit: '5',
      teams: [
        {
          lane: 'applications',
          kind: 'open_grants',
          periodCap: '5',
          itemCap: '1',
          canBreachFloor: false,
          reviewers: ['', '', ''],
          quorum: 2,
          maxOpen: 25,
          maxHoldDays: 14,
        },
        {
          lane: 'milestones',
          kind: 'maintenance',
          periodCap: '10',
          itemCap: '5',
          canBreachFloor: false,
          coordinator: '',
          reviewers: ['', '', ''],
          quorum: 2,
        },
      ],
    },
  },
  {
    id: 'hackathon-team',
    audience: 'Hackathon teams',
    label: 'Hackathon team fund',
    tagline: '2 teams · Expenses + Prize split',
    summary: "A team fund instead of one teammate's wallet: a cost a teammate fronted is paid back once a second teammate approves it, and each prize share is approved by two teammates, then anyone can run the payment.",
    plan: {
      templateId: 'hackathon-team',
      title: 'Hackathon team fund',
      asset: 'ugnot',
      reserveFloor: '0',
      periodDays: 30,
      issueDays: 120,
      maxHoldDays: 7,
      govDelayDays: 1,
      initialDeposit: '1',
      teams: [
        {
          lane: 'expenses',
          kind: 'reimbursements',
          periodCap: '1',
          itemCap: '0.5',
          canBreachFloor: false,
          clerk: '',
          financeOfficer: '',
        },
        {
          lane: 'prize',
          kind: 'stipends',
          periodCap: '3',
          itemCap: '1',
          canBreachFloor: false,
          approvers: ['', '', ''],
          quorum: 2,
        },
      ],
    },
  },
  {
    id: 'oss-project-budget',
    audience: 'Open-source maintainers',
    label: 'Open-source project budget',
    tagline: '2 teams · Maintenance 2-of-3 + Maintainer stipends',
    summary: 'Monthly open-source budget: a 2-of-3 maintainer committee approves milestones, and maintainer stipends are approved once and then paid on schedule.',
    plan: {
      templateId: 'oss-project-budget',
      title: 'Open-source project budget',
      asset: 'ugnot',
      reserveFloor: '0.2',
      periodDays: 30,
      issueDays: 180,
      maxHoldDays: 14,
      govDelayDays: 2,
      initialDeposit: '3',
      teams: [
        {
          lane: 'maintenance',
          kind: 'maintenance',
          periodCap: '2',
          itemCap: '1',
          canBreachFloor: false,
          coordinator: '',
          reviewers: ['', '', ''],
          quorum: 2,
        },
        {
          lane: 'stipends',
          kind: 'stipends',
          periodCap: '1',
          itemCap: '0.25',
          canBreachFloor: false,
          approvers: ['', '', ''],
          quorum: 2,
        },
      ],
    },
  },
  {
    id: 'gno-grant-program',
    audience: 'DAOs and grant programs',
    label: gnoGrantPreset.label,
    tagline: '2 teams · Maintenance 2-of-3 + Reimbursements',
    summary: 'Shared grant treasury with milestone review by a 2-of-3 committee and finance-approved reimbursements.',
    plan: {
      templateId: 'gno-grant-program',
      title: gnoGrantPreset.title,
      asset: gnoGrantPreset.asset,
      reserveFloor: ugnotToGnotString(gnoGrantPreset.reserveFloor),
      periodDays: gnoGrantPreset.periodDays,
      issueDays: gnoGrantPreset.issueDays,
      maxHoldDays: gnoGrantPreset.maxHoldDays,
      govDelayDays: gnoGrantPreset.govDelayDays,
      initialDeposit: '2',
      teams: [
        {
          lane: 'maintenance',
          kind: 'maintenance',
          periodCap: '0.8',
          itemCap: '0.6',
          canBreachFloor: false,
          coordinator: '',
          reviewers: ['', '', ''],
          quorum: 2,
        },
        {
          lane: 'reimbursements',
          kind: 'reimbursements',
          periodCap: '0.5',
          itemCap: '0.3',
          canBreachFloor: false,
          clerk: '',
          financeOfficer: '',
        },
      ],
    },
  },
  {
    id: 'open-micro-grants',
    audience: 'Open grant programs',
    label: openMicroGrantsPreset.label,
    tagline: '1 team · Open grants committee',
    summary: 'Public micro-grants pool where anyone on Gno.land can apply and a committee approves in full or in part.',
    plan: {
      templateId: 'open-micro-grants',
      title: openMicroGrantsPreset.title,
      asset: openMicroGrantsPreset.asset,
      reserveFloor: ugnotToGnotString(openMicroGrantsPreset.reserveFloor),
      periodDays: openMicroGrantsPreset.periodDays,
      issueDays: openMicroGrantsPreset.issueDays,
      maxHoldDays: openMicroGrantsPreset.maxHoldDays,
      govDelayDays: openMicroGrantsPreset.govDelayDays,
      initialDeposit: '2',
      teams: [
        {
          lane: 'grants',
          kind: 'open_grants',
          periodCap: '1',
          itemCap: '0.25',
          canBreachFloor: false,
          reviewers: ['', '', ''],
          quorum: 2,
          maxOpen: 10,
          maxHoldDays: 7,
        },
      ],
    },
  },
  {
    id: 'sub-dao-ai-agent',
    audience: 'Sub-DAOs with an AI agent',
    label: subDaoPreset.label,
    tagline: '2 teams · 3-tier Operations + Guarded AI agent',
    summary: 'Escalating approvals for Sub-DAO operations alongside a tightly capped AI agent team with guardian veto.',
    plan: {
      templateId: 'sub-dao-ai-agent',
      title: subDaoPreset.title,
      asset: subDaoPreset.asset,
      reserveFloor: ugnotToGnotString(subDaoPreset.reserveFloor),
      periodDays: subDaoPreset.periodDays,
      issueDays: subDaoPreset.issueDays,
      maxHoldDays: subDaoPreset.maxHoldDays,
      govDelayDays: subDaoPreset.govDelayDays,
      initialDeposit: '2',
      teams: [
        {
          lane: 'operations',
          kind: 'escalation',
          periodCap: '1',
          itemCap: '0.6',
          canBreachFloor: false,
          requester: '',
          pettyApprover: '',
          financeOfficer: '',
          reviewers: ['', '', ''],
          quorum: 2,
          pettyLimit: '0.1',
          standardLimit: '0.4',
        },
        {
          lane: 'agent',
          kind: 'optimistic',
          periodCap: '0.15',
          itemCap: '0.05',
          canBreachFloor: false,
          proposer: '',
          guardian1: '',
          guardian2: '',
          challengeDays: 1,
        },
      ],
    },
  },
]

export function getSetupTemplate(id: string): SetupTemplate | undefined {
  return SETUP_TEMPLATES.find((template) => template.id === id)
}

/** Returns a fresh deep copy of a template's plan ready for editing. */
export function cloneTemplatePlan(id: SetupTemplateId): SetupPlan {
  const template = getSetupTemplate(id)
  if (!template) throw new Error(`Unknown setup template "${id}".`)
  return structuredClone(template.plan)
}

/** Creates a blank team plan for adding an extra team in the wizard. */
export function createBlankTeam(kind: SetupTeamKind, existingLanes: readonly string[], maxHoldDays: number): SetupTeamPlan {
  const used = new Set(existingLanes)
  const base = TEAM_KIND_COPY[kind].defaultLane
  let lane = base
  let suffix = 2
  while (used.has(lane)) {
    lane = `${base}-${suffix++}`
  }
  switch (kind) {
    case 'maintenance':
      return {
        lane,
        kind: 'maintenance',
        periodCap: '1',
        itemCap: '0.5',
        canBreachFloor: false,
        coordinator: '',
        reviewers: ['', '', ''],
        quorum: 2,
      }
    case 'reimbursements':
      return {
        lane,
        kind: 'reimbursements',
        periodCap: '0.5',
        itemCap: '0.25',
        canBreachFloor: false,
        clerk: '',
        financeOfficer: '',
      }
    case 'escalation':
      return {
        lane,
        kind: 'escalation',
        periodCap: '1',
        itemCap: '0.6',
        canBreachFloor: false,
        requester: '',
        pettyApprover: '',
        financeOfficer: '',
        reviewers: ['', '', ''],
        quorum: 2,
        pettyLimit: '0.1',
        standardLimit: '0.4',
      }
    case 'optimistic':
      return {
        lane,
        kind: 'optimistic',
        periodCap: '0.25',
        itemCap: '0.1',
        canBreachFloor: false,
        proposer: '',
        guardian1: '',
        guardian2: '',
        challengeDays: Math.min(1, Math.max(0.25, maxHoldDays / 2)),
      }
    case 'open_grants':
      return {
        lane,
        kind: 'open_grants',
        periodCap: '1',
        itemCap: '0.25',
        canBreachFloor: false,
        reviewers: ['', '', ''],
        quorum: 2,
        maxOpen: 10,
        maxHoldDays: Math.max(1, maxHoldDays),
      }
    case 'stipends':
      return {
        lane,
        kind: 'stipends',
        periodCap: '1',
        itemCap: '0.5',
        canBreachFloor: false,
        approvers: ['', ''],
        quorum: 1,
      }
  }
}

export function policyPathForKind(kind: SetupTeamKind): string {
  const paths = realms(SETUP_RELEASE)
  switch (kind) {
    case 'maintenance':
      return paths.maintenance
    case 'reimbursements':
      return paths.reimbursements
    case 'escalation':
      return paths.escalation
    case 'optimistic':
      return paths.optimistic
    case 'open_grants':
      return paths.openGrants
    case 'stipends':
      return paths.stipends
  }
}

/**
 * Predicts the next program ID on treasury/v6 (`latestProgramID + 1`).
 * See contracts/treasury/treasury.gno:222.
 */
export function predictNextProgramId(latestProgramId: string): string {
  const trimmed = latestProgramId.trim()
  if (!isNonNegativeInt64(trimmed)) {
    throw new Error('Latest fund ID must be a non-negative integer.')
  }
  const next = BigInt(trimmed) + 1n
  if (next > MAX_INT64) {
    throw new Error('Program ID limit reached.')
  }
  return next.toString()
}

export type SetupValidationErrors = Record<string, string>

export type SetupValidationResult = {
  valid: boolean
  errors: SetupValidationErrors
  basicsErrors: SetupValidationErrors
  teamsErrors: SetupValidationErrors
}

function cleanReviewers(reviewers: readonly string[]): string[] {
  return reviewers.map((entry) => entry.trim()).filter(Boolean)
}

/**
 * Validates every fund and team field against the release 6 contract rules so the atomic
 * batch cannot fail on chain for a predictable validation reason.
 * Returns field-keyed inline errors split into basics vs teams for wizard step gating.
 */
export function validateSetupPlan(plan: SetupPlan): SetupValidationResult {
  const basicsErrors: SetupValidationErrors = {}
  const teamsErrors: SetupValidationErrors = {}

  const title = plan.title.trim()
  if (!title) {
    basicsErrors.title = 'Enter a name for this fund.'
  } else if (new TextEncoder().encode(title).length > MAX_MEMO_BYTES) {
    basicsErrors.title = `Fund name can be at most ${MAX_MEMO_BYTES} bytes.`
  } else if (INVALID_TEXT.test(title)) {
    basicsErrors.title = 'Fund name must be one line of text without |, [, ], <, or >.'
  }

  const asset = plan.asset.trim() || 'ugnot'
  const assetValid = isProgramAsset(asset)
  if (!assetValid) {
    basicsErrors.asset = 'Enter a valid coin denomination (such as ugnot) or registered GRC20 token key.'
  }
  const unitLabel = assetValid ? readableUnit(asset) : 'units'

  const floorRaw = parseSetupAmount(plan.reserveFloor, asset, true)
  if (floorRaw === null) {
    basicsErrors.reserveFloor = asset === 'ugnot'
      ? 'Enter a reserve floor of 0 or more GNOT (up to 6 decimals).'
      : `Enter a non-negative whole number in ${unitLabel}.`
  }

  const periodBlocks = daysToBlocks(plan.periodDays)
  if (!periodBlocks) {
    basicsErrors.periodDays = 'Enter a budget period longer than 0 days.'
  }

  const issueBlocks = daysToBlocks(plan.issueDays)
  if (!issueBlocks) {
    basicsErrors.issueDays = 'Enter how long the fund takes requests (more than 0 days).'
  }

  const maxHoldBlocks = daysToBlocks(plan.maxHoldDays)
  if (!maxHoldBlocks) {
    basicsErrors.maxHoldDays = 'Enter a longest review window greater than 0 days.'
  }

  const govDelayBlocks = daysToBlocks(plan.govDelayDays, { allowZero: true })
  if (govDelayBlocks === null) {
    basicsErrors.govDelayDays = 'Enter a safety delay of 0 or more days.'
  }

  const rawDeposit = (plan.initialDeposit ?? '').trim()
  if (rawDeposit !== '') {
    const parsedDeposit = parseSetupAmount(rawDeposit, asset, true)
    if (parsedDeposit === null) {
      basicsErrors.initialDeposit = asset === 'ugnot'
        ? 'Enter 0 (to open later) or a GNOT deposit amount with up to 6 decimals.'
        : `Enter 0 (to open later) or a whole number in ${unitLabel}.`
    } else if (BigInt(parsedDeposit) > 0n && isTokenAsset(asset)) {
      basicsErrors.initialDeposit = 'GRC20 token funds must start with 0 here, then open from the fund page after token approval.'
    }
  }

  if (plan.teams.length === 0) {
    teamsErrors.teams = 'Add at least one team to your fund.'
  } else if (plan.teams.length > MAX_POLICIES) {
    teamsErrors.teams = `A fund can have at most ${MAX_POLICIES} teams.`
  }

  const seenLanes = new Set<string>()
  const fundMaxHold = maxHoldBlocks ? BigInt(maxHoldBlocks) : 0n

  plan.teams.forEach((team, index) => {
    const prefix = `teams.${index}`
    const lane = team.lane.trim().toLowerCase()
    if (!isPolicyLane(lane, SETUP_RELEASE)) {
      teamsErrors[`${prefix}.lane`] = 'Use a lowercase name (letters, digits, - or _), not a reserved word.'
    } else if (seenLanes.has(lane)) {
      teamsErrors[`${prefix}.lane`] = `Team name "${lane}" is already used in this fund.`
    } else {
      seenLanes.add(lane)
    }

    const periodCap = parseSetupAmount(team.periodCap, asset, false)
    if (!periodCap) {
      teamsErrors[`${prefix}.periodCap`] = `Enter a budget per period above 0 ${unitLabel}.`
    }
    const itemCap = parseSetupAmount(team.itemCap, asset, false)
    if (!itemCap) {
      teamsErrors[`${prefix}.itemCap`] = `Enter a limit per request above 0 ${unitLabel}.`
    }
    if (periodCap && itemCap && BigInt(itemCap) > BigInt(periodCap)) {
      teamsErrors[`${prefix}.itemCap`] = 'Limit per request must fit within the budget per period.'
    }

    switch (team.kind) {
      case 'maintenance': {
        const coordinator = team.coordinator.trim()
        const reviewers = cleanReviewers(team.reviewers)
        if (!isAddress(coordinator)) {
          teamsErrors[`${prefix}.coordinator`] = 'Enter a valid g1 address for the coordinator.'
        }
        if (reviewers.length < 2 || reviewers.length > 7) {
          teamsErrors[`${prefix}.reviewers`] = 'Enter 2 to 7 reviewer g1 addresses.'
        } else if (!reviewers.every(isAddress)) {
          teamsErrors[`${prefix}.reviewers`] = 'Every reviewer must be a valid g1 address.'
        } else if (new Set(reviewers).size !== reviewers.length) {
          teamsErrors[`${prefix}.reviewers`] = 'Use a different address for each reviewer.'
        } else if (isAddress(coordinator) && reviewers.includes(coordinator)) {
          teamsErrors[`${prefix}.reviewers`] = 'The coordinator cannot also be a reviewer.'
        }
        const maxQuorum = Math.max(2, reviewers.length)
        if (!Number.isInteger(team.quorum) || team.quorum < 2 || team.quorum > maxQuorum || (reviewers.length >= 2 && team.quorum > reviewers.length)) {
          teamsErrors[`${prefix}.quorum`] = `Approvals needed must be between 2 and ${Math.max(2, reviewers.length)}.`
        }
        break
      }

      case 'reimbursements': {
        const clerk = team.clerk.trim()
        const finance = team.financeOfficer.trim()
        if (!isAddress(clerk)) {
          teamsErrors[`${prefix}.clerk`] = 'Enter a valid g1 address for the requester.'
        }
        if (!isAddress(finance)) {
          teamsErrors[`${prefix}.financeOfficer`] = 'Enter a valid g1 address for the finance approver.'
        }
        if (isAddress(clerk) && isAddress(finance) && clerk === finance) {
          teamsErrors[`${prefix}.financeOfficer`] = 'Finance approver must be a different address from the requester.'
        }
        break
      }

      case 'escalation': {
        const requester = team.requester.trim()
        const petty = team.pettyApprover.trim()
        const finance = team.financeOfficer.trim()
        const reviewers = cleanReviewers(team.reviewers)

        if (!isAddress(requester)) {
          teamsErrors[`${prefix}.requester`] = 'Enter a valid g1 address for the requester.'
        }
        if (!isAddress(petty)) {
          teamsErrors[`${prefix}.pettyApprover`] = 'Enter a valid g1 address for the Tier 1 approver.'
        } else if (isAddress(requester) && petty === requester) {
          teamsErrors[`${prefix}.pettyApprover`] = 'The requester cannot also be the Tier 1 approver.'
        }
        if (!isAddress(finance)) {
          teamsErrors[`${prefix}.financeOfficer`] = 'Enter a valid g1 address for the finance approver.'
        } else if (isAddress(requester) && finance === requester) {
          teamsErrors[`${prefix}.financeOfficer`] = 'The requester cannot also be the finance approver.'
        } else if (isAddress(petty) && finance === petty) {
          teamsErrors[`${prefix}.financeOfficer`] = 'Finance approver must be different from the Tier 1 approver.'
        }
        if (reviewers.length < 2 || reviewers.length > 7) {
          teamsErrors[`${prefix}.reviewers`] = 'Enter 2 to 7 Tier 3 reviewer g1 addresses.'
        } else if (!reviewers.every(isAddress)) {
          teamsErrors[`${prefix}.reviewers`] = 'Every Tier 3 reviewer must be a valid g1 address.'
        } else if (new Set(reviewers).size !== reviewers.length) {
          teamsErrors[`${prefix}.reviewers`] = 'Use a different address for each Tier 3 reviewer.'
        } else if (isAddress(requester) && reviewers.includes(requester)) {
          teamsErrors[`${prefix}.reviewers`] = 'The requester cannot also be a Tier 3 reviewer.'
        } else if (isAddress(finance) && reviewers.includes(finance)) {
          teamsErrors[`${prefix}.reviewers`] = 'The finance approver cannot also be a Tier 3 reviewer.'
        }
        const maxQuorum = Math.max(2, reviewers.length)
        if (!Number.isInteger(team.quorum) || team.quorum < 2 || (reviewers.length >= 2 && team.quorum > reviewers.length)) {
          teamsErrors[`${prefix}.quorum`] = `Tier 3 approvals needed must be between 2 and ${maxQuorum}.`
        }

        const pettyLimit = parseSetupAmount(team.pettyLimit, asset, false)
        const standardLimit = parseSetupAmount(team.standardLimit, asset, false)
        if (!pettyLimit) {
          teamsErrors[`${prefix}.pettyLimit`] = `Enter a Tier 1 limit above 0 ${unitLabel}.`
        }
        if (!standardLimit) {
          teamsErrors[`${prefix}.standardLimit`] = `Enter a Tier 2 limit above 0 ${unitLabel}.`
        }
        if (pettyLimit && standardLimit && BigInt(pettyLimit) >= BigInt(standardLimit)) {
          teamsErrors[`${prefix}.standardLimit`] = 'Tier 2 limit must be larger than Tier 1 limit.'
        }
        break
      }

      case 'optimistic': {
        const proposer = team.proposer.trim()
        const guardian1 = team.guardian1.trim()
        const guardian2 = team.guardian2.trim()

        if (!isAddress(proposer)) {
          teamsErrors[`${prefix}.proposer`] = 'Enter a valid g1 address for the proposer.'
        }
        if (!isAddress(guardian1)) {
          teamsErrors[`${prefix}.guardian1`] = 'Enter a valid g1 address for the first guardian.'
        } else if (isAddress(proposer) && guardian1 === proposer) {
          teamsErrors[`${prefix}.guardian1`] = 'A guardian cannot also be the proposer.'
        }
        if (!isAddress(guardian2)) {
          teamsErrors[`${prefix}.guardian2`] = 'Enter a valid g1 address for the second guardian.'
        } else if (isAddress(proposer) && guardian2 === proposer) {
          teamsErrors[`${prefix}.guardian2`] = 'A guardian cannot also be the proposer.'
        } else if (isAddress(guardian1) && guardian2 === guardian1) {
          teamsErrors[`${prefix}.guardian2`] = 'Use a different address for each guardian.'
        }

        const challengeBlocks = daysToBlocks(team.challengeDays, { min: '2' })
        if (fundMaxHold > 0n && fundMaxHold < 4n) {
          teamsErrors[`${prefix}.challengeDays`] = 'Guardian-checked teams need a fund review window of at least 4 blocks.'
        } else if (!challengeBlocks) {
          teamsErrors[`${prefix}.challengeDays`] = 'Enter a review window greater than 0 days.'
        } else if (fundMaxHold >= 4n && (BigInt(challengeBlocks) < 2n || BigInt(challengeBlocks) > fundMaxHold - 2n)) {
          teamsErrors[`${prefix}.challengeDays`] = 'Review window must leave room before the fund’s longest hold (pick fewer days than the fund review window).'
        }
        break
      }

      case 'open_grants': {
        const reviewers = cleanReviewers(team.reviewers)
        if (reviewers.length < 1 || reviewers.length > 7) {
          teamsErrors[`${prefix}.reviewers`] = 'Enter 1 to 7 reviewer g1 addresses.'
        } else if (!reviewers.every(isAddress)) {
          teamsErrors[`${prefix}.reviewers`] = 'Every reviewer must be a valid g1 address.'
        } else if (new Set(reviewers).size !== reviewers.length) {
          teamsErrors[`${prefix}.reviewers`] = 'Use a different address for each reviewer.'
        }
        if (!Number.isInteger(team.quorum) || team.quorum < 1 || (reviewers.length >= 1 && team.quorum > reviewers.length)) {
          teamsErrors[`${prefix}.quorum`] = `Approvals needed must be between 1 and ${Math.max(1, reviewers.length)}.`
        }
        if (!Number.isInteger(team.maxOpen) || team.maxOpen < 1 || team.maxOpen > 50) {
          teamsErrors[`${prefix}.maxOpen`] = 'Maximum open applications must be between 1 and 50.'
        }
        const laneMaxHold = daysToBlocks(team.maxHoldDays)
        if (!laneMaxHold) {
          teamsErrors[`${prefix}.maxHoldDays`] = 'Enter a review window greater than 0 days.'
        } else if (fundMaxHold > 0n && BigInt(laneMaxHold) > fundMaxHold) {
          teamsErrors[`${prefix}.maxHoldDays`] = 'Team review window cannot exceed the fund’s longest review window.'
        }
        break
      }

      case 'stipends': {
        const approvers = cleanReviewers(team.approvers)
        if (approvers.length < 1 || approvers.length > 7) {
          teamsErrors[`${prefix}.approvers`] = 'Enter 1 to 7 approver g1 addresses.'
        } else if (!approvers.every(isAddress)) {
          teamsErrors[`${prefix}.approvers`] = 'Every approver must be a valid g1 address.'
        } else if (new Set(approvers).size !== approvers.length) {
          teamsErrors[`${prefix}.approvers`] = 'Use a different address for each approver.'
        }
        if (!Number.isInteger(team.quorum) || team.quorum < 1 || (approvers.length >= 1 && team.quorum > approvers.length)) {
          teamsErrors[`${prefix}.quorum`] = `Approvals needed must be between 1 and ${Math.max(1, approvers.length)}.`
        }
        break
      }
    }
  })

  const errors: SetupValidationErrors = { ...basicsErrors, ...teamsErrors }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
    basicsErrors,
    teamsErrors,
  }
}

function runAction(action: Action, values: Record<string, string>): Call {
  const fields = action.fields ?? []
  const form = new FormData()
  for (const field of fields) {
    form.set(field.name, values[field.name] ?? field.defaultValue ?? '')
  }
  return action.prepare(readFields(form, fields))
}

export type SetupBatchBudget = {
  messageCount: number
  /** Combined gas fee across all messages in ugnot (matches lib/wallet.ts signBatch). */
  gasFeeUgnot: string
  /** Maximum refundable storage deposit cap across all messages in ugnot (2 GNOT cap per call). */
  maxStorageDepositUgnot: string
  /** Opening deposit attached to Open, or '0' when creating a draft. */
  openingDepositRaw: string
  openingDenom: string
}

const SETUP_CALL_GAS_FEE = 42_000n
const SETUP_CALL_MAX_DEPOSIT = 2_000_000n

/** Computes the message count, gas fee, and refundable storage deposit cap for a setup batch. */
export function estimateSetupBatchBudget(calls: readonly Call[]): SetupBatchBudget {
  const count = BigInt(calls.length)
  const openCall = calls.find((call) => call.method === 'Open' && call.amount !== undefined)
  return {
    messageCount: calls.length,
    gasFeeUgnot: (count * SETUP_CALL_GAS_FEE).toString(),
    maxStorageDepositUgnot: (count * SETUP_CALL_MAX_DEPOSIT).toString(),
    openingDepositRaw: openCall?.amount ?? '0',
    openingDenom: openCall?.denom ?? 'ugnot',
  }
}

export type BuiltSetupPlan = {
  predictedProgramId: string
  calls: Call[]
  budget: SetupBatchBudget
  opensFund: boolean
  summaryLines: string[]
}

/**
 * Pure builder: converts a validated SetupPlan + predicted next program ID into the exact
 * ordered Call[] for one atomic release 6 transaction:
 *   1. treasury/v6.CreateProgram
 *   2. treasury/v6.AddPolicy × N
 *   3. <policy>/v6.Configure × N (which also registers each team with treasury/v6)
 *   4. treasury/v6.Open (when initialDeposit > 0)
 *
 * Delegates every call through lib/actions.ts builders so field validation and argument order
 * stay locked to the app's canonical contract adapters.
 */
export function buildSetupCalls(plan: SetupPlan, predictedProgramId: string): BuiltSetupPlan {
  if (!isPositiveInt64(predictedProgramId)) {
    throw new Error('Predicted fund ID must be a positive integer.')
  }

  const validation = validateSetupPlan(plan)
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0]
    throw new Error(firstError || 'Fix the highlighted setup fields before continuing.')
  }

  const title = plan.title.trim()
  const asset = plan.asset.trim() || 'ugnot'
  const reserveFloor = parseSetupAmount(plan.reserveFloor, asset, true)!
  const periodBlocks = daysToBlocks(plan.periodDays)!
  const issueBlocks = daysToBlocks(plan.issueDays)!
  const maxHoldBlocks = daysToBlocks(plan.maxHoldDays)!
  const govDelayBlocks = daysToBlocks(plan.govDelayDays, { allowZero: true })!
  const initialDeposit = (plan.initialDeposit ?? '').trim()
    ? parseSetupAmount(plan.initialDeposit!, asset, true)!
    : '0'

  const createCall = runAction(createProgram(SETUP_RELEASE), {
    title,
    asset,
    reserveFloor,
    periodBlocks,
    issueBlocks,
    holdBlocks: maxHoldBlocks,
    govDelay: govDelayBlocks,
  })

  // Synthetic release 6 draft Program used to drive addPolicy, configurePolicy, and fundProgram.
  const policiesList: LanePolicy[] = []
  const makeDraftProgram = (policies: LanePolicy[]): Program => ({
    id: predictedProgramId,
    release: SETUP_RELEASE,
    title,
    sponsor: '',
    status: 'draft',
    asset,
    govDelay: govDelayBlocks,
    reserveFloor,
    startHeight: '0',
    issueEndHeight: '0',
    issueBlocks,
    periodBlocks,
    maxHoldBlocks,
    period: '0',
    activeReservations: '0',
    balance: { funded: '0', available: '0', reserved: '0', claimable: '0', paid: '0' },
    policies: Object.fromEntries(policies.map((p) => [p.lane, p])),
    policyList: policies,
  })

  const addPolicyCalls: Call[] = []
  const configureCalls: Call[] = []
  const summaryLines: string[] = [
    `Create “${title}” (Fund #${predictedProgramId}) with ${formatReadableAmount(reserveFloor, asset)} reserve floor, ${plan.periodDays}-day budget periods, taking requests for ${plan.issueDays} days.`,
  ]

  for (const team of plan.teams) {
    const lane = team.lane.trim().toLowerCase()
    const path = policyPathForKind(team.kind)
    const periodCap = parseSetupAmount(team.periodCap, asset, false)!
    const itemCap = parseSetupAmount(team.itemCap, asset, false)!
    const draftBeforeAdd = makeDraftProgram(policiesList)
    const addCall = runAction(addPolicy(draftBeforeAdd), {
      lane,
      policyPath: path,
      periodCap,
      itemCap,
      canBreachFloor: String(team.canBreachFloor),
    })
    addPolicyCalls.push(addCall)

    const addedPolicy: LanePolicy = {
      lane,
      path,
      registered: false,
      periodCap,
      itemCap,
      canBreachFloor: team.canBreachFloor,
      used: '0',
    }
    policiesList.push(addedPolicy)
    const draftWithPolicy = makeDraftProgram(policiesList)

    let configCall: Call
    const displayTitle = policyInfo(lane, team.kind).title
    const capNote = `${formatReadableAmount(itemCap, asset)} per request, ${formatReadableAmount(periodCap, asset)} per period${team.canBreachFloor ? ', may use reserve floor' : ''}`

    switch (team.kind) {
      case 'maintenance': {
        const reviewers = cleanReviewers(team.reviewers)
        configCall = runAction(configurePolicy(lane, draftWithPolicy, 'maintenance'), {
          coordinator: team.coordinator.trim(),
          reviewers: reviewers.join(','),
          quorum: String(team.quorum),
        })
        summaryLines.push(
          `Add and configure ${displayTitle} (${capNote}): ${team.quorum} of ${reviewers.length} reviewers.`,
        )
        break
      }
      case 'reimbursements': {
        configCall = runAction(configurePolicy(lane, draftWithPolicy, 'reimbursements'), {
          clerk: team.clerk.trim(),
          officer: team.financeOfficer.trim(),
        })
        summaryLines.push(
          `Add and configure ${displayTitle} (${capNote}): finance approver decides expenses.`,
        )
        break
      }
      case 'escalation': {
        const reviewers = cleanReviewers(team.reviewers)
        const pettyLimit = parseSetupAmount(team.pettyLimit, asset, false)!
        const standardLimit = parseSetupAmount(team.standardLimit, asset, false)!
        configCall = runAction(configurePolicy(lane, draftWithPolicy, 'escalation'), {
          requester: team.requester.trim(),
          pettyApprover: team.pettyApprover.trim(),
          financeOfficer: team.financeOfficer.trim(),
          reviewers: reviewers.join(','),
          quorum: String(team.quorum),
          pettyLimit,
          standardLimit,
        })
        summaryLines.push(
          `Add and configure ${displayTitle} (${capNote}): 3-tier approvals up to ${formatReadableAmount(pettyLimit, asset)} / ${formatReadableAmount(standardLimit, asset)}, then ${team.quorum} of ${reviewers.length} reviewers.`,
        )
        break
      }
      case 'optimistic': {
        const challengeBlocks = daysToBlocks(team.challengeDays, { min: '2', max: (BigInt(maxHoldBlocks) - 2n).toString() })!
        configCall = runAction(configurePolicy(lane, draftWithPolicy, 'optimistic'), {
          proposer: team.proposer.trim(),
          guardian1: team.guardian1.trim(),
          guardian2: team.guardian2.trim(),
          challengeBlocks,
        })
        summaryLines.push(
          `Add and configure ${displayTitle} (${capNote}): 2 guardians with a ${team.challengeDays}-day review window.`,
        )
        break
      }
      case 'open_grants': {
        const reviewers = cleanReviewers(team.reviewers)
        const laneMaxHold = daysToBlocks(team.maxHoldDays, { min: '1', max: maxHoldBlocks })!
        configCall = runAction(configurePolicy(lane, draftWithPolicy, 'open_grants'), {
          reviewers: reviewers.join(','),
          quorum: String(team.quorum),
          maxOpen: String(team.maxOpen),
          maxHoldBlocks: laneMaxHold,
        })
        summaryLines.push(
          `Add and configure ${displayTitle} (${capNote}): open applications, ${team.quorum} of ${reviewers.length} reviewers, up to ${team.maxOpen} open at once.`,
        )
        break
      }
      case 'stipends': {
        const approvers = cleanReviewers(team.approvers)
        configCall = runAction(configurePolicy(lane, draftWithPolicy, 'stipends'), {
          approvers: approvers.join(','),
          quorum: String(team.quorum),
        })
        summaryLines.push(
          `Add and configure ${displayTitle} (${capNote}): recurring payments, ${team.quorum} of ${approvers.length} approvers agree to each schedule.`,
        )
        break
      }
    }
    configureCalls.push(configCall)
  }

  const calls: Call[] = [createCall, ...addPolicyCalls, ...configureCalls]
  const opensFund = BigInt(initialDeposit) > 0n
  if (opensFund) {
    const registeredDraft = makeDraftProgram(policiesList.map((policy) => ({ ...policy, registered: true })))
    const openCall = runAction(fundProgram(registeredDraft), { amount: initialDeposit })
    calls.push(openCall)
    summaryLines.push(
      `Open Fund #${predictedProgramId} right away with an initial deposit of ${formatReadableAmount(initialDeposit, asset)}.`,
    )
  } else {
    summaryLines.push(
      `Save Fund #${predictedProgramId} as a configured draft (add an opening deposit later to start taking requests).`,
    )
  }

  return {
    predictedProgramId,
    calls,
    budget: estimateSetupBatchBudget(calls),
    opensFund,
    summaryLines,
  }
}
