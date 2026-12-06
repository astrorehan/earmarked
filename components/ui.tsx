import {
  Alert02Icon,
  ArrowRight01Icon,
  ArrowUpRight01Icon,
  BankIcon,
  BookOpen01Icon,
  Cancel01Icon,
  CheckmarkBadge01Icon,
  CheckmarkCircle02Icon,
  ChevronDownIcon,
  ChevronRightIcon,
  Clock01Icon,
  CodeIcon,
  Coins01Icon,
  Copy01Icon,
  DashboardSquare01Icon,
  FileValidationIcon,
  FlashIcon,
  FlaskConicalIcon,
  Globe02Icon,
  Home01Icon,
  InboxIcon,
  InformationCircleIcon,
  Layers01Icon,
  LeftToRightListBulletIcon,
  LockKeyIcon,
  Menu01Icon,
  Moon02Icon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PlusSignIcon,
  ReceiptDollarIcon,
  RefreshIcon,
  Search01Icon,
  Settings01Icon,
  Shield01Icon,
  ShieldKeyIcon,
  Sun01Icon,
  Tick02Icon,
  UnfoldMoreIcon,
  UserIcon,
  UserMultiple02Icon,
  Wallet01Icon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import Image from 'next/image'
import { isLane, policyInfo, type PolicyKind, type PolicyLane } from '@/lib/budget'

const icons = {
  alert: Alert02Icon,
  arrow: ArrowRight01Icon,
  badgeCheck: CheckmarkBadge01Icon,
  bank: BankIcon,
  book: BookOpen01Icon,
  check: CheckmarkCircle02Icon,
  chevron: ChevronDownIcon,
  chevronRight: ChevronRightIcon,
  chevronUpDown: UnfoldMoreIcon,
  clock: Clock01Icon,
  close: Cancel01Icon,
  code: CodeIcon,
  coins: Coins01Icon,
  copy: Copy01Icon,
  dashboard: DashboardSquare01Icon,
  external: ArrowUpRight01Icon,
  fileCheck: FileValidationIcon,
  flash: FlashIcon,
  flask: FlaskConicalIcon,
  globe: Globe02Icon,
  home: Home01Icon,
  inbox: InboxIcon,
  info: InformationCircleIcon,
  layers: Layers01Icon,
  list: LeftToRightListBulletIcon,
  lock: LockKeyIcon,
  menu: Menu01Icon,
  moon: Moon02Icon,
  panelClose: PanelLeftCloseIcon,
  panelOpen: PanelLeftOpenIcon,
  plus: PlusSignIcon,
  receipt: ReceiptDollarIcon,
  refresh: RefreshIcon,
  search: Search01Icon,
  settings: Settings01Icon,
  shield: Shield01Icon,
  shieldKey: ShieldKeyIcon,
  sun: Sun01Icon,
  tick: Tick02Icon,
  user: UserIcon,
  users: UserMultiple02Icon,
  wallet: Wallet01Icon,
}

export type IconName = keyof typeof icons

export function Icon({
  name,
  size = 18,
  strokeWidth = 1.65,
  className,
}: {
  name: IconName
  size?: number
  strokeWidth?: number
  className?: string
}) {
  return (
    <HugeiconsIcon
      icon={icons[name]}
      size={size}
      strokeWidth={strokeWidth}
      className={className}
      aria-hidden
    />
  )
}

const STANDARD_POLICY_LANES = new Set(['maintenance', 'reimbursements', 'optimistic', 'emergency', 'custom'])

const KIND_TILE_ICONS: Record<PolicyKind, IconName> = {
  maintenance: 'layers',
  reimbursements: 'receipt',
  optimistic: 'flash',
  custom: 'shield',
}

const KNOWN_LANE_TILES: Record<string, { color: string; icon: IconName }> = {
  security: { color: 'teal', icon: 'shieldKey' },
  grants: { color: 'indigo', icon: 'coins' },
  events: { color: 'rose', icon: 'globe' },
  ops: { color: 'slate', icon: 'settings' },
  operations: { color: 'slate', icon: 'settings' },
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
    <Image
      src={`/brand/${brand}.svg`}
      alt=""
      width={size}
      height={size}
      className="brand-image"
      unoptimized
    />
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
