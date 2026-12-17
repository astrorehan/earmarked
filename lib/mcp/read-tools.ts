import { isTokenAsset, programDenom } from '../assets'
import {
  findPolicy,
  hasDynamicLanes,
  hasEarmarks,
  hasOpenFunding,
  isExitWindowOpen,
  isItemFilter,
  isOfficialFund,
  isSettleReady,
  knownPolicyKind,
  networkOf,
  normalizeHash,
  programPolicies,
  realms,
  releasePlace,
  SHOWCASES,
  showcasesFor,
  TESTNET_RELEASE,
  type HistoryEvent,
  type ItemFilter,
  type ProofDetails,
  type Release,
  type Reservation,
  type SpendConstraint,
} from '../budget'
import {
  DEPOSIT_SEND_GAS,
  depositAddress,
  depositExplorerPath,
  depositSubpath,
  gnokeyDepositSendCommand,
  packageAddress,
  validateRefundAddress,
} from '../deposit'
import { evidenceCommitment, linkProofDigest, MAX_PROOF_BYTES, normalizePublicLink, proofDigest } from '../evidence'
import {
  getActivity,
  getDeposit,
  getDirectory,
  getDonor,
  getFund,
  getItemDetails,
  getProgram,
  getProgramAtHeight,
  getProof,
  getSpendCheck,
  OnyxError,
} from '../onyx'
import { getHistory } from '../onyx-indexer'
import { evaluatePolicySpend } from '../spending'
import { isAddress } from '../wallet'
import {
  formatError,
  programUnit,
  readableAmount,
  requireAmount,
  requireItemId,
  requireProgramId,
  requireTeam,
  resolveRelease,
  SPEND_CONSTRAINT_EXPLANATIONS,
  toolError,
  toolSuccess,
  type ToolResult,
} from './format'

const hex64Pattern = /^[a-f0-9]{64}$/
const base64Pattern = /^[A-Za-z0-9+/]*={0,2}$/

export async function loadFundSnapshot(release: Release, id: string) {
  const { program, height, refund, roles: rolesByLane } = await getFund(release, id)
  const policies = programPolicies(program)
  const governs = program.status === 'active'
  const teams = policies.map((policy) => {
    const roles = Object.hasOwn(rolesByLane, policy.lane) ? rolesByLane[policy.lane] : undefined
    const kind = roles?.kind ?? knownPolicyKind(release, policy.lane, policy.path)
    const hasPendingCaps = Boolean(governs && policy.pendingCapsETA && policy.pendingCapsETA !== '0')
    const exitWindowOpen = hasEarmarks(release) && isExitWindowOpen(policy, program.status)
    const capChangeReady = hasPendingCaps && height !== '0' && BigInt(height) >= BigInt(policy.pendingCapsETA!)
    return {
      lane: policy.lane,
      path: policy.path,
      kind,
      registered: policy.registered,
      periodCap: policy.periodCap,
      itemCap: policy.itemCap,
      used: policy.used,
      ...(policy.canBreachFloor !== undefined && { canBreachFloor: policy.canBreachFloor }),
      ...(hasPendingCaps && {
        pendingPeriodCap: policy.pendingPeriodCap,
        pendingItemCap: policy.pendingItemCap,
        pendingCapsETA: policy.pendingCapsETA,
        capChangeReady,
      }),
      ...(exitWindowOpen && { exitWindowOpen: true }),
      ...(policy.frozen !== undefined && { frozen: policy.frozen }),
      ...(policy.pendingUnfreezeETA && policy.pendingUnfreezeETA !== '0' && {
        pendingUnfreezeETA: policy.pendingUnfreezeETA,
      }),
      ...(policy.retired !== undefined && { retired: policy.retired }),
      ...(policy.earmark && { earmark: policy.earmark }),
      ...(roles && { roles }),
    }
  })

  const pendingGovernance = {
    ...(program.pendingSponsor && { pendingSponsor: program.pendingSponsor }),
    ...(governs && program.pendingFloorETA && program.pendingFloorETA !== '0' && {
      pendingFloor: program.pendingFloor,
      pendingFloorETA: program.pendingFloorETA,
    }),
    capChanges: teams
      .filter((team) => team.pendingCapsETA)
      .map((team) => ({
        lane: team.lane,
        pendingPeriodCap: team.pendingPeriodCap,
        pendingItemCap: team.pendingItemCap,
        eta: team.pendingCapsETA,
        ready: Boolean(team.capChangeReady),
      })),
    unfreezes: teams
      .filter((team) => team.pendingUnfreezeETA)
      .map((team) => ({ lane: team.lane, eta: team.pendingUnfreezeETA })),
    ...(governs && program.pendingPolicies?.length ? { pendingPolicies: program.pendingPolicies } : {}),
  }

  return {
    release,
    id: program.id,
    title: program.title ?? null,
    status: program.status,
    height,
    asset: programDenom(program) ?? 'ugnot',
    // The realm reports ugnot as its own symbol; with 6 decimals the readable unit is GNOT.
    ...(program.assetSymbol && { assetSymbol: (programDenom(program) ?? 'ugnot') === 'ugnot' ? 'GNOT' : program.assetSymbol }),
    ...(program.assetDecimals !== undefined && { assetDecimals: program.assetDecimals }),
    sponsor: program.sponsor,
    ...(program.sponsorRealm && { sponsorRealm: program.sponsorRealm }),
    reserveFloor: program.reserveFloor ?? '0',
    govDelay: program.govDelay ?? '0',
    period: program.period,
    periodBlocks: program.periodBlocks,
    maxHoldBlocks: program.maxHoldBlocks,
    startHeight: program.startHeight,
    issueEndHeight: program.issueEndHeight,
    ...(program.issueClosedHeight && program.issueClosedHeight !== '0' && { issueClosedHeight: program.issueClosedHeight }),
    ...(program.closedHeight && program.closedHeight !== '0' && { closedHeight: program.closedHeight, closedPeriod: program.closedPeriod }),
    activeReservations: program.activeReservations,
    ...(program.unpaidClaims !== undefined && { unpaidClaims: program.unpaidClaims }),
    pruned: Boolean(program.pruned),
    balance: program.balance,
    ...(program.general && { general: program.general }),
    ...(hasOpenFunding(release) && !isTokenAsset(programDenom(program) ?? 'ugnot') && {
      depositRealm: realms(release).deposit,
    }),
    ...(refund && { refund }),
    teams,
    pendingGovernance,
  }
}

