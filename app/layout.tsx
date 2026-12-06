import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import '@fontsource-variable/figtree/wght.css'
import '@fontsource-variable/geist-mono/wght.css'
import './globals.css'
import './dialog.css'
import { OverlayScrollbars } from '@/components/overlay-scrollbars'

export const metadata: Metadata = {
  title: {
    default: 'Earmarked · Composable multi-policy treasury on Gno.land',
    template: '%s · Earmarked',
  },
  applicationName: 'Earmarked',
  description: 'Compose Quorum, Dual-Control, and Optimistic Challenge-Veto policies in one treasury with a protected emergency reserve on Gno.land Onyx.',
  icons: { icon: '/brand/earmarked.svg', apple: '/brand/earmarked.png' },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfaf4' },
    { media: '(prefers-color-scheme: dark)', color: '#1f1e1d' },
  ],
}

const themeInit = `try { const theme = (localStorage.getItem('earmarked-theme') ?? localStorage.getItem('shared-budget-theme')); if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme; } catch {} try { if (!matchMedia('(forced-colors: active)').matches) document.documentElement.setAttribute('data-overlay-scrollbars', ''); } catch {}`

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {children}
        <OverlayScrollbars />
      </body>
    </html>
  )
}
