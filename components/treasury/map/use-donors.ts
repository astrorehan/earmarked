import { useEffect, useState } from 'react'
import { hasEarmarks, programPolicies, type DonorListPage, type Program } from '@/lib/budget'
import { donorsQuery } from '@/lib/treasury-queries'
import { readTreasury } from '../read'

export function useMapDonors(program: Program, revision: number) {
  const buckets = [program.general, ...programPolicies(program).map((policy) => policy.earmark)]
  const queries = hasEarmarks(program.release)
    ? buckets.flatMap((bucket) => bucket?.donors ? [donorsQuery(program, bucket.earmark)] : []).join('|')
    : ''
  const [result, setResult] = useState<{ queries: string; pages: DonorListPage[]; failed: boolean }>()
  useEffect(() => {
    if (!queries) return
    const controller = new AbortController()
    const reads = queries.split('|').map((query) => readTreasury<DonorListPage>(query, controller.signal))
    void Promise.allSettled(reads).then((answers) => {
      if (controller.signal.aborted) return
      const pages = answers.flatMap((answer) => answer.status === 'fulfilled' ? [answer.value] : [])
      setResult({ queries, pages, failed: pages.length !== reads.length })
    })
    return () => controller.abort()
  }, [queries, revision])
  return result?.queries === queries ? result : { pages: [], failed: false }
}
