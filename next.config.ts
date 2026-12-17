import type { NextConfig } from 'next'
import { CURRENT_RELEASE, DEFAULT_PROGRAM, defaultProgramFor, LEGACY_LINK_RELEASE, RECORDED_CHECK_KEYS } from './lib/budget'

const docsHost = [{ type: 'host' as const, value: 'docs.earmarked.space' }]

const query = (key: string, value?: string) => ({ type: 'query' as const, key, value })
// "mainnet" names a fund on Gno.land mainnet; 1 to 6 name a release on the Onyx testnet.
const release = query('release', '(?<release>[1-6]|mainnet)')
const mainnetRelease = query('release', 'mainnet')
const testnetRelease = query('release', '(?<release>[1-6])')
const program = query('program', '(?<program>[1-9]\\d{0,18})')

const FUND_PAGES = [
  { source: '/treasury', page: '' },
  { source: '/treasury/:page(map|plan|teams|requests|transactions|members|check|settings|for-me)', page: '/:page' },
  { source: '/treasury/teams/:lane', page: '/teams/:lane' },
]

/**
 * A fund's link names it in the query, and a query cannot pick a stored page. So each link is served from the page
 * stored under /fund/<release>/<program>, and the address the visitor sees stays the same.
 */
const fundPages = FUND_PAGES.flatMap(({ source, page }) => [
  { source, has: [program, release], destination: `/fund/:release/:program${page}` },
  // Links from before mainnet name a fund without its release, and they all meant the Onyx testnet.
  { source, has: [program], missing: [query('release')], destination: `/fund/${LEGACY_LINK_RELEASE}/:program${page}` },
  { source, has: [mainnetRelease], missing: [query('program')], destination: `/fund/mainnet/${defaultProgramFor('mainnet')}${page}` },
  { source, has: [testnetRelease], missing: [query('program')], destination: `/fund/:release/${defaultProgramFor(LEGACY_LINK_RELEASE)}${page}` },
  // Without a fund, /treasury is the lobby and every other page is about the default fund.
  ...(page ? [[]] : [[query('item')], [query('lane')]]).map((has) => ({
    source,
    ...(has.length && { has }),
    missing: [query('program'), query('release')],
    destination: `/fund/${CURRENT_RELEASE}/${DEFAULT_PROGRAM}${page}`,
  })),
  // What is left names a fund that cannot exist. Fund 0 of release 0 is the page that says so.
  { source, has: [query('program')], destination: `/fund/0/0${page}` },
  { source, has: [query('release')], destination: `/fund/0/0${page}` },
])

const config: NextConfig = {
  poweredByHeader: false,
  // The workspace sidebar ends at the bottom left, where the dev indicator sits by default.
  devIndicators: { position: 'bottom-right' },
  async redirects() {
    return [
      // The docs live on their own subdomain. Old /docs links on the main site land there, section hash and all.
      {
        source: '/docs',
        has: [{ type: 'host', value: 'earmarked.space' }],
        destination: 'https://docs.earmarked.space/',
        permanent: true,
      },
      // On the docs host the page sits at the root.
      { source: '/docs', has: docsHost, destination: '/', permanent: true },
      // The app's pages stay on the main site.
      { source: '/check', has: docsHost, destination: 'https://earmarked.space/check', permanent: true },
      { source: '/check/:path*', has: docsHost, destination: 'https://earmarked.space/check/:path*', permanent: true },
      { source: '/treasury', has: docsHost, destination: 'https://earmarked.space/treasury', permanent: true },
      { source: '/treasury/:path*', has: docsHost, destination: 'https://earmarked.space/treasury/:path*', permanent: true },
      { source: '/ai', has: docsHost, destination: 'https://earmarked.space/ai', permanent: true },
      { source: '/sign', has: docsHost, destination: 'https://earmarked.space/sign', permanent: true },
      { source: '/updates', has: docsHost, destination: 'https://earmarked.space/updates', permanent: true },
      // The treasury used to be one page. Old links to its sandbox and its spending check land on the pages that hold
      // them now, before the workspace starts reading Onyx. The query (program, release, amount, lane) carries over.
      {
        source: '/treasury',
        has: [{ type: 'query', key: 'mode', value: 'sandbox' }],
        destination: '/treasury/playground',
        permanent: false,
      },
      { source: '/treasury', has: [{ type: 'query', key: 'amount' }], destination: '/treasury/check', permanent: false },
      { source: '/treasury', has: [{ type: 'query', key: 'checkLane' }], destination: '/treasury/check', permanent: false },
      // Spending checks used to live on the landing page. Old shared links keep working.
      ...RECORDED_CHECK_KEYS.map((key) => ({
        source: '/', has: [query(key)], missing: docsHost, destination: '/check', permanent: false,
      })),
      // Where a page is stored is not an address to share.
      { source: '/fund/:release/:program/:path*', destination: '/treasury/:path*?program=:program&release=:release', permanent: false },
      { source: '/lobby', destination: '/treasury', permanent: false },
      { source: '/check/:page(recorded|shared)', destination: '/check', permanent: false },
      { source: '/docs/hosted', destination: '/docs', permanent: false },
    ]
  },
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/', has: docsHost, destination: '/docs/hosted' },
        ...fundPages,
        { source: '/treasury', destination: '/lobby' },
        ...RECORDED_CHECK_KEYS.map((key) => ({ source: '/check', has: [query(key)], destination: '/check/shared' })),
        { source: '/check', destination: '/check/recorded' },
      ],
      afterFiles: [],
      fallback: [],
    }
  },
}

export default config
