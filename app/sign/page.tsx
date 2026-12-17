import type { Metadata } from 'next'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { SignLink } from '@/components/sign/sign-link'
import './sign.css'

export const metadata: Metadata = {
  title: 'Sign transaction',
  description:
    'Inspect an unsigned Earmarked transaction prepared by your AI assistant and sign it with Adena on Gno.land.',
}

export const dynamic = 'force-static'

export default function SignPage() {
  return (
    <>
      <Header />
      <main id="main" className="sign-page">
        <SignLink />
      </main>
      <Footer />
    </>
  )
}
