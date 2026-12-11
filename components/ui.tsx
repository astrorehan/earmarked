import { isLane, policyInfo, type PolicyKind, type PolicyLane } from '@/lib/budget'
import { ICON_PATHS } from './icon-paths'

export type IconName = keyof typeof ICON_PATHS

export function Icon({
  name,
  size = 18,
  strokeWidth = 1.65,
  color,
  className,
}: {
  name: IconName
  size?: number
  strokeWidth?: number
  color?: string
  className?: string
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      color={color}
      className={className}
      aria-hidden
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  )
}

const STANDARD_POLICY_LANES = new Set(['maintenance', 'reimbursements', 'optimistic', 'emergency', 'escalation', 'open_grants', 'stipends', 'custom'])

const KIND_TILE_ICONS: Record<PolicyKind, IconName> = {
  maintenance: 'layers',
  reimbursements: 'receipt',
  optimistic: 'flash',
  escalation: 'checklist',
  open_grants: 'handCoins',
  stipends: 'clock',
  custom: 'shield',
}

const KNOWN_LANE_TILES: Record<string, { color: string; icon: IconName }> = {
  security: { color: 'teal', icon: 'shieldKey' },
  grants: { color: 'indigo', icon: 'coins' },
  events: { color: 'rose', icon: 'globe' },
  ops: { color: 'slate', icon: 'settings' },
  operations: { color: 'slate', icon: 'settings' },
  // Team names the setup templates use, drawn like the rule behind them.
  applications: { color: 'indigo', icon: 'handCoins' },
  milestones: { color: 'violet', icon: 'layers' },
  expenses: { color: 'amber', icon: 'receipt' },
  prize: { color: 'teal', icon: 'clock' },
}

const FALLBACK_TILE_COLORS = ['teal', 'indigo', 'rose', 'slate', 'ink'] as const
const FALLBACK_TILE_ICONS: readonly IconName[] = ['shield', 'coins', 'globe', 'flask', 'code', 'settings']

function hashPolicyLane(name: string) {
  let hash = 2166136261
  for (let i = 0; i < name.length; i++) {
    hash ^= name.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** The tile colour and icon for a team: the kind's look for standard lanes, a stable distinct one otherwise. */
export function policyTile(lane: PolicyLane, kind: PolicyKind = isLane(lane) ? lane : 'custom'): { color: string; icon: IconName } {
  const normalized = lane.trim().toLowerCase()
  if (STANDARD_POLICY_LANES.has(normalized)) return { color: policyInfo(lane, kind).color, icon: KIND_TILE_ICONS[kind] }
  if (Object.hasOwn(KNOWN_LANE_TILES, normalized)) return KNOWN_LANE_TILES[normalized]
  const hash = hashPolicyLane(normalized)
  return {
    color: FALLBACK_TILE_COLORS[hash % FALLBACK_TILE_COLORS.length],
    icon: FALLBACK_TILE_ICONS[hash % FALLBACK_TILE_ICONS.length],
  }
}

export function PolicyTile({ lane, kind = isLane(lane) ? lane : 'custom' }: { lane: PolicyLane; kind?: PolicyKind }) {
  const { color, icon } = policyTile(lane, kind)
  return (
    <span className={`candy-tile candy-${color}`}>
      <Icon name={icon} />
    </span>
  )
}

export function BrandImage({
  brand,
  size = 26,
}: {
  brand: 'earmarked' | 'gno-land' | 'adena'
  size?: number
}) {
  return (
    <img src={`/brand/${brand}.svg`} alt="" width={size} height={size} className="brand-image" decoding="async" />
  )
}

export function Status({
  children,
  tone = 'muted',
}: {
  children: React.ReactNode
  tone?: 'muted' | 'green' | 'violet' | 'amber' | 'red'
}) {
  return (
    <span className={`status status-${tone}`}>
      <span aria-hidden />
      {children}
    </span>
  )
}
