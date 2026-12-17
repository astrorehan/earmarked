import type { Metadata } from 'next'
import Link from 'next/link'
import { CopyButton } from '@/components/ai/copy-button'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { Icon } from '@/components/ui'
import { updatesFeedUrl } from '@/lib/feed-urls'
import { PROJECT_UPDATES } from '@/lib/updates'
import './updates.css'

export const metadata: Metadata = {
  title: 'Updates',
  description:
    'Release notes and on-chain deployment milestones for Earmarked on Gno.land mainnet and the Onyx testnet.',
  alternates: {
    types: {
      'application/atom+xml': '/updates/feed.xml',
    },
  },
}

export default function UpdatesPage() {
  const feedUrl = updatesFeedUrl()

  return (
    <>
      <Header />
      <main id="main" className="updates-page">
        <div className="updates-container">
          <header className="updates-hero">
            <p className="updates-eyebrow label-mono">
              <Icon name="layers" size={14} />
              Gno.land mainnet · Onyx testnet releases 1–6
            </p>
            <h1 className="updates-title">Updates</h1>
            <p className="updates-intro">
              Release notes for Earmarked, newest first. Release 6 runs on Gno.land mainnet, and every release stays
              live on the Onyx testnet with its own deployment record and verifiable source hashes.
            </p>
          </header>

          <section className="updates-feed-bar" aria-labelledby="updates-feed-title">
            <div className="updates-feed-head">
              <span id="updates-feed-title" className="label-mono">
                Atom feed for project updates
              </span>
              <a className="update-link" href="/updates/feed.xml">
                Open feed.xml <Icon name="external" size={14} />
              </a>
            </div>
            <div className="updates-feed-row">
              <code className="updates-feed-url mono">{feedUrl}</code>
              <CopyButton
                value={feedUrl}
                label="Copy feed URL"
                ariaLabel="Copy Earmarked updates Atom feed URL"
                className="updates-copy-btn"
              />
            </div>
          </section>

          <section className="updates-list" aria-label="Release notes">
            {PROJECT_UPDATES.map((update) => (
              <article key={update.slug} id={update.slug} className="update-card">
                <div className="update-meta">
                  <span className="update-version">{update.version}</span>
                  <time className="update-date" dateTime={update.updatedIso}>
                    {update.dateLabel}
                  </time>
                  <span className="update-blocks mono">{update.blocks}</span>
                </div>
                <h2>{update.title}</h2>
                <p className="update-summary">{update.summary}</p>
                <ul className="update-bullets">
                  {update.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
                <div className="update-links">
                  {update.links.map((item) =>
                    item.external ? (
                      <a
                        key={item.href}
                        className="update-link"
                        href={item.href}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {item.label}
                        <Icon name="external" size={14} />
                      </a>
                    ) : (
                      <Link key={item.href} className="update-link" href={item.href}>
                        {item.label}
                        <Icon name="arrow" size={14} />
                      </Link>
                    ),
                  )}
                </div>
              </article>
            ))}
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