const SHOWCASE_LABELS: Record<keyof typeof SHOWCASES, string> = {
  live: 'live showcase',
  settled: 'settled showcase',
  grants: 'open grants showcase',
  stipends: 'stipends showcase',
  govdao: 'GovDAO return showcase',
}

/** Names the project's showcase funds and flags funds someone else created, so an assistant knows which to show. */
export function fundTag(release: Release, id: string) {
  const showcases = showcasesFor(release)
  const showcase = (Object.keys(showcases) as (keyof typeof SHOWCASES)[])
    .find((key) => showcases[key].release === release && showcases[key].program === id)
  if (showcase) return SHOWCASE_LABELS[showcase]
  return isOfficialFund(release, id) ? undefined : 'community fund'
}

export async function handleListFunds(args: { release?: string; before?: string }): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const before = args.before?.trim() ? requireProgramId(args.before) : undefined
    const directory = await getDirectory(release, before)
    const programs = directory.programs.map((item) => {
      const tag = fundTag(release, item.id)
      return tag ? { ...item, tag } : item
    })
    const count = programs.length
    const summary = count === 0
      ? `No funds found on release ${release}.`
      : `Found ${count} fund${count === 1 ? '' : 's'} on release ${release}: ${programs
          .map((item) => `#${item.id}${item.title ? ` (${item.title})` : ''} [${'tag' in item ? `${item.status}, ${item.tag}` : item.status}]`)
          .join(', ')}.${directory.next ? ` Older funds exist: call list_funds with before "${directory.next}".` : ''}`
    return toolSuccess(summary, {
      release,
      programs,
      next: directory.next,
    })
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handleGetFund(args: { fund: string; release?: string }): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const id = requireProgramId(args.fund)
    const snapshot = await loadFundSnapshot(release, id)
    const unit = programUnit({ release, asset: snapshot.asset })
    const titlePart = snapshot.title ? ` "${snapshot.title}"` : ''
    const frozenCount = snapshot.teams.filter((t) => t.frozen).length
    const retiredCount = snapshot.teams.filter((t) => t.retired).length
    const flags = [
      frozenCount ? `${frozenCount} frozen` : '',
      retiredCount ? `${retiredCount} retired` : '',
      snapshot.general ? `general free: ${readableAmount(snapshot.general.balance.available, unit)}` : '',
    ].filter(Boolean)
    // On release 5, Paid also counts donor refunds; split them out so payouts are not overstated.
    const refunded = [snapshot.general, ...snapshot.teams.map((t) => t.earmark)]
      .reduce((sum, bucket) => sum + BigInt(bucket?.refunded ?? '0'), 0n)
    const paidOut = BigInt(snapshot.balance.paid) - refunded
    const paidText = refunded > 0n
      ? `${readableAmount(paidOut.toString(), unit)} paid to payees and ${readableAmount(refunded.toString(), unit)} refunded to donors`
      : `${readableAmount(snapshot.balance.paid, unit)} paid`
    // A stipends team's schedules are its live commitments, so the summary names them and any payment due now.
    const stipendLines = snapshot.teams.flatMap((team) => {
      const schedules = team.roles?.kind === 'stipends' ? team.roles.schedules ?? [] : []
      if (schedules.length === 0) return []
      const running = schedules.filter((schedule) => schedule.status === 'active')
      const due = running.filter((schedule) => schedule.dueNow).map((schedule) => `#${schedule.id}`)
      return [
        `Team "${team.lane}" has ${schedules.length} stipend schedule${schedules.length === 1 ? '' : 's'}, ${running.length} active` +
          (due.length ? `; a payment is due now on ${due.join(', ')} (anyone may run it: prepare_keeper with duty pay_due)` : '') + '.',
      ]
    })
    const summary =
      `Fund #${snapshot.id}${titlePart} (release ${release}, ${snapshot.status}): ` +
      `${readableAmount(snapshot.balance.available, unit)} free of ${readableAmount(snapshot.balance.funded, unit)} funded, ` +
      `${readableAmount(snapshot.balance.reserved, unit)} reserved, ${paidText}, ` +
      `across ${snapshot.teams.length} team${snapshot.teams.length === 1 ? '' : 's'}.` +
      (flags.length ? ` (${flags.join('; ')})` : '') +
      (stipendLines.length ? ` ${stipendLines.join(' ')}` : '')
    return toolSuccess(summary, snapshot)
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handleCheckSpend(args: {
  fund: string
  team: string
  amount: string
  release?: string
}): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const id = requireProgramId(args.fund)
    const team = requireTeam(args.team, release)
    const amount = requireAmount(args.amount)

    if (hasDynamicLanes(release)) {
      const [check, program] = await Promise.all([
        getSpendCheck(release, id, team, amount).catch((error: unknown) => error instanceof Error ? error : new Error(String(error))),
        getProgram(release, id).catch(() => undefined),
      ])
      if (check instanceof Error) {
        // Name the real reason when the fund itself explains the refusal.
        if (program) {
          const policy = findPolicy(program, team)
          if (!policy) return toolError(`Team "${team}" does not exist in Fund #${id}. Call get_fund to list its teams.`)
          if (program.status !== 'active') {
            return toolError(`Fund #${id} is ${program.status === 'closed' ? 'closed' : program.status === 'draft' ? 'still a draft' : 'no longer taking requests'}, so team "${team}" cannot spend.`)
          }
          if (!policy.registered) return toolError(`Team "${team}" in Fund #${id} is not set up yet, so it cannot take requests.`)
        }
        throw check
      }
      const unit = program ? programUnit(program) : undefined
      const shown = (value: string) => (unit ? readableAmount(value, unit) : value)
      const constraint: SpendConstraint | null = check.bindingConstraint || null
      const info = constraint ? SPEND_CONSTRAINT_EXPLANATIONS[constraint] : null
      const data = {
        release,
        fund: id,
        team,
        amount: check.amount,
        allowed: check.allowed,
        maxAllowed: check.maxAllowed,
        shortfall: check.shortfall,
        ...(program && { asset: programDenom(program) ?? 'ugnot' }),
        bindingConstraint: constraint,
        bindingLabel: info?.label ?? null,
        explanation: check.allowed
          ? `Amount ${check.amount} fits within all active limits for team "${team}".`
          : info?.explanation ?? 'Amount exceeds active limits.',
        rooms: {
          item: check.itemRoom,
          period: check.periodRoom,
          pool: check.poolRoom,
          ...(check.available !== undefined && { available: check.available }),
          ...(check.earmarkRoom !== undefined && { earmark: check.earmarkRoom }),
          ...(check.generalRoom !== undefined && { general: check.generalRoom }),
          ...(check.elsewhereEarmarked !== undefined && {
            elsewhereEarmarked: check.elsewhereEarmarked,
          }),
        },
        ...(check.period !== undefined && { period: check.period }),
        ...(check.height !== undefined && { height: check.height }),
      }
      const policy = program ? findPolicy(program, team) : undefined
      const kind = policy?.path ? knownPolicyKind(release, team, policy.path) : undefined
      // Open grants and stipends never take a plain request, so say how this team actually spends.
      const route = kind === 'stipends'
        ? ' This team pays only through approved recurring schedules: propose one with prepare_stipend.'
        : kind === 'open_grants'
          ? ' Anyone may apply for themselves with prepare_apply_open_grant; the review committee decides.'
          : ''
      const summary = (check.allowed
        ? `Allowed: team "${team}" in Fund #${id} (release ${release}) can spend ${shown(check.amount)}. Largest amount that fits right now: ${shown(check.maxAllowed)}.`
        : `Blocked (${constraint}): ${data.explanation} Requested ${shown(check.amount)}; largest amount that fits is ${shown(check.maxAllowed)} (shortfall ${shown(check.shortfall)}).`) + route
      return toolSuccess(summary, kind ? { ...data, teamKind: kind } : data)
    }

    const program = await getProgram(release, id)
    const policy = findPolicy(program, team)
    if (!policy) return toolError(`Team "${team}" does not exist in Fund #${id}.`)
    if (program.status !== 'active' || !policy.registered) {
      return toolError(`Fund #${id} is not accepting reservations on team "${team}".`)
    }
    const evaluated = evaluatePolicySpend(program, policy, BigInt(amount))
    const constraint = evaluated.bindingConstraint
    const info = constraint ? SPEND_CONSTRAINT_EXPLANATIONS[constraint] : null
    const data = {
      release,
      fund: id,
      team,
      amount,
      allowed: evaluated.allowed,
      maxAllowed: evaluated.maxAllowed.toString(),
      shortfall: evaluated.shortfall.toString(),
      bindingConstraint: constraint,
      bindingLabel: info?.label ?? null,
      explanation: evaluated.allowed
        ? `Amount ${amount} fits within all active limits for team "${team}".`
        : info?.explanation ?? 'Amount exceeds active limits.',
      rooms: Object.fromEntries(evaluated.limits.map(({ key, room }) => [key, room.toString()])),
      period: program.period,
    }
    const unit = programUnit(program)
    const summary = evaluated.allowed
      ? `Allowed: team "${team}" in Fund #${id} (release ${release}) can spend ${readableAmount(amount, unit)}. Largest amount that fits right now: ${readableAmount(data.maxAllowed, unit)}.`
      : `Blocked (${constraint}): ${data.explanation} Requested ${readableAmount(amount, unit)}; largest amount that fits is ${readableAmount(data.maxAllowed, unit)} (shortfall ${readableAmount(data.shortfall, unit)}).`
    return toolSuccess(summary, data)
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handleListRequests(args: {
  fund: string
  team: string
  filter?: string
  address?: string
  offset?: number
  release?: string
}): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const id = requireProgramId(args.fund)
    const team = requireTeam(args.team, release)
    const filter = (args.filter?.trim() || 'all') as ItemFilter
    if (!isItemFilter(filter)) {
      return toolError('Choose a valid filter: all, pending, review, expiring, claimable, mine, paid, or closed.')
    }
    const offset = args.offset ?? 0
    if (!Number.isInteger(offset) || offset < 0) {
      return toolError('Enter a non-negative integer offset.')
    }
    const address = args.address?.trim() || undefined
    if ((filter === 'mine' || filter === 'review') && (!address || !isAddress(address))) {
      return toolError(`Filter "${filter}" requires a valid Gno address (g1...).`)
    }
    const [page, read] = await Promise.all([
      getActivity(release, id, team, offset, filter, address),
      getProgramAtHeight(release, id).catch(() => undefined),
    ])
    const program = read?.program
    const unit = program ? programUnit(program) : undefined
    const reviewWindow = (item: (typeof page.items)[number]) => reviewWindowNote(item, read?.height ?? '0')
    const shown = (value: string) => (unit ? readableAmount(value, unit) : value)
    const count = page.items.length
    const summary = count === 0
      ? `No "${filter}" requests found for team "${team}" in Fund #${id} (release ${release}).`
      : `Found ${count} "${filter}" request${count === 1 ? '' : 's'} for team "${team}" in Fund #${id}: ${page.items
          .map((item) => `#${item.id} (${item.status}${item.paid ? ', paid' : ''}, ${shown(item.amount)}${reviewWindow(item)})`)
          .join(', ')}.${page.next !== null ? ` Next offset: ${page.next}.` : ''}`
    return toolSuccess(summary, {
      release,
      fund: id,
      team,
      filter,
      offset,
      items: page.items,
      next: page.next,
    })
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handleGetRequest(args: {
  fund: string
  team: string
  item: string
  release?: string
}): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const id = requireProgramId(args.fund)
    const team = requireTeam(args.team, release)
    const itemId = requireItemId(args.item)
    const [details, program] = await Promise.all([
      getItemDetails(release, id, team, itemId),
      getProgram(release, id).catch(() => undefined),
    ])
    const { reservation, ...policyDetails } = details
    const unit = program ? programUnit(program) : undefined
    const shown = (value: string) => (unit ? readableAmount(value, unit) : value)
    const extra: string[] = []
    if (policyDetails.tier !== undefined) {
      extra.push(`tier ${policyDetails.tier}${policyDetails.exposure ? ` (payee's period exposure ${shown(policyDetails.exposure)})` : ''}`)
    }
    if (policyDetails.approvedAmount) {
      const requested = reservation.requested
      extra.push(
        requested && requested !== policyDetails.approvedAmount
          ? `partially approved: ${shown(policyDetails.approvedAmount)} of ${shown(requested)} requested` +
              (policyDetails.reason ? ` (note: "${policyDetails.reason}")` : '')
          : `approved amount: ${shown(policyDetails.approvedAmount)}`,
      )
    }
    if (policyDetails.applicant) {
      extra.push(`applicant: ${policyDetails.applicant}`)
    }
    if (policyDetails.tier !== undefined && policyDetails.tier >= 2) {
      extra.push(`finance approver: ${policyDetails.financeVote || 'not voted yet'}`)
    }
    if (policyDetails.votes.length > 0) {
      const cast = policyDetails.votes
        .map((vote, i) => {
          if (!vote) return ''
          const amt = policyDetails.amounts?.[i]
          const reason = policyDetails.reasons?.[i]
          const parts = [vote]
          if (amt && amt !== '0') parts.push(shown(amt))
          if (reason) parts.push(`"${reason}"`)
          return parts.join(' ')
        })
        .filter(Boolean)
      extra.push(`${policyDetails.tier !== undefined ? 'reviewer votes' : 'votes'}: ${cast.length ? cast.join(', ') : 'none yet'}`)
    }
    if (policyDetails.vetoedBy) extra.push(`vetoed by ${policyDetails.vetoedBy}`)
    else if (policyDetails.settled) extra.push('settled after its review window')
    else if (policyDetails.challengeEnd) {
      extra.push(`guardians can veto until block ${policyDetails.challengeEnd}; after that anyone can settle (prepare_keeper duty "settle")`)
    }

    const summary =
      `Request #${reservation.id} on team "${team}" in Fund #${id} (release ${release}): ` +
      `${reservation.status}${reservation.paid ? ' (paid)' : ''}, amount ${shown(reservation.amount)} to ${reservation.recipient}, ` +
      `deadline block ${reservation.deadline}` +
      (reservation.memo ? `, memo "${reservation.memo}"` : '') +
      (extra.length ? `. ${extra.join('; ')}.` : '.')

    return toolSuccess(summary, {
      release,
      fund: id,
      team,
      item: itemId,
      reservation,
      policy: policyDetails,
    })
  } catch (error) {
    return toolError(formatError(error))
  }
}

