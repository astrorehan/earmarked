import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { GET } from '../app/api/treasury/route'
import {
  addPolicy,
  cancelItem,
  cancelPendingEscalationLimits,
  cancelPendingPolicy,
  configurePolicy,
  createProgram,
  decideItem,
  decidePartialItem,
  executeAddPolicy,
  executeEscalationLimits,
  executeUnfreezeLane,
  freezeLane,
  fundProgram,
  queueAddPolicy,
  queueEscalationLimits,
  queueUnfreezeLane,
  readFields,
  redeemStake,
  resolveDeadlock,
  retirePolicy,
  rotateEscalationRoles,
  standardPolicyPresets,
  submitItem,
  type Action,
} from '../lib/actions'
import {
  CURRENT_RELEASE,
  hasDynamicLanes,
  hasEarmarks,
  hasMultiAsset,
  isExitWindowOpen,
  isPolicyLane,
  knownPolicyKind,
  realms,
  RELEASES,
  transactionLink,
  type Bucket,
  type LanePolicy,
  type Program,
  type Reservation,
} from '../lib/budget'
import { formatLeftoverPreviewNote, previewPooledLeftovers } from '../lib/leftover-preview'
import { evaluatePolicySpend, onChainSpendView } from '../lib/spending'
import { realmAddress } from '../lib/transfer-proof'
import { gnokeyCommand, tokenFundingCalls } from '../lib/wallet'

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const requester = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const petty = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const finance = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const reviewer1 = 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8'
const reviewer2 = 'g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7'
const reviewer3 = 'g1774whqzhz722ul0zypu5gv7j9ud76eydg8w9wt'
const donor1 = 'g1vd3kxcmrvd3kxcmrvd3kxcmrvd3kxcmra2rlnw'
const v5 = realms('5')
const treasuryV5Addr = realmAddress(v5.treasury)
const digest = '4b'.repeat(32)

function gnoNumber(value: number | bigint, type = '1024') {
  if (value === 0 || value === 0n) return { T: { value: type } }
  const bytes = Buffer.alloc(8)
  bytes.writeBigInt64LE(BigInt(value))
  return { T: { value: type }, N: bytes.toString('base64') }
}

const gnoString = (value: string) => ({ T: { value: '16' }, V: { value } })
const gnoAddress = (value: string) => ({ T: { ID: '.uverse.address' }, V: { value } })
const gnoBoolean = (value: boolean) => gnoNumber(Number(value), '4')
const record = (...fields: unknown[]) => ({ V: { Fields: fields } })
const list = (...items: unknown[]) => ({
  V: { Base: { List: items }, Offset: '0', Length: String(items.length) },
})

function rpcData(payload: unknown) {
  return Response.json({
    result: {
      response: {
        ResponseBase: {
          Data: Buffer.from(JSON.stringify(payload)).toString('base64'),
        },
      },
    },
  })
}
const qeval = (...results: unknown[]) => rpcData({ results })

function rpcInput(input: URL | string) {
  const url = new URL(input)
  return {
    path: JSON.parse(url.searchParams.get('path')!),
    data: Buffer.from(url.searchParams.get('data')!.slice(2), 'hex').toString(),
  }
}

function request(query: string) {
  return GET(new NextRequest(`http://localhost/api/treasury?${query}`))
}

function gnoLedger(funded: number, available: number, reserved: number, claimable: number, paid: number) {
  return record(gnoNumber(funded), gnoNumber(available), gnoNumber(reserved), gnoNumber(claimable), gnoNumber(paid))
}

function gnoBucket(
  earmark: string,
  { funded = 0, available = 0, reserved = 0, claimable = 0, paid = 0, contributed = 0, donors = 0, refunded = 0, lapsed = 0, redeemable = false } = {},
) {
  return record(
    gnoString(earmark),
    gnoLedger(funded, available, reserved, claimable, paid),
    gnoNumber(contributed),
    gnoNumber(donors, '32'),
    gnoNumber(refunded),
    gnoNumber(lapsed),
    gnoBoolean(redeemable),
  )
}

function gnoV5Reservation({
  id = 1, lane = 'reimbursements', recipient = reviewer3, amount = 150, status = 'approved',
  period = 0, deadline = 300, memo = 'Travel', expired = false, paid = false,
  requested = 200, fromEarmark = 120, fromGeneral = 30, note = 'Hotel only',
} = {}) {
  return record(
    gnoNumber(id), gnoString(lane), gnoAddress(recipient), gnoNumber(amount), gnoString(status),
    gnoNumber(period), gnoNumber(deadline), gnoString(memo), gnoBoolean(expired), gnoBoolean(paid),
    gnoNumber(requested), gnoNumber(fromEarmark), gnoNumber(fromGeneral), gnoString(note),
  )
}

function gnoV5Program({ status = 'active', currentHeight = 1600200, unpaidClaims = 150 } = {}) {
  const reimbPolicy = record(
    gnoString('reimbursements'), gnoString(v5.reimbursements), gnoAddress(petty),
    gnoNumber(500), gnoNumber(300), gnoBoolean(false), gnoBoolean(true), gnoNumber(150),
    gnoNumber(600), gnoNumber(350), gnoNumber(1600250),
    gnoBoolean(false), gnoNumber(0), gnoBoolean(false),
    gnoBucket('reimbursements', { funded: 400, available: 280, reserved: 0, claimable: 120, paid: 0, contributed: 400, donors: 2, redeemable: true }),
  )
  const escPolicy = record(
    gnoString('grants'), gnoString(v5.escalation), gnoAddress(finance),
    gnoNumber(1000), gnoNumber(600), gnoBoolean(false), gnoBoolean(true), gnoNumber(0),
    gnoNumber(0), gnoNumber(0), gnoNumber(0),
    gnoBoolean(true), gnoNumber(1600300), gnoBoolean(false),
    gnoBucket('grants', { funded: 300, available: 300, contributed: 300, donors: 1 }),
  )
  const pendingPol = record(
    gnoString('ops'), gnoString(v5.maintenance), gnoNumber(400), gnoNumber(200), gnoBoolean(false), gnoNumber(1600260),
  )
  return record(
    gnoNumber(5), gnoString('Earmarked v5 Fund'), gnoAddress(sponsor), gnoAddress(''), gnoString(status),
    gnoString('ugnot'), gnoString('ugnot'), gnoNumber(6, '32'),
    gnoNumber(100), gnoNumber(20), gnoNumber(0), gnoNumber(0), gnoNumber(currentHeight),
    gnoNumber(1600000), gnoNumber(1601800), gnoNumber(0), gnoNumber(1800), gnoNumber(300), gnoNumber(300),
    gnoNumber(0), gnoNumber(0), gnoNumber(0), gnoBoolean(false), gnoNumber(1),
    gnoLedger(1200, 1050, 0, 150, 0),
    list(reimbPolicy, escPolicy),
    gnoBucket('', { funded: 500, available: 470, claimable: 30, contributed: 500, donors: 1 }),
    list(pendingPol),
    gnoNumber(unpaidClaims),
  )
}

