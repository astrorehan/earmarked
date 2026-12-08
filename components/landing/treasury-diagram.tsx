'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { BrandImage, Icon, type IconName } from '@/components/ui'

type DiagramNode = {
  id: string
  label: string
  sub: string
  icon: IconName
  tone: string
  color: string
}

type Point = { x: number; y: number }

type BeamSpec = {
  id: string
  start: Point
  end: Point
  startColor: string
  endColor: string
  path: string
  delay: number
}

const treasuryColor = '#007a52'

const INPUTS: DiagramNode[] = [
  {
    id: 'sponsor',
    label: 'Donors',
    sub: 'Fund or earmark',
    icon: 'coins',
    tone: 'emerald',
    color: '#41ad7c',
  },
  {
    id: 'maintenance',
    label: 'Maintenance',
    sub: '2-of-3 quorum',
    icon: 'layers',
    tone: 'violet',
    color: '#7c4dff',
  },
  {
    id: 'reimbursements',
    label: 'Reimbursements',
    sub: 'Finance approver',
    icon: 'receipt',
    tone: 'amber',
    color: '#d98a2b',
  },
  {
    id: 'emergency',
    label: 'Emergency',
    sub: 'Guardian veto',
    icon: 'flash',
    tone: 'teal',
    color: '#299da9',
  },
]

const OUTPUTS: DiagramNode[] = [
  {
    id: 'milestones',
    label: 'Milestone claims',
    sub: 'After quorum',
    icon: 'badgeCheck',
    tone: 'violet',
    color: '#7c4dff',
  },
  {
    id: 'expenses',
    label: 'Approved payouts',
    sub: 'After sign-off',
    icon: 'wallet',
    tone: 'amber',
    color: '#e8ac46',
  },
  {
    id: 'floor',
    label: 'Protected floor',
    sub: 'Emergency access',
    icon: 'lock',
    tone: 'teal',
    color: '#299da9',
  },
  {
    id: 'refund',
    label: 'Donor refunds',
    sub: 'Leftovers, pro rata',
    icon: 'refresh',
    tone: 'emerald',
    color: '#41ad7c',
  },
]

function beamPath(start: Point, end: Point, vertical: boolean) {
  if (vertical) {
    const middle = (start.y + end.y) / 2
    return `M ${start.x} ${start.y} C ${start.x} ${middle}, ${end.x} ${middle}, ${end.x} ${end.y}`
  }

  const middle = (start.x + end.x) / 2
  return `M ${start.x} ${start.y} C ${middle} ${start.y}, ${middle} ${end.y}, ${end.x} ${end.y}`
}

export function TreasuryDiagram() {
  const uid = useId().replace(/:/g, '')
  const containerRef = useRef<HTMLDivElement>(null)
  const hubRef = useRef<HTMLDivElement>(null)
  const tileRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const [geometry, setGeometry] = useState<{ width: number; height: number; beams: BeamSpec[] }>()

  useEffect(() => {
    const container = containerRef.current
    const hub = hubRef.current
    if (!container || !hub) return

    const compute = () => {
      const bounds = container.getBoundingClientRect()
      const vertical = getComputedStyle(container).getPropertyValue('--diagram-flow').trim() === 'vertical'
      const center = (element: HTMLDivElement) => {
        const rect = element.getBoundingClientRect()
        return {
          x: rect.left - bounds.left + rect.width / 2,
          y: rect.top - bounds.top + rect.height / 2,
        }
      }
      const hubPoint = center(hub)
      const beams: BeamSpec[] = []

      for (const [index, item] of [...INPUTS, ...OUTPUTS].entries()) {
        const tile = tileRefs.current[item.id]
        if (!tile) continue
        const point = center(tile)
        const incoming = index < INPUTS.length
        const [start, end] = incoming ? [point, hubPoint] : [hubPoint, point]
        const [startColor, endColor] = incoming ? [item.color, treasuryColor] : [treasuryColor, item.color]
        beams.push({
          id: item.id,
          start,
          end,
          startColor,
          endColor,
          path: beamPath(start, end, vertical),
          delay: index * 0.45,
        })
      }

      setGeometry({ width: bounds.width, height: bounds.height, beams })
    }

    compute()
    const observer = new ResizeObserver(compute)
    observer.observe(container)
    for (const child of container.children) {
      if (child instanceof HTMLDivElement) observer.observe(child)
    }
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label="Donors fund the shared treasury or earmark money for one team. Maintenance uses a 2-of-3 quorum, Reimbursements use a finance approver, and Emergency uses a guardian veto. Treasury handles milestone claims, approved payouts, emergency access to the protected floor, and pro-rata refunds to donors."
      className="diagram-stage"
    >
      <div className="diagram-inputs">
        {INPUTS.map((item) => (
          <div key={item.id} className="diagram-node-wrap">
            <div
              ref={(node) => {
                tileRefs.current[item.id] = node
              }}
              className={`diagram-tile diagram-tile-${item.tone}`}
            >
              <Icon name={item.icon} size={22} />
            </div>
            <span className="diagram-node-label">
              <strong>{item.label}</strong>
              <small>{item.sub}</small>
            </span>
          </div>
        ))}
      </div>

      <div ref={hubRef} className="diagram-hub">
        <BrandImage brand="earmarked" size={48} />
        <span className="label-mono diagram-hub-caption">Shared Treasury</span>
      </div>

      <div className="diagram-outputs">
        {OUTPUTS.map((item) => (
          <div key={item.id} className="diagram-out-row">
            <div
              ref={(node) => {
                tileRefs.current[item.id] = node
              }}
              className={`diagram-tile diagram-tile-${item.tone}`}
            >
              <Icon name={item.icon} size={22} />
            </div>
            <span className="diagram-out-label">
              <strong>{item.label}</strong>
              <small>{item.sub}</small>
            </span>
          </div>
        ))}
      </div>

      {geometry && geometry.width > 0 && geometry.height > 0 && (
        <svg
          className="diagram-beams"
          width={geometry.width}
          height={geometry.height}
          viewBox={`0 0 ${geometry.width} ${geometry.height}`}
          fill="none"
          aria-hidden
        >
          <defs>
            {geometry.beams.map((beam) => (
              <linearGradient
                key={beam.id}
                id={`${uid}-${beam.id}`}
                gradientUnits="userSpaceOnUse"
                x1={beam.start.x}
                y1={beam.start.y}
                x2={beam.end.x}
                y2={beam.end.y}
              >
                <stop offset="0%" stopColor={beam.startColor} stopOpacity="0" />
                <stop offset="40%" stopColor={beam.startColor} stopOpacity="0.95" />
                <stop offset="70%" stopColor={beam.endColor} stopOpacity="0.95" />
                <stop offset="100%" stopColor={beam.endColor} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {geometry.beams.map((beam) => (
            <g key={beam.id}>
              <path
                d={beam.path}
                className="diagram-track"
                strokeWidth={1.65}
                strokeLinecap="round"
              />
              <path
                d={beam.path}
                className="diagram-pulse"
                stroke={`url(#${uid}-${beam.id})`}
                strokeWidth={2.2}
                strokeLinecap="round"
                pathLength={100}
                style={{ animationDelay: `${beam.delay}s` }}
              />
            </g>
          ))}
        </svg>
      )}
    </div>
  )
}