/** Treasury item events name only the payee, so report that address as `recipient`, not as the signer. */
const PAYEE_ONLY_EVENTS = new Set(['Reserved', 'Approved', 'Rejected', 'Canceled', 'Expired'])

function withPayeeField(event: HistoryEvent): HistoryEvent | (Omit<HistoryEvent, 'actor'> & { recipient: string }) {
  if (!PAYEE_ONLY_EVENTS.has(event.type) || !event.actor) return event
  const { actor, ...rest } = event
  return { ...rest, recipient: actor }
}

export async function handleGetActivity(args: {
  fund: string
  release?: string
  beforeHeight?: number
  beforeIndex?: number
}): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const id = requireProgramId(args.fund)
    let cursor: { height: number; index: number } | undefined
    if (args.beforeHeight !== undefined || args.beforeIndex !== undefined) {
      if (
        !Number.isInteger(args.beforeHeight) ||
        !Number.isInteger(args.beforeIndex) ||
        args.beforeHeight! < 0 ||
        args.beforeIndex! < 0
      ) {
        return toolError('Provide both non-negative integers beforeHeight and beforeIndex for pagination.')
      }
      cursor = { height: args.beforeHeight!, index: args.beforeIndex! }
    }
    const program = await getProgram(release, id)
    const history = await getHistory(program, cursor)
    const eventCount = history.transactions.reduce((sum, tx) => sum + tx.events.length, 0)
    const more = history.next
      ? ` More activity is older than this page: call get_activity again with beforeHeight=${history.next.height} and beforeIndex=${history.next.index}.`
      : ''
    const summary = history.transactions.length === 0
      ? `No indexed activity found for Fund #${id} (release ${release}, indexed through block ${history.indexedHeight}).`
      : `Loaded ${history.transactions.length} transaction${history.transactions.length === 1 ? '' : 's'} ` +
        `(${eventCount} event${eventCount === 1 ? '' : 's'}) for Fund #${id} (release ${release}, indexed through block ${history.indexedHeight}).${more}`
    return toolSuccess(summary, {
      release,
      fund: id,
      indexedHeight: history.indexedHeight,
      transactions: history.transactions.map((tx) => ({ ...tx, events: tx.events.map(withPayeeField) })),
      next: history.next,
    })
  } catch (error) {
    return toolError(formatError(error))
  }
}

