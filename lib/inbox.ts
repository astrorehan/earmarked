import { rolesOf } from '@/components/treasury/attention'
import { formatReadableAmount, isTokenAsset, programAssetUnit } from './assets'
import {
  networkOf,
  canOpenProgram,
  findPolicy,
  hasOpenFunding,
  policyInfo,
  programPolicies,
  programURL,
  type ActivityPage,
  type Cursor,
  type DepositView,
  type ItemFilter,
  type Program,
  type ProgramStatus,
  type Release,
  type Workspace,
} from './budget'
import {
  computeFundNextActions,
  type FundNextActionsResult,
  type NextActionEntry,
} from './mcp/authority'
import { getActivity, getDeposit, OnyxError } from './onyx'
import { getWalletPrograms } from './onyx-indexer'

export const MAX_ACTIONABLE_PAGES = 10
export const MAX_INBOX_FUNDS = 12
export const MAX_WALLET_PROGRAM_PAGES = 4

export type InboxTone = 'violet' | 'amber' | 'green' | 'muted'

export type InboxActionKind =
  | NextActionEntry['kind']
  | 'setup'
  | 'open_fund'
  | 'accept_sponsor'
  | 'deposit_sweep'
  | 'deposit_return'

export type InboxItem = {
  key: string
  fundId: string
  fundTitle: string
  release: Release
  tone: InboxTone
  kind: InboxActionKind
  title: string
  detail: string
  /** Personal action requiring this wallet's address or role vs permissionless keeper duty. */
  scope: 'you' | 'anyone'
  teamLane?: string
  teamTitle?: string
  itemId?: string
  href: string
  open?: 'item' | 'refund' | 'program' | 'policy' | 'donors'
}

export type InboxFundSummary = {
  id: string
  release: Release
  title: string
  status: ProgramStatus
  roles: { role: string; team?: string }[]
  /** Number of personal items waiting on this wallet in this fund. */
  needsYouCount: number
  /** Number of permissionless keeper duties due on this fund. */
  anyoneCount: number
  /** True when the wallet holds a role, donation, claim, or pending transfer on this fund. */
  member: boolean
  error?: string
}

export type WalletInbox = {
  release: Release
  address: string
  needsYou: InboxItem[]
  anyone: InboxItem[]
  funds: InboxFundSummary[]
  hasMoreFunds: boolean
  noFunds: boolean
  indexerError?: string
}

export type ActionableFilter = Extract<ItemFilter, 'pending' | 'expiring' | 'claimable'>

export const ACTIONABLE_FILTERS: readonly ActionableFilter[] = ['pending', 'expiring', 'claimable']

export type FilteredPageReader = (
  release: Release,
  id: string,
  lane: string,
  offset: number,
  filter: ActionableFilter,
) => Promise<ActivityPage>

/**
 * Loads all actionable items (pending, expiring, claimable) beyond the first page of each lane
 * using filtered server-side scans (each scan inspects up to 500 items on chain in one query),
 * bounded by MAX_ACTIONABLE_PAGES per filter so active teams never drop pending items off page 1.
 */
export async function withActionableActivity(
  release: Release,
  id: string,
  workspace: Workspace,
  readFilteredPage: FilteredPageReader = (rel, progId, lane, offset, filter) =>
    getActivity(rel, progId, lane, offset, filter),
  maxPages = MAX_ACTIONABLE_PAGES,
): Promise<Workspace> {
  const partial = Object.entries(workspace.activity).filter(([, page]) => page && page.next !== null)
  if (partial.length === 0) return workspace

  const activity = { ...workspace.activity }
  await Promise.all(
    partial.map(async ([lane, page]) => {
      const items = [...page.items]
      const seen = new Set(items.map((item) => item.id))
      const startOffset = page.next!

      const perFilter = await Promise.all(
        ACTIONABLE_FILTERS.map(async (filter) => {
          const found: Workspace['activity'][string]['items'] = []
          let next: number | null = startOffset
          for (let pageCount = 0; next !== null && pageCount < maxPages; pageCount++) {
            const more = await readFilteredPage(release, id, lane, next, filter)
            found.push(...more.items)
            next = more.next
          }
          return found
        }),
      )

      for (const batch of perFilter) {
        for (const item of batch) {
          if (!seen.has(item.id)) {
            seen.add(item.id)
            items.push(item)
          }
        }
      }
      activity[lane] = { items, next: null }
    }),
  )
  return { ...workspace, activity }
}

