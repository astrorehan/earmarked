'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { EarmarkedMark } from '@/components/brand-mark'
import { LIVE_PROGRAM } from '@/components/landing/live-program'
import { toggleTheme, useDarkTheme } from '@/components/theme'
import { BrandImage, Icon, Status } from '@/components/ui'
import {
  explorerPath,
  networkOf,
  programURL,
  realms,
  shortenAddress,
  showcasesFor,
  STATUS_LABELS,
  TESTNET_RELEASE,
  type Release,
} from '@/lib/budget'
import type { WalletInbox } from '@/lib/inbox'
import { inboxQuery } from '@/lib/treasury-queries'
import { useTreasuryRead } from './read'
import { Skeleton } from './states'
import { useTreasury } from './workspace'

const DEMO_URL = '/treasury/playground'

type GuaranteeKey = 'limits' | 'demo' | 'wallet' | 'create' | 'browse' | 'waiting' | 'keeper'

type GuaranteeSlide = {
  key: GuaranteeKey
  title: string
  copy: string
}

const RESTING_SLIDES: readonly GuaranteeSlide[] = [
  {
    key: 'limits',
    title: 'Every limit lives on chain.',
    copy: "Even an AI agent or compromised proposer can't cross a team's cap or touch another team's earmark.",
  },
  {
    key: 'demo',
    title: 'Take a turn as treasurer.',
    copy: 'Follow a donation, check a request and see who gets the money back. No wallet needed.',
  },
  {
    key: 'wallet',
    title: 'Your keys never leave Adena.',
    copy: 'Earmarked reads your roles straight from the chain and only asks Adena to sign when you take an action.',
  },
]

const HOVER_NOTES: Record<GuaranteeKey, GuaranteeSlide> = {
  limits: RESTING_SLIDES[0],
  demo: RESTING_SLIDES[1],
  wallet: RESTING_SLIDES[2],
  create: {
    key: 'create',
    title: 'Whole fund in one signature.',
    copy: 'Pick a template, set every team rule and cap, and open it in a single atomic transaction.',
  },
  browse: {
    key: 'browse',
    title: 'Every fund is publicly verifiable.',
    copy: 'Compare the live showcase, open micro-grants, recurring stipends and a settled fund, on mainnet or the testnet.',
  },
  waiting: {
    key: 'waiting',
    title: 'Only what needs your signature.',
    copy: 'Pending approvals, claimable payouts, and ready proposals gathered across all your funds.',
  },
  keeper: {
    key: 'keeper',
    title: 'Permissionless keeper duties.',
    copy: 'Anyone can settle finished challenge windows, sweep deposits, or run due stipends.',
  },
}

const FIREFLIES = [
  { left: '28%', top: '34%', duration: '7.6s', delay: '0s' },
  { left: '62%', top: '26%', duration: '9.1s', delay: '1.8s' },
  { left: '46%', top: '54%', duration: '8.2s', delay: '3.2s' },
  { left: '74%', top: '62%', duration: '6.9s', delay: '0.9s' },
  { left: '34%', top: '68%', duration: '8.8s', delay: '4.4s' },
] as const

function trackSpotlight(event: ReactPointerEvent<HTMLElement>) {
  if (event.pointerType !== 'mouse') return
  const rect = event.currentTarget.getBoundingClientRect()
  event.currentTarget.style.setProperty('--mx', `${event.clientX - rect.left}px`)
  event.currentTarget.style.setProperty('--my', `${event.clientY - rect.top}px`)
}

const LOBBY_NETWORKS: readonly Release[] = ['mainnet', TESTNET_RELEASE]

/** Mainnet or the testnet: every card, link and signature in the lobby follows this choice. */
function NetworkSwitch({ release, onChoose }: { release: Release; onChoose: (release: Release) => void }) {
  return (
    <div className="lobby-network" role="radiogroup" aria-label="Network">
      {LOBBY_NETWORKS.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={release === option}
          className="lobby-network-option"
          title={networkOf(option).testnet ? 'Onyx testnet: free test GNOT' : 'Gno.land mainnet: real GNOT'}
          onClick={() => onChoose(option)}
        >
          {networkOf(option).testnet ? 'Testnet' : 'Mainnet'}
        </button>
      ))}
    </div>
  )
}

