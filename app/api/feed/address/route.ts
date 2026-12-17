import { type NextRequest } from 'next/server'
import { isPositiveInt64, isRelease, LEGACY_LINK_RELEASE, SITE_URL } from '@/lib/budget'
import { atomResponse, badRequestResponse, buildAddressFeed, renderAtomFeed } from '@/lib/feeds'
import { resolveRequestLocalOrigin } from '@/lib/mcp/format'
import '@/lib/server-cache'
import { isAddress } from '@/lib/wallet'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest): Promise<Response> {
  const query = request.nextUrl.searchParams
  const address = query.get('address')?.trim() ?? ''
  const rawProgram = query.get('program')?.trim()
  const program = rawProgram === undefined || rawProgram === '' ? undefined : rawProgram
  const rawRelease = query.get('release')?.trim()
  // Feed links made before mainnet carried no release and meant the Onyx release 6 showcase. New links name their
  // release, so a subscription never moves to another chain when the default does (like the treasury rewrites).
  const release = rawRelease === undefined || rawRelease === '' ? LEGACY_LINK_RELEASE : rawRelease

  if (!isAddress(address)) {
    return badRequestResponse('Enter a valid wallet address (g1...).')
  }
  if (!isRelease(release)) {
    return badRequestResponse('Choose a valid release version.')
  }
  if (program !== undefined && !isPositiveInt64(program)) {
    return badRequestResponse('Enter a valid program ID.')
  }

  const baseUrl = resolveRequestLocalOrigin(request.url) ?? SITE_URL
  const feed = await buildAddressFeed(address, release, program, { baseUrl })
  return atomResponse(renderAtomFeed(feed))
}
