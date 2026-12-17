'use client'

// "Built on": the live fund and the packages behind it as frosted-glass cards on a cover-flow ring. The front card turns slowly to the
// next one, tilts toward the pointer, and tints the light behind the glass. The ring deals itself in when the section
// scrolls into view and sinks away when it leaves. Phones get a swipeable row of the same cards.
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { BrandImage, Icon } from '@/components/ui'
import { explorerPath, networkOf, realms, releasePlace, versionOf } from '@/lib/budget'
import { LIVE_PROGRAM } from './live-program'

type StackCard = {
  name: string
  kind: string
  role: string
  href: string
  tone: string
  tint: string
  logo: ReactNode
}

const ADVANCE_MS = 3600
const liveRealms = realms(LIVE_PROGRAM.release)
const v6Realms = realms(LIVE_PROGRAM.release)
const liveVersion = versionOf(LIVE_PROGRAM.release)
const budgetPackageURL = `${networkOf(LIVE_PROGRAM.release).explorerUrl}/p/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/budget/v4$source`

const CARDS: StackCard[] = [
  {
    name: `${networkOf(LIVE_PROGRAM.release).label} Fund #${LIVE_PROGRAM.id}`,
    kind: 'Live fund',
    role: `Live ledger on ${releasePlace(LIVE_PROGRAM.release)} for the ${LIVE_PROGRAM.title}.`,
    href: explorerPath(LIVE_PROGRAM.release, liveRealms.treasury, LIVE_PROGRAM.id),
    tone: 'stack-obsidian',
    tint: '#3c5a4e',
    logo: (
      <svg viewBox="0 0 40 40" width="34" height="34" fill="none" aria-hidden>
        <path d="M20 3L35 14.5L29 36H11L5 14.5L20 3Z" fill="#141816" />
        <path d="M20 3L35 14.5L20 19L5 14.5L20 3Z" fill="#2c3a34" />
        <path d="M20 19L35 14.5L29 36L20 19Z" fill="#0d5c40" />
        <path d="M20 19L11 36H29L20 19Z" fill="#179367" />
      </svg>
    ),
  },
  {
    name: `Treasury v${liveVersion}`,
    kind: 'Realm',
    role: 'Holds the money, keeps each earmark apart, enforces the reserve floor and refunds donors pro rata.',
    href: explorerPath(LIVE_PROGRAM.release, liveRealms.treasury),
    tone: 'stack-emerald',
    tint: '#14a06c',
    logo: <BrandImage brand="earmarked" size={44} />,
  },
  {
    name: `Maintenance v${liveVersion}`,
    kind: 'Policy realm',
    role: 'A reviewer quorum, such as two of three, decides each milestone.',
    href: explorerPath(LIVE_PROGRAM.release, liveRealms.maintenance),
    tone: 'stack-violet',
    tint: '#7444cc',
    logo: <span className="stack-icon-glyph stack-glyph-violet"><Icon name="layers" size={28} /></span>,
  },
  {
    name: `Reimbursements v${liveVersion}`,
    kind: 'Policy realm',
    role: 'A submitter files infrastructure or ops reimbursements and a separate finance approver decides in full or in part.',
    href: explorerPath(LIVE_PROGRAM.release, liveRealms.reimbursements),
    tone: 'stack-amber',
    tint: '#ec9a2a',
    logo: <span className="stack-icon-glyph stack-glyph-amber"><Icon name="receipt" size={28} /></span>,
  },
  {
    name: `Escalation v${liveVersion}`,
    kind: 'Policy realm',
    role: 'Larger requests need more approvers, and splitting a request to dodge a tier does not work.',
    href: explorerPath(LIVE_PROGRAM.release, liveRealms.escalation),
    tone: 'stack-slate',
    tint: '#5b6b78',
    logo: <span className="stack-icon-glyph stack-glyph-slate"><Icon name="checklist" size={28} /></span>,
  },
  {
    name: `Optimistic v${liveVersion}`,
    kind: 'Policy realm',
    role: 'Emergency and AI agent proposals pay out unless a guardian vetoes them in time.',
    href: explorerPath(LIVE_PROGRAM.release, liveRealms.optimistic),
    tone: 'stack-teal',
    tint: '#1f9aa5',
    logo: <span className="stack-icon-glyph stack-glyph-teal"><Icon name="flash" size={28} /></span>,
  },
  {
    name: 'Open grants v6',
    kind: 'Policy realm · v6',
    role: 'Anyone on Gno.land applies for a micro-grant; a reviewer committee approves in full or in part, and nobody reviews their own application.',
    href: explorerPath(LIVE_PROGRAM.release, v6Realms.openGrants),
    tone: 'stack-emerald',
    tint: '#14a06c',
    logo: <span className="stack-icon-glyph stack-glyph-emerald"><Icon name="globe" size={28} /></span>,
  },
  {
    name: 'Stipends v6',
    kind: 'Policy realm · v6',
    role: 'Approvers agree to a recurring payment once; each installment then comes due on its own block and anyone can run it under the team’s caps.',
    href: explorerPath(LIVE_PROGRAM.release, v6Realms.stipends),
    tone: 'stack-violet',
    tint: '#8656dd',
    logo: <span className="stack-icon-glyph stack-glyph-violet"><Icon name="clock" size={28} /></span>,
  },
  {
    name: 'Deposit addresses v6',
    kind: 'Funding realm · v6',
    role: 'Plain-transfer addresses minted per fund and earmark: send GNOT from any wallet or DAO realm and redeem leftovers pro rata at close.',
    href: explorerPath(LIVE_PROGRAM.release, v6Realms.deposit),
    tone: 'stack-teal',
    tint: '#1f9aa5',
    logo: <span className="stack-icon-glyph stack-glyph-teal"><Icon name="inbox" size={28} /></span>,
  },
  {
    name: 'Budget v4',
    kind: 'Package',
    role: 'Reusable Gno package for ledger accounting, earmark buckets and spending limits.',
    href: budgetPackageURL,
    tone: 'stack-forest',
    tint: '#1c6b4c',
    logo: <span className="stack-icon-glyph stack-glyph-emerald"><Icon name="code" size={28} /></span>,
  },
]