function prepare(action: Action, values: Record<string, string> = {}) {
  const fields = action.fields ?? []
  const form = new FormData()
  for (const field of fields) form.set(field.name, values[field.name] ?? field.defaultValue ?? '')
  return action.prepare(readFields(form, fields))
}

const sampleBucket = (earmark: string, available: string, contributed = available, donors = 1): Bucket => ({
  earmark,
  balance: { funded: contributed, available, reserved: '0', claimable: '0', paid: '0' },
  contributed,
  donors,
  refunded: '0',
  lapsed: '0',
  redeemable: false,
})

const samplePolicies: LanePolicy[] = [
  {
    lane: 'reimbursements', path: v5.reimbursements, address: petty, registered: true,
    periodCap: '500', itemCap: '300', canBreachFloor: false, used: '0',
    pendingPeriodCap: '0', pendingItemCap: '0', pendingCapsETA: '0',
    frozen: false, pendingUnfreezeETA: '0', retired: false,
    earmark: sampleBucket('reimbursements', '200'),
  },
  {
    lane: 'grants', path: v5.escalation, address: finance, registered: true,
    periodCap: '1000', itemCap: '600', canBreachFloor: false, used: '0',
    pendingPeriodCap: '0', pendingItemCap: '0', pendingCapsETA: '0',
    frozen: false, pendingUnfreezeETA: '0', retired: false,
    earmark: sampleBucket('grants', '400'),
  },
  {
    lane: 'legacy', path: v5.maintenance, address: sponsor, registered: true,
    periodCap: '300', itemCap: '100', canBreachFloor: false, used: '0',
    pendingPeriodCap: '0', pendingItemCap: '0', pendingCapsETA: '0',
    frozen: false, pendingUnfreezeETA: '0', retired: true,
    earmark: sampleBucket('legacy', '0', '0', 0),
  },
]

const sampleProgram: Program = {
  id: '5', release: '5', title: 'Earmarked v5 Fund', sponsor, status: 'active',
  asset: 'ugnot', assetSymbol: 'ugnot', assetDecimals: 6, govDelay: '20', reserveFloor: '100',
  pendingFloor: '0', pendingFloorETA: '0', startHeight: '100', issueEndHeight: '1900',
  issueClosedHeight: '0', periodBlocks: '300', maxHoldBlocks: '300', period: '0',
  activeReservations: '0', pruned: false,
  balance: { funded: '900', available: '900', reserved: '0', claimable: '0', paid: '0' },
  policies: Object.fromEntries(samplePolicies.map((p) => [p.lane, p])),
  policyList: samplePolicies,
  general: sampleBucket('', '300'),
  pendingPolicies: [{ lane: 'ops', path: v5.maintenance, periodCap: '400', itemCap: '200', canBreachFloor: false, eta: '150' }],
  unpaidClaims: '0',
}

test('release 5 plumbing follows the configured CURRENT_RELEASE and exposes escalation and reserved lane checks', () => {
  assert.deepEqual(RELEASES, ['1', '2', '3', '4', '5', '6', 'mainnet'])
  assert.equal(CURRENT_RELEASE, RELEASES.find((release) => release === process.env.NEXT_PUBLIC_SHARED_BUDGET_RELEASE) ?? 'mainnet')
  assert.equal(hasDynamicLanes('5'), true)
  assert.equal(hasMultiAsset('5'), true)
  assert.equal(hasEarmarks('5'), true)
  assert.equal(hasEarmarks('4'), false)
  assert.match(v5.treasury, /\/earmarked\/treasury\/v5$/)
  assert.match(v5.reimbursements, /\/earmarked\/reimbursements\/v5$/)
  assert.match(v5.escalation, /\/earmarked\/escalation\/v5$/)
  assert.equal(knownPolicyKind('5', 'grants', v5.escalation), 'escalation')
  assert.equal(knownPolicyKind('5', 'reimbursements', v5.reimbursements), 'reimbursements')
  for (const reserved of ['refund', 'period', 'check', 'donor', 'earmark', 'general', 'page']) {
    assert.equal(isPolicyLane(reserved, '5'), false, reserved)
  }
  assert.equal(isPolicyLane('general', '4'), true)
  assert.equal(isExitWindowOpen({ pendingCapsETA: '200' }, 'active'), true)
  assert.equal(isExitWindowOpen({ pendingCapsETA: '200' }), true)
  assert.equal(isExitWindowOpen({ pendingCapsETA: '200' }, 'issuance_closed'), false)
  assert.equal(isExitWindowOpen({ pendingCapsETA: '200' }, 'closed'), false)
  assert.equal(isExitWindowOpen({ pendingCapsETA: '0' }, 'active'), false)
})

