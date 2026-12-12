import { Avatar } from '@/components/avatar'
import type { PolicyKind } from '@/lib/budget'

const marks = {
  vault: (
    <>
      <rect x="4" y="6" width="40" height="35" rx="7" fill="#dcf8eb" />
      <rect x="8" y="10" width="32" height="27" rx="4" fill="currentColor" />
      <path d="M7 15v4m0 9v4m29-12v7" strokeWidth="4" />
      <circle cx="21.5" cy="23.5" r="8" />
      <circle cx="21.5" cy="23.5" r="2.5" fill="#ffdf87" stroke="#ffdf87" />
      <path d="M21.5 16v5m-6.5 6 4-2m9 2-4-2" />
    </>
  ),
  trophy: (
    <>
      <path d="M12 11H5q0 15 12 15m19-15h7q0 15-12 15M24 30v8m-8 2h16" strokeWidth="4" />
      <path d="M11 6h26l-2 13q-2 12-11 12T13 19Z" fill="#fff3bd" />
      <path d="m24 10 2.3 5.4 5.7.6-4.3 4 1.2 5.6-4.9-3-4.9 3 1.2-5.6-4.3-4 5.7-.6Z" fill="currentColor" stroke="none" />
    </>
  ),
  crew: (
    <>
      <circle cx="14" cy="16" r="6" fill="#ffdb91" />
      <circle cx="34" cy="16" r="6" fill="#ffdb91" />
      <path d="M3 35v-3a11 9 0 0 1 22 0v3Zm20 0v-3a11 9 0 0 1 22 0v3Z" fill="#ffdb91" />
      <path d="M11 41v-5a13 11 0 0 1 26 0v5Z" fill="#fffdf3" stroke="currentColor" />
      <circle cx="24" cy="17" r="8" fill="#fffdf3" stroke="currentColor" />
    </>
  ),
  branch: (
    <>
      <path d="M13 14v20m1-6c0-10 21-4 21-15" strokeWidth="5" />
      <circle cx="13" cy="10" r="5" fill="currentColor" />
      <circle cx="13" cy="37" r="5" fill="currentColor" />
      <circle cx="35" cy="10" r="5" fill="#ffe39c" />
      <path d="M34 28q2 6 8 7-6 1-8 7-1-6-7-7 6-1 7-7Z" fill="#ffe39c" stroke="none" />
    </>
  ),
  hall: (
    <>
      <path d="M4 17 24 5l20 12Z" fill="#fff0bd" />
      <circle cx="24" cy="12" r="2" fill="currentColor" stroke="none" />
      <path d="M10 22v12m9-12v12m10-12v12m9-12v12M7 39h34" strokeWidth="4.5" />
    </>
  ),
  open_grants: (
    <>
      <path d="M24 34V22c0-9 7-15 18-15 0 12-6 18-18 18M24 28C14 28 7 24 6 14q15-1 18 14Z" fill="#cbffbd" />
      <path d="M8 36q16-5 32 0v4q-16 5-32 0Z" fill="#ffdf8e" />
    </>
  ),
  agent: (
    <>
      <path d="M24 6v7M4 22v8m40-8v8" strokeWidth="4" />
      <circle cx="24" cy="6" r="3" fill="#ffe296" />
      <rect x="8" y="13" width="32" height="26" rx="8" fill="#eef4ff" />
      <rect x="11" y="18" width="26" height="14" rx="6" stroke="none" fill="currentColor" />
      <path d="M19 24v3m10-3v3" strokeWidth="4" />
    </>
  ),
  maintenance: (
    <path d="M40 11a12 12 0 0 1-15 16L13 40a5 5 0 1 1-7-7l13-12A12 12 0 0 1 35 6l-8 8 5 5Z M11 35h.1" fill="#f8eeff" fillRule="evenodd" />
  ),
  reimbursements: (
    <>
      <path d="M10 42V6l5 3 5-3 4 3 4-3 5 3 5-3v36l-5-3-5 3-4-3-4 3-5-3Z" fill="#fffbdf" />
      <path d="M17 17h14m-14 7h14m-14 7h7" stroke="currentColor" />
    </>
  ),
  escalation: (
    <>
      <path d="m5 16 19-10 19 10-19 10Z" fill="#c5faff" />
      <path d="m6 25 18 9 18-9M6 33l18 9 18-9" strokeWidth="4" />
    </>
  ),
  optimistic: <path d="M28 4 8 27h14l-3 17 21-25H26Z" fill="#fff2b0" />,
  stipends: (
    <>
      <path d="M7 20A17 17 0 1 1 9 33M7 10v11h11M24 14v11l7 4" strokeWidth="4" />
      <circle cx="24" cy="25" r="2" fill="#ffe38f" />
    </>
  ),
  custom: <path d="M24 5 7 12v10q0 13 17 21 17-8 17-21V12Zm-8 18 6 6 11-12" strokeWidth="4" />,
}

export type CoinMark = keyof typeof marks

const colors: Record<CoinMark, string> = {
  vault: 'emerald', trophy: 'gold', crew: 'coral', branch: 'blue', hall: 'purple', agent: 'blue',
  maintenance: 'purple', reimbursements: 'gold', escalation: 'teal', open_grants: 'emerald',
  optimistic: 'coral', stipends: 'teal', custom: 'blue',
}

export function teamMark(lane: string, kind: PolicyKind): CoinMark {
  if (lane === 'agent' || lane === 'ai_agent') return 'agent'
  if (lane === 'prize') return 'trophy'
  return kind
}

export function Medallion(props: { mark: CoinMark } | { address: string }) {
  const mark = 'mark' in props ? props.mark : undefined
  return (
    <span className="medallion" data-metal={mark ? colors[mark] : 'pearl'} aria-hidden>
      <span className="medallion-face">
        {'address' in props ? <Avatar address={props.address} size={40} /> : (
          <svg viewBox="0 0 48 48" fill="none" stroke="#fffef4" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" focusable="false">
            {marks[props.mark]}
          </svg>
        )}
      </span>
    </span>
  )
}
