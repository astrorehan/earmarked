import { SITE_URL, type Release } from './budget'

export function fundFeedUrl(program: string, release: Release, baseUrl = SITE_URL): string {
  const params = new URLSearchParams({ program, release })
  return `${baseUrl.replace(/\/$/, '')}/api/feed/fund?${params}`
}

export function addressFeedUrl(
  address: string,
  release: Release,
  program?: string,
  baseUrl = SITE_URL,
): string {
  const params = new URLSearchParams({ address })
  if (program) params.set('program', program)
  params.set('release', release)
  return `${baseUrl.replace(/\/$/, '')}/api/feed/address?${params}`
}

export function updatesFeedUrl(baseUrl = SITE_URL): string {
  return `${baseUrl.replace(/\/$/, '')}/updates/feed.xml`
}