test('v5 workspace decodes 29-field ProgramView, 15-field PolicyView, BucketView, PendingPolicyView, and 14-field ReservationView', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    assert.ok(data.startsWith(`${v5.treasury}.func()`))
    assert.match(data, /GetProgram\(5\)/)
    return qeval(
      gnoV5Program(),
      list(list(gnoV5Reservation()), list()),
    )
  })
  const response = await request('release=5&program=5')
  assert.equal(response.status, 200)
  const ws = await response.json()
  assert.equal(ws.height, '1600200')
  assert.equal(ws.refund, null)
  assert.equal(ws.program.unpaidClaims, '150')
  assert.deepEqual(ws.program.general, {
    earmark: '',
    balance: { funded: '500', available: '470', reserved: '0', claimable: '30', paid: '0' },
    contributed: '500', donors: 1, refunded: '0', lapsed: '0', redeemable: false,
  })
  assert.deepEqual(ws.program.pendingPolicies, [{
    lane: 'ops', path: v5.maintenance, periodCap: '400', itemCap: '200', canBreachFloor: false, eta: '1600260',
  }])
  assert.equal(ws.program.policies.grants.frozen, true)
  assert.equal(ws.program.policies.grants.pendingUnfreezeETA, '1600300')
  assert.equal(ws.program.policies.reimbursements.earmark.donors, 2)
  assert.equal(ws.program.policies.reimbursements.earmark.redeemable, true)
  const [item] = ws.activity.reimbursements.items
  assert.equal(item.amount, '150')
  assert.equal(item.requested, '200')
  assert.equal(item.fromEarmark, '120')
  assert.equal(item.fromGeneral, '30')
  assert.equal(item.note, 'Hotel only')
})

test('v5 donor receipt, paged donor list, and 14-field CheckSpend decode all new fields and constraints', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    if (data === `${v5.treasury}.GetDonor(5, address("${donor1}"))`) {
      return qeval(record(
        gnoAddress(donor1),
        list(
          record(gnoString(''), gnoNumber(500), gnoNumber(5000), gnoNumber(400), gnoNumber(0), gnoBoolean(false)),
          record(gnoString('reimbursements'), gnoNumber(200), gnoNumber(5000), gnoNumber(140), gnoNumber(0), gnoBoolean(true)),
        ),
      ))
    }
    if (data === `${v5.treasury}.ListDonors(5, "reimbursements", 0, 11)`) {
      const entries = Array.from({ length: 11 }, (_, i) =>
        record(gnoAddress(i === 0 ? donor1 : sponsor), gnoNumber(200 + i), gnoNumber(i * 10)),
      )
      return qeval(list(...entries))
    }
    if (data.includes('CheckSpend(5, "reimbursements", 450)')) {
      return qeval(
        gnoBoolean(false), gnoNumber(450), gnoNumber(350), gnoNumber(250), gnoNumber(200),
        gnoString('earmarked_elsewhere'), gnoNumber(500), gnoNumber(500), gnoNumber(250),
        gnoNumber(150), gnoNumber(100), gnoNumber(300), gnoNumber(0), gnoNumber(1600201),
      )
    }
    if (data.includes('CheckSpend(5, "grants", 100)')) {
      return qeval(
        gnoBoolean(false), gnoNumber(100), gnoNumber(0), gnoNumber(0), gnoNumber(100),
        gnoString('lane_frozen'), gnoNumber(600), gnoNumber(1000), gnoNumber(0),
        gnoNumber(300), gnoNumber(100), gnoNumber(280), gnoNumber(0), gnoNumber(1600201),
      )
    }
    assert.fail(`Unexpected query: ${data}`)
  })

  const donorRes = await request(`view=donor&release=5&program=5&address=${donor1}`)
  assert.equal(donorRes.status, 200)
  assert.deepEqual(await donorRes.json(), {
    donor: donor1,
    stakes: [
      { earmark: '', contributed: '500', shareBps: 5000, estimate: '400', redeemed: '0', redeemable: false },
      { earmark: 'reimbursements', contributed: '200', shareBps: 5000, estimate: '140', redeemed: '0', redeemable: true },
    ],
  })

  const donorsRes = await request('view=donors&release=5&program=5&earmark=reimbursements&offset=0')
  assert.equal(donorsRes.status, 200)
  const page = await donorsRes.json()
  assert.equal(page.earmark, 'reimbursements')
  assert.equal(page.donors.length, 10)
  assert.equal(page.next, 10)
  assert.deepEqual(page.donors[0], { donor: donor1, contributed: '200', redeemed: '0' })

  const checkRes = await request('view=check&release=5&program=5&lane=reimbursements&amount=450')
  assert.equal(checkRes.status, 200)
  const check = await checkRes.json()
  assert.equal(check.bindingConstraint, 'earmarked_elsewhere')
  assert.equal(check.earmarkRoom, '150')
  assert.equal(check.generalRoom, '100')
  assert.equal(check.elsewhereEarmarked, '300')

  const frozenRes = await request('view=check&release=5&program=5&lane=grants&amount=100')
  assert.equal(frozenRes.status, 200)
  assert.equal((await frozenRes.json()).bindingConstraint, 'lane_frozen')
})

