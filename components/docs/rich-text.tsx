import Link from 'next/link'
import { Fragment, type ReactNode } from 'react'
import { Icon } from '@/components/ui'
import { inlineTokens, linkKind } from './inline'

/** A link from the docs text: an anchor on this page, a page of the app, or another site. */
export function DocLink({
  href,
  children,
  className,
  site = '',
}: {
  href: string
  children: ReactNode
  className?: string
  site?: string
}) {
  const kind = linkKind(href)
  if (kind === 'hash') return <a className={className} href={href}>{children}</a>
  if (kind === 'route') {
    if (site) return <a className={className} href={`${site}${href}`}>{children}</a>
    return <Link className={className} href={href}>{children}</Link>
  }
  return (
    <a className={`dx-ext${className ? ` ${className}` : ''}`} href={href} target="_blank" rel="noreferrer">
      {children}
      <Icon name="external" size={13} />
    </a>
  )
}

/** Code such as `treasury.RegisterPolicy` may wrap after a dot or a slash, never inside a name. */
function Code({ text }: { text: string }) {
  const parts = text.split(/(?<=[./])/)
  return (
    <code>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && <wbr />}
          {part}
        </Fragment>
      ))}
    </code>
  )
}

/** Renders one string of the docs' Markdown subset (see inline.ts). */
export function RichText({ text, site = '' }: { text: string; site?: string }) {
  return (
    <>
      {inlineTokens(text).map((token, index) => {
        switch (token.kind) {
          case 'text':
            return <Fragment key={index}>{token.text}</Fragment>
          case 'strong':
            return <strong key={index}>{token.text}</strong>
          case 'code':
            return <Code key={index} text={token.text} />
          case 'link':
            return (
              <DocLink key={index} href={token.href} site={site}>
                {token.code ? <Code text={token.text} /> : token.text}
              </DocLink>
            )
        }
      })}
    </>
  )
}
