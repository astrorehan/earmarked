'use client'

import Link from 'next/link'
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { EarmarkedMark } from '@/components/brand-mark'
import { toggleTheme, useDarkTheme } from '@/components/theme'
import { Icon } from '@/components/ui'
import { REPO_URL } from '@/lib/budget'
import { CHAPTERS, type Block } from './chapters'
import { plainText } from './inline'

type SearchEntry = {
  id: string
  title: string
  chapter: string
  body: string
  searchable: string
}

function blockPlainText(block: Block): string {
  switch (block.kind) {
    case 'p':
    case 'note':
      return plainText(block.text)
    case 'list':
    case 'steps':
      return block.items.map(plainText).join(' ')
    case 'checks':
      return block.items.map((item) => plainText(item.text)).join(' ')
    case 'table':
      return [...block.head, ...block.rows.flat()].map(plainText).join(' ')
    case 'code':
      return `${block.label} ${block.code}`
  }
}

const normalize = (text: string) => text.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim()

const SEARCH_ENTRIES: SearchEntry[] = CHAPTERS.flatMap((chapter) =>
  chapter.sections.map((section) => {
    const body = section.blocks.map(blockPlainText).join(' ').replace(/\s+/g, ' ').trim()
    const chapterLabel = `${chapter.num} · ${chapter.title}`
    return {
      id: section.id,
      title: section.title,
      chapter: chapterLabel,
      body,
      searchable: normalize(`${section.title} ${chapter.title} ${chapter.heading} ${body}`),
    }
  }),
)

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  if (terms.length === 0) return <>{text}</>
  const pattern = terms.map(escapeRegExp).join('|')
  const parts = text.split(new RegExp(`(${pattern})`, 'gi'))
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? <mark key={index}>{part}</mark> : <Fragment key={index}>{part}</Fragment>,
      )}
    </>
  )
}

function makeExcerpt(body: string, terms: string[]) {
  const lower = body.toLowerCase()
  const found = terms.map((term) => lower.indexOf(term)).filter((index) => index >= 0)
  const start = found.length > 0 ? Math.max(0, Math.min(...found) - 36) : 0
  const from = start > 0 ? body.indexOf(' ', start) + 1 : 0
  const slice = body.slice(from, from + 130)
  return `${from > 0 ? '… ' : ''}${slice}${body.length > from + 130 ? '…' : ''}`
}

function DocsSiteLink({
  site,
  path,
  className,
  children,
  'aria-label': ariaLabel,
}: {
  site: string
  path: string
  className?: string
  children: ReactNode
  'aria-label'?: string
}) {
  if (site) {
    return (
      <a className={className} href={`${site}${path}`} aria-label={ariaLabel}>
        {children}
      </a>
    )
  }
  return (
    <Link className={className} href={path} aria-label={ariaLabel}>
      {children}
    </Link>
  )
}

function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden className="docs-icon-solid">
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  )
}

