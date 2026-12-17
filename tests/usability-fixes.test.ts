import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { GET as mcpGet } from '../app/api/mcp/route'
import { DocLink } from '../components/docs/rich-text'
import { TryIt } from '../components/docs/sections'
import { Footer } from '../components/footer'
import { RouteState } from '../components/route-state'
import { DepositAddressesPanel } from '../components/treasury/deposit-addresses'
import { DonorDirectoryPanel } from '../components/treasury/earmarks'
import nextConfig from '../next.config'
import {
  applyOpenGrant,
  createProgram,
  decideItem,
  fundProgram,
  returnDeposit,
  submitItem,
  sweepDeposit,
  treasuryAction,
} from '../lib/actions'
import { AI_CLIENTS } from '../lib/ai-connect'
import { realms, type Bucket, type LanePolicy, type Program, type Reservation } from '../lib/budget'
import { formatDepositLeftoverWarning, previewPooledLeftovers } from '../lib/leftover-preview'
import { actionStorageDepositHint, storageDepositHintForCall } from '../lib/storage-deposit'
import { isWalletRemembered, setWalletRemembered, WALLET_SESSION_KEY } from '../lib/wallet'

const sponsor = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'
const donor1 = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const applicant = 'g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5'

const v6 = realms('6')
const v4 = realms('4')

function makeBucket(earmark: string, contributed: string, available: string, reserved = '0'): Bucket {
  return {
    earmark,
    balance: { funded: contributed, available, reserved, claimable: '0', paid: String(BigInt(contributed) - BigInt(available) - BigInt(reserved)) },
    contributed,
    donors: contributed === '0' ? 0 : 1,
    refunded: '0',
    lapsed: '0',
    redeemable: false,
  }
}

const docsPolicy: LanePolicy = {
  lane: 'docs',
  path: v6.openGrants,
  registered: true,
  periodCap: '500000',
  itemCap: '200000',
  used: '50000',
  earmark: makeBucket('docs', '200000', '150000'), // 75% backed (50,000 spent)
}

const toolingPolicy: LanePolicy = {
  lane: 'tooling',
  path: v6.openGrants,
  registered: true,
  periodCap: '500000',
  itemCap: '200000',
  used: '0',
  earmark: makeBucket('tooling', '100000', '100000'), // 100% backed
}

const v6Program: Program = {
  id: '4',
  release: '6',
  title: 'Open Micro-Grants',
  sponsor,
  status: 'active',
  asset: 'ugnot',
  reserveFloor: '100000',
  startHeight: '100',
  issueEndHeight: '10000',
  periodBlocks: '1000',
  maxHoldBlocks: '500',
  period: '0',
  activeReservations: '0',
  balance: { funded: '800000', available: '750000', reserved: '0', claimable: '0', paid: '50000' },
  policies: { docs: docsPolicy, tooling: toolingPolicy },
  policyList: [docsPolicy, toolingPolicy],
  general: makeBucket('', '500000', '500000'), // 100% backed
}

const v4Program: Program = {
  ...v6Program,
  release: '4',
  policies: {
    reimbursements: {
      lane: 'reimbursements',
      path: v4.reimbursements,
      registered: true,
      periodCap: '500000',
      itemCap: '200000',
      used: '0',
    },
  },
  policyList: [
    {
      lane: 'reimbursements',
      path: v4.reimbursements,
      registered: true,
      periodCap: '500000',
      itemCap: '200000',
      used: '0',
    },
  ],
  general: undefined,
}