/** The signed distance from the front card around the ring, from −half to +half. */
function ringOffset(index: number, active: number, count: number) {
  let offset = (index - active) % count
  if (offset > count / 2) offset -= count
  if (offset < -count / 2) offset += count
  return offset
}

function ringStyle(offset: number): CSSProperties {
  const depth = Math.abs(offset)
  return {
    '--x': `${offset * 14.5}rem`,
    '--z': `${-depth * 190}px`,
    '--ry': `${offset * -34}deg`,
    '--o': depth > 2.5 ? 0 : 1,
    '--bright': depth > 0 ? Math.max(0.68, 1 - depth * 0.14) : 1,
    '--b': `${depth > 0 ? depth * 1.1 : 0}px`,
    '--delay': `${depth * 90}ms`,
    zIndex: 10 - Math.round(depth * 2),
  } as CSSProperties
}

export function EcosystemFan() {
  const ref = useRef<HTMLElement>(null)
  const rowRef = useRef<HTMLUListElement>(null)
  const [active, setActive] = useState(1)
  const [phase, setPhase] = useState<'out' | 'dealing' | 'in'>('out')
  const [paused, setPaused] = useState(false)
  const [reduced, setReduced] = useState(false)
  const visible = phase !== 'out'

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduced(media.matches)
    sync()
    media.addEventListener('change', sync)
    let dealt: number | undefined
    const observer = new IntersectionObserver(([entry]) => {
      window.clearTimeout(dealt)
      if (entry.isIntersecting) {
        setPhase('dealing')
        dealt = window.setTimeout(() => setPhase('in'), 1500)
      } else {
        setPhase('out')
      }
    }, { threshold: 0.18 })
    if (ref.current) observer.observe(ref.current)
    return () => {
      media.removeEventListener('change', sync)
      observer.disconnect()
      window.clearTimeout(dealt)
    }
  }, [])

  useEffect(() => {
    // The ring turns by itself on wide screens only; on phones the visitor swipes.
    if (phase !== 'in' || paused || reduced || !window.matchMedia('(min-width: 64rem)').matches) return
    const timer = window.setTimeout(() => setActive((current) => (current + 1) % CARDS.length), ADVANCE_MS)
    return () => window.clearTimeout(timer)
  }, [active, phase, paused, reduced])

  // Phones start with the same front card as wide screens, centred in the row.
  useEffect(() => {
    const row = rowRef.current
    const item = row?.children[1] as HTMLElement | undefined
    if (!row || !item || window.matchMedia('(min-width: 64rem)').matches) return
    row.scrollLeft = item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2
  }, [])

  // On phones the row scrolls; the card nearest the middle becomes the front card.
  function onRowScroll() {
    const row = rowRef.current
    if (!row || window.matchMedia('(min-width: 64rem)').matches) return
    const middle = row.scrollLeft + row.clientWidth / 2
    let nearest = 0
    let distance = Infinity
    Array.from(row.children).forEach((child, index) => {
      const item = child as HTMLElement
      const gap = Math.abs(item.offsetLeft + item.offsetWidth / 2 - middle)
      if (gap < distance) {
        distance = gap
        nearest = index
      }
    })
    setActive(nearest)
  }

  function show(index: number) {
    setActive(index)
    const row = rowRef.current
    const item = row?.children[index] as HTMLElement | undefined
    if (row && item && !window.matchMedia('(min-width: 64rem)').matches) {
      row.scrollTo({ left: item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2, behavior: reduced ? 'auto' : 'smooth' })
    }
  }

  function tilt(event: PointerEvent<HTMLAnchorElement>) {
    if (event.pointerType !== 'mouse') return
    const card = event.currentTarget
    const box = card.getBoundingClientRect()
    const x = (event.clientX - box.left) / box.width
    const y = (event.clientY - box.top) / box.height
    card.style.setProperty('--tx', `${(0.5 - y) * 12}deg`)
    card.style.setProperty('--ty', `${(x - 0.5) * 14}deg`)
    card.style.setProperty('--gx', `${x * 100}%`)
    card.style.setProperty('--gy', `${y * 100}%`)
  }

  function untilt(event: PointerEvent<HTMLAnchorElement>) {
    const card = event.currentTarget
    card.style.removeProperty('--tx')
    card.style.removeProperty('--ty')
  }

  const front = CARDS[active]

  return (
    <section
      ref={ref}
      id="built-on"
      className="ecosystem-section below-fold"
      data-state={phase}
      style={{ '--tint': front.tint } as CSSProperties}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false)
      }}
    >
      <div className="wrap">
        <div className="section-heading centered">
          <p className="label-mono">/ Built on</p>
          <h2 className="text-title">The Gno.land ecosystem, wired together.</h2>
        </div>
      </div>

      <div className="ecosystem-stage">
        <div className="ecosystem-orbs" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        <ul ref={rowRef} className="ecosystem-ring" data-scrollbar="none" onScroll={onRowScroll}>
          {CARDS.map((card, index) => {
            const offset = ringOffset(index, active, CARDS.length)
            const isFront = offset === 0
            return (
              <li
                key={card.name}
                className="ecosystem-ring-item"
                data-front={isFront || undefined}
                style={{ ...ringStyle(offset), '--deal': `${index * 80}ms` } as CSSProperties}
              >
                <a
                  href={card.href}
                  className={`ecosystem-card ${card.tone}`}
                  onPointerMove={tilt}
                  onPointerLeave={untilt}
                  // Keyboard focus turns the ring. A mouse press focuses the card too, but turning the ring then
                  // would make this card the front one before its click, and the click would open it.
                  onFocus={(event) => {
                    if (event.currentTarget.matches(':focus-visible')) setActive(index)
                  }}
                  onClick={(event) => {
                    // The first click on a side card brings it to the front; a click on the front card opens it.
                    if (!isFront && window.matchMedia('(min-width: 64rem)').matches) {
                      event.preventDefault()
                      setActive(index)
                    }
                  }}
                >
                  <span className="ecosystem-card-glare" aria-hidden />
                  <span className="ecosystem-card-top">
                    <span className="ecosystem-logo-box">{card.logo}</span>
                    <span className="ecosystem-card-index mono" aria-hidden>
                      {String(index + 1).padStart(2, '0')} / {String(CARDS.length).padStart(2, '0')}
                    </span>
                  </span>
                  <span className="ecosystem-card-copy">
                    <span className="ecosystem-card-kind mono">{card.kind}</span>
                    <strong>{card.name}</strong>
                    <small>{card.role}</small>
                    <span className="ecosystem-card-open">
                      Open on {networkOf(LIVE_PROGRAM.release).short} <Icon name="external" size={15} />
                    </span>
                  </span>
                </a>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="ecosystem-controls" role="group" aria-label="Browse the packages">
        <button
          type="button"
          className="ecosystem-arrow"
          aria-label="Show the previous package"
          onClick={() => show((active - 1 + CARDS.length) % CARDS.length)}
        >
          <Icon name="arrow" size={18} />
        </button>
        <div className="ecosystem-dots">
          {CARDS.map((card, index) => (
            <button
              key={card.name}
              type="button"
              className="ecosystem-dot"
              aria-label={`Show ${card.name}`}
              aria-pressed={index === active}
              onClick={() => show(index)}
            >
              {index === active && phase === 'in' && !paused && !reduced && (
                <span key={active} className="ecosystem-dot-fill" style={{ '--advance': `${ADVANCE_MS}ms` } as CSSProperties} />
              )}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="ecosystem-arrow"
          aria-label="Show the next package"
          onClick={() => show((active + 1) % CARDS.length)}
        >
          <Icon name="arrow" size={18} />
        </button>
      </div>

      <p className="ecosystem-footnote mono">
        Built for the treasury rules in the draft Gno.land Constitution · Release {liveVersion} live on Gno.land mainnet,
        rehearsed on the Onyx testnet, with v6 adding deposit addresses, open grants and stipends.{' '}
        <span>Every reservation, vote, and withdrawal is publicly auditable.</span>
      </p>
    </section>
  )
}
