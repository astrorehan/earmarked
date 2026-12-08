import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { dynamicPolicyFunctions } from '../lib/onyx'

// The app recognises a third-party team realm by the exported functions it has and how many parameters
// each takes. A wrong count makes a real policy realm look like a custom one, so check the release 6
// table against the Gno source in contracts/, which is what release 6 deployed.
function exportedArity(dir: string) {
  const arity = new Map<string, number>()
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.gno') || file.endsWith('_test.gno')) continue
    const source = readFileSync(join(dir, file), 'utf8')
    for (const match of source.matchAll(/^func ([A-Z]\w*)\(([^)]*)\)/gm)) {
      const params = match[2].trim()
      arity.set(match[1], params ? params.split(',').length : 0)
    }
  }
  return arity
}

test('release 6 policy signatures match the Gno contracts', () => {
  const table = dynamicPolicyFunctions['6']
  const kinds = Object.keys(table) as (keyof typeof table)[]
  assert.deepEqual([...kinds].sort(), ['escalation', 'maintenance', 'open_grants', 'optimistic', 'reimbursements', 'stipends'])
  for (const kind of kinds) {
    const exported = exportedArity(join('contracts', kind))
    for (const [name, count] of table[kind] ?? []) {
      assert.ok(exported.has(name), `${kind}.${name} is not exported by contracts/${kind}`)
      assert.equal(count, exported.get(name), `${kind}.${name} takes ${exported.get(name)} parameters on chain`)
    }
  }
})

test('open_grants PruneClosed takes cur, the fund and the team', () => {
  const pruneClosed = dynamicPolicyFunctions['6'].open_grants?.find(([name]) => name === 'PruneClosed')
  assert.deepEqual(pruneClosed, ['PruneClosed', 3])
})
