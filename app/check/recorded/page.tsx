import { RecordedCheckPage } from '@/components/check/page'
import { parseRecordedCheck } from '@/components/check/recorded'

/** What /check shows without a query. It is the same for everyone, so it is stored. */
export default function CheckPage() {
  return <RecordedCheckPage check={parseRecordedCheck({})} />
}