test('v5 escalation roles, limits, RequestView, exposure, review queue, and reimbursements v5 7-field ExpenseView decode properly', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    if (data === `${v5.treasury}.GetProgram(5)`) return qeval(gnoV5Program())
    if (data.startsWith(`${v5.escalation}.func()`)) {
      assert.match(data, /GetRoles\(5, "grants"\)/)
      assert.match(data, /GetLimits\(5, "grants"\)/)
      return qeval(
        record(
          gnoString('grants'), gnoAddress(requester), gnoAddress(petty), gnoAddress(finance),
          list(gnoAddress(reviewer1), gnoAddress(reviewer2), gnoAddress(reviewer3)),
          gnoNumber(2, '32'),
        ),
        record(gnoNumber(100), gnoNumber(400), gnoNumber(150), gnoNumber(500), gnoNumber(1600350)),
      )
    }
    if (data === `${v5.escalation}.GetRequest(5, "grants", 2)`) {
      return qeval(record(
        gnoBoolean(false), gnoString(digest), gnoNumber(3, '32'), gnoNumber(550),
        gnoString('approved'), gnoNumber(450), gnoString('Capped hardware line'),
        list(gnoString('approved'), gnoString(''), gnoString('')),
        list(gnoAddress(reviewer1), gnoAddress(''), gnoAddress('')),
        gnoV5Reservation({ id: 2, lane: 'grants', recipient: donor1, amount: 500, requested: 500, status: 'reserved', note: '' }),
      ))
    }
    if (data === `${v5.escalation}.GetExposure(5, "grants", address("${donor1}"))`) {
      return qeval(gnoNumber(550))
    }
    if (data === `${v5.reimbursements}.GetExpense(5, "reimbursements", 1)`) {
      return qeval(record(
        gnoBoolean(false), gnoString(digest), gnoString('approved'),
        gnoV5Reservation({ id: 1, lane: 'reimbursements', amount: 150, requested: 200, note: 'Hotel only' }),
        gnoAddress(requester), gnoNumber(150), gnoString('Hotel only'),
      ))
    }
    if (data.includes('ListReservations(5, "grants"')) {
      return qeval(
        list(gnoV5Reservation({ id: 2, lane: 'grants', recipient: donor1, status: 'reserved' })),
        gnoNumber(-1),
        list(gnoNumber(0)),
      )
    }
    if (data.startsWith(`${v5.escalation}.[]bool{`)) {
      assert.match(data, /r\.Tier == 3 && r\.Votes\[1\] == ""/)
      return qeval(list(gnoBoolean(true)))
    }
    assert.fail(`Unexpected query: ${data}`)
  })

  const rolesRes = await request('view=policy&release=5&program=5&lane=grants')
  assert.equal(rolesRes.status, 200)
  assert.deepEqual(await rolesRes.json(), {
    kind: 'escalation',
    submitter: requester,
    pettyApprover: petty,
    financeOfficer: finance,
    reviewers: [reviewer1, reviewer2, reviewer3],
    quorum: 2,
    limits: { pettyLimit: '100', standardLimit: '400', pendingPetty: '150', pendingStandard: '500', pendingETA: '1600350' },
  })

  const reqRes = await request('view=item&release=5&program=5&lane=grants&item=2')
  assert.equal(reqRes.status, 200)
  const req = await reqRes.json()
  assert.equal(req.tier, 3)
  assert.equal(req.exposure, '550')
  assert.equal(req.financeVote, 'approved')
  assert.equal(req.approvedAmount, '450')
  assert.equal(req.reason, 'Capped hardware line')
  assert.deepEqual(req.votes, ['approved', '', ''])

  const expRes = await request(`view=exposure&release=5&program=5&lane=grants&address=${donor1}`)
  assert.equal(expRes.status, 200)
  assert.deepEqual(await expRes.json(), { exposure: '550' })

  const expenseRes = await request('view=item&release=5&program=5&lane=reimbursements&item=1')
  assert.equal(expenseRes.status, 200)
  const expense = await expenseRes.json()
  assert.equal(expense.submittedBy, requester)
  assert.equal(expense.approvedAmount, '150')
  assert.equal(expense.reason, 'Hotel only')

  const queueRes = await request(`view=activity&release=5&program=5&lane=grants&filter=review&address=${reviewer2}`)
  assert.equal(queueRes.status, 200)
  assert.deepEqual((await queueRes.json()).items.map((entry: Reservation) => entry.id), ['2'])
})

test('v5 indexer history and proof decode earmarks, redemptions, freeze/retire, partial approvals, and escalation submissions', async (t) => {
  const hash = '7f'.repeat(32)
  const event = (type: string, pkg_path: string, attrs: Record<string, string>) => ({
    type, pkg_path, attrs: Object.entries({ program: '5', ...attrs }).map(([key, value]) => ({ key, value })),
  })
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const url = new URL(input)
    if (url.pathname === '/abci_query') return qeval(gnoV5Program())
    if (String(input) === transactionLink(hash, '5')) {
      return Response.json({
        result: {
          height: '1600250',
          tx_result: {
            ResponseBase: {
              Events: [
                { '@type': '/bank.TransferEvent', from: treasuryV5Addr, to: donor1, coins: '140ugnot' },
                event('Redeemed', v5.treasury, { earmark: 'reimbursements', donor: donor1, amount: '140', reason: 'exit_window' }),
              ],
            },
          },
        },
      })
    }
    return Response.json({
      data: {
        latestBlockHeight: 1600260,
        getTransactions: [{
          hash, block_height: 1600250, index: 0,
          response: {
            events: [
              event('ProgramFunded', v5.treasury, { funder: donor1, asset: 'ugnot', amount: '200', earmark: 'reimbursements' }),
              event('Redeemed', v5.treasury, { earmark: 'reimbursements', donor: donor1, amount: '140', reason: 'exit_window' }),
              event('EarmarkLapsed', v5.treasury, { lane: 'reimbursements', amount: '60' }),
              event('LaneFrozen', v5.treasury, { lane: 'grants' }),
              event('LaneUnfreezeQueued', v5.treasury, { lane: 'grants' }),
              event('LaneUnfrozen', v5.treasury, { lane: 'grants' }),
              event('PolicyRetired', v5.treasury, { lane: 'reimbursements' }),
              event('PolicyQueued', v5.treasury, { lane: 'ops' }),
              event('PolicyAdded', v5.treasury, { lane: 'ops' }),
              event('Approved', v5.treasury, { lane: 'reimbursements', item: '1', amount: '150', requested: '200', released: '50', note: 'Hotel only' }),
              event('RequestSubmitted', v5.escalation, { lane: 'grants', item: '2', tier: '3', exposure: '550' }),
            ],
          },
        }],
      },
    })
  })

  const histRes = await request('view=history&release=5&program=5')
  assert.equal(histRes.status, 200)
  const hist = await histRes.json()
  const events = hist.transactions[0].events
  assert.equal(events.length, 11)
  assert.deepEqual(events[0], { type: 'ProgramFunded', amount: '200', actor: donor1, earmark: 'reimbursements' })
  assert.deepEqual(events[1], { type: 'Redeemed', amount: '140', actor: donor1, earmark: 'reimbursements', reason: 'exit_window' })
  assert.deepEqual(events[9], {
    type: 'Approved', lane: 'reimbursements', item: '1', amount: '150', requested: '200', released: '50', note: 'Hotel only',
  })
  assert.deepEqual(events[10], { type: 'RequestSubmitted', lane: 'grants', item: '2', tier: '3', exposure: '550' })

  const proofRes = await request(`view=proof&hash=${hash}`)
  assert.equal(proofRes.status, 200)
  const proofData = await proofRes.json()
  assert.deepEqual(proofData.transfers, [
    { source: 'bank', amount: '140', denom: 'ugnot', sender: treasuryV5Addr, recipient: donor1 },
  ])
})