test('F12(a): wallet persistence remembers choice in localStorage, falls back to sessionStorage, and clears on disconnect', () => {
  const makeStore = () => {
    const map = new Map<string, string>()
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v)
      },
      removeItem: (k: string) => {
        map.delete(k)
      },
    }
  }

  const local = makeStore()
  const session = makeStore()
  assert.equal(isWalletRemembered({ local, session }), false)

  // Remembering writes to localStorage so new tabs reconnect silently
  setWalletRemembered(true, { local, session })
  assert.equal(local.getItem(WALLET_SESSION_KEY), 'connected')
  assert.equal(isWalletRemembered({ local, session: makeStore() }), true)

  // Explicit disconnect clears both localStorage and sessionStorage
  session.setItem(WALLET_SESSION_KEY, 'connected')
  setWalletRemembered(false, { local, session })
  assert.equal(local.getItem(WALLET_SESSION_KEY), null)
  assert.equal(session.getItem(WALLET_SESSION_KEY), null)
  assert.equal(isWalletRemembered({ local, session }), false)

  // Legacy sessionStorage still works as a fallback
  session.setItem(WALLET_SESSION_KEY, 'connected')
  assert.equal(isWalletRemembered({ local, session }), true)

  // Storage errors (e.g. private mode SecurityError) are caught safely
  const throwing = {
    getItem: () => {
      throw new Error('SecurityError')
    },
    setItem: () => {
      throw new Error('QuotaExceededError')
    },
    removeItem: () => {
      throw new Error('SecurityError')
    },
  }
  assert.equal(isWalletRemembered({ local: throwing, session: throwing }), false)
  assert.doesNotThrow(() => setWalletRemembered(true, { local: throwing, session: throwing }))
  assert.doesNotThrow(() => setWalletRemembered(false, { local: throwing, session: throwing }))
})

test('F12(c): DonorDirectoryPanel renders the shared donor receipt first when initialDonor is present', () => {
  const sharedHtml = renderToStaticMarkup(
    createElement(DonorDirectoryPanel, {
      program: v6Program,
      teams: [],
      initialEarmark: '',
      initialDonor: donor1,
      revision: 0,
      onAction: () => undefined,
      onSelectDonor: () => undefined,
      onSelectEarmark: () => undefined,
    }),
  )
  const receiptIdx = sharedHtml.indexOf(`donor-receipt-${donor1}`)
  const depositIdx = sharedHtml.indexOf('deposit-addresses-title')
  const lookupIdx = sharedHtml.indexOf('donor-lookup-title')
  assert.ok(receiptIdx >= 0, 'receipt should render')
  assert.ok(depositIdx >= 0, 'deposit addresses should render')
  assert.ok(lookupIdx >= 0, 'lookup should render')
  assert.ok(receiptIdx < depositIdx, 'shared receipt must render above deposit addresses')
  assert.ok(receiptIdx < lookupIdx, 'shared receipt must render above lookup')

  // Without ?donor=, deposit addresses and lookup remain above the signed-in user's receipt
  const normalHtml = renderToStaticMarkup(
    createElement(DonorDirectoryPanel, {
      program: v6Program,
      teams: [],
      initialEarmark: '',
      initialDonor: '',
      signer: donor1,
      revision: 0,
      onAction: () => undefined,
      onSelectDonor: () => undefined,
      onSelectEarmark: () => undefined,
    }),
  )
  assert.ok(normalHtml.indexOf('deposit-addresses-title') < normalHtml.indexOf(`donor-receipt-${donor1}`))
  assert.ok(normalHtml.indexOf('donor-lookup-title') < normalHtml.indexOf(`donor-receipt-${donor1}`))
})

test('F03: DepositAddressesPanel warns when a bucket is backed below its live contributions', () => {
  const preview = previewPooledLeftovers(docsPolicy.earmark!)
  assert.ok(preview)
  assert.equal(
    formatDepositLeftoverWarning(preview, 'docs'),
    'This earmark has already spent part of what donors gave. If it closes now, every donor, including you, gets the same share of what is left: about 75% of what they gave.',
  )
  assert.equal(
    formatDepositLeftoverWarning(preview, ''),
    'The general fund has already spent part of what donors gave. If it closes now, every donor, including you, gets the same share of what is left: about 75% of what they gave.',
  )

  const html = renderToStaticMarkup(
    createElement(DepositAddressesPanel, {
      program: v6Program,
      teams: [],
      signer: donor1,
      revision: 0,
      onAction: () => undefined,
    }),
  )
  assert.match(
    html,
    /This earmark has already spent part of what donors gave\. If it closes now, every donor, including you, gets the same share of what is left: about 75% of what they gave\./,
  )
  // General fund and tooling are 100% backed, so only one warning renders
  const matches = html.match(/has already spent part of what donors gave/g) ?? []
  assert.equal(matches.length, 1)

  // Closed funds do not show the active-deposit dilution warning
  const closedHtml = renderToStaticMarkup(
    createElement(DepositAddressesPanel, {
      program: { ...v6Program, status: 'closed' },
      teams: [],
      signer: donor1,
      revision: 0,
      onAction: () => undefined,
    }),
  )
  assert.doesNotMatch(closedHtml, /has already spent part of what donors gave/)
})

