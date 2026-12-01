import type { ReactNode } from 'react'
import { Icon, type IconName } from '@/components/ui'

export function Skeleton({ label, variant = 'list' }: {
  label: string
  variant?: 'list' | 'ledger' | 'policy' | 'chip'
}) {
  return (
    <div className="skeleton" data-variant={variant} role="status">
      <span className="sr-only">{label}</span>
      <span aria-hidden />
      {variant !== 'chip' && <><span aria-hidden /><span aria-hidden /></>}
    </div>
  )
}

export function EmptyState({ icon, title, children }: {
  icon: IconName
  title: string
  children?: ReactNode
}) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon"><Icon name={icon} /></span>
      <div>
        <p>{title}</p>
        {children}
      </div>
    </div>
  )
}
