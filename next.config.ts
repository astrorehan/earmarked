import type { NextConfig } from 'next'

const docsHost = [{ type: 'host' as const, value: 'docs.earmarked.space' }]

const config: NextConfig = {
  poweredByHeader: false,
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
      { source: '/treasury', has: docsHost, destination: 'https://earmarked.space/treasury', permanent: true },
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
