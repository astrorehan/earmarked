import { type NextRequest, NextResponse } from 'next/server'
import { releaseTag, chainName, isPositiveInt64, isRelease } from '@/lib/budget'
import { exportProgramHistory, MAX_EXPORT_ROWS } from '@/lib/export'
import { OnyxError } from '@/lib/onyx'
import '@/lib/server-cache'

export const dynamic = 'force-dynamic'

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams
  const release = query.get('release') ?? ''
  const programId = query.get('program') ?? ''

  if (!isRelease(release)) return jsonError('Choose a treasury version.', 400)
  if (!isPositiveInt64(programId)) return jsonError('Enter a valid fund ID.', 400)

  try {
    const result = await exportProgramHistory(release, programId)
    const filename = `earmarked-${releaseTag(release)}-${programId}-all.csv`
    const headers: Record<string, string> = {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Export-Rows': String(result.rows.length),
      'X-Export-Limit': String(MAX_EXPORT_ROWS),
      'X-Export-Truncated': result.truncated ? 'true' : 'false',
    }
    if (result.truncated) {
      headers['X-Export-Note'] = `Export capped at the newest ${MAX_EXPORT_ROWS} rows.`
    }
    return new Response(result.csv, { status: 200, headers })
  } catch (error) {
    if (error instanceof OnyxError) return jsonError(error.message, error.status)
    return jsonError(`${chainName(release)} is temporarily unavailable. Could not export transactions.`, 502)
  }
}
