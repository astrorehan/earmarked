import type { Cursor, Program, Release, Reservation } from './budget'

/**
 * The question each view asks /api/treasury. An answer is kept under its question, so whoever asks ahead of time and
 * whoever shows the answer have to ask in the same words.
 */
type ProgramRef = Pick<Program, 'id' | 'release'>

export function fundQuery({ id, release }: ProgramRef) {
  return `program=${id}&release=${release}&roles=1`
}

export function policyQuery({ id, release }: ProgramRef, lane: string) {
  return `view=policy&release=${release}&program=${id}&lane=${lane}`
}

export function itemQuery({ id, release }: ProgramRef, item: Pick<Reservation, 'lane' | 'id'>) {
  return `view=item&release=${release}&program=${id}&lane=${item.lane}&item=${item.id}`
}

export function historyQuery({ id, release }: ProgramRef, cursor?: Cursor) {
  return `view=history&release=${release}&program=${id}${cursor ? `&height=${cursor.height}&index=${cursor.index}` : ''}`
}

export function periodQuery({ id, release }: ProgramRef, period: string) {
  return `view=period&release=${release}&program=${id}&period=${period}`
}

export function donorsQuery({ id, release }: ProgramRef, earmark = '', offset = 0) {
  return `view=donors&release=${release}&program=${id}&earmark=${encodeURIComponent(earmark)}&offset=${offset}`
}

export function directoryQuery(release: Release) {
  return `view=directory&release=${release}`
}

export function inboxQuery(release: Release, address: string, program?: string) {
  return `view=inbox&release=${release}&address=${address}${program ? `&program=${program}` : ''}`
}

export function proofQuery(hash: string, release: Release) {
  return `view=proof&hash=${hash}&release=${release}`
}