/**
 * A hash alone does not say which chain it is on. Without a release, mainnet is asked first and the Onyx testnet only
 * when mainnet has no such transaction.
 */
async function findProof(hash: string, release?: string): Promise<{ release: Release; proof: ProofDetails }> {
  const first = resolveRelease(release)
  try {
    return { release: first, proof: await getProof(hash, first) }
  } catch (error) {
    const fallback: Release = TESTNET_RELEASE
    const notFound = error instanceof OnyxError && error.status === 404
    if (release?.trim() || !notFound || networkOf(first) === networkOf(fallback)) throw error
    return { release: fallback, proof: await getProof(hash, fallback) }
  }
}

export async function handleVerifyPayout(args: { hash: string; release?: string }): Promise<ToolResult> {
  try {
    const normalized = normalizeHash(args.hash.trim())
    if (!normalized) {
      return toolError('Enter a valid 64-character hex transaction hash.')
    }
    const { release, proof } = await findProof(normalized, args.release)
    const chain = networkOf(release)
    const withdrawals = proof.events
      .filter((event) => event.type === 'Withdrawn' || event.type === 'Redeemed')
      .map((event) => ({
        type: event.type,
        realm: event.pkg_path ?? null,
        attrs: Object.fromEntries(event.attrs.map(({ key, value }) => [key, value])),
      }))
    const transferLine = proof.transfers.length
      ? proof.transfers
          .map((t) => `${t.amount} ${t.denom ?? 'unknown'} (${t.source}) from ${t.sender ?? '?'} to ${t.recipient ?? '?'}`)
          .join('; ')
      : 'no decoded transfers'
    const summary = proof.status === 'success'
      ? `Verified transaction ${proof.hash} on ${chain.name} at block ${proof.height}: ${proof.transfers.length} transfer(s) (${transferLine}), ${withdrawals.length} withdrawal/redemption event(s).`
      : `Transaction ${proof.hash} failed on ${chain.name} at block ${proof.height}: ${proof.error ?? 'unknown error'}.`
    return toolSuccess(summary, {
      hash: proof.hash,
      network: chain.name,
      chainId: chain.chainId,
      height: proof.height,
      status: proof.status,
      ...(proof.error && { error: proof.error }),
      transfers: proof.transfers,
      withdrawals,
      events: proof.events,
      rawRpcUrl: proof.rawRpcUrl,
    })
  } catch (error) {
    return toolError(formatError(error))
  }
}

