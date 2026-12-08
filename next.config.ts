import type { NextConfig } from 'next'

const docsHost = [{ type: 'host' as const, value: 'docs.earmarked.space' }]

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
    ]
  },
  async rewrites() {
    return {
      beforeFiles: [{ source: '/', has: docsHost, destination: '/docs' }],
      afterFiles: [],
      fallback: [],
    }
  },
}

export default config
