import {
  Alert02Icon,
  ArrowRight01Icon,
  ArrowUpRight01Icon,
  BankIcon,
  Cancel01Icon,
  CheckmarkBadge01Icon,
  CheckmarkCircle02Icon,
  ChevronDownIcon,
  Clock01Icon,
  CodeIcon,
  Coins01Icon,
  Copy01Icon,
  FileValidationIcon,
  FlashIcon,
  Globe02Icon,
  InformationCircleIcon,
  Layers01Icon,
  LeftToRightListBulletIcon,
  LockKeyIcon,
  Moon02Icon,
  PlusSignIcon,
  ReceiptDollarIcon,
  RefreshIcon,
  Search01Icon,
  Settings01Icon,
  Shield01Icon,
  ShieldKeyIcon,
  Sun01Icon,
  Tick02Icon,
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
  check: CheckmarkCircle02Icon,
  chevron: ChevronDownIcon,
  clock: Clock01Icon,
  close: Cancel01Icon,
  code: CodeIcon,
  coins: Coins01Icon,
  copy: Copy01Icon,
  external: ArrowUpRight01Icon,
  fileCheck: FileValidationIcon,
  flash: FlashIcon,
  globe: Globe02Icon,
  info: InformationCircleIcon,
  layers: Layers01Icon,
  list: LeftToRightListBulletIcon,
  lock: LockKeyIcon,
  moon: Moon02Icon,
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

export function PolicyTile({ lane, kind = isLane(lane) ? lane : 'custom' }: { lane: PolicyLane; kind?: PolicyKind }) {
  const icon = { maintenance: 'layers', reimbursements: 'receipt', optimistic: 'flash', custom: 'shield' } as const
  return (
    <span className={`candy-tile candy-${policyInfo(lane, kind).color}`}>
      <Icon name={icon[kind]} />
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