function decodeBase64Strict(input: string): Uint8Array<ArrayBuffer> {
  const cleaned = input.replace(/\s+/g, '')
  if (!cleaned || cleaned.length % 4 !== 0 || !base64Pattern.test(cleaned)) {
    throw new Error('Enter valid base64-encoded file bytes.')
  }
  const buf = Buffer.from(cleaned, 'base64')
  if (buf.byteLength === 0 || buf.byteLength > MAX_PROOF_BYTES) {
    throw new Error(`Proof file must be between 1 byte and ${MAX_PROOF_BYTES} bytes.`)
  }
  const copy = new Uint8Array(new ArrayBuffer(buf.byteLength))
  copy.set(buf)
  return copy
}

export async function handleVerifyEvidence(args: {
  fund: string
  team: string
  item: string
  fileBase64?: string
  content?: string
  link?: string
  nonce?: string
  release?: string
  expectedCommitment?: string
}): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const fundId = requireProgramId(args.fund)
    const team = requireTeam(args.team, release)
    const itemId = requireItemId(args.item)
    const hasFile = Boolean(args.fileBase64?.trim())
    const hasText = args.content !== undefined && args.content !== ''
    const hasLink = Boolean(args.link?.trim())
    if (Number(hasFile) + Number(hasText) + Number(hasLink) !== 1) {
      return toolError('Pass exactly one of link (a public evidence link, usually the request memo), fileBase64 (a receipt file) or content (the exact text given to prepare_evidence).')
    }
    let bytes: Uint8Array
    let proof: string
    if (hasLink) {
      // A public link has no secret code: anyone can recompute its fingerprint from the memo.
      const link = normalizePublicLink(args.link!)
      bytes = new TextEncoder().encode(link)
      proof = await linkProofDigest(link)
    } else {
      const nonce = (args.nonce ?? '').trim()
      if (!hex64Pattern.test(nonce)) {
        return toolError('Enter a 64-character lowercase hex nonce (32 bytes).')
      }
      // Plain text is hashed as UTF-8, exactly as prepare_evidence does, so no base64 step is needed.
      bytes = hasText ? new TextEncoder().encode(args.content) : decodeBase64Strict(args.fileBase64!)
      proof = await proofDigest(new Blob([bytes as Uint8Array<ArrayBuffer>]), nonce)
    }
    const computedCommitment = await evidenceCommitment(fundId, team, itemId, proof)

    let onChainCommitment: string
    let commitmentSource: 'on_chain' | 'provided'
    if (args.expectedCommitment !== undefined && args.expectedCommitment.trim() !== '') {
      const provided = args.expectedCommitment.trim().toLowerCase()
      if (!hex64Pattern.test(provided)) {
        return toolError('expectedCommitment must be a 64-character hex SHA-256 digest.')
      }
      onChainCommitment = provided
      commitmentSource = 'provided'
    } else {
      const details = await getItemDetails(release, fundId, team, itemId)
      onChainCommitment = details.evidence.toLowerCase()
      commitmentSource = 'on_chain'
    }

    const matches = Boolean(onChainCommitment) && computedCommitment === onChainCommitment
    const summary = matches
      ? `Match: ${hasLink ? `the public link ${normalizePublicLink(args.link!)} matches` : `receipt bytes (${bytes.byteLength} bytes) and nonce match`} the ${commitmentSource === 'on_chain' ? 'on-chain' : 'expected'} commitment for Fund #${fundId} / ${team} / item #${itemId}.`
      : onChainCommitment
        ? `Mismatch: recomputed commitment does NOT match the ${commitmentSource === 'on_chain' ? 'on-chain' : 'expected'} commitment for Fund #${fundId} / ${team} / item #${itemId}.`
        : `No commitment is recorded on-chain for Fund #${fundId} / ${team} / item #${itemId}.`

    return toolSuccess(summary, {
      matches,
      release,
      fund: fundId,
      team,
      item: itemId,
      byteLength: bytes.byteLength,
      proofDigest: proof,
      computedCommitment,
      onChainCommitment,
      commitmentSource,
    })
  } catch (error) {
    return toolError(formatError(error))
  }
}

