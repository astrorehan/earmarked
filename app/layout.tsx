import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import '@fontsource-variable/figtree/wght.css'
import '@fontsource-variable/geist-mono/wght.css'
import './globals.css'
import './dialog.css'
import { AppLoader } from '@/components/app-loader'
import { OverlayScrollbars } from '@/components/overlay-scrollbars'
import { SITE_URL } from '@/lib/budget'

export const metadata: Metadata = {
  // Share images (app/opengraph-image.jpg) need an absolute URL.
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Earmarked · Budgets the chain enforces on Gno.land',
    template: '%s · Earmarked',
  },
  applicationName: 'Earmarked',
  description:
    'One shared fund on Gno.land. Each team is a realm with its own rule and caps; donors earmark GNOT, and the chain refuses overspends before anything moves.',
  openGraph: { siteName: 'Earmarked', type: 'website' },
  twitter: { card: 'summary_large_image' },
  icons: { icon: '/brand/earmarked.svg', apple: '/brand/earmarked.png' },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfaf4' },
    { media: '(prefers-color-scheme: dark)', color: '#1f1e1d' },
  ],
}

const themeInit = `try { const theme = (localStorage.getItem('earmarked-theme') ?? localStorage.getItem('shared-budget-theme')); if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme; } catch {} try { if (!matchMedia('(forced-colors: active)').matches) document.documentElement.setAttribute('data-overlay-scrollbars', ''); } catch {} try { if (!matchMedia('(prefers-reduced-motion: reduce)').matches) document.documentElement.setAttribute('data-app-loading', ''); } catch {}`

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <AppLoader />
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {children}
        <OverlayScrollbars />
      </body>
    </html>
  )
}
