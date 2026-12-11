import { RecordedCheckPage } from '@/components/check/page'
import { parseRecordedCheck } from '@/components/check/recorded'

/** What /check shows for a shared link, so its verdict is in the HTML. */
export default async function SharedCheckPage({ searchParams }: PageProps<'/check/shared'>) {
  return <RecordedCheckPage check={parseRecordedCheck(await searchParams)} />
}