test('v5 local and on-chain spending checks separate earmark room, general room, and new binding constraints', () => {
  const reimb = samplePolicies[0] // earmark=200, general=300, floor=100 -> generalRoom=200, poolRoom=400, elsewhere=400
  const ok = evaluatePolicySpend(sampleProgram, reimb, 300n)
  assert.equal(ok.allowed, true)
  assert.equal(ok.earmarkRoom, 200n)
  assert.equal(ok.generalRoom, 200n)
  assert.equal(ok.elsewhereEarmarked, 400n)

  // With itemCap=900, periodCap=900, amount=600 exceeds raw available (200+300=500) but <= 500 + 400 elsewhere -> earmarked_elsewhere
  const bigReimb = { ...reimb, itemCap: '900', periodCap: '900' }
  const elsewhere = evaluatePolicySpend(sampleProgram, bigReimb, 600n)
  assert.equal(elsewhere.allowed, false)
  assert.equal(elsewhere.bindingConstraint, 'earmarked_elsewhere')
  assert.equal(elsewhere.maxAllowed, 400n)

  // Amount 450 <= raw available 500, > poolRoom 400 -> reserve_floor (floor protects general only)
  const floored = evaluatePolicySpend(sampleProgram, bigReimb, 450n)
  assert.equal(floored.allowed, false)
  assert.equal(floored.bindingConstraint, 'reserve_floor')

  const frozen = evaluatePolicySpend(sampleProgram, { ...reimb, frozen: true }, 50n)
  assert.equal(frozen.allowed, false)
  assert.equal(frozen.bindingConstraint, 'lane_frozen')
  assert.equal(frozen.maxAllowed, 0n)

  const retired = evaluatePolicySpend(sampleProgram, samplePolicies[2], 50n)
  assert.equal(retired.allowed, false)
  assert.equal(retired.bindingConstraint, 'lane_retired')

  const onChain = onChainSpendView({
    allowed: false, amount: '450', available: '350', maxAllowed: '250', shortfall: '200',
    bindingConstraint: 'earmarked_elsewhere', itemRoom: '500', periodRoom: '500', poolRoom: '250',
    earmarkRoom: '150', generalRoom: '100', elsewhereEarmarked: '300',
  }, false, '350')
  assert.equal(onChain.bindingConstraint, 'earmarked_elsewhere')
  assert.equal(onChain.earmarkRoom, 150n)
  assert.equal(onChain.generalRoom, 100n)
  assert.equal(onChain.elsewhereEarmarked, 300n)
})

test('v5 funding, redemption, freeze/unfreeze, retire, and late lane actions build exact calls', () => {
  assert.equal(standardPolicyPresets('5').some((preset) => preset.id === 'escalation'), true)

  const create = prepare(createProgram('5'), {
    title: 'V5', asset: 'ugnot', reserveFloor: '100', periodBlocks: '300', issueBlocks: '1800', holdBlocks: '300', govDelay: '20',
  })
  assert.equal(create.realm, v5.treasury)
  assert.equal(create.method, 'CreateProgram')

  // Funding: general vs earmarked, excludes retired lanes, replaces v4 warning with v5 promise
  const fundAction = fundProgram(sampleProgram, 'reimbursements')
  assert.match(fundAction.description, /only be spent by that team/)
  assert.match(fundAction.description, /returned pro rata/)
  assert.doesNotMatch(fundAction.description, /goes to the treasurer/)
  const earmarkOptions = fundAction.fields?.[0].options ?? []
  assert.deepEqual(earmarkOptions.map((o) => o.value), ['', 'reimbursements', 'grants'])

  const fundGeneral = prepare(fundAction, { earmark: '', amount: '500' })
  assert.deepEqual(fundGeneral, {
    realm: v5.treasury, method: 'Fund', args: ['5', ''], amount: '500', denom: 'ugnot', release: '5', program: '5',
  })
  const fundEarmark = prepare(fundAction, { earmark: 'reimbursements', amount: '250' })
  assert.deepEqual(fundEarmark, {
    realm: v5.treasury, method: 'Fund', args: ['5', 'reimbursements'], amount: '250', denom: 'ugnot', release: '5', program: '5',
  })

  // Token funding in v5 passes [programID, earmark, amount] and tokenFundingCalls reads args[2]
  const tokenProgram: Program = { ...sampleProgram, asset: 'grc20:credits' }
  const fundToken = prepare(fundProgram(tokenProgram, 'grants'), { earmark: 'grants', amount: '75' })
  assert.deepEqual(fundToken, {
    realm: v5.treasury, method: 'FundToken', args: ['5', 'grants', '75'], release: '5', program: '5',
  })
  const tokenCalls = tokenFundingCalls(fundToken, 'grc20:credits', {
    asset: 'grc20:credits', allowance: '10', spender: treasuryV5Addr,
    tokenRealm: 'gno.land/r/example/credits/v1', approvalMethod: 'Allow',
  })
  assert.equal(tokenCalls.length, 2)
  assert.deepEqual(tokenCalls[0].args, [treasuryV5Addr, '75'])

  // Redeem
  assert.deepEqual(prepare(redeemStake(sampleProgram, 'reimbursements', '140')), {
    realm: v5.treasury, method: 'Redeem', args: ['5', 'reimbursements'], release: '5', program: '5',
  })

  // Treasurer controls: Freeze, Unfreeze, Retire, QueueAddPolicy, ExecuteAddPolicy, CancelPendingPolicy
  assert.deepEqual(prepare(freezeLane(sampleProgram, 'grants')), {
    realm: v5.treasury, method: 'FreezeLane', args: ['5', 'grants'], release: '5', program: '5',
  })
  assert.deepEqual(prepare(queueUnfreezeLane(sampleProgram, 'grants')), {
    realm: v5.treasury, method: 'QueueUnfreezeLane', args: ['5', 'grants'], release: '5', program: '5',
  })
  assert.deepEqual(prepare(executeUnfreezeLane(sampleProgram, 'grants')), {
    realm: v5.treasury, method: 'ExecuteUnfreezeLane', args: ['5', 'grants'], release: '5', program: '5',
  })
  assert.deepEqual(prepare(retirePolicy(sampleProgram, 'reimbursements')), {
    realm: v5.treasury, method: 'RetirePolicy', args: ['5', 'reimbursements'], release: '5', program: '5',
  })
  const queueAdd = queueAddPolicy(sampleProgram)
  assert.deepEqual(prepare(queueAdd, { lane: 'security', policyPath: v5.maintenance, periodCap: '400', itemCap: '200', canBreachFloor: 'false' }), {
    realm: v5.treasury, method: 'QueueAddPolicy', args: ['5', 'security', v5.maintenance, '400', '200', 'false'], release: '5', program: '5',
  })
  assert.throws(() => prepare(queueAdd, { lane: 'ops', policyPath: v5.maintenance, periodCap: '400', itemCap: '200' }), /not used or queued/)
  assert.throws(() => prepare(queueAdd, { lane: 'general', policyPath: v5.maintenance, periodCap: '400', itemCap: '200' }), /not reserved/)
  assert.throws(() => prepare(addPolicy({ ...sampleProgram, status: 'draft' }), { lane: 'donor', policyPath: v5.maintenance, periodCap: '400', itemCap: '200' }), /not reserved/)
  assert.deepEqual(prepare(executeAddPolicy(sampleProgram, 'ops')), {
    realm: v5.treasury, method: 'ExecuteAddPolicy', args: ['5', 'ops'], release: '5', program: '5',
  })
  assert.deepEqual(prepare(cancelPendingPolicy(sampleProgram, 'ops')), {
    realm: v5.treasury, method: 'CancelPendingPolicy', args: ['5', 'ops'], release: '5', program: '5',
  })
})

