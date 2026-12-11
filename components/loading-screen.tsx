import { EarmarkedMark } from './brand-mark'

/**
 * The animated Earmarked mark and a progress bar, in the place of a fund or a transaction that is not here yet.
 * A stored page never waits behind one: its content is already in the page.
 */
export function LoadingScreen({ label }: { label: string }) {
  return (
    <div className="loading-screen" role="status" aria-live="polite">
      <div className="loading-screen-inner">
        <div className="loading-mark-wrap" aria-hidden>
          <EarmarkedMark size={64} className="loading-mark" sheen />
        </div>
        <div className="loading-bar" aria-hidden>
          <span className="loading-bar-fill" />
        </div>
        <span className="sr-only">{label}</span>
      </div>
    </div>
  )
}
