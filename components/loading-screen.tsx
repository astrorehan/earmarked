import { EarmarkedMark } from './brand-mark'

/**
 * Minimal brand loading screen: animated Earmarked icon and a sleek progress bar.
 * Used for Next.js route loading (`app/loading.tsx`), workspace fallbacks, and initial boot.
 */
export function LoadingScreen({
  label = 'Loading Earmarked…',
  inline = false,
}: {
  label?: string
  inline?: boolean
}) {
  return (
    <div className={`loading-screen${inline ? ' loading-screen-inline' : ''}`} role="status" aria-live="polite">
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
