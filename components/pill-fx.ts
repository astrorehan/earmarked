'use client'

// Inverse hover for pill buttons (class "pill-fx", styles in globals.css): the swapped fill wipes in from the side the
// pointer enters and out toward the side it leaves. This only records the side; CSS does the motion. One listener
// pair on the document serves every pill. Mouse only; touch and keyboard keep the plain button.
import { useEffect } from 'react'

const SELECTOR = '.pill-fx'

function pillOf(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>(SELECTOR) : null
}

function sideOf(element: HTMLElement, x: number): 'left' | 'right' {
  const box = element.getBoundingClientRect()
  return x < box.left + box.width / 2 ? 'left' : 'right'
}

export function usePillFx() {
  useEffect(() => {
    function onOver(event: PointerEvent) {
      if (event.pointerType !== 'mouse') return
      const element = pillOf(event.target)
      if (!element || (event.relatedTarget instanceof Node && element.contains(event.relatedTarget))) return
      if ((element as HTMLButtonElement).disabled) return
      const side = sideOf(element, event.clientX)
      if (element.dataset.fxFrom !== side && !element.hasAttribute('data-fx-on')) {
        // Park the hidden fill on the entry side without animating, then wipe in from there.
        element.dataset.fxFrom = side
        element.setAttribute('data-fx-snap', '')
        void getComputedStyle(element, '::before').clipPath
        element.removeAttribute('data-fx-snap')
      }
      element.setAttribute('data-fx-on', '')
    }
    function onOut(event: PointerEvent) {
      const element = pillOf(event.target)
      if (!element || (event.relatedTarget instanceof Node && element.contains(event.relatedTarget))) return
      element.dataset.fxFrom = sideOf(element, event.clientX)
      element.removeAttribute('data-fx-on')
    }
    document.addEventListener('pointerover', onOver, { passive: true })
    document.addEventListener('pointerout', onOut, { passive: true })
    return () => {
      document.removeEventListener('pointerover', onOver)
      document.removeEventListener('pointerout', onOut)
    }
  }, [])
}
