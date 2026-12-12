import type { FundGraph } from './graph'

export type Point = { x: number; y: number }
const circle = 2 * Math.PI

export function layoutGraph({ nodes, links }: FundGraph, width: number, height: number) {
  const teams = nodes.filter((node) => node.kind === 'team')
  const wallets = nodes.filter((node) => node.kind === 'wallet')
  const compact = width < 530
  const dense = wallets.length >= (compact ? 7 : 12) || teams.length > 5
  const showAmounts = wallets.some((wallet) => wallet.amounts?.length)
  const baseWidth = Math.max(width, compact ? 440 : dense ? 754 : 610)
  const baseHeight = Math.max(height, dense || showAmounts ? 550 : 490)
  const innerX = baseWidth * (teams.length === 1 ? 0.31 : 0.245)
  const innerY = baseHeight * 0.225
  const points: Record<string, Point> = { fund: { x: teams.length === 1 ? -innerX / 2 : 0, y: 0 } }
  teams.forEach((team, index) => {
    const angle = (index + (teams.length % 2 ? 0 : 0.5)) * circle / teams.length - Math.PI / 2
    points[team.id] = teams.length === 1
      ? { x: innerX / 2, y: 0 }
      : { x: innerX * Math.cos(angle), y: innerY * Math.sin(angle) }
  })

  const ordered = wallets.map(({ id }) => {
    const neighbours = new Set(links.flatMap(({ from, to }) => from === id ? [to] : to === id ? [from] : []))
    let horizontal = 0
    let vertical = 0
    for (const neighbour of neighbours) {
      horizontal += points[neighbour].x / innerX
      vertical += points[neighbour].y / innerY
    }
    const angle = horizontal || vertical ? Math.atan2(vertical, horizontal) : Math.PI
    return { id, angle }
  }).sort((first, second) => first.angle - second.angle)

  let boardWidth = baseWidth
  let boardHeight = baseHeight
  let capacity = 16
  while (ordered.length) {
    const orbit = ordered.splice(0, capacity)
    const radiusX = boardWidth / 2 - (compact && dense ? 34 : 68)
    const radiusY = boardHeight / 2 - (compact && dense ? 32 : showAmounts ? 62 : 45)
    const gap = circle / orbit.length
    const rotation = orbit.reduce((sum, node, index) => sum + node.angle - gap * index, 0) / orbit.length
    orbit.forEach(({ id }, index) => {
      const angle = rotation + gap * index
      points[id] = { x: radiusX * Math.cos(angle), y: radiusY * Math.sin(angle) }
    })
    if (ordered.length) {
      boardWidth += 228
      boardHeight += 180
      capacity += 16
    }
  }
  return { points, fit: Math.min(width / boardWidth, height / boardHeight), hideWalletLabels: compact && dense }
}
