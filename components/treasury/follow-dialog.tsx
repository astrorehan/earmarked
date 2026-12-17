'use client'

import { CopyButton } from '@/components/ai/copy-button'
import { Icon } from '@/components/ui'
import { MAX_WALLET_FUNDS, releasePlace, shortenAddress, type Release } from '@/lib/budget'
import { addressFeedUrl, fundFeedUrl } from '@/lib/feed-urls'
import { Dialog } from './dialog'

export function FollowDialog({
  programId,
  programTitle,
  release,
  address,
  onClose,
}: {
  programId: string
  programTitle?: string
  release: Release
  address?: string
  onClose: () => void
}) {
  const fundUrl = fundFeedUrl(programId, release)
  const personalFundUrl = address ? addressFeedUrl(address, release, programId) : undefined
  const personalAllUrl = address ? addressFeedUrl(address, release) : undefined
  const fundName = programTitle || `Fund #${programId}`

  return (
    <Dialog title="Follow this fund" onClose={onClose} className="follow-dialog">
      <p className="dialog-intro">
        Hear about requests, approvals and payouts without opening the app. Copy an Atom feed URL
        into Discord, Slack, Telegram, email or any feed reader.
      </p>

      <div className="follow-section">
        <div className="follow-section-head">
          <h3>Fund activity · {fundName}</h3>
          <a className="quiet-link" href={fundUrl} target="_blank" rel="noreferrer">
            Open feed <Icon name="external" size={14} />
          </a>
        </div>
        <p className="follow-section-note">
          Requests, approvals, payouts, earmarks, freezes, closes and grant decisions.
        </p>
        <div className="follow-url-row">
          <code className="follow-url-code mono">{fundUrl}</code>
          <CopyButton
            value={fundUrl}
            label="Copy URL"
            ariaLabel="Copy fund activity feed URL"
            className="follow-copy-btn"
          />
        </div>
      </div>

      {address && personalFundUrl && personalAllUrl && (
        <div className="follow-section">
          <div className="follow-section-head">
            <h3>Needs you · <span className="mono">{shortenAddress(address)}</span></h3>
            <a className="quiet-link" href={personalFundUrl} target="_blank" rel="noreferrer">
              Open feed <Icon name="external" size={14} />
            </a>
          </div>
          <p className="follow-section-note">
            Only reviews waiting for you, payouts you can collect, grant decisions, refunds and due
            duties.
          </p>
          <div className="follow-url-row">
            <code className="follow-url-code mono">{personalFundUrl}</code>
            <CopyButton
              value={personalFundUrl}
              label="Copy URL"
              ariaLabel="Copy personal needs-you feed URL for this fund"
              className="follow-copy-btn"
            />
          </div>
          <div className="follow-all-row">
            <span>Follow up to {MAX_WALLET_FUNDS} recent funds on {releasePlace(release)} for this wallet.</span>
            <CopyButton
              value={personalAllUrl}
              label="Copy wallet feed URL"
              ariaLabel="Copy personal feed URL across recent funds"
              className="follow-copy-btn"
            />
          </div>
        </div>
      )}

      <ul className="follow-guides" aria-label="How to subscribe">
        <li>
          <strong>Discord</strong>
          <span>Add MonitoRSS or any RSS bot to a channel and paste the feed URL.</span>
        </li>
        <li>
          <strong>Slack</strong>
          <span>
            Run <code>/feed subscribe &lt;url&gt;</code> in a channel with Slack&apos;s RSS app.
          </span>
        </li>
        <li>
          <strong>Telegram or email</strong>
          <span>Paste the URL into any RSS-to-Telegram bot or RSS-to-email service.</span>
        </li>
      </ul>
    </Dialog>
  )
}

export function PersonalFeedPanel({
  address,
  release,
  onOpenGuide,
}: {
  address: string
  release: Release
  onOpenGuide: () => void
}) {
  const feedUrl = addressFeedUrl(address, release)
  return (
    <section className="dashboard-panel" aria-labelledby="personal-feed-title">
      <div className="dashboard-heading">
        <h2 id="personal-feed-title">Your personal feed</h2>
        <div className="follow-panel-actions">
          <button
            type="button"
            className="quiet-link"
            aria-haspopup="dialog"
            onClick={onOpenGuide}
          >
            Discord, Slack &amp; email steps
          </button>
          <a className="quiet-link" href={feedUrl} target="_blank" rel="noreferrer">
            Open Atom feed <Icon name="external" size={14} />
          </a>
        </div>
      </div>
      <p className="muted">
        Subscribe to this feed to get notified when a review, payout, grant decision or refund needs{' '}
        <span className="mono">{shortenAddress(address)}</span> across up to {MAX_WALLET_FUNDS} recent funds on {releasePlace(release)}.
        {' '}To always include a specific fund, open it and choose “Follow this fund”.
      </p>
      <div className="follow-url-row">
        <code className="follow-url-code mono">{feedUrl}</code>
        <CopyButton
          value={feedUrl}
          label="Copy feed URL"
          ariaLabel="Copy personal Atom feed URL"
          className="follow-copy-btn"
        />
      </div>
    </section>
  )
}
