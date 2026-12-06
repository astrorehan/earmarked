'use client'

import { useEffect } from 'react'

/*
 * Scrollbars that float over the content instead of taking room beside it.
 *
 * The native bars are hidden in CSS (see `html[data-overlay-scrollbars]` in globals.css), so wheel, keyboard,
 * touch and assistive scrolling stay native. This draws a green pill for whatever is scrolling or under the
 * pointer, fades it out when idle, and lets the pill be dragged. An element can keep its bar hidden with
 * `data-scrollbar="none"` (a snap carousel, for instance).
 */

const THICKNESS = 6
const EDGE = 3
const MIN_THUMB = 32
const HIDE_AFTER_MS = 900
const PAGE_EDGE_HOVER = 18

type Axis = 'y' | 'x'

type Bar = {
  el: Element
  layer: HTMLDivElement
  thumbs: Record<Axis, HTMLDivElement>
  inset: number
  visibleUntil: number
  hovered: boolean
  dragging: Axis | null
}

const isPage = (el: Element) => el === document.scrollingElement

function canScroll(el: Element, axis: Axis): boolean {
  if (isPage(el)) {
    const style = getComputedStyle(document.documentElement)
    const bodyStyle = getComputedStyle(document.body)
    const key = axis === 'y' ? 'overflowY' : 'overflowX'
    if (style[key] === 'hidden' || style[key] === 'clip' || bodyStyle[key] === 'hidden' || bodyStyle[key] === 'clip') return false
    return axis === 'y' ? el.scrollHeight > window.innerHeight + 1 : el.scrollWidth > window.innerWidth + 1
  }
  const style = getComputedStyle(el)
  const overflow = axis === 'y' ? style.overflowY : style.overflowX
  if (overflow !== 'auto' && overflow !== 'scroll') return false
  return axis === 'y' ? el.scrollHeight > el.clientHeight + 1 : el.scrollWidth > el.clientWidth + 1
}

function scrollable(el: Element) {
  return canScroll(el, 'y') || canScroll(el, 'x')
}

function optedOut(el: Element) {
  return el instanceof HTMLElement && el.dataset.scrollbar === 'none'
}

