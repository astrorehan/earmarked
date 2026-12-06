import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  async redirects() {
    return [
      {
        // docs.earmarked.space is a short address for the docs page on the main site.
        source: '/:path*',
        has: [{ type: 'host', value: 'docs.earmarked.space' }],
        destination: 'https://earmarked.space/docs',
        permanent: false,
      },
    ]
  },
}

export default config
