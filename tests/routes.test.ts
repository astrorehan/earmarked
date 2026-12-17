import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match'
import { matchHas, prepareDestination } from 'next/dist/shared/lib/router/utils/prepare-destination'
import { CURRENT_RELEASE, DEFAULT_PROGRAM, defaultProgramFor, LEGACY_LINK_RELEASE, RELEASES } from '../lib/budget'
import nextConfig from '../next.config'

type Rule = { source: string; destination: string; has?: RouteHas[]; missing?: RouteHas[] }
type RouteHas = NonNullable<Parameters<typeof matchHas>[2]>[number]

/** Where the first matching rule sends an address, matched the way the Next server does it. */
function follow(rules: Rule[], url: string, host: string) {
  const { pathname, searchParams } = new URL(url, `https://${host}`)
  const query = Object.fromEntries(searchParams)
  for (const { source, destination, has, missing } of rules) {
    const params = getPathMatch(source, { strict: true, removeUnnamedParams: true, sensitive: false })(pathname)
    const named = params && matchHas({ headers: { host } } as Parameters<typeof matchHas>[0], query, has, missing)
    if (!named) continue
    const { parsedDestination } = prepareDestination({
      appendParamsToQuery: false, destination, params: { ...params, ...named }, query,
    })
    return { pathname: parsedDestination.pathname ?? '', query: parsedDestination.query }
  }
}

/** The stored page an address is served from, or null when it is a page of its own. */
async function storedPage(url: string, host = 'earmarked.space') {
  assert.equal(await redirect(url, host), null, `${url} must not redirect`)
  const { beforeFiles } = await nextConfig.rewrites!() as { beforeFiles: Rule[] }
  return follow(beforeFiles, url, host)?.pathname ?? null
}

async function redirect(url: string, host = 'earmarked.space') {
  const target = follow(await nextConfig.redirects!() as Rule[], url, host)
  if (!target) return null
  const own = Object.entries(target.query).filter(([key]) => !new URL(url, 'https://x').searchParams.has(key))
  return target.pathname + (own.length ? `?${own.map(([key, value]) => `${key}=${value}`).join('&')}` : '')
}

const fallback = `/fund/${CURRENT_RELEASE}/${DEFAULT_PROGRAM}`

test('a fund link is served from the page stored for that fund', async () => {
  const pages: Record<string, string> = {
    '/treasury?program=1&release=mainnet': '/fund/mainnet/1',
    '/treasury/requests?program=2&release=mainnet&lane=grants&item=1': '/fund/mainnet/2/requests',
    '/treasury/teams/stipends?program=3&release=mainnet': '/fund/mainnet/3/teams/stipends',
    '/treasury?program=3&release=6': '/fund/6/3',
    '/treasury?release=4&program=12': '/fund/4/12',
    '/treasury/map?program=3&release=6': '/fund/6/3/map',
    '/treasury/requests?program=3&release=6&lane=maintenance&item=1': '/fund/6/3/requests',
    '/treasury/teams/open-grants?program=4&release=6': '/fund/6/4/teams/open-grants',
    '/treasury/check?program=3&release=6&amount=200000&checkLane=maintenance': '/fund/6/3/check',
    '/treasury/for-me?program=3&release=6': '/fund/6/3/for-me',
    // One half of the name is enough. Links from before mainnet name no release, and they all meant the Onyx testnet.
    '/treasury?program=7': `/fund/${LEGACY_LINK_RELEASE}/7`,
    '/treasury/members?program=3': `/fund/${LEGACY_LINK_RELEASE}/3/members`,
    // A page about a fund, or a link to a request, means the default fund when it names none.
    '/treasury/plan': `${fallback}/plan`,
    '/treasury/map': `${fallback}/map`,
    '/treasury/teams/maintenance': `${fallback}/teams/maintenance`,
    '/treasury?lane=maintenance&item=2': fallback,
  }
  for (const [url, page] of Object.entries(pages)) assert.equal(await storedPage(url), page, url)
})

test('a release without a program opens its own default fund on every treasury page', async () => {
  for (const release of RELEASES) {
    // Onyx 5 and 6 each have a live showcase at #3. Mainnet and earlier releases open #1.
    const expected = release === '5' || release === '6' ? '3' : '1'
    assert.equal(defaultProgramFor(release), expected)
    for (const path of ['', '/for-me', '/teams/maintenance']) {
      assert.equal(await storedPage(`/treasury${path}?release=${release}`), `/fund/${release}/${expected}${path}`)
      assert.equal(await storedPage(`/treasury${path}?release=${release}&program=7`), `/fund/${release}/7${path}`)
    }
  }
})

test('a link that names an impossible fund is served from the page that says so', async () => {
  for (const url of ['/treasury?program=abc&release=6', '/treasury?program=3&release=9', '/treasury?program=0', '/treasury?release=x', '/treasury?program=1&release=Mainnet', '/treasury?program=1&release=testnet']) {
    assert.equal(await storedPage(url), '/fund/0/0', url)
  }
  assert.equal(await storedPage('/treasury/members?program=-1'), '/fund/0/0/members')
})

test('the lobby, the recorded check and the docs have their own stored pages', async () => {
  assert.equal(await storedPage('/treasury'), '/lobby')
  assert.equal(await storedPage('/treasury?setup=dao'), '/lobby')
  assert.equal(await storedPage('/treasury/playground'), null)
  assert.equal(await storedPage('/check'), '/check/recorded')
  assert.equal(await storedPage('/check?amount=200000&lane=maintenance'), '/check/shared')
  assert.equal(await storedPage('/', 'docs.earmarked.space'), '/docs/hosted')
  assert.equal(await storedPage('/'), null)
})

test('every stored page the config points to exists', async () => {
  const { beforeFiles } = await nextConfig.rewrites!() as { beforeFiles: { destination: string }[] }
  for (const { destination } of beforeFiles) {
    const folder = destination
      .replace(/^\/fund\/[^/]+\/[^/]+/, '/fund/[release]/[program]')
      .replace('/teams/:lane', '/teams/[lane]')
      .replace(/\/:page$/, '/requests')
    assert.ok(existsSync(new URL(`../app${folder}/page.tsx`, import.meta.url)), `${destination} → ${folder}`)
  }
})

test('old links and the addresses of stored pages lead to the address to share', async () => {
  assert.equal(await redirect('/lobby'), '/treasury')
  assert.equal(await redirect('/check/recorded'), '/check')
  assert.equal(await redirect('/docs/hosted'), '/docs')
  assert.equal(await redirect('/fund/6/3/requests'), '/treasury/requests?program=3&release=6')
  assert.equal(await redirect('/fund/6/3'), '/treasury?program=3&release=6')
  assert.equal(await redirect('/?amount=200000&lane=maintenance'), '/check')
  assert.equal(await redirect('/?amount=200000', 'docs.earmarked.space'), null)
  assert.equal(await redirect('/treasury?amount=200000&program=3&release=6'), '/treasury/check')
})
