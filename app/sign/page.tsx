import type { Metadata } from 'next'
import Link from 'next/link'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { parseSignRecord, type RawSearchParams } from '@/components/sign/helpers'
import { SignBatchWorkbench, SignWorkbench } from '@/components/sign/sign-workbench'
import { Icon } from '@/components/ui'
import './sign.css'

export const metadata: Metadata = {
  title: 'Sign transaction',
  description:
    'Inspect an unsigned Earmarked transaction prepared by your AI assistant and sign it with Adena on Onyx.',
}

export default async function SignPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>
}) {
  const parsed = parseSignRecord(await searchParams)

  return (
    <>
      <Header />
      <main id="main" className="sign-page">
        {parsed.ok ? (
          parsed.kind === 'batch' ? (
            <SignBatchWorkbench batch={parsed.batch} />
          ) : (
            <SignWorkbench request={parsed.request} />
          )
        ) : (
          <div className="sign-container">
            <section className="sign-invalid" aria-labelledby="sign-invalid-title">
              <div className="sign-invalid-head">
                <span className="sign-invalid-icon" aria-hidden>
                  <Icon name="alert" size={20} />
                </span>
                <div>
                  <h1 id="sign-invalid-title">This link can&apos;t be signed</h1>
                  <p className="sign-sub">
                    The sign page only accepts valid release 5 and 6 Earmarked transaction links.
                  </p>
                </div>
              </div>
              <p className="sign-invalid-message" role="alert">
                {parsed.error}
              </p>
              <div className="sign-invalid-links">
                <Link className="button" href="/treasury">
                  Open treasury
                  <Icon name="arrow" size={16} />
                </Link>
                <Link className="button button-outline" href="/ai">
                  Connect your AI
                </Link>
              </div>
            </section>
          </div>
        )}
      </main>
      <Footer />
    </>
  )
}
