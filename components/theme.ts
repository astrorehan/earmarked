'use client'

import { useSyncExternalStore } from 'react'

const themeEvent = 'earmarked-theme-changed'
const darkQuery = '(prefers-color-scheme: dark)'

export function subscribeTheme(callback: () => void) {
  const media = window.matchMedia(darkQuery)
  media.addEventListener('change', callback)
  window.addEventListener(themeEvent, callback)
  return () => {
    media.removeEventListener('change', callback)
    window.removeEventListener(themeEvent, callback)
  }
}

export function isDark() {
  const theme = document.documentElement.dataset.theme
  return theme ? theme === 'dark' : window.matchMedia(darkQuery).matches
}

export function toggleTheme() {
  const theme = isDark() ? 'light' : 'dark'
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem('earmarked-theme', theme)
  } catch {
    /* The page can still change theme. */
  }
  window.dispatchEvent(new Event(themeEvent))
}

export function useDarkTheme() {
  return useSyncExternalStore(subscribeTheme, isDark, () => false)
}
