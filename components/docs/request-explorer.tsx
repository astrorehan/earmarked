'use client'

// The request explorer: pick a lane, then an outcome, and follow one request along the rail, call by call. Each
// socket is a call on the realm whose colour it carries; the rail turns amber where a request stalls or is refused.
// Below it: the facts, the steps with who makes each call, and the Onyx transactions that recorded the same path.
// The frame is always dark. On a narrow stage the rail runs downward so every label stays readable.
import Link from 'next/link'
import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { Icon, type IconName } from '@/components/ui'
import { FLOWS, type Flow, type FlowLink, type FlowRoute, type Party, type Realm } from './flows'
import { linkKind } from './inline'
import { RichText } from './rich-text'

/** Realm colours on the dark frame, shared by the sockets, the chip glyphs and the lit rail. */
const REALM_INK: Record<Realm, string> = {
  treasury: '#4fd69c',
  maintenance: '#b39cff',
  reimbursements: '#f2b35e',
  optimistic: '#5fd0d6',
  open_grants: '#818cf8',
  stipends: '#a78bfa',
  deposit: '#38bdf8',
  budget: '#c9f7df',
  policies: '#e8e2d6',
}

const REALM_LABEL: Record<Realm, string> = {
  treasury: 'Treasury realm',
  maintenance: 'Maintenance realm',
  reimbursements: 'Reimbursements realm',
  optimistic: 'Optimistic realm',
  open_grants: 'Open grants realm',
  stipends: 'Stipends realm',
  deposit: 'Deposit realm',
  budget: 'Budget package',
  policies: 'Each policy realm',
}

const REALM_ICON: Record<Realm, IconName> = {
  treasury: 'bank',
  maintenance: 'layers',
  reimbursements: 'receipt',
  optimistic: 'flash',
  open_grants: 'handCoins',
  stipends: 'clock',
  deposit: 'coins',
  budget: 'code',
  policies: 'layers',
}

const PARTY_INK: Record<Party, string> = {
  signer: '#f4efe4',
  committee: '#f4efe4',
  anyone: '#f4efe4',
  sponsor: '#f4efe4',
  recipient: '#72e0ad',
  pool: '#4fd69c',
  answer: '#72e0ad',
  blocked: '#ff8c79',
}

const PARTY_ICON: Record<Party, IconName> = {
  signer: 'user',
  committee: 'users',
  anyone: 'globe',
  sponsor: 'wallet',
  recipient: 'coins',
  pool: 'refresh',
  answer: 'badgeCheck',
  blocked: 'shield',
}

/** The tab glyph for each lane or check. */
const TAB_ICON: Record<string, IconName> = {
  maintenance: 'layers',
  reimbursements: 'receipt',
  'open-grants': 'handCoins',
  emergency: 'flash',
  agent: 'code',
  stipends: 'clock',
  deposit: 'coins',
  check: 'shield',
  close: 'wallet',
}

/** Where each socket sits along the rail, for two to four calls. */
const SPOTS: Record<number, number[]> = { 2: [30, 70], 3: [22, 50, 78], 4: [16, 39, 61, 84] }

const WARN_RAIL = '#a5520f 0%, #efb265 55%, #ffe1b0 100%'

/** The lit rail: each realm's colour at its socket, blending in between. Amber for a stall or a refusal. */
function railGradient(route: FlowRoute) {
  if (route.tone === 'warn') return WARN_RAIL
  const spots = SPOTS[route.hops.length]
  const stops = [`${PARTY_INK[route.from.party]} 0%`]
  route.hops.forEach((hop, index) => stops.push(`${REALM_INK[hop.realm]} ${spots[index]}%`))
  stops.push(`${PARTY_INK[route.to.party]} 100%`)
  return stops.join(', ')
}