/** Mirrors deposit/v6 Return exit-window guard: during an active cap-change exit window, only refundTo may return. */
export function isDepositExitWindowRestricted(program: Program, earmark: string): boolean {
  if (program.status === 'closed' || !earmark) return false
  const policy = findPolicy(program, earmark)
  return Boolean(policy && !policy.retired && policy.pendingCapsETA && policy.pendingCapsETA !== '0')
}

function donorsHref(release: Release, fundId: string, address: string, earmark?: string) {
  const params = new URLSearchParams({
    program: fundId,
    release,
    by: 'donors',
    donor: address,
  })
  if (earmark) params.set('earmark', earmark)
  return `/treasury/members?${params}`
}

function teamHref(release: Release, fundId: string, lane: string) {
  const params = new URLSearchParams({ program: fundId, release })
  return `/treasury/teams/${encodeURIComponent(lane)}?${params}`
}

function settingsHref(release: Release, fundId: string) {
  const params = new URLSearchParams({ program: fundId, release })
  return `/treasury/settings?${params}`
}

function formatActionCopy(
  action: NextActionEntry,
  result: FundNextActionsResult,
): { title: string; detail: string; tone: InboxTone; open: InboxItem['open']; href: string; teamTitle?: string } {
  const { release, fund, workspace, teams } = result
  const { program } = workspace
  const unit = programAssetUnit(program)
  const team = action.team && action.team !== 'refund'
    ? teams.find((entry) => entry.lane === action.team)
    : undefined
  const teamTitle = team?.title ?? (action.team && action.team !== 'refund' ? policyInfo(action.team).title : undefined)
  const item =
    action.team && action.team !== 'refund' && action.item
      ? workspace.activity[action.team]?.items.find((entry) => entry.id === action.item)
      : undefined
  const itemNoun = team ? `${team.item.toLowerCase()} #${action.item}` : action.item ? `request #${action.item}` : 'request'
  const name = teamTitle ? `${teamTitle} ${itemNoun}` : itemNoun
  const memo = item?.memo ? `“${item.memo}” · ` : ''
  const itemHref = action.team && action.team !== 'refund' && action.item
    ? programURL(release, fund, { lane: action.team, id: action.item })
    : settingsHref(release, fund)

  if (action.kind === 'review') {
    const title = team?.kind === 'optimistic'
      ? `${name} is in its guardian review window`
      : `${name} needs your review`
    const amount = item ? `${formatReadableAmount(item.amount, unit)} · ` : ''
    const detail = team?.kind === 'optimistic'
      ? `${memo}${amount}Block before the review window closes if it should not pay out.`
      : `${memo}${amount}Waiting for your decision.`
    return { title, detail, tone: 'violet', open: 'item', href: itemHref, teamTitle }
  }

  if (action.kind === 'withdraw') {
    if (action.team === 'refund') {
      const amount = workspace.refund ? formatReadableAmount(workspace.refund.amount, unit) : ''
      return {
        title: 'Leftover money is ready to collect',
        detail: amount ? `${amount} is ready for the treasurer to collect.` : 'The fund closed with leftover money to collect.',
        tone: 'green',
        open: 'refund',
        href: settingsHref(release, fund),
      }
    }
    const amount = item ? `${formatReadableAmount(item.amount, unit)} · ` : ''
    return {
      title: `${name} is ready to collect`,
      detail: `${memo}${amount}Approved and payable to your wallet.`,
      tone: 'green',
      open: 'item',
      href: itemHref,
      teamTitle,
    }
  }

  if (action.kind === 'redeem') {
    const bucketLabel = teamTitle ?? 'General fund'
    return {
      title: `Refund ready from ${bucketLabel}`,
      detail: action.why,
      tone: 'green',
      open: 'donors',
      href: donorsHref(release, fund, result.address ?? '', action.team),
      teamTitle,
    }
  }

  if (action.kind === 'expire') {
    const amount = item ? ` and return ${formatReadableAmount(item.amount, unit)}` : ''
    return {
      title: `${name} ran out of time`,
      detail: `${memo}Anyone can close it${amount} to the fund.`,
      tone: 'amber',
      open: 'item',
      href: itemHref,
      teamTitle,
    }
  }

  if (action.kind === 'settle') {
    return {
      title: `${name} is ready to finalize`,
      detail: `${memo}The review window ended with no block. Anyone can finalize it now.`,
      tone: 'amber',
      open: 'item',
      href: itemHref,
      teamTitle,
    }
  }

  if (action.kind === 'resolve_deadlock') {
    const amount = item ? ` and return ${formatReadableAmount(item.amount, unit)}` : ''
    return {
      title: `${name} is deadlocked`,
      detail: `${memo}Remaining reviewers cannot reach quorum. Anyone can release it${amount}.`,
      tone: 'amber',
      open: 'item',
      href: itemHref,
      teamTitle,
    }
  }

  if (action.kind === 'pay_due') {
    return {
      title: `${teamTitle ?? 'Stipends'} payment on schedule #${action.schedule} is due`,
      detail: 'Anyone can run it now. It still has to fit the team’s limits; the payee then collects it.',
      tone: 'amber',
      open: 'policy',
      href: action.team ? teamHref(release, fund, action.team) : settingsHref(release, fund),
      teamTitle,
    }
  }

  if (action.kind === 'vote_schedule') {
    return {
      title: `${teamTitle ?? 'Stipends'} schedule #${action.schedule} needs your vote`,
      detail: 'A recurring payment is waiting for approvers to agree.',
      tone: 'violet',
      open: 'policy',
      href: action.team ? teamHref(release, fund, action.team) : settingsHref(release, fund),
      teamTitle,
    }
  }

  if (action.kind === 'execute_caps') {
    return {
      title: `${teamTitle ?? 'Team'} budget change is ready`,
      detail: 'The delay has ended. Anyone can apply the new limits.',
      tone: 'amber',
      open: 'policy',
      href: action.team ? teamHref(release, fund, action.team) : settingsHref(release, fund),
      teamTitle,
    }
  }

  if (action.kind === 'execute_unfreeze') {
    return {
      title: `${teamTitle ?? 'Team'} unfreeze is ready`,
      detail: 'The delay has ended. Anyone can unfreeze this team.',
      tone: 'amber',
      open: 'policy',
      href: action.team ? teamHref(release, fund, action.team) : settingsHref(release, fund),
      teamTitle,
    }
  }

  if (action.kind === 'execute_limits') {
    return {
      title: `${teamTitle ?? 'Team'} tier limits change is ready`,
      detail: 'The delay has ended. Anyone can apply the new tier limits.',
      tone: 'amber',
      open: 'policy',
      href: action.team ? teamHref(release, fund, action.team) : settingsHref(release, fund),
      teamTitle,
    }
  }

  if (action.kind === 'execute_reserve_floor') {
    const nextFloor = program.pendingFloor ? ` (${formatReadableAmount(program.pendingFloor, unit)})` : ''
    return {
      title: `Reserve floor change${nextFloor} is ready`,
      detail: 'The delay has ended. Anyone can apply the new reserve floor.',
      tone: 'amber',
      open: 'program',
      href: settingsHref(release, fund),
    }
  }

  if (action.kind === 'execute_add_policy') {
    return {
      title: `${teamTitle ?? 'New team'} is ready to be added`,
      detail: 'The safety delay has ended. Anyone can add this team.',
      tone: 'amber',
      open: 'program',
      href: settingsHref(release, fund),
      teamTitle,
    }
  }

  return {
    title: 'Fund is ready to finalize close',
    detail: 'All requests are settled. Anyone can finalize closing this fund.',
    tone: 'amber',
    open: 'program',
    href: settingsHref(release, fund),
  }
}