test('v5 partial approvals and escalation policy builders enforce all contract validations', () => {
  const reimbItem: Reservation = {
    id: '1', lane: 'reimbursements', recipient: donor1, amount: '200', status: 'reserved',
    period: '0', deadline: '250', canExpire: false, paid: false,
  }
  const partialReimb = decidePartialItem(sampleProgram, reimbItem, digest)
  assert.throws(() => prepare(partialReimb, { evidence: digest, amount: '150', reason: '' }), /smaller than requested/)
  assert.throws(() => prepare(partialReimb, { evidence: digest, amount: '201', reason: 'Over' }), /at most 200/)
  assert.deepEqual(prepare(partialReimb, { evidence: digest, amount: '150', reason: 'Hotel only' }), {
    realm: v5.reimbursements, method: 'DecidePartial', args: ['5', 'reimbursements', '1', digest, '150', 'Hotel only'], release: '5', program: '5',
  })
  // Equal to requested allows empty reason
  assert.deepEqual(prepare(partialReimb, { evidence: digest, amount: '200', reason: '' }).args, [
    '5', 'reimbursements', '1', digest, '200', '',
  ])

  // Escalation Configure
  const escConfig = configurePolicy('grants', sampleProgram)
  const validConfig = {
    requester, pettyApprover: petty, financeOfficer: finance,
    reviewers: `${reviewer1}, ${reviewer2}, ${reviewer3}`, quorum: '2',
    pettyLimit: '100', standardLimit: '400',
  }
  assert.deepEqual(prepare(escConfig, validConfig), {
    realm: v5.escalation, method: 'Configure',
    args: ['5', 'grants', requester, petty, finance, `${reviewer1},${reviewer2},${reviewer3}`, '2', '100', '400'],
    release: '5', program: '5',
  })
  assert.throws(() => prepare(escConfig, { ...validConfig, pettyLimit: '400', standardLimit: '400' }), /larger than Tier 1/)
  assert.throws(() => prepare(escConfig, { ...validConfig, requester: finance }), /cannot also be an approver/)
  assert.throws(() => prepare(escConfig, { ...validConfig, reviewers: `${finance},${reviewer2}` }), /cannot also be a Tier 3 reviewer/)
  assert.throws(() => prepare(escConfig, { ...validConfig, pettyApprover: finance }), /different addresses/)

  // Escalation Submit, Review, ReviewPartial, Cancel, ResolveDeadlock, RotateRoles, Queue/Execute/Cancel Limits
  const escRoles = {
    kind: 'escalation' as const, submitter: requester, pettyApprover: petty, financeOfficer: finance,
    reviewers: [reviewer1, reviewer2, reviewer3], quorum: 2,
    limits: { pettyLimit: '100', standardLimit: '400', pendingPetty: '0', pendingStandard: '0', pendingETA: '0' },
  }
  const escSubmit = submitItem(sampleProgram, 'grants', escRoles)
  assert.deepEqual(prepare(escSubmit, { recipient: donor1, amount: '500', hold: '50', digest, memo: 'Server cluster' }), {
    realm: v5.escalation, method: 'Submit',
    args: ['5', 'grants', donor1, '500', '50', digest, 'Server cluster'],
    release: '5', program: '5',
  })
  assert.throws(() => prepare(escSubmit, { recipient: finance, amount: '200', hold: '50', digest }), /other than the finance approver/)

  const escItem: Reservation = { ...reimbItem, id: '2', lane: 'grants', amount: '500' }
  assert.deepEqual(prepare(decideItem(sampleProgram, escItem, digest, true), { evidence: digest }), {
    realm: v5.escalation, method: 'Review', args: ['5', 'grants', '2', digest, 'true'], release: '5', program: '5',
  })
  const partialEsc = decidePartialItem(sampleProgram, escItem, digest)
  assert.deepEqual(prepare(partialEsc, { evidence: digest, amount: '450', reason: 'Trimmed shipping' }), {
    realm: v5.escalation, method: 'ReviewPartial', args: ['5', 'grants', '2', digest, '450', 'Trimmed shipping'], release: '5', program: '5',
  })
  assert.deepEqual(prepare(cancelItem(sampleProgram, escItem)), {
    realm: v5.escalation, method: 'Cancel', args: ['5', 'grants', '2'], release: '5', program: '5',
  })
  assert.deepEqual(prepare(resolveDeadlock(sampleProgram, escItem)), {
    realm: v5.escalation, method: 'ResolveDeadlock', args: ['5', 'grants', '2'], release: '5', program: '5',
  })
  assert.deepEqual(prepare(rotateEscalationRoles(sampleProgram, 'grants', escRoles), {
    requester, pettyApprover: petty, financeOfficer: finance, reviewers: `${reviewer1},${reviewer2},${donor1}`,
  }), {
    realm: v5.escalation, method: 'RotateRoles',
    args: ['5', 'grants', requester, petty, finance, `${reviewer1},${reviewer2},${donor1}`, '2'],
    release: '5', program: '5',
  })
  assert.throws(() => prepare(rotateEscalationRoles(sampleProgram, 'grants', escRoles), {
    requester, pettyApprover: petty, financeOfficer: finance, reviewers: `${reviewer1},${reviewer2}`,
  }), /Keep exactly 3 Tier 3 reviewers/)
  assert.throws(() => prepare(rotateEscalationRoles(sampleProgram, 'grants'), {
    requester, pettyApprover: petty, financeOfficer: finance, reviewers: `${reviewer1},${reviewer2}`,
  }), /current roles to load/)
  assert.deepEqual(prepare(queueEscalationLimits(sampleProgram, 'grants', escRoles.limits), { pettyLimit: '150', standardLimit: '500' }), {
    realm: v5.escalation, method: 'QueueLimits', args: ['5', 'grants', '150', '500'], release: '5', program: '5',
  })
  assert.throws(() => prepare(queueEscalationLimits(sampleProgram, 'grants'), { pettyLimit: '500', standardLimit: '500' }), /larger than Tier 1/)
  assert.deepEqual(prepare(executeEscalationLimits(sampleProgram, 'grants')), {
    realm: v5.escalation, method: 'ExecuteLimits', args: ['5', 'grants'], release: '5', program: '5',
  })
  assert.deepEqual(prepare(cancelPendingEscalationLimits(sampleProgram, 'grants')), {
    realm: v5.escalation, method: 'CancelPendingLimits', args: ['5', 'grants'], release: '5', program: '5',
  })

  // Small gas budget for v5 payouts and lane freezes
  assert.match(gnokeyCommand(prepare(redeemStake(sampleProgram, '')), donor1), /-gas-fee 28800ugnot -gas-wanted 24000000/)
  assert.match(gnokeyCommand(prepare(freezeLane(sampleProgram, 'grants')), sponsor), /-gas-fee 28800ugnot -gas-wanted 24000000/)
})