function AnimatedHeading({ text }: { text: string }) {
  const words = text.split(' ')
  return (
    <h1 className="lobby-title" aria-label={text}>
      {words.map((word, index) => (
        <span
          key={`${word}-${index}`}
          className="lobby-word"
          style={{ '--w': index } as CSSProperties}
          aria-hidden
        >
          {word}
          {index < words.length - 1 ? '\u00a0' : ''}
        </span>
      ))}
    </h1>
  )
}

export function TreasuryLobby() {
  const {
    account,
    signer,
    revision,
    openWallet: onOpenWallet,
    openProgramPicker: onBrowseFunds,
    openSetup: onCreateFund,
    release,
    chooseNetwork,
  } = useTreasury()
  const chain = networkOf(release)
  const showcases = showcasesFor(release)
  const liveHref = programURL(showcases.live.release, showcases.live.program)
  const dark = useDarkTheme()
  const shellRef = useRef<HTMLDivElement>(null)
  const [inboxRetry, setInboxRetry] = useState(0)
  const [slideIndex, setSlideIndex] = useState(0)
  const [hoveredNote, setHoveredNote] = useState<GuaranteeKey | null>(null)
  const [artHovered, setArtHovered] = useState(false)
  const inbox = useTreasuryRead<WalletInbox>(
    signer ? inboxQuery(release, signer) : null,
    revision + inboxRetry,
    { keepStale: true, remember: true },
  )

  const needsYou = inbox.data?.needsYou ?? []
  const anyone = inbox.data?.anyone ?? []
  const walletFunds = inbox.data?.funds ?? []
  const hasMoreFunds = Boolean(inbox.data?.hasMoreFunds)
  const firstFundId = walletFunds[0]?.id ?? showcases.live.program
  const firstFundRelease = walletFunds[0]?.release ?? release
  const forMeHref = `/treasury/for-me?program=${firstFundId}&release=${firstFundRelease}`
  const grantsHref = programURL(showcases.grants.release, showcases.grants.program)
  const stipendsHref = `/treasury/teams/stipends?program=${showcases.stipends.program}&release=${showcases.stipends.release}`
  let stagger = 2
  const nextStagger = (): CSSProperties => ({ '--i': stagger++ } as CSSProperties)

  // Gently rotate the three core guarantee notes while the user is not focusing a specific card.
  useEffect(() => {
    if (hoveredNote || artHovered) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => {
      setSlideIndex((current) => (current + 1) % RESTING_SLIDES.length)
    }, 6800)
    return () => window.clearInterval(timer)
  }, [hoveredNote, artHovered])

  function onShellPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || !shellRef.current) return
    const rect = shellRef.current.getBoundingClientRect()
    const nx = (event.clientX - rect.left) / rect.width - 0.5
    const ny = (event.clientY - rect.top) / rect.height - 0.5
    shellRef.current.style.setProperty('--px', (nx * -12).toFixed(2))
    shellRef.current.style.setProperty('--py', (ny * -10).toFixed(2))
  }

  function onShellPointerLeave() {
    if (!shellRef.current) return
    shellRef.current.style.setProperty('--px', '0')
    shellRef.current.style.setProperty('--py', '0')
  }

  const activeNote = hoveredNote ? HOVER_NOTES[hoveredNote] : RESTING_SLIDES[slideIndex]
  const cardFx = (note: GuaranteeKey) => ({
    onPointerMove: trackSpotlight,
    onPointerEnter: () => setHoveredNote(note),
    onPointerLeave: () => setHoveredNote((current) => (current === note ? null : current)),
    onFocus: () => setHoveredNote(note),
    onBlur: () => setHoveredNote((current) => (current === note ? null : current)),
  })

  return (
    <div
      ref={shellRef}
      className="lobby-shell"
      onPointerMove={onShellPointerMove}
      onPointerLeave={onShellPointerLeave}
    >
      <aside
        className="lobby-art"
        aria-label="On-chain treasury guarantees"
        onPointerEnter={() => setArtHovered(true)}
        onPointerLeave={() => setArtHovered(false)}
      >
        <div className="lobby-art-frame" aria-hidden>
          <div className="lobby-art-scene" />
          <div className="lobby-art-lantern" />
          <div className="lobby-art-shimmer" />
          <div className="lobby-art-caustics" />
          <div className="lobby-art-fireflies">
            {FIREFLIES.map((mote, index) => (
              <span
                key={index}
                className="lobby-firefly"
                style={
                  {
                    left: mote.left,
                    top: mote.top,
                    '--d': mote.duration,
                    animationDelay: mote.delay,
                  } as CSSProperties
                }
              />
            ))}
          </div>
          <div className="lobby-art-grain" />
          <div className="lobby-art-veil" />
        </div>

        <div className="lobby-art-card" data-focused={hoveredNote ? 'true' : undefined}>
          <div key={activeNote.key} className="lobby-art-note">
            <p className="lobby-art-title">{activeNote.title}</p>
            <p className="lobby-art-copy">{activeNote.copy}</p>
          </div>
          <div className="lobby-art-dots" role="tablist" aria-label="Key guarantees">
            {RESTING_SLIDES.map((slide, index) => {
              const selected = activeNote.key === slide.key
              return (
                <button
                  key={slide.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-label={slide.title}
                  className="lobby-art-dot"
                  data-active={selected || undefined}
                  onClick={() => {
                    setHoveredNote(null)
                    setSlideIndex(index)
                  }}
                />
              )
            })}
          </div>
        </div>
      </aside>

      <div className="lobby-panel">
        <header className="lobby-topbar">
          <Link href="/" className="lobby-brand brand" aria-label="Earmarked home">
            <EarmarkedMark className="brand-mark" size={28} />
            <span>Earmarked</span>
          </Link>

          <nav className="lobby-top-nav" aria-label="Lobby navigation">
            <NetworkSwitch release={release} onChoose={chooseNetwork} />
            <Link href="/#how" className="lobby-top-link">
              What is Earmarked?
            </Link>
            <button
              type="button"
              className="lobby-theme-btn"
              onClick={toggleTheme}
              aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              <Icon name="sun" className="lobby-sun" size={17} />
              <Icon name="moon" className="lobby-moon" size={17} />
            </button>
          </nav>
        </header>

        <main id="main" className="lobby-main" tabIndex={-1}>
          <div className={signer ? 'lobby-center lobby-center-connected' : 'lobby-center'}>
            {signer ? (
              <>
                <div className="lobby-head">
                  <button
                    type="button"
                    className="lobby-wallet-chip lobby-stagger"
                    style={{ '--i': 0 } as CSSProperties}
                    aria-haspopup="dialog"
                    onClick={onOpenWallet}
                    {...cardFx('wallet')}
                  >
                    <span className="lobby-wallet-dot" aria-hidden />
                    <span className="mono">{shortenAddress(signer)}</span>
                    <span className="lobby-wallet-sep" aria-hidden>·</span>
                    <span>{chain.short}</span>
                  </button>
                  <AnimatedHeading text="Your treasury hub." />
                  <p className="lobby-lead lobby-stagger" style={{ '--i': 1 } as CSSProperties}>
                    {inbox.data && walletFunds.length === 0
                      ? 'Try the live funds with your wallet, or deploy your own treasury in a single signature.'
                      : 'Jump into your funds or deploy a new treasury in a single signature.'}
                  </p>
                </div>

                <div className="lobby-stack">
                  {inbox.error && (
                    <div className="lobby-error lobby-stagger" style={nextStagger()} role="alert">
                      <Icon name="alert" size={16} />
                      <span>Couldn&apos;t read your funds from {chain.short}.</span>
                      <button
                        type="button"
                        className="lobby-text-action"
                        disabled={inbox.loading}
                        onClick={() => setInboxRetry((current) => current + 1)}
                      >
                        {inbox.loading ? 'Retrying…' : 'Retry'}
                      </button>
                    </div>
                  )}

                  {needsYou.length > 0 && (
                    <Link
                      href={forMeHref}
                      className="lobby-card lobby-card-featured lobby-stagger"
                      style={nextStagger()}
                      {...cardFx('waiting')}
                    >
                      <span className="lobby-tile lobby-tile-brand">
                        <Icon name="checklist" size={19} />
                      </span>
                      <span className="lobby-card-copy">
                        <span className="lobby-card-heading">
                          <strong>Waiting for your wallet</strong>
                          <Status tone="violet">{needsYou.length} waiting</Status>
                        </span>
                        <small>Review requests, collect payouts, or settle ready proposals.</small>
                      </span>
                      <Icon name="arrow" size={17} className="lobby-card-arrow" />
                    </Link>
                  )}

                  {anyone.length > 0 && (
                    <Link
                      href={forMeHref}
                      className="lobby-card lobby-card-compact lobby-stagger"
                      style={nextStagger()}
                      {...cardFx('keeper')}
                    >
                      <span className="lobby-tile lobby-tile-neutral">
                        <Icon name="flash" size={18} />
                      </span>
                      <span className="lobby-card-copy">
                        <strong>
                          {anyone.length === 1 ? '1 task anyone can run' : `${anyone.length} tasks anyone can run`}
                        </strong>
                        <small>Keeper duties ready to settle, sweep, or pay out on {chain.short}.</small>
                      </span>
                      <Icon name="arrow" size={16} className="lobby-card-arrow" />
                    </Link>
                  )}

                  {!inbox.data && !inbox.error ? (
                    <div className="lobby-loading">
                      <Skeleton label={`Finding your funds on ${chain.short}…`} />
                    </div>
                  ) : inbox.data && walletFunds.length > 0 ? (
                    <>
                      {walletFunds.slice(0, 2).map((fund) => (
                        <Link
                          key={fund.id}
                          href={programURL(fund.release, fund.id)}
                          className="lobby-card lobby-card-compact lobby-stagger"
                          style={nextStagger()}
                          {...cardFx('limits')}
                        >
                          <span className="lobby-tile lobby-tile-neutral">
                            <Icon name="bank" size={18} />
                          </span>
                          <span className="lobby-card-copy">
                            <span className="lobby-card-heading">
                              <strong>{fund.title}</strong>
                              <span className="lobby-fund-id mono">#{fund.id}</span>
                              {fund.needsYouCount > 0 && (
                                <Status tone="violet">{fund.needsYouCount} waiting</Status>
                              )}
                            </span>
                            <small>
                              {STATUS_LABELS[fund.status]}
                              {fund.roles.length > 0 &&
                                ` · ${fund.roles.map((r) => (r.team ? `${r.role} (${r.team})` : r.role)).join(', ')}`}
                            </small>
                          </span>
                          <Icon name="arrow" size={16} className="lobby-card-arrow" />
                        </Link>
                      ))}

                      {(walletFunds.length > 2 || hasMoreFunds) && (
                        <Link
                          href={forMeHref}
                          className="lobby-card lobby-card-compact lobby-stagger"
                          style={nextStagger()}
                          {...cardFx('waiting')}
                        >
                          <span className="lobby-tile lobby-tile-neutral">
                            <Icon name="layers" size={18} />
                          </span>
                          <span className="lobby-card-copy">
                            <strong>
                              All your funds ({walletFunds.length}{hasMoreFunds ? '+' : ''})
                            </strong>
                            <small>See every fund, role, and pending item on your For me page.</small>
                          </span>
                          <Icon name="arrow" size={16} className="lobby-card-arrow" />
                        </Link>
                      )}

                      <button
                        type="button"
                        className="lobby-card lobby-stagger"
                        style={nextStagger()}
                        aria-haspopup="dialog"
                        onClick={onCreateFund}
                        {...cardFx('create')}
                      >
                        <span className="lobby-tile lobby-tile-neutral">
                          <Icon name="plus" size={19} />
                        </span>
                        <span className="lobby-card-copy">
                          <strong>Create a new fund</strong>
                          <small>Pick a template and deploy in one Adena signature.</small>
                        </span>
                        <Icon name="arrow" size={17} className="lobby-card-arrow" />
                      </button>
                    </>
                  ) : inbox.data ? (
                    <>
                      <Link
                        href={liveHref}
                        className="lobby-card lobby-card-featured lobby-stagger"
                        style={nextStagger()}
                        {...cardFx('limits')}
                      >
                        <span className="lobby-tile lobby-tile-brand">
                          <Icon name="bank" size={19} />
                        </span>
                        <span className="lobby-card-copy">
                          <strong>Explore live Fund #{showcases.live.program}</strong>
                          <small>{LIVE_PROGRAM.teams} teams, donor earmarks &amp; a bounded AI agent.</small>
                        </span>
                        <Icon name="arrow" size={17} className="lobby-card-arrow" />
                      </Link>

                      <Link
                        href={grantsHref}
                        className="lobby-card lobby-card-compact lobby-stagger"
                        style={nextStagger()}
                        {...cardFx('browse')}
                      >
                        <span className="lobby-tile lobby-tile-neutral">
                          <Icon name="handCoins" size={18} />
                        </span>
                        <span className="lobby-card-copy">
                          <span className="lobby-card-heading">
                            <strong>Apply for a micro-grant</strong>
                            <span className="lobby-fund-id mono">#{showcases.grants.program}</span>
                          </span>
                          <small>Open grants pool anyone on {chain.short} can apply to.</small>
                        </span>
                        <Icon name="arrow" size={16} className="lobby-card-arrow" />
                      </Link>

                      <Link
                        href={stipendsHref}
                        className="lobby-card lobby-card-compact lobby-stagger"
                        style={nextStagger()}
                        {...cardFx('keeper')}
                      >
                        <span className="lobby-tile lobby-tile-neutral">
                          <Icon name="clock" size={18} />
                        </span>
                        <span className="lobby-card-copy">
                          <span className="lobby-card-heading">
                            <strong>Run a due stipend payment</strong>
                            <span className="lobby-fund-id mono">#{showcases.stipends.program}</span>
                          </span>
                          <small>Trigger an installment on the recurring stipends fund.</small>
                        </span>
                        <Icon name="arrow" size={16} className="lobby-card-arrow" />
                      </Link>

                      <button
                        type="button"
                        className="lobby-card lobby-stagger"
                        style={nextStagger()}
                        aria-haspopup="dialog"
                        onClick={onCreateFund}
                        {...cardFx('create')}
                      >
                        <span className="lobby-tile lobby-tile-neutral">
                          <Icon name="plus" size={19} />
                        </span>
                        <span className="lobby-card-copy">
                          <strong>Create your first fund</strong>
                          <small>Pick a template and deploy teams &amp; rules in one signature.</small>
                        </span>
                        <Icon name="arrow" size={17} className="lobby-card-arrow" />
                      </button>
                    </>
                  ) : null}
                </div>

                <div className="lobby-divider lobby-stagger" style={nextStagger()} role="separator">
                  <span>or</span>
                </div>

                <div className="lobby-stack">
                  <button
                    type="button"
                    className="lobby-card lobby-stagger"
                    style={nextStagger()}
                    aria-haspopup="dialog"
                    onClick={onBrowseFunds}
                    {...cardFx('browse')}
                  >
                    <span className="lobby-tile lobby-tile-neutral">
                      <Icon name="layers" size={18} />
                    </span>
                    <span className="lobby-card-copy">
                      <strong>Browse live funds</strong>
                      <small>Fund #{showcases.live.program} showcase, open grants, stipends &amp; settled funds.</small>
                    </span>
                    <Icon name="arrow" size={17} className="lobby-card-arrow" />
                  </button>
                </div>

                <div className="lobby-links lobby-stagger" style={nextStagger()} aria-label="More options">
                  {(walletFunds.length > 0 || Boolean(inbox.error)) && (
                    <>
                      <Link href={liveHref} className="lobby-text-action" {...cardFx('limits')}>
                        Explore live Fund #{showcases.live.program}
                      </Link>
                      <span className="lobby-link-sep" aria-hidden>·</span>
                    </>
                  )}
                  <Link href={DEMO_URL} className="lobby-text-action" {...cardFx('demo')}>
                    Try the 2-minute demo
                  </Link>
                </div>
              </>
            ) : (
              <>
                <div className="lobby-head">
                  <AnimatedHeading text="Open a shared fund." />
                  <p className="lobby-lead lobby-stagger" style={{ '--i': 1 } as CSSProperties}>
                    Every team spends under its own on-chain rule. Inspect live funds with no wallet.
                  </p>
                </div>

                <div className="lobby-stack">
                  <Link
                    href={liveHref}
                    className="lobby-card lobby-card-featured lobby-stagger"
                    style={{ '--i': 2 } as CSSProperties}
                    {...cardFx('limits')}
                  >
                    <span className="lobby-tile lobby-tile-brand">
                      <Icon name="bank" size={19} />
                    </span>
                    <span className="lobby-card-copy">
                      <strong>Explore live Fund #{showcases.live.program}</strong>
                      <small>{LIVE_PROGRAM.teams} teams, donor earmarks &amp; a bounded AI agent.</small>
                    </span>
                    <Icon name="arrow" size={17} className="lobby-card-arrow" />
                  </Link>

                  <Link
                    href={DEMO_URL}
                    className="lobby-card lobby-stagger"
                    style={{ '--i': 3 } as CSSProperties}
                    {...cardFx('demo')}
                  >
                    <span className="lobby-tile lobby-tile-violet">
                      <Icon name="play" size={18} />
                    </span>
                    <span className="lobby-card-copy">
                      <strong>Try the 2-minute demo</strong>
                      <small>Interactive walkthrough in your browser, no wallet.</small>
                    </span>
                    <Icon name="arrow" size={17} className="lobby-card-arrow" />
                  </Link>
                </div>

                <div className="lobby-divider lobby-stagger" style={{ '--i': 4 } as CSSProperties} role="separator">
                  <span>or</span>
                </div>

                <div className="lobby-stack">
                  <button
                    type="button"
                    className="lobby-card lobby-stagger"
                    style={{ '--i': 5 } as CSSProperties}
                    aria-haspopup="dialog"
                    onClick={onOpenWallet}
                    {...cardFx('wallet')}
                  >
                    <span className="lobby-tile lobby-tile-neutral">
                      <BrandImage brand="adena" size={22} />
                    </span>
                    <span className="lobby-card-copy">
                      <strong>{account ? `Switch Adena to ${chain.short}` : 'Connect Adena wallet'}</strong>
                      <small>
                        {account
                          ? `Connected as ${shortenAddress(account.address)}. Switch network to sign.`
                          : 'See your funds, approve requests, or create a fund.'}
                      </small>
                    </span>
                    <Icon name="arrow" size={17} className="lobby-card-arrow" />
                  </button>
                </div>

                <div className="lobby-links lobby-stagger" style={{ '--i': 6 } as CSSProperties} aria-label="More options">
                  <button
                    type="button"
                    className="lobby-text-action"
                    aria-haspopup="dialog"
                    onClick={onBrowseFunds}
                    {...cardFx('browse')}
                  >
                    Browse all funds
                  </button>
                  <span className="lobby-link-sep" aria-hidden>·</span>
                  <button
                    type="button"
                    className="lobby-text-action"
                    aria-haspopup="dialog"
                    onClick={onCreateFund}
                    {...cardFx('create')}
                  >
                    Create a fund
                  </button>
                </div>
              </>
            )}

            <ul className="lobby-footnotes lobby-stagger" style={signer ? nextStagger() : ({ '--i': 7 } as CSSProperties)}>
              <li>
                <Icon name="lock" size={14} />
                <span>We never see your keys. Reading is always free.</span>
              </li>
              <li>
                <Icon name="globe" size={14} />
                <span>
                  {chain.testnet
                    ? 'Running on the Gno.land Onyx testnet. No real money.'
                    : 'Running on Gno.land mainnet. Funds hold real GNOT.'}
                </span>
              </li>
            </ul>
          </div>
        </main>

        <footer className="lobby-foot">
          <span>Open-source Gno realms</span>
          <span aria-hidden>·</span>
          <a
            href={explorerPath(release, realms(release).treasury)}
            target="_blank"
            rel="noreferrer"
          >
            Verify in gnoweb
          </a>
        </footer>
      </div>
    </div>
  )
}
