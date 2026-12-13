'use client'

// The reader: every part of the docs as one article, with a sticky sidebar that searches, follows the scroll and
// links each section. Under 1080 px the sidebar becomes a slim sticky bar with the search and a Sections menu.
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Icon } from '@/components/ui'
import { DOCS_HOST, SITE_URL } from '@/lib/budget'
import { CHAPTERS, SECTIONS, chapterMarkdown, matchSections, sectionFromHash, type Block, type Chapter, type Section } from './chapters'
import { linkKind } from './inline'
import { RichText } from './rich-text'

const SUGGESTIONS = ['quorum', 'reserve floor', 'Settle', 'PruneClosed']

/** Links in copied Markdown point at this site, so they still work when pasted elsewhere. */
function absoluteHref(href: string) {
  const kind = linkKind(href)
  if (kind === 'external') return href
  // Sections live on the docs page wherever it is served; app routes live on the main site.
  if (kind === 'hash') return new URL(`${window.location.pathname}${href}`, window.location.origin).href
  return new URL(href, window.location.hostname === DOCS_HOST ? SITE_URL : window.location.origin).href
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

function CopyMarkdown({ chapter }: { chapter: Chapter }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    const ok = await copyText(chapterMarkdown(chapter, absoluteHref))
    setState(ok ? 'copied' : 'failed')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setState('idle'), 1800)
  }

  return (
    <button type="button" className="dx-copy-md" data-state={state} onClick={copy} aria-label={`Copy ${chapter.title} as Markdown`}>
      <Icon name={state === 'copied' ? 'tick' : 'copy'} size={15} />
      <span aria-hidden>{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy Markdown'}</span>
      <span className="sr-only" aria-live="polite">
        {state === 'copied' ? 'Markdown copied' : state === 'failed' ? 'Could not copy' : ''}
      </span>
    </button>
  )
}

