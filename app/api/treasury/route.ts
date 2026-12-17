import { type NextRequest, NextResponse } from 'next/server'
import {
  chainName,
  DEMO,
  hasDynamicLanes,
  hasEarmarks,
  hasMultiAsset,
  hasOpenFunding,
  isItemFilter,
  isLane,
  isNonNegativeInt64,
  isPolicyLane,
  isPolicyRealmPath,
  isPositiveInt64,
  isRealmPath,
  isRelease,
  resolvePeriodCap,
} from '@/lib/budget'
import { validateRefundAddress } from '@/lib/deposit'
import { getWalletInbox } from '@/lib/inbox'
import {
  checkPolicyAdapter,
  getActivity,
  getDeposit,
  getDirectory,
  getDonor,
  getDonors,
  getExposure,
  getFund,
  getItemDetails,
  getLatestProgram,
  getOpenApplicationOf,
  getOpenApplications,
  getPeriodUsage,
  getPolicyDetails,
  getProgram,
  getProof,
  getSpendCheck,
  getTokenFunding,
  getTransaction,
  getWorkspace,
  getWalletBalance,
  OnyxError,
} from '@/lib/onyx'
import { getCapHistory, getHistory, getWalletPrograms } from '@/lib/onyx-indexer'
import '@/lib/server-cache'
import { isAddress } from '@/lib/wallet'

function dynamicJson(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}

/**
 * An answer that is the same for everyone. The edge hands it out again for about as long as a block takes, so a busy
 * fund costs Onyx one read per block and not one per visitor. Browsers do not keep it, and a tab that just changed
 * something adds a `live` parameter, which the edge has no answer for yet.
 */