test('v5 evaluatePolicySpend and fundProgram block teams with a queued cap change regardless of height', () => {
  const pausedPolicy: LanePolicy = {
    ...samplePolicies[0],
    pendingPeriodCap: '900',
    pendingItemCap: '500',
    pendingCapsETA: '100',
  }
  const pausedProgram: Program = {
    ...sampleProgram,
    policies: { ...sampleProgram.policies, reimbursements: pausedPolicy },
    policyList: [pausedPolicy, ...samplePolicies.slice(1)],
  }
  const check = evaluatePolicySpend(pausedProgram, pausedPolicy, 100n)
  assert.equal(check.allowed, false)
  assert.equal(check.maxAllowed, 0n)
  assert.equal(check.bindingConstraint, 'exit_window')

  // Earmarked deposit into paused team is rejected, while general fund deposit still prepares.
  assert.throws(
    () => prepare(fundProgram(pausedProgram, 'reimbursements'), { earmark: 'reimbursements', amount: '100' }),
    /queued limit change.*block 100/i,
  )
  const generalCall = prepare(fundProgram(pausedProgram, ''), { earmark: '', amount: '100' })
  assert.equal(generalCall.method, 'Fund')
  assert.deepEqual(generalCall.args, ['5', ''])
})

test('previewPooledLeftovers handles fresh epoch, fully backed, and diluted buckets with BigInt math', () => {
  const mkBucket = (available: string, reserved: string, contributed: string): Bucket => ({
    earmark: 'grants',
    balance: { funded: contributed, available, reserved, claimable: '0', paid: '0' },
    contributed,
    donors: 1,
    refunded: '0',
    lapsed: '0',
    redeemable: false,
  })

  // Fresh epoch: B == 0, live > 0 -> returns null (show nothing)
  assert.equal(previewPooledLeftovers(mkBucket('0', '0', '10000000'), 1_000_000n), null)
  // Empty bucket: live == 0 -> returns null
  assert.equal(previewPooledLeftovers(mkBucket('0', '0', '0'), 1_000_000n), null)
  // Fully backed: B == live or B > live -> returns null
  assert.equal(previewPooledLeftovers(mkBucket('10000000', '0', '10000000'), 1_000_000n), null)
  assert.equal(previewPooledLeftovers(mkBucket('6000000', '4000000', '10000000'), 1_000_000n), null)
  assert.equal(previewPooledLeftovers(mkBucket('12000000', '0', '10000000'), 1_000_000n), null)

  // Diluted: 1.2 GNOT backing (available + reserved) of 10 GNOT live, depositing 2 GNOT
  const diluted = previewPooledLeftovers(mkBucket('200000', '1000000', '10000000'), '2000000')
  assert.ok(diluted)
  assert.equal(diluted.backing, 1_200_000n)
  assert.equal(diluted.live, 10_000_000n)
  assert.equal(diluted.backingPercent, 12)
  assert.equal(diluted.backingLabel, '12%')
  // floor(2_000_000 * (1_200_000 + 2_000_000) / (10_000_000 + 2_000_000)) = floor(6_400_000_000_000 / 12_000_000) = 533_333
  assert.equal(diluted.immediateRefund, 533_333n)

  const note = formatLeftoverPreviewNote(diluted, 'ugnot', 'grants')
  assert.match(note, /This team's earmark is backed at 12%/)
  assert.match(note, /1\.20 of 10\.00 GNOT contributed is still unspent/)
  assert.match(note, /0\.533333 GNOT/)

  // Sub-1% backing uses "<1%" label and never rounds up to 100%
  const tiny = previewPooledLeftovers(mkBucket('5', '0', '1000'), 100n)
  assert.ok(tiny)
  assert.equal(tiny.backingLabel, '<1%')
  assert.equal(tiny.immediateRefund, (100n * 105n) / 1100n)

  // Without deposit amount yet, immediateRefund is omitted and general fund subject is used
  const noAmount = previewPooledLeftovers(mkBucket('150', '0', '300'))
  assert.ok(noAmount)
  assert.equal(noAmount.immediateRefund, undefined)
  const generalNote = formatLeftoverPreviewNote(noAmount, 'uother', '')
  assert.match(generalNote, /The general fund is backed at 50% \(150 of 300 uother/)
})

test('a donor with no stakes decodes as an empty receipt, not an Onyx error', async (t) => {
  const { getDonor } = await import('../lib/onyx')
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    assert.equal(data, `${v5.treasury}.GetDonor(2, address("${donor1}"))`)
    // Onyx sends a nil slice as its type with no value.
    return qeval(record(gnoAddress(donor1), { T: { '@type': '/gno.SliceType', Elt: { '@type': '/gno.RefType', ID: 'StakeView' } } }))
  })
  assert.deepEqual(await getDonor('2', donor1, '5'), { donor: donor1, stakes: [] })
})

