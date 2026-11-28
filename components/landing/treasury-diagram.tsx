'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { BrandImage, Icon, type IconName } from '@/components/ui'

type BeamSpec = {
  id: string
  d: string
  from: string
  to: string
  delay: number
  duration: number
}

const INPUTS: {
  id: string
  label: string
  sub: string
  icon?: IconName
  brand?: 'gno-land' | 'adena'
  tone: string
  colorFrom: string
  colorTo: string
  curvature: number
}[] = [
  {
    id: 'sponsor',
    label: 'Sponsor',
    sub: 'Funds GNOT',
    brand: 'adena',
    tone: 'neutral',
    colorFrom: '#007a52',
    colorTo: '#72e0ad',
    curvature: -26,
  },
  {
    id: 'maintenance',
    label: 'Maintenance',
    sub: '2 of 3 votes',
    icon: 'layers',
    tone: 'violet',
    colorFrom: '#673ab7',
    colorTo: '#007a52',
    curvature: -12,
  },
  {
    id: 'reimbursements',
    label: 'Expenses',
    sub: '1 finance officer',
    icon: 'receipt',
    tone: 'amber',
    colorFrom: '#d98a2b',
    colorTo: '#007a52',
    curvature: 12,
  },
  {
    id: 'evidence',
    label: 'Evidence',
    sub: 'SHA-256 digest',
    icon: 'shieldKey',
    tone: 'emerald',
    colorFrom: '#15895f',
    colorTo: '#72e0ad',
    curvature: 26,
  },
]

const OUTPUTS: {
  id: string
  label: string
  sub: string
  icon: IconName
  tone: string
  colorFrom: string
  colorTo: string
  curvature: number
}[] = [
  {
    id: 'milestones',
    label: 'Milestone claims',
    sub: '600,000 ugnot',
    icon: 'badgeCheck',
    tone: 'violet',
    colorFrom: '#007a52',
    colorTo: '#7c4dff',
    curvature: 28,
  },
  {
    id: 'expenses',
    label: 'Expense payouts',
    sub: '300,000 ugnot',
    icon: 'wallet',
    tone: 'amber',
    colorFrom: '#007a52',
    colorTo: '#e8ac46',
    curvature: 0,
  },
  {
    id: 'refund',
    label: 'Sponsor refund',
    sub: '100,000 ugnot',
    icon: 'refresh',
    tone: 'emerald',
    colorFrom: '#007a52',
    colorTo: '#41ad7c',
    curvature: -28,
  },
]

