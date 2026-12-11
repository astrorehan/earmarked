import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compareRequests, type Reservation } from '../lib/budget'
import { estimatedSpendView, type SpendCheck } from '../lib/spending'

// Pages are made ahead of a visit and stored near the visitor. These hold what keeps them complete at first paint.

const files = (folder: string): string[] =>
  readdirSync(new URL(`../${folder}`, import.meta.url), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)

test('no page waits behind a loading screen, which React keeps up after the content is there', () => {
  assert.deepEqual(files('app').filter((name) => name.startsWith('loading.')), [])
})

test('the head script and the parts of the app it prepares agree on their names', () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const layout = read('app/layout.tsx')
  const key = /RAIL_STORAGE_KEY = '([^']+)'/.exec(read('components/workspace/shell.tsx'))?.[1]
  assert.ok(key && layout.includes(`localStorage.getItem('${key}') === '1'`))
  assert.match(layout, /'data-rail'/)
  assert.match(read('components/workspace/shell.tsx'), /removeAttribute\('data-rail'\)/)
  assert.match(read('components/workspace/workspace.css'), /\[data-rail\]/)
  assert.match(layout, /'data-first-screen'/)
  assert.match(read('app/globals.css'), /\[data-first-screen\] \.below-fold/)
})

test('requests are listed by what needs attention, then unpaid before paid, then newest first', () => {
  const request = (id: string, status: Reservation['status'], paid = false) => ({ id, status, paid }) as Reservation
  const sorted = [
    request('2', 'approved', true), request('10', 'reserved'), request('3', 'approved'), request('9', 'reserved'),
  ].sort(compareRequests)
  assert.deepEqual(sorted.map(({ id }) => id), ['10', '9', '3', '2'])
})

test('the page names the limits of its own spending answer the way Onyx does', () => {
  const check: SpendCheck = {
    limits: [{ key: 'item_cap', room: 4n }, { key: 'earmarked_elsewhere', room: 3n }, { key: 'reserve_floor', room: 2n }],
    allowed: true, maxAllowed: 2n, shortfall: 0n, highlight: 'reserve_floor', bindingConstraint: null,
  }
  assert.deepEqual(estimatedSpendView(check).limits.map(({ key }) => key), ['item_cap', 'shared_balance', 'reserve_floor'])
  const elsewhere: SpendCheck = { ...check, bindingConstraint: 'earmarked_elsewhere', highlight: 'earmarked_elsewhere' }
  assert.equal(estimatedSpendView(elsewhere), elsewhere)
})
