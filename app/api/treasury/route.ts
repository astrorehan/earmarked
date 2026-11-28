import { type NextRequest, NextResponse } from 'next/server'
import {
  DEMO,
  isItemFilter,
  isLane,
  isNonNegativeInt64,
  isPositiveInt64,
  isRealmPath,
  isRelease,
} from '@/lib/budget'
import {
  checkPolicyAdapter,
  getActivity,
  getDirectory,
  getItemDetails,
  getLatestProgram,
  getPeriodUsage,
  getPolicyDetails,
  getProgram,
  getTransaction,
  getWorkspace,
  getWalletBalance,
  OnyxError,
} from '@/lib/onyx'
import { getHistory, getWalletPrograms } from '@/lib/onyx-indexer'
import { isAddress } from '@/lib/wallet'

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams
  const view = query.get('view')
  const id = query.get('program') ?? DEMO.program
  const release = query.get('release') ?? '1'
  const lane = query.get('lane')
  const item = query.get('item')
  const offset = query.get('offset') ?? '0'
  const hash = query.get('hash') ?? ''
  const filter = query.get('filter') ?? 'all'
  const address = query.get('address') ?? ''
  const before = query.get('before') ?? undefined
  const height = query.get('height')
  const index = query.get('index')
  const cursor =
    height && index && /^\d{1,9}$/.test(height) && /^\d{1,9}$/.test(index)
      ? { height: Number(height), index: Number(index) }
      : undefined

  try {
    if (view === 'transaction' && /^[a-f0-9]{64}$/.test(hash))
      return NextResponse.json(await getTransaction(hash))
    if (!isRelease(release)) throw new OnyxError('Choose a treasury version.', 400)
    if (view === 'latest') return NextResponse.json(await getLatestProgram(release))
    if (view === 'balance' && isAddress(address))
      return NextResponse.json(await getWalletBalance(address))
    if ((height !== null || index !== null) && !cursor)
      throw new OnyxError('Enter a valid history cursor.', 400)
    if (view === 'directory' && (before === undefined || isPositiveInt64(before)))
      return NextResponse.json(await getDirectory(release, before))
    if (view === 'wallet-programs' && isAddress(address))
      return NextResponse.json(await getWalletPrograms(release, address, cursor))
    if (view === 'adapter' && isLane(lane)) {
      const path = query.get('path') ?? ''
      if (!isRealmPath(path)) throw new OnyxError('Enter a valid versioned policy realm.', 400)
      await checkPolicyAdapter(path, lane, release)
      return NextResponse.json({ valid: true })
    }
    if (!isPositiveInt64(id)) throw new OnyxError('Enter a valid program ID.', 400)
    if (!view) return NextResponse.json(await getWorkspace(release, id))
    if (view === 'history')
      return NextResponse.json(await getHistory(await getProgram(release, id), cursor))
    const period = query.get('period')
    if (view === 'period' && isNonNegativeInt64(period))
      return NextResponse.json(await getPeriodUsage(release, id, period))
    if (!isLane(lane)) throw new OnyxError('Choose a spending policy.', 400)
    if (
      view === 'activity' &&
      /^\d{1,9}$/.test(offset) &&
      isItemFilter(filter) &&
      ((filter !== 'mine' && filter !== 'review') || isAddress(address))
    ) {
      return NextResponse.json(
        await getActivity(release, id, lane, Number(offset), filter, address),
      )
    }
    if (view === 'policy') return NextResponse.json(await getPolicyDetails(release, id, lane))
    if (view === 'item' && isPositiveInt64(item))
      return NextResponse.json(await getItemDetails(release, id, lane, item))
    throw new OnyxError('Enter a valid activity request.', 400)
  } catch (error) {
    if (error instanceof OnyxError)
      return NextResponse.json({ error: error.message }, { status: error.status })
    return NextResponse.json(
      { error: 'Onyx is temporarily unavailable. Try again.' },
      { status: 502 },
    )
  }
}
