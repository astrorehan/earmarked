import { atomResponse, buildUpdatesFeed, renderAtomFeed } from '@/lib/feeds'

export async function GET(): Promise<Response> {
  return atomResponse(renderAtomFeed(buildUpdatesFeed()))
}
