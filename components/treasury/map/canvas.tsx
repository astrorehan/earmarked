'use client'

import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Icon } from '@/components/ui'
import { shortenAddress } from '@/lib/budget'
import { Medallion, teamMark } from '../medallion'
import type { FundGraph, MapLink, MapNode } from './graph'
import { layoutGraph, type Point } from './layout'

export function NodeCoin({ node }: { node: MapNode }) {
  if (node.kind === 'wallet') return <Medallion address={node.address} />
  return <Medallion mark={node.kind === 'fund' ? 'vault' : teamMark(node.team.lane, node.team.kind)} />
}

const origin = { x: 0, y: 0 }
const defaultCamera = { ...origin, zoom: 1 }
type Camera = typeof defaultCamera
type Drag = { id?: string; pointer: number; start: Point; initial: Point; moved: boolean }

function wirePath(link: MapLink, start: Point, end: Point) {
  const outside = Math.sign(start.y * end.x - start.x * end.y)
  const bend = { team: 0.04, role: 0.16, donation: outside * 0.52, paid: 0, pending: -0.15 }[link.kind]
  const middleX = (start.x + end.x) / 2 + (start.y - end.y) * bend
  const middleY = (start.y + end.y) / 2 + (end.x - start.x) * bend
  return `M${start.x} ${start.y} Q${middleX} ${middleY} ${end.x} ${end.y}`
}

function wires(links: MapLink[]) {
  const unique = new Map<string, MapLink>()
  for (const link of links) unique.set(`${link.kind}:${link.from}:${link.to}`, link)
  return [...unique]
}

function zoomAt(camera: Camera, factor: number, point: Point) {
  const zoom = Math.max(0.4, Math.min(6, camera.zoom * factor))
  const ratio = zoom / camera.zoom
  return { zoom, x: point.x + (camera.x - point.x) * ratio, y: point.y + (camera.y - point.y) * ratio }
}

