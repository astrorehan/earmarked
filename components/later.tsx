'use client'

import { useEffect, useState, type ComponentType } from 'react'

/**
 * A component whose code is not part of the page. `preload` fetches the code ahead of time, and from then on the
 * component renders at once. React.lazy shows its fallback first even then, and keeps it up for 300 ms.
 */
export function later<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  let Loaded: ComponentType<Props> | undefined
  const preload = async () => { Loaded ??= await load() }

  function Later(props: Props) {
    const [ready, setReady] = useState(Boolean(Loaded))
    const [failure, setFailure] = useState<unknown>()
    useEffect(() => {
      if (ready) return
      let mounted = true
      preload().then(() => { if (mounted) setReady(true) }, (error) => { if (mounted) setFailure(error) })
      return () => { mounted = false }
    }, [ready])
    if (failure) throw failure
    return ready && Loaded ? <Loaded {...props} /> : null
  }
  return Object.assign(Later, { preload })
}

/** Runs a task once the page has settled, so it never competes with what the visitor came for. */
export function whenIdle(task: () => void) {
  if (typeof requestIdleCallback === 'undefined') {
    const timer = setTimeout(task, 500)
    return () => clearTimeout(timer)
  }
  const request = requestIdleCallback(task, { timeout: 3_000 })
  return () => cancelIdleCallback(request)
}
