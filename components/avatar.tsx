/** A small gnome drawn from an address, so the same person looks the same on every page. */

const HATS = ['#6f42c1', '#d9822b', '#0f8a5f', '#1a7f99', '#4b58cf', '#c93f6f', '#3f5d52', '#d9533f'] as const
const BEARDS = ['#f7f4ec', '#e4ddd0', '#f1c08f', '#cfd6de'] as const

function hash(text: string) {
  let value = 2166136261
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

/** The look of one address's gnome. Exported for the playground's named cast. */
export function gnomeLook(seed: string) {
  const value = hash(seed.trim().toLowerCase())
  return {
    hat: HATS[value % HATS.length],
    // The backdrop takes other bits than the hat, so two gnomes with one hat colour still differ.
    backdrop: HATS[(value >>> 14) % HATS.length],
    beard: BEARDS[(value >>> 4) % BEARDS.length],
    tilt: ((value >>> 8) % 3) - 1,
    happy: ((value >>> 11) & 1) === 1,
  }
}

export function Avatar({ address, size = 28, label, className = '' }: {
  address: string
  size?: number
  /** Names the person for screen readers when the avatar stands alone. */
  label?: string
  className?: string
}) {
  const { hat, backdrop, beard, tilt, happy } = gnomeLook(address)
  const tip = 20 + tilt * 5
  return (
    <svg
      className={`gnome-avatar ${className}`}
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <circle cx="20" cy="20" r="20" fill={backdrop} opacity="0.2" />
      <path d={`M10 31c0 5 4.5 8 10 8s10-3 10-8c0-4-2-7-4-9H14c-2 2-4 5-4 9Z`} fill={beard} />
      <ellipse cx="20" cy="22.5" rx="7.6" ry="5.6" fill="#f7dcc6" />
      {happy ? (
        <>
          <path d="M15.6 22.2q1.2-1.3 2.4 0M22 22.2q1.2-1.3 2.4 0" fill="none" stroke="#14221c" strokeWidth="1.2" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="16.8" cy="21.8" r="1.15" fill="#14221c" />
          <circle cx="23.2" cy="21.8" r="1.15" fill="#14221c" />
        </>
      )}
      <circle cx="20" cy="24.6" r="2.2" fill="#e79b8f" />
      <path d={`M${tip} 3.5C${tip - 1} 3.5 13 12 10.4 19.2c-.4 1.2.5 2.3 1.8 2.3h15.6c1.3 0 2.2-1.1 1.8-2.3C27 12 ${tip + 1} 3.5 ${tip} 3.5Z`} fill={hat} />
      <path d="M11.3 19.4h17.4" stroke="rgb(0 0 0 / 0.16)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}