test('v5 wallet directory queries EscalationRolesRotated with petty_approver and matches CSV reviewers in Configure and RotateRoles', async (t) => {
  let seenWhere: any
  t.mock.method(globalThis, 'fetch', async (_input: URL | string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body))
    seenWhere = body.variables.where
    return Response.json({
      data: {
        latestBlockHeight: 1670900,
        getTransactions: [
          {
            hash: 'b1'.repeat(32),
            block_height: 1670850,
            index: 0,
            messages: [
              {
                value: {
                  pkg_path: v5.maintenance,
                  func: 'Configure',
                  args: ['11', 'maintenance', requester, `${reviewer1},${reviewer2},${reviewer3}`, '2'],
                },
              },
            ],
            response: {
              events: [
                {
                  type: 'PolicyRegistered',
                  pkg_path: v5.treasury,
                  attrs: [
                    { key: 'program', value: '11' },
                    { key: 'path', value: v5.maintenance },
                  ],
                },
              ],
            },
          },
          {
            hash: 'b2'.repeat(32),
            block_height: 1670840,
            index: 0,
            messages: [
              {
                value: {
                  pkg_path: v5.escalation,
                  func: 'Configure',
                  args: ['12', 'grants', requester, petty, finance, `${reviewer1}, ${reviewer2}, ${reviewer3}`, '2', '100', '400'],
                },
              },
            ],
            response: {
              events: [
                {
                  type: 'PolicyRegistered',
                  pkg_path: v5.treasury,
                  attrs: [
                    { key: 'program', value: '12' },
                    { key: 'path', value: v5.escalation },
                  ],
                },
              ],
            },
          },
          {
            hash: 'b3'.repeat(32),
            block_height: 1670830,
            index: 0,
            messages: [
              {
                value: {
                  pkg_path: v5.escalation,
                  func: 'RotateRoles',
                  args: ['13', 'grants', requester, petty, finance, `${reviewer1},${reviewer2},${reviewer3}`, '2'],
                },
              },
            ],
            response: {
              events: [
                {
                  type: 'EscalationRolesRotated',
                  pkg_path: v5.escalation,
                  attrs: [
                    { key: 'program', value: '13' },
                    { key: 'requester', value: requester },
                    { key: 'petty_approver', value: petty },
                    { key: 'finance', value: finance },
                  ],
                },
              ],
            },
          },
          {
            hash: 'b4'.repeat(32),
            block_height: 1670820,
            index: 0,
            messages: [
              {
                value: {
                  pkg_path: v5.escalation,
                  func: 'Configure',
                  args: ['14', 'grants', requester, petty, finance, `${reviewer2}extra,${reviewer3}`, '2', '100', '400'],
                },
              },
            ],
            response: {
              events: [
                {
                  type: 'PolicyRegistered',
                  pkg_path: v5.treasury,
                  attrs: [
                    { key: 'program', value: '14' },
                    { key: 'path', value: v5.escalation },
                  ],
                },
              ],
            },
          },
        ],
      },
    })
  })

  const res = await request(`view=wallet-programs&release=5&address=${reviewer2}`)
  assert.equal(res.status, 200)
  // Programs 11 (maintenance CSV), 12 (escalation Configure CSV), and 13 (escalation RotateRoles CSV) match; 14 does not.
  assert.deepEqual(await res.json(), { ids: ['11', '12', '13'], next: null })

  const orClauses: any[] = seenWhere._or
  assert.ok(
    orClauses.some((clause) => clause.messages?.value?.MsgCall?.func?.eq === 'Configure' && clause.messages?.value?.MsgCall?.args?.like === reviewer2),
    'Configure filter should use args.like',
  )
  assert.ok(
    orClauses.some((clause) =>
      clause.response?.events?.GnoEvent?.pkg_path?.eq === v5.escalation &&
      clause.response?.events?.GnoEvent?.type?.eq === 'EscalationRolesRotated' &&
      clause.response?.events?.GnoEvent?.attrs?.key?.eq === 'petty_approver',
    ),
    'escalation rotation filter should query EscalationRolesRotated with petty_approver',
  )
  assert.ok(
    !orClauses.some((clause) =>
      clause.response?.events?.GnoEvent?.pkg_path?.eq === v5.escalation &&
      clause.response?.events?.GnoEvent?.type?.eq === 'RolesRotated',
    ),
    'escalation rotation filter must not query RolesRotated',
  )
})

test('v5 escalation item reader decodes submittedBy and financeVoter in a single qeval', async (t) => {
  let requestQueries = 0
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    if (data === `${v5.treasury}.GetProgram(5)`) return qeval(gnoV5Program())
    if (data.startsWith(`${v5.escalation}.func() (RequestView, address, address)`)) {
      requestQueries++
      assert.match(data, /GetRequest\(5, "grants", 2\)/)
      assert.match(data, /mustLane\(5, "grants"\)\.mustRequest\(2\)/)
      assert.match(data, /req\.submittedBy, req\.financeVoter/)
      return qeval(
        record(
          gnoBoolean(false), gnoString(digest), gnoNumber(3, '32'), gnoNumber(550),
          gnoString('approved'), gnoNumber(0), gnoString(''),
          list(gnoString('approved'), gnoString(''), gnoString('')),
          list(gnoAddress(reviewer1), gnoAddress(''), gnoAddress('')),
          gnoV5Reservation({ id: 2, lane: 'grants', recipient: donor1, amount: 500, requested: 500, status: 'reserved', note: '' }),
        ),
        gnoAddress(requester),
        gnoAddress(finance),
      )
    }
    assert.fail(`Unexpected query: ${data}`)
  })

  const res = await request('view=item&release=5&program=5&lane=grants&item=2')
  assert.equal(res.status, 200)
  const item = await res.json()
  assert.equal(requestQueries, 1)
  assert.equal(item.submittedBy, requester)
  assert.equal(item.financeVoter, finance)
  assert.equal(item.financeVote, 'approved')
})
