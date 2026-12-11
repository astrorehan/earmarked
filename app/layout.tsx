import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { preload } from 'react-dom'
import '@fontsource-variable/figtree/wght.css'
import '@fontsource-variable/geist-mono/wght.css'
import figtree from '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2'
import './globals.css'
import './dialog.css'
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

/**
 * Runs before the first paint, so the page is never drawn one way and then another: the saved theme, the overlay
 * scrollbars and the folded sidebar (components/workspace/shell.tsx takes over from `data-rail`). On a plain visit to
 * the top of a page, `data-first-screen` also puts off the layout of what is further down until the page has loaded.
 */
const beforePaint = `
try { const theme = (localStorage.getItem('earmarked-theme') ?? localStorage.getItem('shared-budget-theme')); if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme; } catch {}
try { if (!matchMedia('(forced-colors: active)').matches) document.documentElement.setAttribute('data-overlay-scrollbars', ''); } catch {}
try { if (innerWidth >= 768 && (innerWidth < 1280 || localStorage.getItem('earmarked-workspace-rail') === '1')) document.documentElement.setAttribute('data-rail', ''); } catch {}
try { if (!location.hash && performance.getEntriesByType('navigation')[0].type === 'navigate') {
  const root = document.documentElement, all = () => root.removeAttribute('data-first-screen');
  root.setAttribute('data-first-screen', '');
  addEventListener('load', () => window.requestIdleCallback ? requestIdleCallback(all, { timeout: 200 }) : setTimeout(all), { once: true });
  for (const name of ['pointerdown', 'keydown']) addEventListener(name, all, { once: true });
} } catch {}`

export default function RootLayout({ children }: { children: ReactNode }) {
  // The stylesheet names this file too, but only once it has arrived: asked for now, both land together.
  preload(figtree, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' })
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: beforePaint }} />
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