export function DocsHeader({ site = '' }: { site?: string }) {
  const dark = useDarkTheme()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [modifier, setModifier] = useState('Ctrl')

  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setModifier('⌘')
  }, [])

  const { terms, matches } = useMemo(() => {
    const normalized = normalize(query)
    const words = normalized ? normalized.split(' ').filter(Boolean) : []
    const filtered = words.length
      ? SEARCH_ENTRIES.filter((entry) => words.every((word) => entry.searchable.includes(word)))
      : SEARCH_ENTRIES
    if (words.length) {
      const rank = (entry: SearchEntry) => {
        const name = normalize(entry.title)
        return name.startsWith(normalized) ? -1 : words.filter((word) => !name.includes(word)).length
      }
      filtered.sort((a, b) => rank(a) - rank(b))
    }
    return { terms: words, matches: filtered }
  }, [query])

  const activeIndex = matches.length > 0 ? Math.min(active, matches.length - 1) : -1

  function openSearch() {
    const dialog = dialogRef.current
    if (!dialog || dialog.open) return
    setQuery('')
    setActive(0)
    dialog.showModal()
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  function closeSearch() {
    dialogRef.current?.close()
  }

  function selectEntry(entry: SearchEntry) {
    closeSearch()
    const section = document.getElementById(entry.id)
    if (section?.hidden) {
      window.dispatchEvent(new Event('earmarked:docs-clear-filter'))
    }
    requestAnimationFrame(() => {
      if (window.location.hash === `#${entry.id}`) {
        document.getElementById(entry.id)?.scrollIntoView()
      } else {
        window.location.hash = entry.id
      }
      const heading = document.getElementById(`${entry.id}-title`)
      if (heading) {
        heading.tabIndex = -1
        heading.focus({ preventScroll: true })
      }
    })
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const shortcut = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k'
      if (!shortcut) return
      const dialog = dialogRef.current
      if (!dialog) return
      if (document.querySelector('dialog[open]:not(#docs-search-dialog)')) return
      event.preventDefault()
      if (dialog.open) dialog.close()
      else {
        setQuery('')
        setActive(0)
        dialog.showModal()
        requestAnimationFrame(() => inputRef.current?.focus())
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || matches.length === 0) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = (activeIndex + step + matches.length) % matches.length
      setActive(next)
      const option = listRef.current?.querySelector<HTMLElement>(`#docs-search-option-${matches[next].id}`)
      option?.scrollIntoView({ block: 'nearest' })
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault()
      selectEntry(matches[activeIndex])
    }
  }

  return (
    <>
      <header className="docs-header">
        <div className="docs-bar wrap">
          <DocsSiteLink site={site} path="/" className="brand" aria-label="Earmarked home">
            <EarmarkedMark className="brand-mark" size={29} />
            <span>Earmarked</span>
            <span className="docs-mark" aria-hidden="true">Docs</span>
          </DocsSiteLink>

          <button
            className="docs-search-open"
            type="button"
            onClick={openSearch}
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K Meta+K"
            aria-label="Search the docs"
          >
            <Icon name="search" size={16} />
            <span className="docs-search-label">Search</span>
            <span className="docs-keys" aria-hidden="true">
              <kbd>{modifier}</kbd>
              <kbd>K</kbd>
            </span>
          </button>

          <div className="docs-bar-actions">
            <DocsSiteLink site={site} path="/treasury" className="docs-app-link">
              <span>
                Open <span className="docs-app-the">the </span>app
              </span>
              <Icon name="external" size={15} />
            </DocsSiteLink>
            <a
              className="docs-icon-btn docs-github"
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              aria-label="Earmarked on GitHub"
              title="GitHub"
            >
              <GitHubIcon />
            </a>
            <button
              className="docs-icon-btn docs-theme-toggle"
              type="button"
              onClick={toggleTheme}
              aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              <Icon name="sun" className="theme-sun" size={18} />
              <Icon name="moon" className="theme-moon" size={18} />
            </button>
          </div>
        </div>
      </header>

      <dialog
        ref={dialogRef}
        id="docs-search-dialog"
        className="docs-search-dialog"
        aria-label="Search the docs"
        onClick={(event) => {
          if (event.target === dialogRef.current) closeSearch()
        }}
      >
        <div className="docs-search-field">
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            type="text"
            enterKeyHint="search"
            role="combobox"
            aria-label="Search the docs"
            aria-expanded="true"
            aria-controls="docs-search-results"
            aria-autocomplete="list"
            aria-activedescendant={activeIndex >= 0 ? `docs-search-option-${matches[activeIndex].id}` : undefined}
            placeholder="Search guides, functions, realms…"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
              if (listRef.current) listRef.current.scrollTop = 0
            }}
            onKeyDown={onInputKeyDown}
          />
          <button className="docs-search-close" type="button" onClick={closeSearch} aria-label="Close search">
            <kbd>Esc</kbd>
          </button>
        </div>

        {matches.length > 0 ? (
          <div ref={listRef} className="docs-search-results" id="docs-search-results" role="listbox" aria-label="Documentation sections">
            {matches.map((entry, index) => {
              const showGroup = terms.length === 0 && (index === 0 || matches[index - 1].chapter !== entry.chapter)
              return (
                <Fragment key={entry.id}>
                  {showGroup && (
                    <p className="docs-search-group" role="presentation">
                      {entry.chapter}
                    </p>
                  )}
                  <div
                    id={`docs-search-option-${entry.id}`}
                    className="docs-search-option"
                    role="option"
                    aria-selected={index === activeIndex}
                    onClick={() => selectEntry(entry)}
                    onPointerMove={() => {
                      if (activeIndex !== index) setActive(index)
                    }}
                  >
                    <strong>
                      <Highlighted text={entry.title} terms={terms} />
                    </strong>
                    {terms.length > 0 && (
                      <>
                        <span className="docs-search-chapter">{entry.chapter}</span>
                        <span className="docs-search-excerpt">
                          <Highlighted text={makeExcerpt(entry.body, terms)} terms={terms} />
                        </span>
                      </>
                    )}
                  </div>
                </Fragment>
              )
            })}
          </div>
        ) : (
          <p className="docs-search-empty" role="status">
            No sections match “{query.trim()}”.
          </p>
        )}
      </dialog>
    </>
  )
}
