import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { CHAPTERS, SECTIONS, chapterMarkdown, matchSections, sectionFromHash, type Block } from '../components/docs/chapters'
import { LIVE_CHECKS, LIVE_CHECKS_V5, LIVE_CHECKS_V6, RECORDED, V4_PACKAGES, V5_PACKAGES, V6_PACKAGES, type RecordedTx } from '../components/docs/evidence'
import { MAINNET_CHECKS, MAINNET_PACKAGES, MAINNET_RECORDED } from '../components/docs/mainnet'
import { FLOWS } from '../components/docs/flows'
import { inlineTokens, linkKind, mapLinks, plainText } from '../components/docs/inline'
import nextConfig from '../next.config'
import { TESTNET_RELEASE, transactionLink } from '../lib/budget'
import { PREPARE_TOOL_NAMES, PROMPT_NAMES, READ_TOOL_NAMES, SIGNER_TOOL_NAMES } from '../lib/mcp/server'

const onyx = readFileSync(new URL('../docs/ONYX.md', import.meta.url), 'utf8')
const mainnet = readFileSync(new URL('../docs/MAINNET.md', import.meta.url), 'utf8')
const mainnetEvidence = JSON.parse(readFileSync(new URL('../docs/evidence/mainnet.json', import.meta.url), 'utf8'))

/** Every piece of docs text that can hold a link. */
function blockTexts(block: Block): string[] {
  switch (block.kind) {
    case 'p':
    case 'note':
      return [block.text]
    case 'list':
    case 'steps':
      return block.items
    case 'checks':
      return block.items.map((item) => item.text)
    case 'table':
      return [...block.head, ...block.rows.flat()]
    case 'code':
      return []
  }
}

const docTexts = [
  ...CHAPTERS.flatMap((chapter) => chapter.sections.flatMap((section) => section.blocks.flatMap(blockTexts))),
  ...FLOWS.flatMap((flow) =>
    Object.values(flow.routes).flatMap((route) => [route.note, ...route.steps.map((step) => step.text)])),
]

const linkTargets = (text: string) =>
  inlineTokens(text).flatMap((token) => (token.kind === 'link' ? [token.href] : []))

/** Ids the page itself gives to its regions, which a docs link may also point at. */
const PAGE_IDS = new Set(['reader', 'request-explorer', ...CHAPTERS.map((chapter) => `part-${chapter.id}`)])
// Every static page route under app/, nested ones included (/treasury/playground), without API routes.
function pageRoutes(url: URL, path = ''): string[] {
  return readdirSync(url, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'api' && !entry.name.startsWith('['))
    .flatMap((entry) => {
      const route = `${path}/${entry.name}`
      const directory = new URL(`${entry.name}/`, url)
      const routes = pageRoutes(directory, route)
      return readdirSync(directory).includes('page.tsx') ? [route, ...routes] : routes
    })
}
const ROUTES = new Set(['/', ...pageRoutes(new URL('../app/', import.meta.url))])

// A page can be stored under another address than the one visitors use, so the addresses the config maps count too.
test.before(async () => {
  const { beforeFiles } = await nextConfig.rewrites!() as { beforeFiles: { source: string }[] }
  for (const { source } of beforeFiles) if (!source.includes(':')) ROUTES.add(source)
})

test('section ids are unique, URL-safe and never collide with the page’s own ids', () => {
  const ids = SECTIONS.map((section) => section.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) {
    assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    assert.ok(!PAGE_IDS.has(id), id)
  }
  assert.equal(new Set(CHAPTERS.map((chapter) => chapter.id)).size, CHAPTERS.length)
  for (const chapter of CHAPTERS) assert.ok(chapter.sections.length > 0, chapter.id)
})