/**
 * Pure builder converting one fund's next-actions snapshot (and optional v6 deposit views)
 * into separated personal ("Needs you") and permissionless ("Anyone can do this") inbox items
 * plus a per-fund summary with title, roles, and pending count.
 */
export function buildFundInbox(
  result: FundNextActionsResult,
  address: string,
  options: {
    deposits?: { earmark: string; view: DepositView }[]
    listedByIndexer?: boolean
  } = {},
): {
  needsYou: InboxItem[]
  anyone: InboxItem[]
  summary: InboxFundSummary
} {
  const { release, fund, workspace, teams, rolesByLane, donorReceipt } = result
  const { program } = workspace
  const fundTitle = program.title || `Fund #${fund}`
  const unit = programAssetUnit(program)
  const needsYou: InboxItem[] = []
  const anyone: InboxItem[] = []

  for (const action of result.actions) {
    const copy = formatActionCopy(action, result)
    const scope: 'you' | 'anyone' = action.who === 'you' ? 'you' : 'anyone'
    const entry: InboxItem = {
      key: `${release}:${fund}:${action.kind}:${action.team ?? 'fund'}:${action.item ?? '0'}`,
      fundId: fund,
      fundTitle,
      release,
      tone: copy.tone,
      kind: action.kind,
      title: copy.title,
      detail: copy.detail,
      scope,
      ...(action.team && action.team !== 'refund' && { teamLane: action.team }),
      ...(copy.teamTitle && { teamTitle: copy.teamTitle }),
      ...(action.item && action.team !== 'refund' && { itemId: action.item }),
      href: copy.href,
      open: copy.open,
    }
    if (scope === 'you') needsYou.push(entry)
    else anyone.push(entry)
  }

  // Sponsor setup & open actions (role-gated to treasurer).
  if (program.sponsor === address) {
    for (const policy of programPolicies(program)) {
      if (!policy.registered && !policy.retired) {
        const team = teams.find((entry) => entry.lane === policy.lane)
        const teamTitle = team?.title ?? policyInfo(policy.lane).title
        needsYou.push({
          key: `${release}:${fund}:setup:${policy.lane}`,
          fundId: fund,
          fundTitle,
          release,
          tone: 'amber',
          kind: 'setup',
          title: `${teamTitle} needs setting up`,
          detail: 'Choose who asks and who approves before this team can take requests.',
          scope: 'you',
          teamLane: policy.lane,
          teamTitle,
          href: teamHref(release, fund, policy.lane),
          open: 'policy',
        })
      }
    }
    if (canOpenProgram(program)) {
      needsYou.push({
        key: `${release}:${fund}:open_fund`,
        fundId: fund,
        fundTitle,
        release,
        tone: 'green',
        kind: 'open_fund',
        title: `${fundTitle} is ready to open`,
        detail: 'All teams are set up. Add initial funding to open this fund.',
        scope: 'you',
        href: settingsHref(release, fund),
        open: 'program',
      })
    }
  }

  // Incoming treasurer transfer (role-gated to pendingSponsor).
  if (program.pendingSponsor === address) {
    needsYou.push({
      key: `${release}:${fund}:accept_sponsor`,
      fundId: fund,
      fundTitle,
      release,
      tone: 'violet',
      kind: 'accept_sponsor',
      title: 'Accept treasurer role',
      detail: `You were proposed as the new treasurer for ${fundTitle}.`,
      scope: 'you',
      href: settingsHref(release, fund),
      open: 'program',
    })
  }

  // Release 6 deposit sweep & return duties for this wallet's refund address.
  for (const { earmark, view } of options.deposits ?? []) {
    const team = earmark ? teams.find((entry) => entry.lane === earmark) : undefined
    const bucketLabel = team?.title ?? (earmark ? policyInfo(earmark).title : 'General fund')
    const href = donorsHref(release, fund, address, earmark || undefined)

    if (view.waiting !== '0' && view.state !== 'wait') {
      const amount = formatReadableAmount(view.waiting, unit)
      if (view.state === 'fund') {
        anyone.push({
          key: `${release}:${fund}:deposit_sweep:${earmark || 'general'}`,
          fundId: fund,
          fundTitle,
          release,
          tone: 'amber',
          kind: 'deposit_sweep',
          title: `${bucketLabel} deposit (${amount}) is ready to sweep`,
          detail: 'Waiting in the deposit address. Anyone can sweep it into the fund.',
          scope: 'anyone',
          ...(earmark && { teamLane: earmark, teamTitle: bucketLabel }),
          href,
          open: 'donors',
        })
      } else if (view.state === 'refund') {
        anyone.push({
          key: `${release}:${fund}:deposit_return:${earmark || 'general'}:waiting`,
          fundId: fund,
          fundTitle,
          release,
          tone: 'amber',
          kind: 'deposit_return',
          title: `${bucketLabel} deposit (${amount}) is ready to return`,
          detail: 'Waiting in a closed deposit address. Anyone can return it to the refund address.',
          scope: 'anyone',
          ...(earmark && { teamLane: earmark, teamTitle: bucketLabel }),
          href,
          open: 'donors',
        })
      }
    }

    if (view.redeemable) {
      const restricted = isDepositExitWindowRestricted(program, earmark)
      const entry: InboxItem = {
        key: `${release}:${fund}:deposit_return:${earmark || 'general'}:redeem`,
        fundId: fund,
        fundTitle,
        release,
        tone: restricted ? 'green' : 'amber',
        kind: 'deposit_return',
        title: restricted
          ? `${bucketLabel} deposit exit refund is ready`
          : `${bucketLabel} deposit refund is ready to return`,
        detail: restricted
          ? 'An exit window is open. Only your refund address can return this deposit right now.'
          : 'Anyone can return this deposit refund to the refund address.',
        scope: restricted ? 'you' : 'anyone',
        ...(earmark && { teamLane: earmark, teamTitle: bucketLabel }),
        href,
        open: 'donors',
      }
      if (restricted) needsYou.push(entry)
      else anyone.push(entry)
    }
  }

  const held = rolesOf(address, workspace, teams, rolesByLane).map(({ role, team }) => ({
    role,
    ...(team && { team: team.title }),
  }))
  const isDonor = Boolean(donorReceipt && donorReceipt.stakes.length > 0)
  const member = Boolean(
    options.listedByIndexer ||
      held.length > 0 ||
      program.pendingSponsor === address ||
      isDonor ||
      needsYou.length > 0,
  )

  return {
    needsYou,
    anyone,
    summary: {
      id: fund,
      release,
      title: fundTitle,
      status: result.status,
      roles: held,
      needsYouCount: needsYou.length,
      anyoneCount: anyone.length,
      member,
    },
  }
}