/**
 * The chain's stake estimate is what Redeem would pay right now, so it reads 0 for every bucket of an active fund
 * that is not open for early exits. Say when the payout is set instead of reporting a refund of 0.
 */
export function donorPayoutText(
  stake: { earmark: string; estimate: string; redeemable: boolean },
  programStatus: string | undefined,
  shown: (value: string) => string,
): string {
  if (stake.redeemable || stake.estimate !== '0') return `refund estimate ${shown(stake.estimate)}`
  if (programStatus === 'closed') return 'nothing left to redeem'
  return stake.earmark
    ? 'payout is set when the fund closes, or earlier if this team is retired or has a queued limit change'
    : 'payout is set when the fund closes'
}

/** An open optimistic item's review window: still running, or over with no veto so anyone can settle it. */
export function reviewWindowNote(
  item: Pick<Reservation, 'status' | 'canExpire' | 'challengeEnd'>,
  height: string,
): string {
  if (!item.challengeEnd || item.status !== 'reserved') return ''
  return isSettleReady(item, height)
    ? `, review window ended at block ${item.challengeEnd} with no veto, anyone can settle`
    : `, review window ends at block ${item.challengeEnd}`
}

export async function handleGetDonorReceipt(args: {
  fund: string
  donor: string
  release?: string
}): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    if (!hasEarmarks(release)) {
      return toolError(
        `Donor receipts need release 5 or 6 (requested release "${release}"). Earmarked contributions and pro-rata refunds were added in release 5.`,
      )
    }
    const id = requireProgramId(args.fund)
    const donor = args.donor.trim()
    if (!isAddress(donor)) {
      return toolError('Enter a valid Gno donor address (g1...).')
    }
    const [receipt, program] = await Promise.all([
      getDonor(id, donor, release),
      getProgram(release, id).catch(() => undefined),
    ])
    const unit = program ? programUnit(program) : undefined
    const shown = (value: string) => (unit ? readableAmount(value, unit) : value)
    // `contributed` is the live stake still in the bucket: Redeem removes it, so it reads 0 after a full redemption.
    const summary = receipt.stakes.length === 0
      ? `Donor ${receipt.donor} has no contributions or redemptions in Fund #${id} (release ${release}).`
      : `Donor ${receipt.donor} has ${receipt.stakes.length} bucket stake(s) in Fund #${id} (release ${release}): ${receipt.stakes
          .map((s) =>
            s.contributed === '0' && s.redeemed !== '0'
              ? `${s.earmark || 'general'}: already redeemed ${shown(s.redeemed)}; no live stake left`
              : `${s.earmark || 'general'}: live stake ${shown(s.contributed)} (${(s.shareBps / 100).toFixed(2)}% of the bucket), ` +
                `${donorPayoutText(s, program?.status, shown)}, redeemed so far ${shown(s.redeemed)}${s.redeemable ? ' [redeemable now]' : ''}`,
          )
          .join('; ')}.`
    return toolSuccess(summary, {
      release,
      fund: id,
      donor: receipt.donor,
      stakes: receipt.stakes,
    })
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handleGetDepositAddress(args: {
  fund: string
  earmark?: string
  refundTo: string
  release?: string
}): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    if (!hasOpenFunding(release)) {
      return toolError(
        `Plain-transfer deposit addresses require release 6 (requested release "${release}"). Pass release "6" for a release 6 fund, or use prepare_fund on earlier releases.`,
      )
    }
    const id = requireProgramId(args.fund)
    const rawEarmark = args.earmark?.trim() ?? ''
    const earmark = rawEarmark ? requireTeam(rawEarmark, release) : ''
    const refundTo = args.refundTo.trim()
    const refundError = validateRefundAddress(refundTo, release)
    if (refundError) return toolError(refundError)

    const place = releasePlace(release)
    // Coins sent for a fund that does not exist cannot be swept, returned or rescued while it does not exist, so
    // nothing below is offered unless the fund and its deposit state read back.
    let program: Awaited<ReturnType<typeof getProgram>>
    try {
      program = await getProgram(release, id)
    } catch (error) {
      return toolError(
        `Fund #${id} could not be read on ${place} (${formatError(error)}). Do not send coins to a deposit address for it: coins sent for a fund that does not exist cannot be swept or returned.`,
      )
    }

    const asset = programDenom(program) ?? 'ugnot'
    if (isTokenAsset(asset)) {
      return toolError(
        `Fund #${id} uses a GRC20 token (${asset}). Plain-transfer deposit addresses only support native bank coins; use prepare_fund (FundToken) instead.`,
      )
    }
    if (earmark && !findPolicy(program, earmark)) {
      return toolError(`Team "${earmark}" does not exist in Fund #${id}. Call get_fund to list its teams.`)
    }

    let deposit: Awaited<ReturnType<typeof getDeposit>>
    try {
      deposit = await getDeposit(id, earmark, refundTo, release)
    } catch (error) {
      return toolError(
        `The deposit address of Fund #${id} could not be read on ${place} (${formatError(error)}). Try again before sending coins.`,
      )
    }

    const address = deposit.address || depositAddress(id, earmark, refundTo, release)
    const subpath = depositSubpath(id, earmark, refundTo)
    const explorerUrl = depositExplorerPath(id, earmark, refundTo, release)
    const bucketLabel = earmark ? `earmark "${earmark}"` : 'the general fund'
    const unit = programUnit(program)
    const shown = (value: string) => readableAmount(value, unit)
    const status =
      ` Status: ${deposit.state} (waiting: ${shown(deposit.waiting)}, contributed: ${shown(deposit.contributed)}, redeemed: ${shown(deposit.redeemed)}${deposit.reason ? ` — ${deposit.reason}` : ''}).`

    if (deposit.state === 'refund') {
      return toolError(
        `Fund #${id} (${bucketLabel}) no longer takes deposits on ${place}${deposit.reason ? `: ${deposit.reason}` : ''}. Do not send coins to its deposit address ${address}: a sweep only sends them back to ${refundTo}.${status}`,
      )
    }

    const gnokeySendCommand = gnokeyDepositSendCommand({ to: address, release, amount: '1000000', denom: asset })
    const waitNote = deposit.state === 'wait'
      ? ` The ${earmark ? 'earmark' : 'fund'} does not take deposits right now${deposit.reason ? ` (${deposit.reason})` : ''}: coins sent now wait at the address until it does, and only then can they be swept.`
      : ''
    const summary =
      `Deposit address for Fund #${id} (${bucketLabel}, refunds to ${refundTo}) on ${place}: ${address}. ` +
      `Send native ${asset} with a plain bank transfer, then call prepare_deposit(action="sweep") to credit the fund. ` +
      `The gnokey command sends ${shown('1000000')} (edit -send for another amount) and pays a ${readableAmount(String(DEPOSIT_SEND_GAS.gasFee), 'ugnot')} fee.${waitNote}${status}`

    return toolSuccess(summary, {
      release,
      fund: id,
      earmark: earmark || 'general',
      refundTo,
      asset,
      depositAddress: address,
      subpath,
      depositRealm: realms(release).deposit,
      explorerUrl,
      gnokeySendCommand,
      gnokeySendFeeUgnot: String(DEPOSIT_SEND_GAS.gasFee),
      deposit,
    })
  } catch (error) {
    return toolError(formatError(error))
  }
}

