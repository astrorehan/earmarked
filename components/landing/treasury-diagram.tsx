'use client'

// "Every team's rules, one shared balance": four lanes pass through one treasury. One lane at a time lights up, coins
// first run in and then out, and pointing at a lane holds it. Without motion every lane is simply lit.
import { Fragment, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { BrandImage, Icon, type IconName } from '@/components/ui'
import './treasury-diagram.css'

type Stop = { label: string; sub: string; icon: IconName }
type Lane = { id: string; color: string; in: Stop; out: Stop }
type Point = { x: number; y: number }
type Stream = { id: string; lane: number; side: 'in' | 'out'; path: string; start: Point; end: Point }

const TREASURY_COLOR = '#1fb57b'
/** One lane's turn: coins in, the balance answers, coins out, a short rest. */
const TURN_MS = 4200
/** When each coin sets off, in milliseconds into the turn. */
const COINS = { in: [60, 250, 440], out: [1560, 1750] } as const

const LANES: readonly Lane[] = [
  {
    id: 'donors',
    color: '#35c48a',
    in: { label: 'Donors', sub: 'Fund or earmark', icon: 'coins' },
    out: { label: 'Donor refunds', sub: 'Leftovers, pro rata', icon: 'refresh' },
  },
  {
    id: 'maintenance',
    color: '#8a63ff',
    in: { label: 'Maintenance', sub: '2-of-3 quorum', icon: 'layers' },
    out: { label: 'Milestone claims', sub: 'After quorum', icon: 'badgeCheck' },
  },
  {
    id: 'reimbursements',
    color: '#e89a35',
    in: { label: 'Reimbursements', sub: 'Finance approver', icon: 'receipt' },
    out: { label: 'Approved payouts', sub: 'After sign-off', icon: 'wallet' },
  },
  {
    id: 'emergency',
    color: '#29adbb',
    in: { label: 'Emergency', sub: 'Guardian veto', icon: 'flash' },
    out: { label: 'Protected floor', sub: 'Emergency access', icon: 'lock' },
  },
]

/** Wide: a curve from the tile to the treasury. Narrow: into the middle, then along one shared spine. */
function streamPath(tile: Point, hub: Point, side: 'in' | 'out', vertical: boolean) {
  const n = (value: number) => Math.round(value * 10) / 10
  if (vertical) {
    const turn = Math.sign(hub.x - tile.x) * Math.min(14, Math.abs(hub.x - tile.x))
    const down = side === 'in' ? 14 : -14
    return side === 'in'
      ? `M${n(tile.x)} ${n(tile.y)}L${n(hub.x - turn)} ${n(tile.y)}Q${n(hub.x)} ${n(tile.y)} ${n(hub.x)} ${n(tile.y + down)}L${n(hub.x)} ${n(hub.y)}`
      : `M${n(hub.x)} ${n(hub.y)}L${n(hub.x)} ${n(tile.y + down)}Q${n(hub.x)} ${n(tile.y)} ${n(hub.x - turn)} ${n(tile.y)}L${n(tile.x)} ${n(tile.y)}`
  }
  const [start, end] = side === 'in' ? [tile, hub] : [hub, tile]
  const middle = n((start.x + end.x) / 2)
  return `M${n(start.x)} ${n(start.y)}C${middle} ${n(start.y)} ${middle} ${n(end.y)} ${n(end.x)} ${n(end.y)}`
}

/** Lanes take turns while the diagram is on screen; a held lane repeats its own turn. */
function useTurns(stage: { current: HTMLElement | null }) {
  const [turn, setTurn] = useState({ lane: -1, count: 0 })
  const hold = useRef<(lane: number) => void>(() => undefined)

  useEffect(() => {
    const element = stage.current
    if (!element || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timer = 0
    let held = -1
    let visible = false

    const step = () => setTurn(({ lane, count }) => ({ lane: held >= 0 ? held : (lane + 1) % LANES.length, count: count + 1 }))
    const start = () => {
      window.clearInterval(timer)
      step()
      timer = window.setInterval(step, TURN_MS)
    }
    hold.current = (lane) => {
      if (lane === held) return
      held = lane
      if (visible && lane >= 0) start()
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting === visible) return
        visible = entry.isIntersecting
        if (visible) start()
        else window.clearInterval(timer)
      },
      { threshold: 0.35 },
    )
    observer.observe(element)
    return () => {
      observer.disconnect()
      window.clearInterval(timer)
      hold.current = () => undefined
    }
  }, [stage])

  return { ...turn, hold }
}

