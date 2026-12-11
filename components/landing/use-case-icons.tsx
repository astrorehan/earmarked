/**
 * Icons drawn for the "Who it's for" section only. Each one is a thin wire with a spark: the part that stands for the
 * money (class "uc-spark") lights up together with the scene.
 */
import type { ReactNode } from 'react'

function Wire({ children, size = 22, viewBox = '0 0 24 24' }: { children: ReactNode; size?: number; viewBox?: string }) {
  return (
    <svg
      className="uc-wire"
      width={size}
      height={size}
      viewBox={viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.55}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      {children}
    </svg>
  )
}

/** A cup with the prize still inside. */
export function TrophyWire() {
  return (
    <Wire>
      <path d="M7.2 4.2h9.6v4.6a4.8 4.8 0 0 1-9.6 0Z" />
      <path d="M7.2 5.8H4.7c-.5 0-.8.4-.7.9.3 2.2 1.6 3.7 3.6 4M16.8 5.8h2.5c.5 0 .8.4.7.9-.3 2.2-1.6 3.7-3.6 4" />
      <path d="M12 13.6v2.9M9.6 16.5h4.8l.9 3.3H8.7Z" />
      <path className="uc-spark" d="m12 5.7.75 1.75L14.5 8.2l-1.75.75L12 10.7l-.75-1.75L9.5 8.2l1.75-.75Z" />
    </Wire>
  )
}

/** The shared jar with one coin resting in it. */
export function JarWire() {
  return (
    <Wire>
      <path d="M8.2 3.8h7.6M9 3.8v2.1c0 .5-.3.9-.7 1.2C6.8 8 6 9.5 6 11.3v5.9a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3v-5.9c0-1.8-.8-3.3-2.3-4.2-.4-.3-.7-.7-.7-1.2V3.8" />
      <circle className="uc-spark" cx="12" cy="14.6" r="2.7" />
      <path d="M8.7 10.2c.2-.5.5-.9.9-1.2" />
    </Wire>
  )
}

/** A trunk, one branch that merged back and one still open. */
export function BranchWire() {
  return (
    <Wire>
      <path d="M12 21V6.4M12 17.2c-3.7 0-5.4-1.5-5.4-3.7M6.6 10.5c0-1.5 1.7-2.6 5.4-2.6M12 14.5c3.3 0 5.2-1.2 5.2-3.6" />
      <path d="M9.5 21h5" />
      <circle className="uc-spark" cx="12" cy="4.4" r="1.9" />
      <circle className="uc-spark" cx="6.6" cy="12" r="1.5" />
      <circle className="uc-spark" cx="17.2" cy="9.4" r="1.5" />
    </Wire>
  )
}

/** The treasury hall with the coin between its columns. */
export function HallWire() {
  return (
    <Wire>
      <path d="M5.4 9.2a6.6 4.9 0 0 1 13.2 0M12 4.3V2.8M4.2 9.2h15.6M6.6 9.2v8M17.4 9.2v8M4.9 17.2h14.2M3.4 20.2h17.2" />
      <circle className="uc-spark" cx="12" cy="13.2" r="2.3" />
    </Wire>
  )
}

/** The arrow keeps a spark at its tail; it runs to the tip on hover. */
export function ArrowWire({ size = 18 }: { size?: number }) {
  return (
    <svg className="uc-arrow" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      <path d="M8.5 12H19.5M14.2 6.5l5.3 5.5-5.3 5.5" />
      <circle className="uc-arrow-spark" cx="4.2" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  )
}

/** One signature: a single pen stroke over its line. */
export function SignatureWire({ size = 18 }: { size?: number }) {
  return (
    <Wire size={size}>
      <path className="uc-ink" pathLength={1} d="M3.5 15.8c3.2-.8 5.8-8.6 8-8.6 2.1 0-1.4 8.1.6 8.1 1.7 0 2.1-3.2 3.7-3.2 1.3 0 .4 2.7 1.9 2.7 1 0 1.7-.6 2.8-1.5" />
      <path d="M3.5 19.5h17" opacity={0.45} />
    </Wire>
  )
}

/** One vote. The wick catches and the glass fills with light when it is cast. */
export function LanternPip({ on }: { on: boolean }) {
  return (
    <svg className="uc-pip" data-on={on || undefined} viewBox="0 0 18 22" width={14} height={17.1} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      <circle className="uc-pip-glow" cx="9" cy="13.4" r="8.5" stroke="none" />
      <path className="uc-pip-glass" d="M5.3 8.6h7.4v9.6H5.3Z" stroke="none" />
      <path d="M6.2 5.9a2.8 3.6 0 0 1 5.6 0" strokeWidth={1.3} />
      <path d="M4.2 8.6 6.4 6h5.2l2.2 2.6ZM3.9 18.9h10.2M5.3 8.6v10.1M12.7 8.6v10.1" strokeWidth={1.4} />
      <path className="uc-pip-flame" d="M9 10.4c1.4 1.6 2 2.6 2 3.7a2 2 0 0 1-4 0c0-1.1.6-2.1 2-3.7Z" stroke="none" />
    </svg>
  )
}
