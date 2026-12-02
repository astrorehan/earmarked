import Link from 'next/link'
import { ADENA_URL, CURRENT_RELEASE, EXPLORER_URL, FAUCET_URL, explorerPath, realms } from '@/lib/budget'
import { BrandImage, Icon } from './ui'

export function Footer() {
  return (
    <footer className="site-footer wrap">
      <div>
        <Link className="brand" href="/">
          <BrandImage brand="shared-budget" size={32} />
          <span>Shared Budget</span>
        </Link>
        <p>A composable treasury for open-source work on Gno.land.</p>
      </div>
      <div className="footer-links">
        <div>
          <p className="label-mono">/ Product</p>
          <Link href="/treasury">Treasury</Link>
          <Link href="/#how">How it works</Link>
          <Link href="/#guarantees">Guarantees</Link>
          <Link href="/#faq">FAQ</Link>
        </div>
        <div>
          <p className="label-mono">/ Onyx testnet</p>
          <a href={explorerPath(realms(CURRENT_RELEASE).treasury)}>
            Treasury v{CURRENT_RELEASE} realm <Icon name="external" size={13} />
          </a>
          <a href={EXPLORER_URL}>
            Onyx explorer <Icon name="external" size={13} />
          </a>
          <a href={FAUCET_URL}>
            Gno Faucet <Icon name="external" size={13} />
          </a>
        </div>
        <div>
          <p className="label-mono">/ Built on</p>
          <a href="https://gno.land/">
            Gno.land <Icon name="external" size={13} />
          </a>
          <a href={ADENA_URL}>
            Adena <Icon name="external" size={13} />
          </a>
        </div>
      </div>
    </footer>
  )
}