function Roles({ flow, route }: { flow: Flow; route: FlowRoute }) {
  return (
    <div className="lx-bank lx-bank-roles">
      <p className="docs-kicker" id={`lx-roles-${flow.id}`}>/ Who acts</p>
      <ul className="lx-roles" aria-labelledby={`lx-roles-${flow.id}`}>
        {flow.roles.map((role, i) => (
          <li
            key={role.id}
            className="lx-role"
            data-on={route.actors.includes(role.id) || undefined}
            style={{ '--i': i } as CSSProperties}
          >
            <span className="lx-option-dot" aria-hidden />
            <span>
              <span className="lx-option-label">{role.label}</span>
              <small>{role.sub}</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Outcomes({ flow, value, onPick }: { flow: Flow; value: string; onPick: (id: string) => void }) {
  return (
    <div className="lx-bank lx-bank-outcomes" role="group" aria-labelledby={`lx-outcomes-${flow.id}`}>
      <p className="docs-kicker" id={`lx-outcomes-${flow.id}`}>/ Outcome</p>
      <div className="lx-options">
        {flow.outcomes.map((choice, i) => (
          <button
            key={choice.id}
            type="button"
            className="lx-option"
            aria-pressed={choice.id === value}
            data-warn={choice.warn || undefined}
            style={{ '--i': i } as CSSProperties}
            onClick={() => onPick(choice.id)}
          >
            <span className="lx-option-dot" aria-hidden />
            <span>
              <span className="lx-option-label">{choice.label}</span>
              <small>{choice.sub}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

function Stage({ route, routeKey }: { route: FlowRoute; routeKey: string }) {
  const spots = SPOTS[route.hops.length]
  const description = `${route.from.text}, then ${route.hops
    .map((hop) => `${hop.label} on the ${REALM_LABEL[hop.realm].toLowerCase()}`)
    .join(', then ')}, ending in: ${route.to.text}.`
  return (
    <figure className="lx-stage">
      <div
        className="lx-canvas"
        data-tone={route.tone}
        data-hops={route.hops.length}
        style={{ '--lx-rail': `linear-gradient(var(--lx-dir), ${railGradient(route)})` } as CSSProperties}
        role="img"
        aria-label={description}
      >
        <span className="lx-end lx-end-start">
          <span className="lx-end-badge" key={`from-${routeKey}`} style={{ '--ink': PARTY_INK[route.from.party] } as CSSProperties}>
            <Icon name={PARTY_ICON[route.from.party]} size={21} />
          </span>
          <span className="lx-end-text" key={`from-text-${routeKey}`}>{route.from.text}</span>
        </span>
        <div className="lx-track" aria-hidden>
          <span className="lx-rail" />
          <span className="lx-rail lx-rail-lit" key={routeKey} />
          <span className="lx-pulse" />
          <ol className="lx-hops" key={`hops-${routeKey}`}>
            {route.hops.map((hop, index) => (
              <li
                key={index}
                className="lx-hop"
                data-side={index % 2 === 0 ? 'up' : 'down'}
                style={{ '--at': `${spots[index]}%`, '--i': index, '--lx-socket': REALM_INK[hop.realm] } as CSSProperties}
              >
                <span className="lx-socket" />
                <span className="lx-chip">
                  <span className="lx-chip-num">{index + 1}</span>
                  <span className="lx-chip-realm" title={REALM_LABEL[hop.realm]}>
                    <Icon name={REALM_ICON[hop.realm]} size={14} />
                  </span>
                  <span className="lx-chip-label">{hop.label}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <span className="lx-end lx-end-end">
          <span className="lx-end-badge" key={`to-${routeKey}`} style={{ '--ink': PARTY_INK[route.to.party] } as CSSProperties}>
            <Icon name={PARTY_ICON[route.to.party]} size={21} />
          </span>
          <span className="lx-end-text" key={`to-text-${routeKey}`}>{route.to.text}</span>
        </span>
      </div>
      <figcaption className="lx-caption" aria-live="polite" key={`caption-${routeKey}`}>
        <span>{route.from.text}</span>
        <Icon name="arrow" size={14} />
        <span>{route.to.text}</span>
      </figcaption>
    </figure>
  )
}

function FlowAnchor({ link, className, site = '', children }: { link: FlowLink; className: string; site?: string; children: ReactNode }) {
  const kind = linkKind(link.href)
  if (kind === 'external') {
    return (
      <a className={className} href={link.href} target="_blank" rel="noreferrer">
        {children}
      </a>
    )
  }
  if (site && kind === 'route') {
    return (
      <a className={className} href={`${site}${link.href}`}>
        {children}
      </a>
    )
  }
  return (
    <Link className={className} href={link.href}>
      {children}
    </Link>
  )
}

function Evidence({ route, site = '' }: { route: FlowRoute; site?: string }) {
  if (!route.evidence) return null
  const { label, links } = route.evidence
  return (
    <div className="lx-chain-links" role="group" aria-label={`Recorded on Onyx: ${label}`}>
      <span className="lx-chain-links-label">On Onyx · {label}</span>
      {links.map((link) => (
        <FlowAnchor key={link.href} link={link} className="lx-tx" site={site}>
          <span>{link.text}</span>
          <Icon name="external" size={13} />
        </FlowAnchor>
      ))}
    </div>
  )
}

export function RequestExplorer({ site = '' }: { site?: string }) {
  const [index, setIndex] = useState(0)
  const [dir, setDir] = useState<1 | -1>(1)
  const flow = FLOWS[index]
  const [outcome, setOutcome] = useState(flow.outcomes[0].id)
  const route = flow.routes[outcome]
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const tabList = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLSpanElement>(null)
  const sizer = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const routeKey = `${flow.id}:${outcome}`

  // The mint pill slides to the selected tab. It is measured, so it follows wrapping and late-loading fonts.
  useLayoutEffect(() => {
    const list = tabList.current
    const pill = thumb.current
    if (!list || !pill) return
    const place = () => {
      const tab = tabs.current[index]
      if (!tab) return
      pill.style.transform = `translate(${tab.offsetLeft}px, ${tab.offsetTop}px)`
      pill.style.width = `${tab.offsetWidth}px`
      pill.style.height = `${tab.offsetHeight}px`
    }
    place()
    // Let the first placement land without sliding in from the corner.
    const frame = requestAnimationFrame(() => pill.setAttribute('data-ready', ''))
    const observer = new ResizeObserver(place)
    observer.observe(list)
    tabs.current.forEach((tab) => tab && observer.observe(tab))
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [index])

  // The panel's height follows its content, so switching to a taller or shorter lane glides instead of jumping.
  useLayoutEffect(() => {
    const box = sizer.current
    const inner = panel.current
    if (!box || !inner) return
    let ready = false
    const fit = () => {
      const next = inner.offsetHeight
      if (box.style.height === `${next}px`) return
      if (ready) box.setAttribute('data-moving', '')
      box.style.height = `${next}px`
    }
    const settle = (event: TransitionEvent) => {
      if (event.target === box && event.propertyName === 'height') box.removeAttribute('data-moving')
    }
    fit()
    const frame = requestAnimationFrame(() => {
      ready = true
    })
    const observer = new ResizeObserver(fit)
    observer.observe(inner)
    box.addEventListener('transitionend', settle)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      box.removeEventListener('transitionend', settle)
    }
  }, [])

  function pickTab(next: number, focus = false) {
    if (next === index) return
    setDir(next > index ? 1 : -1)
    setIndex(next)
    setOutcome(FLOWS[next].outcomes[0].id)
    if (focus) tabs.current[next]?.focus()
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    const last = FLOWS.length - 1
    const next =
      event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
        : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
          : event.key === 'Home' ? 0
            : event.key === 'End' ? last
              : null
    if (next === null) return
    event.preventDefault()
    pickTab(next, true)
  }

  return (
    <section className="lx" id="request-explorer" aria-labelledby="request-explorer-title">
      <h2 className="sr-only" id="request-explorer-title">Request explorer</h2>
      <div className="lx-frame dark-surface">
        <img
          className="lx-frame-art"
          src="/landing/footer-night-1400.webp"
          alt=""
          width={1400}
          height={467}
          loading="lazy"
          decoding="async"
        />
        <div className="lx-tabs" role="tablist" aria-label="Lanes and checks" ref={tabList}>
          <span className="lx-tabs-thumb" ref={thumb} aria-hidden />
          {FLOWS.map((item, i) => (
            <button
              key={item.id}
              ref={(node) => {
                tabs.current[i] = node
              }}
              type="button"
              role="tab"
              className="lx-tab"
              id={`lx-tab-${item.id}`}
              aria-selected={i === index}
              aria-controls="lx-panel"
              tabIndex={i === index ? 0 : -1}
              onClick={() => pickTab(i)}
              onKeyDown={onTabKey}
            >
              <Icon name={TAB_ICON[item.id] ?? REALM_ICON[item.realm]} size={15} />
              {item.title}
            </button>
          ))}
        </div>

        <div className="lx-sizer" ref={sizer}>
          <div
            className="lx-panel"
            id="lx-panel"
            role="tabpanel"
            aria-labelledby={`lx-tab-${flow.id}`}
            ref={panel}
            style={{ '--lx-dir-x': dir } as CSSProperties}
          >
            <div className="lx-grid">
              <Roles key={`roles-${flow.id}`} flow={flow} route={route} />
              <Stage route={route} routeKey={routeKey} />
              <Outcomes key={`outcomes-${flow.id}`} flow={flow} value={outcome} onPick={setOutcome} />
            </div>

            <div className="lx-summary">
              <div className="lx-facts" key={`facts-${routeKey}`}>
                <ul className="lx-tags" aria-label="Key facts">
                  {route.tags.map((tag, i) => (
                    <li key={tag.text} className="lx-tag" data-tone={tag.tone} style={{ '--i': i } as CSSProperties}>
                      {tag.text}
                    </li>
                  ))}
                </ul>
                <ol className="lx-steps">
                  {route.steps.map((step, i) => (
                    <li key={i} style={{ '--i': i } as CSSProperties}>
                      <strong>{step.actor}</strong> <RichText text={step.text} site={site} />
                    </li>
                  ))}
                </ol>
                <p className="lx-note">
                  <RichText text={route.note} site={site} />
                </p>
              </div>
              <div className="lx-cta">
                <a className="lx-btn lx-btn-primary" href={`#${flow.spec}`}>
                  Read the spec <Icon name="arrow" size={16} />
                </a>
                <FlowAnchor link={flow.practice} className="lx-btn" site={site}>
                  {flow.practice.text}
                </FlowAnchor>
                <Evidence key={`evidence-${routeKey}`} route={route} site={site} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
