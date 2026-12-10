import {
  Alert02Icon,
  ArrowRight01Icon,
  ArrowUpRight01Icon,
  BankIcon,
  BookOpen01Icon,
  Cancel01Icon,
  CheckmarkBadge01Icon,
  CheckListIcon,
  CheckmarkCircle02Icon,
  ChevronDownIcon,
  ChevronRightIcon,
  Clock01Icon,
  CodeIcon,
  Coins01Icon,
  Copy01Icon,
  Delete02Icon,
  Download04Icon,
  DashboardSquare01Icon,
  FileEditIcon,
  FileValidationIcon,
  FlashIcon,
  FlaskConicalIcon,
  Globe02Icon,
  Home01Icon,
  HandCoinsIcon,
  InboxIcon,
  InformationCircleIcon,
  Layers01Icon,
  KanbanIcon,
  LeftToRightListBulletIcon,
  Link01Icon,
  LockKeyIcon,
  Menu01Icon,
  Moon02Icon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PlayIcon,
  PlusSignIcon,
  ReceiptDollarIcon,
  RefreshIcon,
  Search01Icon,
  SafeIcon,
  Settings01Icon,
  Share08Icon,
  Shield01Icon,
  ShieldKeyIcon,
  Sun01Icon,
  Table01Icon,
  Tick02Icon,
  UnfoldMoreIcon,
  Upload04Icon,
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
  checklist: CheckListIcon,
  chevron: ChevronDownIcon,
  chevronRight: ChevronRightIcon,
  chevronUpDown: UnfoldMoreIcon,
  clock: Clock01Icon,
  close: Cancel01Icon,
  code: CodeIcon,
  coins: Coins01Icon,
  copy: Copy01Icon,
  dashboard: DashboardSquare01Icon,
  download: Download04Icon,
  edit: FileEditIcon,
  external: ArrowUpRight01Icon,
  fileCheck: FileValidationIcon,
  flash: FlashIcon,
  flask: FlaskConicalIcon,
  globe: Globe02Icon,
  handCoins: HandCoinsIcon,
  home: Home01Icon,
  inbox: InboxIcon,
  info: InformationCircleIcon,
  kanban: KanbanIcon,
  layers: Layers01Icon,
  link: Link01Icon,
  list: LeftToRightListBulletIcon,
  lock: LockKeyIcon,
  menu: Menu01Icon,
  moon: Moon02Icon,
  panelClose: PanelLeftCloseIcon,
  panelOpen: PanelLeftOpenIcon,
  play: PlayIcon,
  plus: PlusSignIcon,
  receipt: ReceiptDollarIcon,
  refresh: RefreshIcon,
  safe: SafeIcon,
  search: Search01Icon,
  settings: Settings01Icon,
  share: Share08Icon,
  shield: Shield01Icon,
  shieldKey: ShieldKeyIcon,
  sun: Sun01Icon,
  table: Table01Icon,
  trash: Delete02Icon,
  tick: Tick02Icon,
  upload: Upload04Icon,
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