const TONE_ORDER: Record<InboxTone, number> = { violet: 0, amber: 1, green: 2, muted: 3 }

/** Pure combiner merging per-fund inbox results into the wallet's full inbox view. */
export function combineWalletInbox(
  release: Release,
  address: string,
  fundResults: {
    needsYou: InboxItem[]
    anyone: InboxItem[]
    summary: InboxFundSummary
  }[],
  options: {
    openProgramId?: string
    hasMoreFunds?: boolean
    indexerError?: string
  } = {},
): WalletInbox {
  const needsYou: InboxItem[] = []
  const anyone: InboxItem[] = []
  const memberFunds: InboxFundSummary[] = []

  for (const entry of fundResults) {
    needsYou.push(...entry.needsYou)
    anyone.push(...entry.anyone)
    if (entry.summary.member) memberFunds.push(entry.summary)
  }

  const sortItems = (list: InboxItem[]) =>
    list.sort(
      (a, b) =>
        TONE_ORDER[a.tone] - TONE_ORDER[b.tone] ||
        Number(b.fundId === options.openProgramId) - Number(a.fundId === options.openProgramId) ||
        Number(BigInt(b.fundId) - BigInt(a.fundId)),
    )

  sortItems(needsYou)
  sortItems(anyone)
  memberFunds.sort(
    (a, b) =>
      b.needsYouCount - a.needsYouCount ||
      Number(b.id === options.openProgramId) - Number(a.id === options.openProgramId) ||
      Number(BigInt(b.id) - BigInt(a.id)),
  )

  return {
    release,
    address,
    needsYou,
    anyone,
    funds: memberFunds,
    hasMoreFunds: Boolean(options.hasMoreFunds),
    noFunds: memberFunds.length === 0 && !options.hasMoreFunds && !options.indexerError,
    ...(options.indexerError && { indexerError: options.indexerError }),
  }
}