export function TreasuryDiagram() {
  const uid = useId().replace(/:/g, '')
  const stageRef = useRef<HTMLDivElement>(null)
  const hubRef = useRef<HTMLDivElement>(null)
  const tiles = useRef<Record<string, HTMLSpanElement | null>>({})
  const [geometry, setGeometry] = useState<{ width: number; height: number; streams: Stream[] }>()
  const { lane: active, count, hold } = useTurns(stageRef)

  useEffect(() => {
    const stage = stageRef.current
    const hub = hubRef.current
    if (!stage || !hub) return

    const measure = () => {
      const bounds = stage.getBoundingClientRect()
      const vertical = getComputedStyle(stage).getPropertyValue('--diagram-flow').trim() === 'vertical'
      const center = (element: Element) => {
        const rect = element.getBoundingClientRect()
        return { x: rect.left - bounds.left + rect.width / 2, y: rect.top - bounds.top + rect.height / 2 }
      }
      const middle = center(hub)
      const streams: Stream[] = []
      LANES.forEach(({ id }, lane) => {
        for (const side of ['in', 'out'] as const) {
          const tile = tiles.current[`${id}-${side}`]
          if (!tile) continue
          const point = center(tile)
          const [start, end] = side === 'in' ? [point, middle] : [middle, point]
          streams.push({ id: `${id}-${side}`, lane, side, start, end, path: streamPath(point, middle, side, vertical) })
        }
      })
      setGeometry({ width: bounds.width, height: bounds.height, streams })
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    for (const child of stage.children) if (child instanceof HTMLDivElement) observer.observe(child)
    return () => observer.disconnect()
  }, [])

  const side = (name: 'in' | 'out') => (
    <div className={`diagram-side diagram-side-${name}`}>
      {LANES.map((lane, index) => (
        <div
          key={lane.id}
          className="diagram-node"
          data-active={active === index || undefined}
          style={{ '--tone': lane.color } as CSSProperties}
          onPointerEnter={() => hold.current(index)}
        >
          <span
            ref={(node) => {
              tiles.current[`${lane.id}-${name}`] = node
            }}
            className="diagram-tile"
          >
            <Icon name={lane[name].icon} size={22} />
          </span>
          <span className="diagram-label">
            <strong>{lane[name].label}</strong>
            <small>{lane[name].sub}</small>
          </span>
        </div>
      ))}
    </div>
  )

  return (
    <div
      ref={stageRef}
      role="img"
      aria-label="Donors fund the shared treasury or earmark money for one team. Maintenance uses a 2-of-3 quorum, Reimbursements use a finance approver, and Emergency uses a guardian veto. Treasury handles milestone claims, approved payouts, emergency access to the protected floor, and pro-rata refunds to donors."
      className="diagram-stage"
      style={{ '--lane': LANES[active]?.color ?? TREASURY_COLOR } as CSSProperties}
      onPointerLeave={() => hold.current(-1)}
    >
      {side('in')}

      <div ref={hubRef} className="diagram-hub">
        {count > 0 && <span key={count} className="diagram-ripple" />}
        <span className="diagram-core">
          <BrandImage brand="earmarked" size={56} />
          <span className="label-mono diagram-hub-caption">Shared Treasury</span>
        </span>
      </div>

      {side('out')}

      {geometry && geometry.width > 0 && geometry.height > 0 && (
        <>
          <svg
            className="diagram-streams"
            width={geometry.width}
            height={geometry.height}
            viewBox={`0 0 ${geometry.width} ${geometry.height}`}
            fill="none"
            aria-hidden
          >
            <defs>
              {geometry.streams.map(({ id, lane, side: name, start, end }) => (
                <Fragment key={id}>
                  <linearGradient id={`${uid}-${id}`} gradientUnits="userSpaceOnUse" x1={start.x} y1={start.y} x2={end.x} y2={end.y + 0.01}>
                    <stop offset="10%" stopColor={name === 'in' ? LANES[lane].color : TREASURY_COLOR} />
                    <stop offset="90%" stopColor={name === 'in' ? TREASURY_COLOR : LANES[lane].color} />
                  </linearGradient>
                  {/* An SVG filter, because Safari ignores CSS blur() on shapes. */}
                  <filter
                    id={`${uid}-${id}-glow`}
                    filterUnits="userSpaceOnUse"
                    x={Math.min(start.x, end.x) - 24}
                    y={Math.min(start.y, end.y) - 24}
                    width={Math.abs(end.x - start.x) + 48}
                    height={Math.abs(end.y - start.y) + 48}
                  >
                    <feGaussianBlur stdDeviation={6} />
                  </filter>
                </Fragment>
              ))}
            </defs>
            {geometry.streams.map(({ id, lane, side: name, path }) => (
              <g key={id} className="diagram-stream" data-side={name} data-active={active === lane || undefined} stroke={`url(#${uid}-${id})`} strokeLinecap="round">
                <path d={path} className="diagram-track" />
                <path d={path} className="diagram-glow" pathLength={1} filter={`url(#${uid}-${id}-glow)`} />
                <path d={path} className="diagram-light" pathLength={1} />
              </g>
            ))}
          </svg>
          {active >= 0 && (
            <span key={count} className="diagram-coins" aria-hidden>
              {geometry.streams
                .filter(({ lane }) => lane === active)
                .flatMap(({ id, side: name, path }) =>
                  COINS[name].map((delay) => (
                    <i key={`${id}-${delay}`} style={{ offsetPath: `path("${path}")`, animationDelay: `${delay}ms` }}>
                      <b />
                    </i>
                  )),
                )}
            </span>
          )}
        </>
      )}
    </div>
  )
}
