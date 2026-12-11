'use client'

import { usePathname } from 'next/navigation'

/**
 * The workspace page in the address bar, such as /treasury/requests. The pages are stored under /lobby and
 * /fund/<release>/<program>, and those are the paths the server sees.
 */
export function usePagePath() {
  return usePathname().replace(/^\/(?:lobby|fund\/[^/]+\/[^/]+)/, '/treasury')
}