export function OverlayScrollbars() {
  useEffect(() => {
    const root = document.documentElement
    if (!root.hasAttribute('data-overlay-scrollbars')) return

    const bars = new Map<Element, Bar>()
    const layers = new Map<Element, HTMLDivElement>()
    let frame = 0
    let hoverFrame = 0
    let hoverTarget: EventTarget | null = null
    let pointerX = -1
    let hoveredBar: Bar | null = null

    // Thumbs for content inside a modal dialog live in that dialog, so they share its top layer.
    function layerFor(el: Element): HTMLDivElement {
      const host = (el instanceof HTMLDialogElement ? el : el.closest('dialog[open]')) ?? document.body
      let layer = layers.get(host)
      if (!layer || !layer.isConnected) {
        layer = document.createElement('div')
        layer.className = 'os-layer'
        layer.setAttribute('aria-hidden', 'true')
        host.appendChild(layer)
        layers.set(host, layer)
      }
      return layer
    }

    function barFor(el: Element): Bar {
      let bar = bars.get(el)
      if (bar && bar.layer.isConnected) return bar
      const layer = layerFor(el)
      const make = (axis: Axis) => {
        const thumb = document.createElement('div')
        thumb.className = 'os-thumb'
        thumb.dataset.axis = axis
        thumb.addEventListener('pointerdown', (event) => startDrag(event, bar!, axis))
        layer.appendChild(thumb)
        return thumb
      }
      const radius = isPage(el) ? 0 : parseFloat(getComputedStyle(el).borderTopRightRadius) || 0
      bar = {
        el,
        layer,
        thumbs: { y: make('y'), x: make('x') },
        // Keep the pill clear of rounded corners.
        inset: Math.min(16, Math.max(EDGE, radius * 0.45)),
        visibleUntil: 0,
        hovered: false,
        dragging: null,
      }
      bars.set(el, bar)
      return bar
    }

    function drop(bar: Bar) {
      bar.thumbs.y.remove()
      bar.thumbs.x.remove()
      bars.delete(bar.el)
    }

    function show(el: Element) {
      if (optedOut(el) || !scrollable(el)) return
      const bar = barFor(el)
      bar.visibleUntil = performance.now() + HIDE_AFTER_MS
      schedule()
    }

    function rectOf(el: Element) {
      if (isPage(el)) return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight, width: window.innerWidth, height: window.innerHeight }
      return el.getBoundingClientRect()
    }

    function place(bar: Bar, axis: Axis, active: boolean, otherActive: boolean) {
      const thumb = bar.thumbs[axis]
      const el = bar.el
      if (!active) {
        thumb.removeAttribute('data-visible')
        return
      }
      const rect = rectOf(el)
      const origin = bar.layer.getBoundingClientRect()
      const page = isPage(el)
      const viewport = axis === 'y' ? (page ? window.innerHeight : el.clientHeight) : page ? window.innerWidth : el.clientWidth
      const content = axis === 'y' ? el.scrollHeight : el.scrollWidth
      const offset = axis === 'y' ? el.scrollTop : el.scrollLeft
      const reserve = otherActive ? THICKNESS + EDGE : 0
      const track = (axis === 'y' ? rect.height : rect.width) - bar.inset * 2 - reserve
      if (track < MIN_THUMB || content <= viewport) {
        thumb.removeAttribute('data-visible')
        return
      }
      const size = Math.max(MIN_THUMB, (track * viewport) / content)
      const travel = Math.min(1, Math.max(0, offset / (content - viewport)))
      const along = bar.inset + travel * (track - size)
      const thick = thumb.matches(':hover') || bar.dragging === axis ? THICKNESS + 3 : THICKNESS
      if (axis === 'y') {
        thumb.style.width = `${thick}px`
        thumb.style.height = `${size}px`
        thumb.style.transform = `translate(${rect.right - origin.left - EDGE - thick}px, ${rect.top - origin.top + along}px)`
      } else {
        thumb.style.width = `${size}px`
        thumb.style.height = `${thick}px`
        thumb.style.transform = `translate(${rect.left - origin.left + along}px, ${rect.bottom - origin.top - EDGE - thick}px)`
      }
      thumb.dataset.visible = ''
    }

    function tick() {
      frame = 0
      const now = performance.now()
      let keepGoing = false
      for (const bar of [...bars.values()]) {
        if (!bar.el.isConnected || !bar.layer.isConnected) {
          drop(bar)
          continue
        }
        const pinned = bar.hovered || bar.dragging !== null
        const on = pinned || now < bar.visibleUntil
        const y = on && canScroll(bar.el, 'y')
        const x = on && canScroll(bar.el, 'x')
        place(bar, 'y', y, x)
        place(bar, 'x', x, y)
        if (on) keepGoing = true
        else if (now > bar.visibleUntil + 400) drop(bar)
        else keepGoing = true
      }
      if (keepGoing) schedule()
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(tick)
    }

    function startDrag(event: PointerEvent, bar: Bar, axis: Axis) {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      const thumb = bar.thumbs[axis]
      const el = bar.el
      const startPointer = axis === 'y' ? event.clientY : event.clientX
      const startScroll = axis === 'y' ? el.scrollTop : el.scrollLeft
      const page = isPage(el)
      const viewport = axis === 'y' ? (page ? window.innerHeight : el.clientHeight) : page ? window.innerWidth : el.clientWidth
      const content = axis === 'y' ? el.scrollHeight : el.scrollWidth
      const rect = rectOf(el)
      const track = (axis === 'y' ? rect.height : rect.width) - bar.inset * 2
      const size = Math.max(MIN_THUMB, (track * viewport) / content)
      const ratio = (content - viewport) / Math.max(1, track - size)

      bar.dragging = axis
      thumb.dataset.dragging = ''
      thumb.setPointerCapture(event.pointerId)
      root.dataset.scrollbarDragging = ''

      const move = (moveEvent: PointerEvent) => {
        const delta = (axis === 'y' ? moveEvent.clientY : moveEvent.clientX) - startPointer
        const next = startScroll + delta * ratio
        el.scrollTo({ [axis === 'y' ? 'top' : 'left']: next, behavior: 'instant' })
        schedule()
      }
      const end = () => {
        bar.dragging = null
        bar.visibleUntil = performance.now() + HIDE_AFTER_MS
        thumb.removeAttribute('data-dragging')
        delete root.dataset.scrollbarDragging
        thumb.removeEventListener('pointermove', move)
        thumb.removeEventListener('pointerup', end)
        thumb.removeEventListener('pointercancel', end)
        schedule()
      }
      thumb.addEventListener('pointermove', move)
      thumb.addEventListener('pointerup', end)
      thumb.addEventListener('pointercancel', end)
      schedule()
    }

    function onScroll(event: Event) {
      const target = event.target
      const el = target === document ? document.scrollingElement : target instanceof Element ? target : null
      if (el) show(el)
      // Other open bars move with the page.
      if (bars.size) schedule()
    }

    function resolveHover() {
      hoverFrame = 0
      let found: Bar | null = null
      const target = hoverTarget
      if (target instanceof HTMLElement && target.classList.contains('os-thumb')) {
        for (const bar of bars.values()) if (bar.thumbs.y === target || bar.thumbs.x === target) found = bar
      } else if (target instanceof Element) {
        for (let node: Element | null = target; node && node !== document.documentElement; node = node.parentElement) {
          if (node === document.body) break
          if (!optedOut(node) && scrollable(node)) {
            found = barFor(node)
            break
          }
        }
        const page = document.scrollingElement
        if (!found && page && pointerX >= window.innerWidth - PAGE_EDGE_HOVER && scrollable(page)) found = barFor(page)
      }
      if (hoveredBar && hoveredBar !== found) {
        hoveredBar.hovered = false
        hoveredBar.visibleUntil = performance.now() + HIDE_AFTER_MS
      }
      if (found) {
        found.hovered = true
        found.visibleUntil = performance.now() + HIDE_AFTER_MS
      }
      hoveredBar = found
      schedule()
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType === 'touch') return
      hoverTarget = event.target
      pointerX = event.clientX
      if (!hoverFrame) hoverFrame = requestAnimationFrame(resolveHover)
    }

    function onPointerLeave() {
      hoverTarget = null
      pointerX = -1
      if (!hoverFrame) hoverFrame = requestAnimationFrame(resolveHover)
    }

    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    document.addEventListener('pointermove', onPointerMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onPointerLeave)
    window.addEventListener('resize', schedule, { passive: true })

    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true })
      document.removeEventListener('pointermove', onPointerMove)
      document.documentElement.removeEventListener('pointerleave', onPointerLeave)
      window.removeEventListener('resize', schedule)
      cancelAnimationFrame(frame)
      cancelAnimationFrame(hoverFrame)
      for (const bar of [...bars.values()]) drop(bar)
      for (const layer of layers.values()) layer.remove()
    }
  }, [])

  return null
}