function CodeBlock({ label, code }: { label: string; code: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    if (!(await copyText(code))) return
    setCopied(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div className="dx-code">
      <div className="dx-code-bar">
        <span>{label}</span>
        <button type="button" className="dx-code-copy" onClick={copy} aria-label={`Copy ${label}`}>
          <Icon name={copied ? 'tick' : 'copy'} size={14} />
          <span aria-hidden>{copied ? 'Copied' : 'Copy'}</span>
          <span className="sr-only" aria-live="polite">{copied ? 'Copied' : ''}</span>
        </button>
      </div>
      <pre tabIndex={0}>
        <code>{code}</code>
      </pre>
    </div>
  )
}

function BlockView({ block, section, site = '' }: { block: Block; section: Section; site?: string }) {
  switch (block.kind) {
    case 'p':
      return <p><RichText text={block.text} site={site} /></p>
    case 'note':
      return (
        <p className="dx-note">
          <Icon name="info" size={18} />
          <span><RichText text={block.text} site={site} /></span>
        </p>
      )
    case 'list':
      return <ul className="dx-list">{block.items.map((item) => <li key={item}><RichText text={item} site={site} /></li>)}</ul>
    case 'steps':
      return <ol className="dx-steps">{block.items.map((item) => <li key={item}><RichText text={item} site={site} /></li>)}</ol>
    case 'checks':
      return (
        <ul className="dx-checks">
          {block.items.map(({ ok, text }) => (
            <li key={text}>
              <span className={`dx-mark dx-mark-${ok ? 'yes' : 'no'}`} role="img" aria-label={ok ? 'Guaranteed' : 'Out of scope'}>
                <Icon name={ok ? 'tick' : 'close'} size={13} strokeWidth={2.4} />
              </span>
              <span><RichText text={text} site={site} /></span>
            </li>
          ))}
        </ul>
      )
    case 'table':
      return (
        <div className="dx-table-wrap">
          <table className="dx-table" aria-label={section.title}>
            <thead>
              <tr>{block.head.map((cell) => <th key={cell} scope="col"><RichText text={cell} site={site} /></th>)}</tr>
            </thead>
            <tbody>
              {block.rows.map((row) => (
                <tr key={row.join('|')}>
                  {row.map((cell, index) => (
                    <td key={index} data-label={block.head[index].replaceAll('`', '')}><RichText text={cell} site={site} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'code':
      return <CodeBlock label={block.label} code={block.code} />
  }
}

function SectionView({ section, hidden, site = '' }: { section: Section; hidden: boolean; site?: string }) {
  return (
    <section id={section.id} className="dx-sub" aria-labelledby={`${section.id}-title`} hidden={hidden}>
      <h3 id={`${section.id}-title`}>
        <a className="dx-anchor" href={`#${section.id}`}>
          {section.title}
          <span className="dx-anchor-mark" aria-hidden>#</span>
        </a>
      </h3>
      {section.blocks.map((block, index) => <BlockView key={index} block={block} section={section} site={site} />)}
    </section>
  )
}

function ReaderNav({ visible, active, onPick }: { visible: Set<string> | null; active: string | null; onPick?: () => void }) {
  return (
    <nav className="dx-nav" aria-label="Sections">
      {CHAPTERS.map((chapter) => {
        const sections = chapter.sections.filter((section) => !visible || visible.has(section.id))
        if (sections.length === 0) return null
        return (
          <div key={chapter.id} className="dx-nav-group">
            <p className="dx-nav-label">{chapter.num} · {chapter.title}</p>
            <ul>
              {sections.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="dx-nav-link"
                    onClick={onPick}
                    aria-current={active === section.id ? 'location' : undefined}
                  >
                    {section.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </nav>
  )
}

export function Reader({ site = '' }: { site?: string }) {
  const [query, setQuery] = useState('')
  const deferred = useDeferredValue(query)
  const visible = useMemo(() => matchSections(deferred), [deferred])
  const [active, setActive] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const articles = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const wideNav = useRef<HTMLDivElement>(null)
  const menuId = useId()

  // A link to a section marks it current at once, before the scroll settles.
  useEffect(() => {
    const sync = () => {
      const linked = sectionFromHash(window.location.hash)
      if (linked) setActive(linked)
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  // Scrollspy: the section crossing the band 20% to 35% from the top of the window is the current one.
  useEffect(() => {
    const root = articles.current
    if (!root || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id)
      },
      { rootMargin: '-20% 0px -65% 0px', threshold: 0 },
    )
    root.querySelectorAll('.dx-sub').forEach((section) => observer.observe(section))
    return () => observer.disconnect()
  }, [])

  // The wide sidebar scrolls on its own, so it brings the current section's link into view as the reader moves on.
  useEffect(() => {
    const nav = wideNav.current
    if (!nav || !active || nav.getClientRects().length === 0) return
    const link = nav.querySelector<HTMLElement>(`a[href="#${active}"]`)
    if (!link) return
    const box = nav.getBoundingClientRect()
    const item = link.getBoundingClientRect()
    if (item.top >= box.top + 8 && item.bottom <= box.bottom - 24) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    nav.scrollTo({ top: nav.scrollTop + item.top - box.top - box.height / 3, behavior: still ? 'auto' : 'smooth' })
  }, [active])

  // Clear the sidebar filter when the header search jumps to a section that is currently filtered out.
  useEffect(() => {
    const clear = () => setQuery('')
    window.addEventListener('earmarked:docs-clear-filter', clear)
    return () => window.removeEventListener('earmarked:docs-clear-filter', clear)
  }, [])

  // "/" jumps to the search box from anywhere on the page.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      input.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // The Sections menu closes on Escape and on a click outside it.
  useEffect(() => {
    if (!menuOpen) return
    function onPointer(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setMenuOpen(false)
      menu.current?.querySelector<HTMLButtonElement>('.dx-sections-btn')?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const count =
    visible === null
      ? `${SECTIONS.length} sections`
      : visible.size === 0
        ? 'No matching sections'
        : `${visible.size} matching ${visible.size === 1 ? 'section' : 'sections'}`

  return (
    <section className="dx-reader below-fold" id="reader" aria-labelledby="reader-title">
      <div className="dx-reader-head">
        <p className="docs-kicker">/ Documentation</p>
        <h2 className="docs-heading" id="reader-title">The full reference, on one page.</h2>
      </div>

      <div className="dx-reader-layout">
        <aside className="dx-sidebar" aria-label="Docs sections">
          <div className="dx-search">
            <label className="sr-only" htmlFor="docs-search">Search the docs</label>
            <Icon name="search" size={17} className="dx-search-icon" />
            <input
              ref={input}
              id="docs-search"
              type="search"
              value={query}
              autoComplete="off"
              spellCheck={false}
              placeholder="Search the docs"
              onChange={(event) => setQuery(event.target.value)}
            />
            {query === '' && <kbd className="dx-search-key" aria-hidden>/</kbd>}
          </div>
          <p className="dx-count" role="status">{count}</p>
          <div className="dx-nav-wide" ref={wideNav}>
            <ReaderNav visible={visible} active={active} />
          </div>
          <div className="dx-sections" ref={menu}>
            <button
              type="button"
              className="dx-sections-btn"
              aria-expanded={menuOpen}
              aria-controls={menuId}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <Icon name="list" size={17} /> Sections
            </button>
            <div className="dx-sections-pop" id={menuId} hidden={!menuOpen}>
              <p className="dx-count">{count}</p>
              <ReaderNav visible={visible} active={active} onPick={() => setMenuOpen(false)} />
            </div>
          </div>
        </aside>

        <div className="dx-articles" ref={articles}>
          {visible?.size === 0 && (
            <div className="dx-empty">
              <p>
                No sections match <strong>“{query.trim()}”</strong>. Try one of these:
              </p>
              <div className="dx-empty-chips">
                {SUGGESTIONS.map((word) => (
                  <button
                    key={word}
                    type="button"
                    className="dx-chip"
                    onClick={() => {
                      setQuery(word)
                      input.current?.focus()
                    }}
                  >
                    <code>{word}</code>
                  </button>
                ))}
              </div>
            </div>
          )}
          {CHAPTERS.map((chapter) => {
            const shown = chapter.sections.filter((section) => !visible || visible.has(section.id))
            return (
              <article
                key={chapter.id}
                id={`part-${chapter.id}`}
                className="dx-article"
                aria-labelledby={`part-${chapter.id}-title`}
                hidden={shown.length === 0}
              >
                <header className="dx-article-head">
                  <div>
                    <p className="docs-kicker">/ {chapter.num} · {chapter.title}</p>
                    <h2 id={`part-${chapter.id}-title`}>{chapter.heading}</h2>
                    <p className="dx-summary">{chapter.summary}</p>
                  </div>
                  <CopyMarkdown chapter={chapter} />
                </header>
                {chapter.sections.map((section) => (
                  <SectionView key={section.id} section={section} hidden={!shown.includes(section)} site={site} />
                ))}
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
