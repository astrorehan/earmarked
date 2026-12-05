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

/**
 * Something stands between the reader and the program: Onyx not answering (warning), or a link that names no program
 * (info). It says what happened, what it means, and offers the next step.
 */
export function ProblemState({ tone, icon, title, children, actions }: {
  tone: 'warning' | 'info'
  icon: IconName
  title: string
  children: ReactNode
  actions?: ReactNode
}) {
  return (
    <div role="alert" className="problem-state" data-tone={tone}>
      <span className="problem-state-icon"><Icon name={icon} /></span>
      <div className="problem-state-copy">
        <p className="problem-state-title">{title}</p>
        <p>{children}</p>
        {actions && <div className="problem-state-actions">{actions}</div>}
      </div>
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