test('F13(c): storage deposit hint covers release 5/6 write actions with maxDeposit and skips legacy v4 warning', () => {
  assert.equal(
    storageDepositHintForCall({ release: '6', method: 'Fund' }),
    'Gas fee 0.0288 GNOT. It may also lock up to 2 GNOT of storage deposit for the data it writes.',
  )
  assert.equal(
    storageDepositHintForCall({ release: '6', method: 'Vote' }),
    'Gas fee 0.0384 GNOT. It may also lock up to 0.5 GNOT of storage deposit for the data it writes.',
  )
  assert.equal(
    storageDepositHintForCall({ release: '5', method: 'Withdraw' }),
    'Gas fee 0.0288 GNOT. It may also lock up to 0.5 GNOT of storage deposit for the data it writes.',
  )
  assert.equal(storageDepositHintForCall({ release: '4', method: 'Fund' }), null)

  // Real action builders on release 6
  assert.equal(
    actionStorageDepositHint(createProgram('6')),
    'Gas fee 0.0288 GNOT. It may also lock up to 2 GNOT of storage deposit for the data it writes.',
  )
  assert.equal(
    actionStorageDepositHint(fundProgram(v6Program)),
    'Gas fee 0.0288 GNOT. It may also lock up to 2 GNOT of storage deposit for the data it writes.',
  )
  assert.equal(
    actionStorageDepositHint(applyOpenGrant(v6Program, 'docs')),
    'Gas fee 0.0576 GNOT. It may also lock up to 2 GNOT of storage deposit for the data it writes.',
  )
  assert.equal(
    actionStorageDepositHint(sweepDeposit(v6Program, 'docs', donor1)),
    'Gas fee 0.0576 GNOT. It may also lock up to 2 GNOT of storage deposit for the data it writes.',
  )
  assert.equal(
    actionStorageDepositHint(returnDeposit(v6Program, 'docs', donor1)),
    'Gas fee 0.0576 GNOT. It may also lock up to 0.5 GNOT of storage deposit for the data it writes.',
  )
  const sampleItem: Reservation = {
    id: '1',
    lane: 'docs',
    recipient: applicant,
    amount: '50000',
    status: 'reserved',
    period: '0',
    deadline: '500',
    canExpire: false,
    paid: false,
  }
  const withdrawAction = treasuryAction(v6Program, 'Collect payout', 'Collect payout.', 'Withdraw', [v6Program.id, 'docs', '1'])
  assert.equal(
    actionStorageDepositHint(withdrawAction),
    'Gas fee 0.0288 GNOT. It may also lock up to 0.5 GNOT of storage deposit for the data it writes.',
  )
  const sampleCommitment = 'b'.repeat(64)
  assert.equal(
    actionStorageDepositHint(decideItem(v6Program, sampleItem, sampleCommitment, true, 'open_grants')),
    'Gas fee 0.0384 GNOT. It may also lock up to 0.5 GNOT of storage deposit for the data it writes.',
  )

  // Legacy v4 reimbursements keeps its detailed storageDepositEstimate instead of the short hint
  const v4ReimbSubmit = submitItem(v4Program, 'reimbursements', 'reimbursements')
  assert.ok(v4ReimbSubmit.storageDepositEstimate)
  assert.equal(actionStorageDepositHint(v4ReimbSubmit), null)
})

