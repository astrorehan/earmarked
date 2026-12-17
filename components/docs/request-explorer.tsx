'use client'

import Link from 'next/link'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Icon, type IconName } from '@/components/ui'
import { FLOWS, FUND_OPERATIONS, SPENDING_POLICIES, type Flow, type FlowLink, type FlowRoute, type Realm } from './flows'
import { linkKind } from './inline'
import { RequestDiagram } from './request-diagram'
import { RichText } from './rich-text'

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

const TAB_ICON: Record<Flow['id'], IconName> = {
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

const operationsIndex = SPENDING_POLICIES.length

function Navigation({ flow, onPick }: { flow: Flow; onPick: (next: Flow) => void }) {
  const [open, setOpen] = useState(false)
  const tabs = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLSpanElement>(null)
  const index = FLOWS.indexOf(flow)
  const operation = index >= operationsIndex
  const active = operation ? operationsIndex : index

  // Measure the selected tab again when fonts load, the operation label changes or the compact picker gives way to tabs.
  useLayoutEffect(() => {
    const list = tabs.current!
    const pill = thumb.current!
    const place = () => {
      const tab = list.querySelector<HTMLButtonElement>('[aria-selected="true"]')!
      if (!tab.offsetWidth) return
      pill.style.transform = `translateX(${tab.offsetLeft}px)`
      pill.style.width = `${tab.offsetWidth}px`
    }
    place()
    const frame = requestAnimationFrame(() => pill.setAttribute('data-ready', ''))
    const observer = new ResizeObserver(place)
    list.querySelectorAll('button').forEach((tab) => observer.observe(tab))
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [flow])

  function closeMenu() {
    setOpen(false)
    tabs.current?.querySelector<HTMLButtonElement>('[aria-haspopup]')?.focus()
  }

  useLayoutEffect(() => {
    if (!open) return
    const popup = menu.current!
    popup.querySelectorAll('button')[Math.max(0, index - operationsIndex)].focus({ preventScroll: true })
    const dismiss = (event: PointerEvent) => {
      if (!popup.contains(event.target as Node) && !tabs.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open, index])

  function onKey(event: KeyboardEvent<HTMLButtonElement>, current: number, inMenu = false) {
    if (inMenu && event.key === 'Escape') {
      event.preventDefault()
      closeMenu()
      return
    }
    if (!inMenu && current === operationsIndex && event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      return
    }
    const items = (inMenu ? menu : tabs).current!.querySelectorAll('button')
    const last = items.length - 1
    const next =
      event.key === (inMenu ? 'ArrowDown' : 'ArrowRight') ? (current === last ? 0 : current + 1)
        : event.key === (inMenu ? 'ArrowUp' : 'ArrowLeft') ? (current === 0 ? last : current - 1)
          : event.key === 'Home' ? 0
            : event.key === 'End' ? last
              : null
    if (next === null) return
    event.preventDefault()
    items[next].focus()
    if (!inMenu) onPick(FLOWS[next])
  }

  return (
    <>
      <div className="lx-navigation" onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}>
        <div className="lx-tabs" role="tablist" aria-label="Spending policies and fund operations" ref={tabs}>
          <span className="lx-tabs-thumb" ref={thumb} aria-hidden />
          {SPENDING_POLICIES.map((item, i) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              className="lx-tab"
              aria-selected={active === i}
              aria-controls="lx-panel"
              tabIndex={active === i ? 0 : -1}
              onClick={() => { setOpen(false); onPick(item) }}
              onKeyDown={(event) => onKey(event, i)}
            >
              <Icon name={TAB_ICON[item.id]} size={16} />
              {item.title}
            </button>
          ))}
          <button
            type="button"
            role="tab"
            className="lx-tab lx-operations"
            aria-selected={operation}
            aria-controls="lx-panel"
            aria-haspopup="menu"
            aria-expanded={open}
            tabIndex={operation ? 0 : -1}
            onClick={() => setOpen(!open)}
            onKeyDown={(event) => onKey(event, operationsIndex)}
          >
            <Icon name={operation ? TAB_ICON[flow.id] : 'bank'} size={16} />
            {operation ? flow.title : 'Fund operations'}
            <Icon name="chevron" size={15} />
          </button>
        </div>
        {open && (
          <div ref={menu} role="menu" aria-label="Fund operations" className="lx-menu">
            {FUND_OPERATIONS.map((item, i) => (
              <button
                key={item.id}
                type="button"
                role="menuitemradio"
                aria-checked={flow === item}
                tabIndex={-1}
                onKeyDown={(event) => onKey(event, i, true)}
                onClick={() => { closeMenu(); onPick(item) }}
              >
                <Icon name={TAB_ICON[item.id]} size={17} />
                {item.title}
                {flow === item && <Icon name="tick" size={16} />}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="lx-compact">
        <label className="lx-picker">
          <Icon name={TAB_ICON[flow.id]} size={17} />
          <select
            aria-label="Example"
            value={flow.id}
            onChange={(event) => onPick(FLOWS[event.target.selectedIndex])}
          >
            <optgroup label="Spending policies">
              {SPENDING_POLICIES.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </optgroup>
            <optgroup label="Fund operations">
              {FUND_OPERATIONS.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </optgroup>
          </select>
          <Icon name="chevron" size={16} />
        </label>
        <button type="button" aria-label="Previous example" onClick={() => onPick(FLOWS.at(index - 1)!)}>
          <Icon name="chevronRight" size={19} />
        </button>
        <button type="button" aria-label="Next example" onClick={() => onPick(FLOWS[(index + 1) % FLOWS.length])}>
          <Icon name="chevronRight" size={19} />
        </button>
      </div>
    </>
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

function Details({ flow, route, site }: { flow: Flow; route: FlowRoute; site: string }) {
  return (
    <div className="lx-details">
      <ol className="lx-calls" aria-label="Contract calls">
        {route.hops.map((hop, i) => (
          <li key={i}>
            <small>{i + 1} · {REALM_LABEL[hop.realm]}</small>
            <code>{hop.label}</code>
          </li>
        ))}
      </ol>
      <div className="lx-facts">
        <ul className="lx-tags" aria-label="Key facts">
          {route.tags.map((tag) => (
            <li key={tag.text} className="lx-tag" data-tone={tag.tone}>{tag.text}</li>
          ))}
        </ul>
        <ol className="lx-steps">
          {route.steps.map((step, i) => (
            <li key={i}>
              <strong>{step.actor}</strong> <RichText text={step.text} site={site} />
            </li>
          ))}
        </ol>
        <p className="lx-note"><RichText text={route.note} site={site} /></p>
        <Evidence route={route} site={site} />
      </div>
      <div className="lx-roles">
        <h4 className="docs-kicker">Who acts</h4>
        {flow.roles.filter((role) => route.actors.includes(role.id)).map((role) => (
          <p key={role.id}><strong>{role.label}</strong>{role.sub}</p>
        ))}
      </div>
    </div>
  )
}

export function RequestExplorer({ site = '' }: { site?: string }) {
  const [flow, setFlow] = useState(FLOWS[0])
  const [choice, setChoice] = useState(flow.outcomes[0])
  const [expanded, setExpanded] = useState(false)
  const route = flow.routes[choice.id]
  const routeKey = `${flow.id}:${choice.id}`
  const sizer = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  // Observe the content, never the animated wrapper. A second change mid-transition retargets the current height.
  useLayoutEffect(() => {
    const box = sizer.current!
    const inner = panel.current!
    const fit = () => {
      box.style.height = `${inner.offsetHeight}px`
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(inner)
    return () => observer.disconnect()
  }, [])

  function pick(next: Flow) {
    if (flow === next) return
    setFlow(next)
    setChoice(next.outcomes[0])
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
        <Navigation flow={flow} onPick={pick} />
        <div className="lx-sizer" ref={sizer}>
          <div className="lx-panel" id="lx-panel" role="tabpanel" aria-label={flow.title} ref={panel}>
            <div className="lx-heading">
              <h3 aria-live="polite"><span key={routeKey}>{choice.headline}</span></h3>
              <label className="lx-picker lx-outcome" data-warn={choice.warn}>
                <span>Outcome</span>
                <select
                  aria-label="Outcome"
                  value={choice.id}
                  onChange={(event) => setChoice(flow.outcomes[event.target.selectedIndex])}
                >
                  {flow.outcomes.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
                <Icon name="chevron" size={16} />
              </label>
            </div>
            <RequestDiagram key={routeKey} flow={flow} outcome={choice.id} />
            <div className="lx-footer">
              <button
                className="lx-toggle"
                type="button"
                aria-expanded={expanded}
                aria-controls="lx-details"
                onClick={() => setExpanded(!expanded)}
              >
                <Icon name="code" size={18} />
                Technical details
                <Icon name="chevron" size={15} />
              </button>
              <div className="lx-cta">
                <a className="lx-btn lx-btn-primary" href={`#${flow.spec}`}>
                  Read the spec <Icon name="arrow" size={16} />
                </a>
                <FlowAnchor link={flow.practice} className="lx-btn" site={site}>
                  {flow.practice.text}
                </FlowAnchor>
              </div>
            </div>
            <div id="lx-details" hidden={!expanded}>
              {expanded && <Details key={routeKey} flow={flow} route={route} site={site} />}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