const GOVDAO_TREASURY_PKG = 'gno.land/r/gov/dao/treasury/v0'

export async function handleDraftGovDaoFunding(args: {
  fund: string
  earmark?: string
  amount: string
  reason?: string
  network?: 'onyx' | 'mainnet'
  release?: string
}): Promise<ToolResult> {
  try {
    if (args.network !== undefined && args.network !== 'onyx' && args.network !== 'mainnet') {
      return toolError(`Unknown network "${String(args.network)}". Use "onyx" or "mainnet".`)
    }
    // One release decides everything below: the deposit realm, the explorer link, the RPC and the chain ID. A bare
    // network picks that chain's release 6, and a network that contradicts the release is refused.
    const release = args.release === undefined && args.network !== undefined
      ? (args.network === 'mainnet' ? 'mainnet' : TESTNET_RELEASE)
      : resolveRelease(args.release)
    if (!hasOpenFunding(release)) {
      return toolError(
        `GovDAO funding through deposit addresses requires mainnet or release 6 (requested release "${release}").`,
      )
    }
    const net = networkOf(release)
    const network = net.chainId === networkOf('mainnet').chainId ? 'mainnet' : 'onyx'
    if (args.network !== undefined && args.network !== network) {
      return toolError(
        `Release "${release}" runs on ${releasePlace(release)}, not ${args.network === 'mainnet' ? 'Gno.land mainnet' : 'the Onyx testnet'}. Pass a matching network and release, or only one of them.`,
      )
    }
    const id = requireProgramId(args.fund)
    const rawEarmark = args.earmark?.trim() ?? ''
    const earmark = rawEarmark ? requireTeam(rawEarmark, release) : ''
    const amount = requireAmount(args.amount, 'amount')

    const bucketLabel = earmark ? `${earmark} earmark` : 'general pool'
    const reasonText = (args.reason?.trim() || `Fund Earmarked fund #${id} ${bucketLabel}; unused share returns to GovDAO treasury at close.`)
      .replace(/[\r\n]+/g, ' ')
      .trim()
    if (reasonText.length > 240) {
      return toolError('Reason must be 240 characters or fewer.')
    }

    const govdaoTreasuryAddress = packageAddress(GOVDAO_TREASURY_PKG)
    const computedDepositAddress = depositAddress(id, earmark, govdaoTreasuryAddress, release)
    const subpath = depositSubpath(id, earmark, govdaoTreasuryAddress)
    const depositRealm = realms(release).deposit
    const explorerUrl = depositExplorerPath(id, earmark, govdaoTreasuryAddress, release)

    const script = [
      'package main',
      '',
      'import (',
      '\t"chain"',
      '',
      '\tptreasury "gno.land/p/nt/treasury/v0"',
      `\t${JSON.stringify(depositRealm)}`,
      '\t"gno.land/r/gov/dao"',
      '\t"gno.land/r/gov/dao/impl/v0"',
      `\tgovtreasury ${JSON.stringify(GOVDAO_TREASURY_PKG)}`,
      ')',
      '',
      'func main(cur realm) {',
      '\trefundTo := address(govtreasury.Address(ptreasury.CoinsBanker{}.ID()))',
      `\tdepositAddr := deposit.DepositAddress(${id}, ${JSON.stringify(earmark)}, refundTo)`,
      `\tcoins := chain.NewCoins(chain.NewCoin("ugnot", ${amount}))`,
      '\tpayment := ptreasury.NewCoinsPayment(coins, depositAddr)',
      `\treq := impl.NewTreasuryPaymentRequest(cross(cur), payment, ${JSON.stringify(reasonText)})`,
      '\tpid := dao.MustCreateProposal(cross(cur), req)',
      '\tprintln("Created GovDAO proposal #" + pid.String())',
      '\tprintln("Deposit address: " + string(depositAddr))',
      '\tprintln("Refund address:  " + string(refundTo))',
      '}',
      '',
    ].join('\n')

    const baseRun = [
      'gnokey maketx run',
      `-remote ${net.rpcUrl}`,
      `-chainid ${net.chainId}`,
      '-gas-wanted 20000000',
      '-gas-fee 20000ugnot',
      '-max-deposit 10000000ugnot',
    ].join(' ')
    const gnokeySimulateCommand = `${baseRun} -simulate only <GOVDAO_MEMBER_KEY> ./propose.gno`
    const gnokeyCommand = `${baseRun} -broadcast <GOVDAO_MEMBER_KEY> ./propose.gno`

    const summary =
      `Drafted a GovDAO Treasury Payment proposal for Fund #${id} (${bucketLabel}, ${readableAmount(amount, 'ugnot')}). ` +
      `Deposit address: ${computedDepositAddress} (refunds to GovDAO treasury ${govdaoTreasuryAddress}). ` +
      `Save the script as propose.gno, simulate with gnokey maketx run, then broadcast as a GovDAO member. ` +
      `After the vote passes, anyone calls deposit.Sweep; at close, anyone calls deposit.Return to send leftovers back to GovDAO.`

    return toolSuccess(summary, {
      release,
      network,
      chainId: net.chainId,
      rpc: net.rpcUrl,
      fund: id,
      earmark: earmark || 'general',
      amount,
      reason: reasonText,
      govdaoTreasuryPkg: GOVDAO_TREASURY_PKG,
      govdaoTreasuryAddress,
      depositRealm,
      depositAddress: computedDepositAddress,
      subpath,
      explorerUrl,
      script,
      gnokeySimulateCommand,
      gnokeyCommand,
    })
  } catch (error) {
    return toolError(formatError(error))
  }
}

export { handleGetAuthority, handleGetNextActions } from './authority'
