import {
  ArrowRight01Icon,
  ArrowUpRight01Icon,
  BankIcon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  ChevronDownIcon,
  Copy01Icon,
  InformationCircleIcon,
  Layers01Icon,
  Moon02Icon,
  PlusSignIcon,
  ReceiptDollarIcon,
  RefreshIcon,
  Settings01Icon,
  Shield01Icon,
  Sun01Icon,
  UserMultiple02Icon,
  Wallet01Icon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import Image from 'next/image'
import { POLICIES, type Lane } from '@/lib/budget'

const icons = {
  arrow: ArrowRight01Icon,
  external: ArrowUpRight01Icon,
  close: Cancel01Icon,
  check: CheckmarkCircle02Icon,
  chevron: ChevronDownIcon,
  copy: Copy01Icon,
  info: InformationCircleIcon,
  layers: Layers01Icon,
  moon: Moon02Icon,
  plus: PlusSignIcon,
  receipt: ReceiptDollarIcon,
  refresh: RefreshIcon,
  settings: Settings01Icon,
  shield: Shield01Icon,
  sun: Sun01Icon,
  users: UserMultiple02Icon,
  wallet: Wallet01Icon,
  bank: BankIcon,
}

type IconName = keyof typeof icons

export function Icon({
  name,
  size = 18,
  className,
}: {
  name: IconName
  size?: number
  className?: string
}) {
  return (
    <HugeiconsIcon
      icon={icons[name]}
      size={size}
      strokeWidth={1.65}
      className={className}
      aria-hidden
    />
  )
}

export function PolicyTile({ lane }: { lane: Lane }) {
  return (
    <span className={`candy-tile candy-${POLICIES[lane].color}`}>
      <Icon name={lane === 'maintenance' ? 'layers' : 'receipt'} />
    </span>
  )
}

export function BrandImage({
  brand,
  size = 26,
}: {
  brand: 'shared-budget' | 'gno-land' | 'adena'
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