async function readFundDeposits(
  release: Release,
  program: Program,
  address: string,
): Promise<{ earmark: string; view: DepositView }[]> {
  if (!hasOpenFunding(release) || isTokenAsset(program.asset ?? '')) return []
  const earmarks = ['', ...programPolicies(program).map((policy) => policy.lane)]
  const settled = await Promise.allSettled(
    earmarks.map(async (earmark) => ({
      earmark,
      view: await getDeposit(program.id, earmark, address, release),
    })),
  )
  const out: { earmark: string; view: DepositView }[] = []
  for (const entry of settled) {
    if (entry.status === 'fulfilled') out.push(entry.value)
  }
  return out
}

/**
 * Loads the connected wallet's full inbox across every fund it takes part in on `release`,
 * using `getWalletPrograms` plus the currently open fund (if provided).
 */
export async function getWalletInbox(
  release: Release,
  address: string,
  options: { openProgramId?: string } = {},
): Promise<WalletInbox> {
  const walletIdSet = new Set<string>()
  let hasMoreFunds = false
  let indexerError: string | undefined

  try {
    let cursor: Cursor | undefined
    for (let page = 0; page < MAX_WALLET_PROGRAM_PAGES; page++) {
      const batch = await getWalletPrograms(release, address, cursor)
      for (const id of batch.ids) {
        if (walletIdSet.size >= MAX_INBOX_FUNDS) {
          hasMoreFunds = true
          break
        }
        walletIdSet.add(id)
      }
      if (hasMoreFunds || !batch.next) break
      cursor = batch.next
      if (page === MAX_WALLET_PROGRAM_PAGES - 1) hasMoreFunds = true
    }
  } catch (error) {
    indexerError =
      error instanceof OnyxError
        ? error.message
        : 'Could not reach the transaction index right now.'
  }

  const targetIds = [...walletIdSet]
  if (options.openProgramId && !walletIdSet.has(options.openProgramId)) {
    targetIds.push(options.openProgramId)
  }

  if (targetIds.length === 0) {
    return combineWalletInbox(release, address, [], {
      openProgramId: options.openProgramId,
      hasMoreFunds,
      indexerError,
    })
  }

  const settled = await Promise.allSettled(
    targetIds.map(async (fundId) => {
      const result = await computeFundNextActions(release, fundId, address, {
        loadActivity: withActionableActivity,
      })
      const deposits = await readFundDeposits(release, result.workspace.program, address)
      return buildFundInbox(result, address, {
        deposits,
        listedByIndexer: walletIdSet.has(fundId),
      })
    }),
  )

  const fundResults: { needsYou: InboxItem[]; anyone: InboxItem[]; summary: InboxFundSummary }[] = []
  let succeeded = 0
  let firstError: unknown

  for (let i = 0; i < settled.length; i++) {
    const outcome = settled[i]
    const fundId = targetIds[i]
    if (outcome.status === 'fulfilled') {
      succeeded++
      fundResults.push(outcome.value)
    } else {
      if (!firstError) firstError = outcome.reason
      if (walletIdSet.has(fundId)) {
        fundResults.push({
          needsYou: [],
          anyone: [],
          summary: {
            id: fundId,
            release,
            title: `Fund #${fundId}`,
            status: 'active',
            roles: [],
            needsYouCount: 0,
            anyoneCount: 0,
            member: true,
            error:
              outcome.reason instanceof OnyxError
                ? outcome.reason.message
                : `Could not read this fund from ${networkOf(release).short} right now.`,
          },
        })
      }
    }
  }

  if (succeeded === 0 && targetIds.length > 0 && !indexerError) {
    if (firstError instanceof OnyxError) throw firstError
    throw new OnyxError(`${networkOf(release).short} is temporarily unavailable. Try again.`, 502)
  }

  return combineWalletInbox(release, address, fundResults, {
    openProgramId: options.openProgramId,
    hasMoreFunds,
    indexerError,
  })
}
