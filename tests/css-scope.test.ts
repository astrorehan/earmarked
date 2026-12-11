import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import test from 'node:test'

// A page's stylesheet stays in the document after an in-app navigation, so its rules also reach every page visited
// later. The landing page and the demo once both had a .story-stage, and the demo opened pushed down and cut off.
const ROOT = join(import.meta.dirname, '..')

// Loaded everywhere, or by every workspace page on purpose.
const SHARED = ['app/globals.css', 'app/dialog.css', 'components/workspace/workspace.css']

function stylesheets(): string[] {
  return ['app', 'components'].flatMap((dir) =>
    readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.css'))
      .map((file) => relative(ROOT, join(ROOT, dir, file)).replaceAll('\\', '/')))
}

/** The part of the app a stylesheet belongs to: app/landing.css and components/landing/* are both "landing". */
function areaOf(file: string): string {
  return file.split('/')[1].replace(/\.css$/, '')
}

/** The outermost class of every selector, and every animation name: what two stylesheets can clash on. */
function namesIn(file: string): Set<string> {
  const css = readFileSync(join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const names = new Set<string>()
  for (const [, prelude] of css.matchAll(/([^{};]+)\{/g)) {
    const text = prelude.trim()
    if (text.startsWith('@keyframes')) names.add(text)
    if (text.startsWith('@')) continue
    for (const selector of text.split(/,(?![^(]*\))/)) {
      const name = /^\.[\w-]+/.exec(selector.trim())?.[0]
      if (name) names.add(name)
    }
  }
  return names
}

test('no two parts of the app style the same class or name the same animation', () => {
  const areas = new Map<string, Map<string, string>>()
  for (const file of stylesheets()) {
    if (SHARED.includes(file)) continue
    for (const name of namesIn(file)) {
      const owners = areas.get(name) ?? new Map<string, string>()
      owners.set(areaOf(file), file)
      areas.set(name, owners)
    }
  }
  assert.ok(areas.has('.story-stage'), 'the stylesheets were read')
  const clashes = [...areas].filter(([, owners]) => owners.size > 1).map(([name, owners]) => `${name}: ${[...owners.values()].join(', ')}`)
  assert.deepEqual(clashes, [])
})