test('F13(a) and docs host redirects: cross-host links use absolute URLs and next.config redirects app routes', async () => {
  const site = 'https://earmarked.space'
  const footerOnDocs = renderToStaticMarkup(createElement(Footer, { site }))
  assert.match(footerOnDocs, /href="https:\/\/earmarked\.space\/treasury"/)
  assert.match(footerOnDocs, /href="https:\/\/earmarked\.space\/check"/)
  assert.match(footerOnDocs, /href="https:\/\/earmarked\.space\/treasury\/playground"/)

  const tryItOnDocs = renderToStaticMarkup(createElement(TryIt, { site }))
  assert.match(tryItOnDocs, /href="https:\/\/earmarked\.space\/treasury"/)
  assert.match(tryItOnDocs, /href="https:\/\/earmarked\.space\/treasury\/playground"/)

  const docLinkOnDocs = renderToStaticMarkup(createElement(DocLink, { href: '/ai', site, children: 'Connect your AI' }))
  assert.equal(docLinkOnDocs, '<a href="https://earmarked.space/ai">Connect your AI</a>')

  const routeStateHtml = renderToStaticMarkup(
    createElement(RouteState, { code: '404', title: 'Not found', actions: null, children: 'Missing' }),
  )
  assert.match(routeStateHtml, /<a class="quiet-link" href="\/docs">Docs<\/a>/)

  const redirects = await nextConfig.redirects!()
  const docsRedirects = redirects.filter((rule) =>
    rule.has?.some((h) => h.type === 'host' && h.value === 'docs.earmarked.space'),
  )
  const bySource = new Map(docsRedirects.map((r) => [r.source, r.destination]))
  assert.equal(bySource.get('/docs'), '/')
  assert.equal(bySource.get('/check'), 'https://earmarked.space/check')
  assert.equal(bySource.get('/check/:path*'), 'https://earmarked.space/check/:path*')
  assert.equal(bySource.get('/treasury'), 'https://earmarked.space/treasury')
  assert.equal(bySource.get('/treasury/:path*'), 'https://earmarked.space/treasury/:path*')
  assert.equal(bySource.get('/ai'), 'https://earmarked.space/ai')
  assert.equal(bySource.get('/sign'), 'https://earmarked.space/sign')
  assert.equal(bySource.get('/updates'), 'https://earmarked.space/updates')
  // Root stays on docs host (handled by rewrites, not redirects)
  assert.equal(bySource.has('/'), false)
})

test('Small fixes: Cursor MCP link points to cursor.com/docs/context/mcp and browser GET /api/mcp returns helpful 405 HTML', async () => {
  const cursor = AI_CLIENTS.find((c) => c.id === 'cursor')
  assert.ok(cursor)
  assert.equal(cursor.helpUrl, 'https://cursor.com/docs/context/mcp')

  // Browser GET with Accept: text/html gets a helpful 405 HTML page linking to /ai
  const browserResp = await mcpGet(
    new Request('https://earmarked.space/api/mcp', {
      headers: { Accept: 'text/html,application/xhtml+xml' },
    }),
  )
  assert.equal(browserResp.status, 405)
  assert.equal(browserResp.headers.get('allow'), 'POST, OPTIONS')
  assert.match(browserResp.headers.get('content-type') ?? '', /^text\/html/i)
  const html = await browserResp.text()
  assert.match(html, /MCP/i)
  assert.match(html, /https:\/\/earmarked\.space\/ai/)

  // Non-browser GET preserves JSON-RPC 405 + Allow header + /ai pointer
  const apiResp = await mcpGet()
  assert.equal(apiResp.status, 405)
  assert.equal(apiResp.headers.get('allow'), 'POST, OPTIONS')
  const body = (await apiResp.json()) as { error: { message: string } }
  assert.match(body.error.message, /never signs or broadcasts/i)
  assert.match(body.error.message, /https:\/\/earmarked\.space\/ai/)
})