test('every docs link points at a section, a page region, an app route or an absolute URL', () => {
  const targets = docTexts.flatMap(linkTargets)
  assert.ok(targets.length > 40)
  for (const href of targets) {
    const kind = linkKind(href)
    if (kind === 'hash') {
      const id = href.slice(1)
      assert.ok(sectionFromHash(href) === id || PAGE_IDS.has(id), href)
    } else if (kind === 'route') {
      const path = new URL(href, 'http://app.test').pathname
      assert.ok(ROUTES.has(path), href)
    } else {
      assert.match(href, /^https:\/\//, href)
    }
  }
})

test('the explorer’s lanes link to their spec, name only their own roles and include the contract calls', () => {
  assert.deepEqual(
    FLOWS.map((flow) => flow.id),
    ['maintenance', 'reimbursements', 'open-grants', 'emergency', 'agent', 'stipends', 'deposit', 'check', 'close'],
  )
  for (const flow of FLOWS) {
    assert.equal(sectionFromHash(`#${flow.spec}`), flow.spec, flow.id)
    assert.deepEqual(Object.keys(flow.routes).sort(), flow.outcomes.map((outcome) => outcome.id).sort(), flow.id)
    const roles = new Set(flow.roles.map((role) => role.id))
    for (const [outcome, route] of Object.entries(flow.routes)) {
      const where = `${flow.id}/${outcome}`
      assert.ok(route.hops.length >= 2 && route.hops.length <= 4, where)
      assert.ok(route.actors.length > 0, where)
      for (const actor of route.actors) assert.ok(roles.has(actor), `${where}: ${actor}`)
      assert.ok(route.steps.length > 0 && route.tags.length > 0, where)
      for (const link of route.evidence?.links ?? []) assert.match(link.href, /^(https:\/\/|\/check\?)/, where)
    }
    const practice = linkKind(flow.practice.href) === 'route' ? new URL(flow.practice.href, 'http://app.test').pathname : ''
    assert.ok(ROUTES.has(practice), `${flow.id}: ${flow.practice.href}`)
    const warned = flow.outcomes.filter((outcome) => outcome.warn).map((outcome) => outcome.id)
    for (const id of warned) assert.equal(flow.routes[id].tone, 'warn', `${flow.id}/${id}`)
  }
})

test('every recorded transaction matches its block in docs/ONYX.md', () => {
  const txs: RecordedTx[] = [
    ...Object.values(RECORDED).flatMap((value): RecordedTx[] => (Array.isArray(value) ? value : [value])),
    ...V4_PACKAGES.map((item) => item.deploy),
    ...V5_PACKAGES.map((item) => item.deploy),
    ...V6_PACKAGES.map((item) => item.deploy),
  ]
  assert.ok(txs.length >= 60)
  for (const { block, hash } of txs) {
    assert.match(hash, /^[0-9a-f]{64}$/, block)
    assert.ok(onyx.includes(`[${block}](${transactionLink(hash, TESTNET_RELEASE)})`), `${block} ${hash}`)
  }
  for (const url of Object.values(LIVE_CHECKS)) assert.match(url, /treasury\/v4:1\/check\/[a-z]+\/150000$/)
  for (const url of Object.values(LIVE_CHECKS_V5)) assert.match(url, /treasury\/v5:3\/check\/[a-z]+\/[0-9]+$/)
  for (const url of Object.values(LIVE_CHECKS_V6)) assert.match(url, /treasury\/v6:3\/check\/[a-z]+\/[0-9]+$/)
})

test('every mainnet transaction in the evidence and the docs site is linked from docs/MAINNET.md with its block', () => {
  type Sent = { tx_hash: string | null; block_height: number | null }
  const { create, proposal } = mainnetEvidence.agent_session as { create: Sent; proposal: Sent }
  const sent = [...mainnetEvidence.steps as Sent[], create, proposal].filter((step) => step.tx_hash)
  assert.ok(sent.length >= 90, `${sent.length} mainnet transactions`)
  for (const { tx_hash, block_height } of sent) {
    const hash = tx_hash!.replace(/^0x/, '')
    assert.match(hash, /^[0-9a-f]{64}$/)
    assert.ok(mainnet.includes(`[${block_height!.toLocaleString('en-US')}](${transactionLink(hash, 'mainnet')})`), `${block_height} ${hash}`)
  }
  const recorded: RecordedTx[] = [...Object.values(MAINNET_RECORDED).flat(), ...MAINNET_PACKAGES.map(({ deploy }) => deploy)]
  for (const { block, hash } of recorded) {
    assert.ok(mainnet.includes(`[${block}](${transactionLink(hash, 'mainnet')})`), `${block} ${hash}`)
    assert.ok(transactionLink(hash, 'mainnet').startsWith('https://rpc.gno.land:443/'))
  }
  // Every docs-site receipt is a real step of the run, at the same block.
  const blocks = new Map(sent.map((step) => [step.tx_hash!.replace(/^0x/, ''), step.block_height!.toLocaleString('en-US')]))
  for (const { block, hash } of Object.values(MAINNET_RECORDED).flat()) assert.equal(blocks.get(hash), block, hash)
  for (const url of Object.values(MAINNET_CHECKS)) {
    assert.match(url, /^https:\/\/gno\.land\/r\/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6\/earmarked\/treasury\/v6:1\/check\/[a-z]+\/[0-9]+$/)
    assert.ok(mainnet.includes(url), url)
  }
})

test('search keeps sections holding every word, case- and apostrophe-insensitive', () => {
  assert.equal(matchSections(''), null)
  assert.equal(matchSections('   '), null)
  assert.deepEqual(matchSections('zzzz'), new Set())

  const quorum = matchSections('quorum')
  assert.ok(quorum?.has('maintenance-quorum'))
  assert.deepEqual(matchSections('QUORUM'), quorum)

  const both = matchSections('reserve floor')!
  assert.ok(both.has('four-limits'))
  for (const id of both) assert.ok(matchSections('reserve')!.has(id) && matchSections('floor')!.has(id), id)

  assert.deepEqual(matchSections('how it’s built'), matchSections("how it's built"))
  assert.ok(matchSections('PruneClosed')!.has('storage-reclaimed'))
  // A word found only in code blocks still finds its section.
  assert.ok(matchSections('vm/qeval')!.has('query-onyx'))
})

test('a location hash resolves only to a real section', () => {
  assert.equal(sectionFromHash('#four-limits'), 'four-limits')
  assert.equal(sectionFromHash('four-limits'), 'four-limits')
  assert.equal(sectionFromHash('#part-guide'), null)
  assert.equal(sectionFromHash('#nope'), null)
  assert.equal(sectionFromHash('#%E0%A4%A'), null)
})

test('Copy Markdown writes each part with its sections, resolved links and fenced code', () => {
  for (const chapter of CHAPTERS) {
    const markdown = chapterMarkdown(chapter, (href) => (linkKind(href) === 'external' ? href : `https://site.test${href}`))
    assert.ok(markdown.startsWith(`# ${chapter.num} · ${chapter.title}: ${chapter.heading}\n\n${chapter.summary}\n`))
    for (const section of chapter.sections) assert.ok(markdown.includes(`\n## ${section.title}\n`), section.id)
    assert.doesNotMatch(markdown, /\]\((?:#|\/)/, chapter.id)
    assert.ok(markdown.endsWith('\n'))
  }
  // How it's built holds both a code block and a table.
  const built = chapterMarkdown(CHAPTERS.find((chapter) => chapter.id === 'built')!)
  assert.match(built, /```[a-z]*\n[\s\S]+?\n```/)
  assert.match(built, /^\| .+ \|\n\| --- \|/m)
})

test('inline text parses bold, code, links and linked code without nesting', () => {
  assert.deepEqual(inlineTokens('**Reviewers** call `Vote` or [the check](/check) and [`treasury/v4`](https://x.test/a).'), [
    { kind: 'strong', text: 'Reviewers' },
    { kind: 'text', text: ' call ' },
    { kind: 'code', text: 'Vote' },
    { kind: 'text', text: ' or ' },
    { kind: 'link', text: 'the check', href: '/check', code: false },
    { kind: 'text', text: ' and ' },
    { kind: 'link', text: 'treasury/v4', href: 'https://x.test/a', code: true },
    { kind: 'text', text: '.' },
  ])
  assert.equal(plainText('A `Vote` on [Onyx](https://x.test).'), 'A Vote on Onyx.')
  assert.equal(mapLinks('[a](#x) `[b](#y)` [c](/check)', (href) => `>${href}`), '[a](>#x) `[b](#y)` [c](>/check)')
  assert.equal(linkKind('#four-limits'), 'hash')
  assert.equal(linkKind('/check?amount=1'), 'route')
  assert.equal(linkKind('https://gno.land'), 'external')
})

test('the docs and the MCP guide name every tool and prompt the server registers', () => {
  const docs = CHAPTERS.map((chapter) => chapterMarkdown(chapter)).join('\n')
  const guide = readFileSync(new URL('../docs/mcp.md', import.meta.url), 'utf8')
  for (const name of [...READ_TOOL_NAMES, ...PREPARE_TOOL_NAMES, ...SIGNER_TOOL_NAMES, ...PROMPT_NAMES]) {
    assert.ok(docs.includes(`\`${name}\``), `docs page is missing ${name}`)
    assert.ok(guide.includes(`\`${name}\``), `docs/mcp.md is missing ${name}`)
  }
})