function sharedJson(data: unknown) {
  return NextResponse.json(data, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=4' } })
}

const offsetPattern = /^\d{1,9}$/

function readCursor(query: URLSearchParams) {
  const height = query.get('height')
  const index = query.get('index')
  if (height === null && index === null) return
  if (height === null || index === null || !offsetPattern.test(height) || !offsetPattern.test(index)) {
    throw new OnyxError('Enter a valid history cursor.', 400)
  }
  return { height: Number(height), index: Number(index) }
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams
  const view = query.get('view')
  const id = query.get('program') ?? DEMO.program
  const release = query.get('release') ?? '1'
  const lane = query.get('lane') ?? ''
  const item = query.get('item')
  const offset = query.get('offset') ?? '0'
  const hash = query.get('hash') ?? ''
  const filter = query.get('filter') ?? 'all'
  const address = query.get('address') ?? ''
  const before = query.get('before') ?? undefined
  try {
    if (!isRelease(release)) throw new OnyxError('Choose a treasury version.', 400)
    if (view === 'proof' || view === 'transaction') {
      if (!/^[a-f0-9]{64}$/i.test(hash)) throw new OnyxError('Enter a 64-character transaction hash.', 400)
      const normalized = hash.toLowerCase()
      // The release names the chain: both chains could hold a transaction with this hash.
      if (view === 'transaction') return dynamicJson(await getTransaction(normalized, release))
      // A transaction in a block never changes.
      return NextResponse.json(await getProof(normalized, release), {
        headers: { 'Cache-Control': 'public, max-age=300, s-maxage=86400' },
      })
    }
    if (view === 'latest') return dynamicJson(await getLatestProgram(release))
    if (view === 'balance' || view === 'wallet-programs' || view === 'inbox') {
      if (!isAddress(address)) throw new OnyxError('Enter a valid wallet address.', 400)
      if (view === 'balance') return dynamicJson(await getWalletBalance(address, release))
      if (view === 'inbox') {
        const openProgramId = query.get('program') ?? undefined
        if (openProgramId !== undefined && !isPositiveInt64(openProgramId)) {
          throw new OnyxError('Enter a valid program ID.', 400)
        }
        return dynamicJson(await getWalletInbox(release, address, { openProgramId }))
      }
      return dynamicJson(await getWalletPrograms(release, address, readCursor(query)))
    }
    if (view === 'directory') {
      if (before !== undefined && !isPositiveInt64(before)) {
        throw new OnyxError('Enter a valid directory cursor.', 400)
      }
      return sharedJson(await getDirectory(release, before))
    }
    const validLane = hasDynamicLanes(release) ? isPolicyLane(lane, release) : isLane(lane)
    if (view === 'adapter') {
      if (!validLane) throw new OnyxError('Choose a spending policy.', 400)
      const path = query.get('path') ?? ''
      if (!(hasDynamicLanes(release) ? isPolicyRealmPath(path) : isRealmPath(path))) {
        throw new OnyxError('Enter a valid versioned policy realm.', 400)
      }
      await checkPolicyAdapter(path, lane, release)
      return dynamicJson({ valid: true })
    }
    if (!isPositiveInt64(id)) throw new OnyxError('Enter a valid program ID.', 400)
    if (view === 'token-funding') {
      if (!hasMultiAsset(release) || !isAddress(address)) {
        throw new OnyxError('Choose a v4 or newer program and enter a valid wallet address.', 400)
      }
      return dynamicJson(await getTokenFunding(id, address, release))
    }
    if (view === 'donor') {
      if (!hasEarmarks(release) || !isAddress(address)) {
        throw new OnyxError('Choose a v5 or newer program and enter a valid donor address.', 400)
      }
      return dynamicJson(await getDonor(id, address, release))
    }
    if (view === 'donors') {
      const earmark = query.get('earmark') ?? ''
      const validEarmark = earmark === '' || isPolicyLane(earmark, release)
      if (!hasEarmarks(release) || !validEarmark || !offsetPattern.test(offset)) {
        throw new OnyxError('Choose a v5 or newer program, a valid earmark, and an offset.', 400)
      }
      return sharedJson(await getDonors(id, earmark, Number(offset), release))
    }
    if (view === 'deposit') {
      const earmark = query.get('earmark') ?? ''
      const validEarmark = earmark === '' || isPolicyLane(earmark, release)
      if (!hasOpenFunding(release) || !validEarmark) {
        throw new OnyxError('Choose a v6 program and a valid earmark.', 400)
      }
      const refundErr = validateRefundAddress(address, release)
      if (refundErr) throw new OnyxError(refundErr, 400)
      return dynamicJson(await getDeposit(id, earmark, address, release))
    }
    if (!view) return sharedJson(await (query.has('roles') ? getFund : getWorkspace)(release, id))
    if (view === 'history') {
      const cursor = readCursor(query)
      return sharedJson(await getHistory(await getProgram(release, id), cursor))
    }
    if (view === 'period') {
      const period = query.get('period')
      if (!isNonNegativeInt64(period)) throw new OnyxError('Enter a valid period.', 400)
      const report = await getPeriodUsage(release, id, period)
      if (report.lanes.some(({ capBasis }) => capBasis === 'current')) {
        const history = await getCapHistory(release, id)
        if (history) {
          report.lanes = report.lanes.map((row) =>
            resolvePeriodCap(row, history, report.startHeight, report.endHeight))
        }
      }
      return sharedJson(report)
    }
    if (!validLane) throw new OnyxError('Choose a spending policy.', 400)
    if (view === 'check') {
      const amount = query.get('amount')
      if (!hasDynamicLanes(release) || !isPositiveInt64(amount)) {
        throw new OnyxError('Choose a dynamic-lane program and enter a positive amount in its asset.', 400)
      }
      return dynamicJson(await getSpendCheck(release, id, lane, amount))
    }
    if (
      view === 'activity' &&
      offsetPattern.test(offset) &&
      isItemFilter(filter) &&
      ((filter !== 'mine' && filter !== 'review') || isAddress(address))
    ) {
      const page = await getActivity(release, id, lane, Number(offset), filter, address)
      return address ? dynamicJson(page) : sharedJson(page)
    }
    if (view === 'exposure') {
      if (!hasEarmarks(release) || !isAddress(address)) {
        throw new OnyxError('Choose a v5 or newer escalation team and enter a valid payee address.', 400)
      }
      return dynamicJson(await getExposure(id, lane, address, release))
    }
    if (view === 'open-applications') {
      if (!hasOpenFunding(release)) {
        throw new OnyxError('Choose a v6 open grants team.', 400)
      }
      if (address) {
        if (!isAddress(address)) throw new OnyxError('Enter a valid applicant address.', 400)
        return dynamicJson({ openApplicationId: await getOpenApplicationOf(id, lane, address, release) })
      }
      return dynamicJson({ openApplications: await getOpenApplications(id, lane, release) })
    }
    if (view === 'policy') return sharedJson(await getPolicyDetails(release, id, lane))
    if (view === 'item' && isPositiveInt64(item))
      return sharedJson(await getItemDetails(release, id, lane, item))
    throw new OnyxError('Enter a valid activity request.', 400)
  } catch (error) {
    if (error instanceof OnyxError) return dynamicJson({ error: error.message }, error.status)
    return dynamicJson({ error: `${isRelease(release) ? chainName(release) : 'The chain'} is temporarily unavailable. Try again.` }, 502)
  }
}
