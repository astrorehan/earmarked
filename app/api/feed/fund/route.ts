import { type NextRequest } from 'next/server'
import { CURRENT_RELEASE, isPositiveInt64, isRelease, SITE_URL } from '@/lib/budget'
import { atomResponse, badRequestResponse, buildFundFeed, renderAtomFeed } from '@/lib/feeds'
import { resolveRequestLocalOrigin } from '@/lib/mcp/format'
import '@/lib/server-cache'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest): Promise<Response> {
  const query = request.nextUrl.searchParams
  const program = query.get('program')?.trim() ?? ''
  const rawRelease = query.get('release')?.trim()
  const release = rawRelease === undefined || rawRelease === '' ? CURRENT_RELEASE : rawRelease

  if (!isPositiveInt64(program)) {
    return badRequestResponse('Enter a valid program ID.')
  }
  if (!isRelease(release)) {
    return badRequestResponse('Choose a valid release version.')
  }

  const baseUrl = resolveRequestLocalOrigin(request.url) ?? SITE_URL
  const feed = await buildFundFeed(program, release, { baseUrl })
  return atomResponse(renderAtomFeed(feed))
}