export function MapCanvas({ view, graph, selected, verdict, onSelect, onFocusTeam }: {
  view: string
  graph: FundGraph
  selected: MapNode
  verdict?: 'allowed' | 'blocked'
  onSelect: (node: MapNode) => void
  onFocusTeam: (lane: string) => void
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [size, setSize] = useState({ width: 700, height: 510 })
  const [camera, setCamera] = useState(defaultCamera)
  const [offsets, setOffsets] = useState<Record<string, Point>>({})
  const [direct, setDirect] = useState(false)
  const [hovered, setHovered] = useState<string>()
  const { points, fit, hideWalletLabels } = useMemo(() => layoutGraph(graph, size.width, size.height), [graph, size])
  const paths = useMemo(() => wires(graph.links), [graph.links])
  const focus = hovered ?? (selected.kind !== 'fund' ? selected.id : undefined)
  const related = new Set(paths.flatMap(([, link]) => link.from === focus || link.to === focus ? [link.from, link.to] : []))
  const scale = camera.zoom * fit
  function position(id: string) {
    const delta = offsets[id] ?? origin
    return { x: points[id].x + delta.x, y: points[id].y + delta.y }
  }

  useLayoutEffect(() => {
    const element = viewport.current!
    const measure = () => {
      if (element.clientWidth && element.clientHeight) setSize({ width: element.clientWidth, height: element.clientHeight })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    let wheelEnd: number
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      setDirect(true)
      window.clearTimeout(wheelEnd)
      wheelEnd = window.setTimeout(() => setDirect(false), 120)
      const rect = element.getBoundingClientRect()
      const point = { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 + 10 }
      setCamera((current) => zoomAt(current, Math.exp(-event.deltaY * 0.005), point))
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => {
      window.clearTimeout(wheelEnd)
      observer.disconnect()
      element.removeEventListener('wheel', wheel)
    }
  }, [])

  useLayoutEffect(() => {
    drag.current = null
    setHovered(undefined)
    reset()
  }, [view])

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-node]')
    const id = button?.dataset.node
    const target = button ?? event.currentTarget
    target.setPointerCapture(event.pointerId)
    drag.current = {
      id, pointer: event.pointerId, start: { x: event.clientX, y: event.clientY },
      initial: id ? offsets[id] ?? origin : camera, moved: false,
    }
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current
    if (!active || active.pointer !== event.pointerId || !event.buttons) return
    const deltaX = event.clientX - active.start.x
    const deltaY = event.clientY - active.start.y
    if (!active.moved && Math.hypot(deltaX, deltaY) < 4) return
    if (!active.moved) setDirect(true)
    active.moved = true
    const { id, initial } = active
    if (id) {
      const next = { x: initial.x + deltaX / scale, y: initial.y + deltaY / scale }
      setOffsets((current) => ({ ...current, [id]: next }))
    } else {
      setCamera({ x: initial.x + deltaX, y: initial.y + deltaY, zoom: camera.zoom })
    }
  }

  function reset() {
    setDirect(false)
    setCamera(defaultCamera)
    setOffsets({})
  }

  return (
    <div className="tmap-board">
      <div
        className="tmap-viewport"
        data-compact={hideWalletLabels || undefined}
        data-direct={direct || undefined}
        ref={viewport}
        role="group"
        aria-label="Treasury network"
        onPointerDown={startDrag}
        onPointerMove={move}
        onLostPointerCapture={() => setDirect(false)}
        onPointerCancel={() => { drag.current = null }}
        onClickCapture={(event) => {
          if (drag.current?.moved && event.detail) event.stopPropagation()
          drag.current = null
        }}
      >
        <div className="tmap-scene" style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${scale})` }}>
          <svg className="tmap-wires" aria-hidden>
            {paths.map(([key, link]) => {
              const active = link.from === focus || link.to === focus
              const check = link.kind === 'team' && link.to === selected.id ? verdict : undefined
              const path = wirePath(link, position(link.from), position(link.to))
              return (
                <g key={key} data-wire={link.kind} data-focus={check ?? (active ? 'active' : focus ? 'quiet' : undefined)}>
                  <path d={path} />
                  {(link.kind === 'donation' || link.kind === 'paid') && <path className="tmap-signal" d={path} pathLength="1" />}
                </g>
              )
            })}
          </svg>
          {graph.nodes.map((node, index) => {
            const point = position(node.id)
            const amounts = node.kind === 'wallet' ? node.amounts : undefined
            const title = node.kind === 'wallet' ? [node.label, shortenAddress(node.address), ...(amounts ?? [])].join(' · ') : node.label
            return (
              <button
                type="button"
                className="tmap-node"
                key={node.id}
                style={{
                  transform: `translate(${point.x}px, ${point.y}px) translate(-50%, -50%)`,
                  animationDelay: `${Math.min(index, 12) * 18}ms`,
                }}
                data-node={node.id}
                data-kind={node.kind}
                data-quiet={focus && focus !== node.id && !related.has(node.id) ? '' : undefined}
                aria-label={title}
                aria-pressed={selected.id === node.id}
                title={title}
                onPointerEnter={(event) => { if (event.pointerType === 'mouse') setHovered(node.id) }}
                onPointerLeave={() => setHovered(undefined)}
                onClick={() => onSelect(node)}
                onDoubleClick={() => { if (node.kind === 'team') onFocusTeam(node.team.lane) }}
              >
                <NodeCoin node={node} />
                <span className="tmap-label">
                  {amounts?.length ? amounts.map((amount) => <span key={amount}>{amount}</span>) : node.label}
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="tmap-tools">
        <div className="tmap-zoom" role="group" aria-label="Map controls">
          <button type="button" aria-label="Zoom out" disabled={camera.zoom <= 0.4} onClick={() => setCamera(zoomAt(camera, 0.8, origin))}>−</button>
          <button type="button" aria-label="Reset map" title="Reset zoom and positions" onClick={reset}>{Math.round(camera.zoom * 100)}%</button>
          <button type="button" aria-label="Zoom in" disabled={camera.zoom >= 6} onClick={() => setCamera(zoomAt(camera, 1.25, origin))}><Icon name="plus" size={16} /></button>
        </div>
        <span className="tmap-hint">Drag to move · Double-click a team to focus</span>
        <button
          type="button"
          className="quiet-link tmap-jump"
          onClick={() => document.getElementById('map-details')?.focus()}
        >
          {selected.kind === 'wallet' ? selected.label : 'View details'} <Icon name="chevron" size={14} />
        </button>
      </div>
    </div>
  )
}
