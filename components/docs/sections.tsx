// The docs page's static parts: why Earmarked exists in one sentence, the contents, and the way out at the end.
import Link from 'next/link'
import { EarmarkedMark } from '@/components/brand-mark'
import { BrandImage, Icon } from '@/components/ui'
import { REPO_URL } from '@/lib/budget'
import { CHAPTERS } from './chapters'

/** Why Earmarked exists, with the chain and the lanes as small inline pills. The last clause is the promise. */
export function StoryLine() {
  return (
    <section className="docs-story below-fold" aria-labelledby="story-title">
      <p className="docs-kicker" id="story-title">/ Why it exists</p>
      <p className="docs-story-line">
        Open-source teams split one grant between maintainers, expenses, operations and emergencies. On{' '}
        <span className="docs-nobr">
          <span className="docs-pill"><BrandImage brand="gno-land" size={20} />Gno.land</span>,
        </span>{' '}
        <span className="docs-pill"><EarmarkedMark size={20} />Earmarked</span> lets{' '}
        <span className="docs-pill docs-pill-violet"><Icon name="layers" size={18} />Maintenance</span>,{' '}
        <span className="docs-pill docs-pill-amber"><Icon name="receipt" size={18} />Reimbursements</span>,{' '}
        <span className="docs-pill docs-pill-teal"><Icon name="shield" size={18} />Escalation</span> and{' '}
        <span className="docs-pill docs-pill-teal"><Icon name="flash" size={18} />Emergency</span> draw on donor-restricted earmarks and one shared general pool,{' '}
        <span className="docs-story-muted">while a reserve floor protects general funds and every donor redeems unspent money pro rata.</span>
      </p>
    </section>
  )
}

/** The five parts of the reader, each with its sections. The intro stays in view on wide screens. */
export function Contents() {
  return (
    <section className="docs-contents below-fold" aria-labelledby="contents-title">
      <div className="docs-contents-intro">
        <p className="docs-kicker">/ Contents</p>
        <h2 className="docs-heading" id="contents-title">{CHAPTERS.length} parts. Start anywhere.</h2>
        <p>
          The guide, how the contracts fit together, the four policies, the safety rules, the MCP server and the
          on-chain evidence are all on this page. Search them below, or copy any part as Markdown.
        </p>
        <a className="docs-quicklink" href="#reader">
          Jump to the reader <Icon name="arrow" size={16} />
        </a>
      </div>

      <ol className="docs-contents-list">
        {CHAPTERS.map((chapter) => (
          <li key={chapter.id} className="docs-part">
            <a className="docs-part-head" href={`#part-${chapter.id}`}>
              <span className="docs-part-num">{chapter.num}</span>
              <span className="docs-part-title">{chapter.title}</span>
              <span className="docs-part-count">{chapter.sections.length} sections</span>
              <span className="docs-part-desc">{chapter.blurb}</span>
            </a>
            <ul className="docs-part-links" aria-label={`${chapter.title} sections`}>
              {chapter.sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`}>{section.title}</a>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** The way out of the docs: open a real treasury, rehearse in the sandbox, or read the code. */
export function TryIt({ site = '' }: { site?: string }) {
  return (
    <section className="docs-try below-fold" aria-labelledby="try-title">
      <div className="docs-try-glow" aria-hidden />
      <div className="docs-try-copy">
        <p className="docs-kicker">/ Try it</p>
        <h2 className="docs-heading" id="try-title">Open a treasury on Gno.land, or rehearse one first.</h2>
        <p>
          Reading needs no wallet. Creating a program needs Adena: real GNOT on mainnet, or free test GNOT from the faucet
          on the Onyx testnet. The sandbox runs every workflow in your browser.
        </p>
      </div>
      <div className="docs-try-buttons">
        {site ? (
          <>
            <a href={`${site}/treasury`} className="button button-large button-pill fx-shine fx-arrow docs-try-primary">
              Open the treasury <Icon name="arrow" />
            </a>
            <a href={`${site}/treasury/playground`} className="button button-large button-pill button-outline pill-fx">
              Try the sandbox
            </a>
          </>
        ) : (
          <>
            <Link href="/treasury" className="button button-large button-pill fx-shine fx-arrow docs-try-primary">
              Open the treasury <Icon name="arrow" />
            </Link>
            <Link href="/treasury/playground" className="button button-large button-pill button-outline pill-fx">
              Try the sandbox
            </Link>
          </>
        )}
        <a href={REPO_URL} className="button button-large button-pill docs-try-ghost fx-external" target="_blank" rel="noreferrer">
          GitHub <Icon name="external" size={16} />
        </a>
      </div>
    </section>
  )
}
