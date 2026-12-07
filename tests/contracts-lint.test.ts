import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

// Onyx enables revive() and the testing package only inside tests. A call in shipped
// contract code passes `gno test` but panics on chain, as the treasury/v5 donor page did.
const KNOWN_DEPLOYED = new Set([
  // treasury/v5 is immutable on Onyx; the fix ships with the next package version.
  'contracts/treasury/render.gno:isValidAddress',
])

function gnoFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return gnoFiles(path)
    return name.endsWith('.gno') && !name.endsWith('_test.gno') ? [path] : []
  })
}

test('shipped contract code uses no test-only built-ins', () => {
  const problems: string[] = []
  for (const file of [...gnoFiles('contracts'), ...gnoFiles('examples')]) {
    const lines = readFileSync(file, 'utf8').split('\n')
    let fn = ''
    lines.forEach((line, index) => {
      const decl = /^func (?:\([^)]*\) )?(\w+)/.exec(line)
      if (decl) fn = decl[1]
      const code = line.replace(/\/\/.*$/, '')
      if (/\brevive\(/.test(code) || /"testing"/.test(code)) {
        if (!KNOWN_DEPLOYED.has(`${file}:${fn}`)) problems.push(`${file}:${index + 1} ${line.trim()}`)
      }
    })
  }
  assert.deepEqual(problems, [])
})
