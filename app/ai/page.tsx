import type { Metadata } from 'next'
import Link from 'next/link'
import { CopyButton } from '@/components/ai/copy-button'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { Icon } from '@/components/ui'
import {
  AI_CAPABILITY_GROUPS,
  AI_CLIENTS,
  AI_EXAMPLE_PROMPTS,
  AI_SAFETY_POINTS,
  MCP_SERVER_URL,
} from '@/lib/ai-connect'
import './ai.css'

export const metadata: Metadata = {
  title: 'Connect your AI',
  description:
    'Connect Claude, ChatGPT, Gemini, Cursor, VS Code or Claude Code to Earmarked via MCP. Your AI reads funds and prepares unsigned transactions; you sign in Adena.',
}

export default function AiConnectPage() {
  return (
    <>
      <Header />
      <main id="main" className="ai-page">
        <div className="ai-container">
          <header className="ai-hero">
            <p className="ai-eyebrow label-mono">
              <Icon name="code" size={14} />
              Model Context Protocol · Gno.land mainnet
            </p>
            <h1 className="ai-title">Connect your AI</h1>
            <p className="ai-intro">
              Earmarked works with the AI you already use. Your AI reads funds, checks spending,
              verifies receipts and prepares transactions; you sign in Adena. No API keys, and
              nothing to install for chat apps.
            </p>
          </header>

          <section className="ai-endpoint" aria-labelledby="ai-endpoint-title">
            <span id="ai-endpoint-title" className="label-mono">
              Earmarked MCP server URL
            </span>
            <div className="ai-endpoint-row">
              <code className="ai-endpoint-url mono">{MCP_SERVER_URL}</code>
              <CopyButton
                value={MCP_SERVER_URL}
                label="Copy URL"
                ariaLabel="Copy Earmarked MCP server URL"
              />
            </div>
          </section>

          <section className="ai-section" aria-labelledby="ai-clients-title">
            <div className="ai-section-head">
              <h2 id="ai-clients-title">Setup by client</h2>
              <p>
                Add the server URL in your AI client, or run the local server for a bounded agent
                key.
              </p>
            </div>
            <div className="ai-clients">
              {AI_CLIENTS.map((client) => (
                <article
                  key={client.id}
                  id={client.id}
                  className="ai-client-card"
                  data-span={client.id === 'local' ? 'full' : undefined}
                >
                  <div className="ai-client-head">
                    <h3>{client.name}</h3>
                    <span className="ai-client-badge">{client.badge}</span>
                  </div>
                  <ol className="ai-client-steps">
                    {client.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                  {client.snippet && (
                    <div className="ai-snippet">
                      <div className="ai-snippet-bar">
                        <span className="label-mono">{client.snippetLabel ?? 'Configuration'}</span>
                        <CopyButton
                          value={client.snippet}
                          label="Copy"
                          ariaLabel={`Copy ${client.name} setup snippet`}
                        />
                      </div>
                      <pre className="ai-snippet-code">
                        <code>{client.snippet}</code>
                      </pre>
                    </div>
                  )}
                  <div className="ai-client-footer">
                    <a
                      className="ai-help-link"
                      href={client.helpUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {client.helpLabel}
                      <Icon name="external" size={14} />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="ai-section" aria-labelledby="ai-prompts-title">
            <div className="ai-section-head">
              <h2 id="ai-prompts-title">Example prompts</h2>
              <p>Copy a prompt into your AI chat once Earmarked is connected.</p>
            </div>
            <div className="ai-prompts">
              {AI_EXAMPLE_PROMPTS.map((item) => (
                <div key={item.id} className="ai-prompt-row">
                  <div className="ai-prompt-body">
                    <span className="label-mono">{item.category}</span>
                    <p className="ai-prompt-text">&ldquo;{item.text}&rdquo;</p>
                  </div>
                  <CopyButton
                    value={item.text}
                    label="Copy prompt"
                    ariaLabel={`Copy prompt: ${item.text}`}
                  />
                </div>
              ))}
            </div>
          </section>

          <section className="ai-section" aria-labelledby="ai-tools-title">
            <div className="ai-section-head">
              <h2 id="ai-tools-title">What your AI can use</h2>
              <p>
                Read tools check the chain directly. Prepare tools return unsigned Earmarked calls with a
                sign link that you inspect and sign in Adena.
              </p>
            </div>
            <div className="ai-cap-groups">
              {AI_CAPABILITY_GROUPS.map((group) => (
                <article key={group.id} className="ai-cap-card">
                  <h3>{group.title}</h3>
                  <p className="ai-cap-summary">{group.summary}</p>
                  <ul className="ai-cap-list">
                    {group.items.map((item) => (
                      <li key={item.name}>
                        <code className="ai-cap-name mono">{item.name}</code>
                        <span className="ai-cap-desc">{item.description}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </section>

          <section className="ai-safety" aria-labelledby="ai-safety-title">
            <div className="ai-safety-head">
              <Icon name="shield" size={20} />
              <h2 id="ai-safety-title">Safety</h2>
            </div>
            <ul className="ai-safety-list">
              {AI_SAFETY_POINTS.map((point) => (
                <li key={point}>
                  <Icon name="tick" size={16} />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <div className="ai-cta-row">
              <Link className="button" href="/treasury">
                Open treasury
                <Icon name="arrow" size={16} />
              </Link>
              <Link className="button button-outline" href="/check">
                Try spending check
              </Link>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
