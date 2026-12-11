import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import test from 'node:test'

const root = resolve(import.meta.dirname, '..')

function resolveImport(from: string, name: string) {
  const base = name.startsWith('@/') ? join(root, name.slice(2)) : name.startsWith('.') ? resolve(dirname(from), name) : undefined
  return base && [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')].find((path) => /\.tsx?$/.test(path) && existsSync(path))
}

/** What a module loads when it runs. Imports of types only are gone by then. */
function imports(source: string) {
  return [...source.matchAll(/^(?:import|export)\s+(?!type\b)(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm)]
    .filter(([statement]) => !/\{[^}]*\}/.test(statement) || /\{\s*(?!type\b)\w/.test(statement) || /,\s*(?!type\b)\w[^}]*\}/.test(statement))
    .map(([, name]) => name)
}

// One wrong import once put the Onyx client and a 100 KB crypto library on every treasury page.
test('browser code never loads the server modules or a Node built-in', () => {
  const files = ['app', 'components', 'lib'].flatMap((folder) =>
    readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
      .filter((name) => /\.tsx?$/.test(name))
      .map((name) => join(root, folder, name)),
  )
  const queue = files.filter((file) => /^['"]use client['"]/.test(readFileSync(file, 'utf8')))
  assert.ok(queue.length > 20)
  const loadedBy = new Map<string, string | undefined>(queue.map((file) => [file, undefined]))
  const trail = (file: string | undefined): string => (file ? `${relative(root, file)} ← ${trail(loadedBy.get(file))}` : 'the browser')
  for (const file of queue) {
    for (const name of imports(readFileSync(file, 'utf8'))) {
      assert.ok(!name.startsWith('node:'), `${name} ← ${trail(file)}`)
      const next = resolveImport(file, name)
      if (!next || loadedBy.has(next)) continue
      loadedBy.set(next, file)
      queue.push(next)
      assert.ok(!/^lib\/(onyx|node-read|server-cache|fund-seed|mcp\/)/.test(relative(root, next)), trail(next))
    }
  }
})