export function TreasuryDiagram() {
  const uid = useId().replace(/:/g, '')
  const containerRef = useRef<HTMLDivElement>(null)
  const hubRef = useRef<HTMLDivElement>(null)
  const inputRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const outputRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [beams, setBeams] = useState<BeamSpec[]>([])

  useEffect(() => {
    const compute = () => {
      const container = containerRef.current
      const hub = hubRef.current
      if (!container || !hub) return

      const cRect = container.getBoundingClientRect()
      const hRect = hub.getBoundingClientRect()
      const hubX = hRect.left - cRect.left + hRect.width / 2
      const hubY = hRect.top - cRect.top + hRect.height / 2

      const next: BeamSpec[] = []

      INPUTS.forEach((item, index) => {
        const el = inputRefs.current[item.id]
        if (!el) return
        const r = el.getBoundingClientRect()
        const sx = r.left - cRect.left + r.width / 2
        const sy = r.top - cRect.top + r.height / 2
        const cx = (sx + hubX) / 2
        const cy = sy - item.curvature
        next.push({
          id: `in-${item.id}`,
          d: `M ${sx},${sy} Q ${cx},${cy} ${hubX},${hubY}`,
          from: item.colorFrom,
          to: item.colorTo,
          delay: index * 0.45,
          duration: 3.4,
        })
      })

      OUTPUTS.forEach((item, index) => {
        const el = outputRefs.current[item.id]
        if (!el) return
        const r = el.getBoundingClientRect()
        const ex = r.left - cRect.left + r.width / 2
        const ey = r.top - cRect.top + r.height / 2
        const cx = (hubX + ex) / 2
        const cy = hubY - item.curvature
        next.push({
          id: `out-${item.id}`,
          d: `M ${hubX},${hubY} Q ${cx},${cy} ${ex},${ey}`,
          from: item.colorFrom,
          to: item.colorTo,
          delay: 0.9 + index * 0.5,
          duration: 3.4,
        })
      })

      setSize({ width: cRect.width, height: cRect.height })
      setBeams(next)
    }

    compute()
    const observer = new ResizeObserver(compute)
    if (containerRef.current) observer.observe(containerRef.current)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label="Sponsor deposits, Maintenance milestones, Reimbursements expenses, and evidence commitments flow through one shared treasury into milestone claims, expense payouts, and sponsor refunds."
      className="diagram-stage"
    >
      <div className="diagram-inputs">
        {INPUTS.map((item) => (
          <div key={item.id} className="diagram-node-wrap">
            <div
              ref={(node) => {
                inputRefs.current[item.id] = node
              }}
              className={`diagram-tile diagram-tile-${item.tone}`}
              title={`${item.label} — ${item.sub}`}
            >
              {item.brand ? (
                <BrandImage brand={item.brand} size={26} />
              ) : (
                <Icon name={item.icon!} size={22} />
              )}
            </div>
            <span className="diagram-node-label">
              <strong>{item.label}</strong>
              <small>{item.sub}</small>
            </span>
          </div>
        ))}
      </div>

      <div className="diagram-spacer" aria-hidden />

      <div className="diagram-hub-col">
        <div ref={hubRef} className="diagram-hub">
          <BrandImage brand="shared-budget" size={50} />
        </div>
        <span className="label-mono diagram-hub-caption">Shared Treasury</span>
      </div>

      <div className="diagram-spacer" aria-hidden />

      <div className="diagram-outputs">
        {OUTPUTS.map((item) => (
          <div key={item.id} className="diagram-out-row">
            <div
              ref={(node) => {
                outputRefs.current[item.id] = node
              }}
              className={`diagram-tile diagram-tile-${item.tone}`}
              title={`${item.label} — ${item.sub}`}
            >
              <Icon name={item.icon} size={22} />
            </div>
            <span className="diagram-out-label">
              <strong>{item.label}</strong>
              <small className="mono">{item.sub}</small>
            </span>
          </div>
        ))}
      </div>

      {size.width > 0 && size.height > 0 && (
        <svg
          className="diagram-beams"
          width={size.width}
          height={size.height}
          viewBox={`0 0 ${size.width} ${size.height}`}
          fill="none"
          aria-hidden
        >
          <defs>
            {beams.map((beam) => (
              <linearGradient
                key={beam.id}
                id={`${uid}-${beam.id}`}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="0%"
              >
                <stop offset="0%" stopColor={beam.from} stopOpacity="0" />
                <stop offset="40%" stopColor={beam.from} stopOpacity="0.95" />
                <stop offset="70%" stopColor={beam.to} stopOpacity="0.95" />
                <stop offset="100%" stopColor={beam.to} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {beams.map((beam) => (
            <g key={beam.id}>
              <path
                d={beam.d}
                className="diagram-track"
                strokeWidth={1.65}
                strokeLinecap="round"
              />
              <path
                d={beam.d}
                className="diagram-pulse"
                stroke={`url(#${uid}-${beam.id})`}
                strokeWidth={2.2}
                strokeLinecap="round"
                pathLength={100}
                style={{
                  animationDelay: `${beam.delay}s`,
                  animationDuration: `${beam.duration}s`,
                }}
              />
            </g>
          ))}
        </svg>
      )}
    </div>
  )
}
