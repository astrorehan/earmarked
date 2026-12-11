import { DocsPage } from '@/components/docs/page'
import { SITE_URL } from '@/lib/budget'

/** The docs as docs.earmarked.space serves them. */
export default function HostedDocs() {
  return <DocsPage site={SITE_URL} />
}
