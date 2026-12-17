import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { GET as treasuryApiGet } from '../app/api/treasury/route'
import {
  applyOpenGrant,
  cancelItem,
  configurePolicy,
  decideItem,
  decidePartialItem,
  pruneOpenGrantsClosed,
  readFields,
  registerFromRegistry,
  rescueDeposit,
  resolveDeadlock,
  returnDeposit,
  rotateReviewer,
  standardPolicyPresets,
  submitItem,
  sweepDeposit,
} from '../lib/actions'
import {
  CURRENT_RELEASE,
  defaultProgramFor,
  hasEarmarks,
  hasOpenFunding,
  isPolicyLane,
  knownPolicyKind,
  policyInfo,
  realms,
  RELEASES,
  SHOWCASES,
  showcasesFor,
  TESTNET_SHOWCASES,
  isOfficialFund,
  type PolicyDetails,
  type Program,
  type Reservation,
} from '../lib/budget'
import {
  depositAddress,
  depositExplorerPath,
  depositFundExplorerPath,
  depositSubpath,
  derivePkgSubAddr,
  gnokeyDepositSendCommand,
  packageAddress,
  validateRefundAddress,
} from '../lib/deposit'
import {
  handleGetAuthority,
  handleGetDepositAddress,
  handleGetNextActions,
} from '../lib/mcp/read-tools'
import {
  handlePrepareApplyOpenGrant,
  handlePrepareDeposit,
  handlePrepareKeeper,
  handlePrepareRegisterToken,
  handlePrepareReview,
  handlePrepareSubmitRequest,
} from '../lib/mcp/write-tools'
import {
  getDeposit,
  getItemDetails,
  getOpenApplicationOf,
  getPolicyDetails,
} from '../lib/onyx'
import { buildSignUrl, parseSignParams } from '../lib/sign-link'

const deployer = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'
const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const reviewer1 = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const reviewer2 = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const reviewer3 = 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8'
const applicant = 'g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5'
const digest = 'a1'.repeat(32)
const commitment = 'b2'.repeat(32)

function gnoNumber(value: number | bigint, type = '1024') {
  if (value === 0 || value === 0n) return { T: { value: type } }
  const bytes = Buffer.alloc(8)
  bytes.writeBigInt64LE(BigInt(value))
  return { T: { value: type }, N: bytes.toString('base64') }
}

const gnoInt = (value: number) => gnoNumber(value, '32')
const gnoString = (value: string) => ({ T: { value: '16' }, V: { value } })
const gnoAddress = (value: string) => ({ T: { ID: '.uverse.address' }, V: { value } })
const gnoBoolean = (value: boolean) => gnoNumber(Number(value), '4')
const record = (...fields: unknown[]) => ({ V: { Fields: fields } })
const list = (...items: unknown[]) => ({
  V: { Base: { List: items }, Offset: '0', Length: String(items.length) },
})

function qeval(...results: unknown[]) {
  return Response.json({
    result: {
      response: {
        ResponseBase: {
          Data: Buffer.from(JSON.stringify({ results })).toString('base64'),
        },
      },
    },
  })
}

function decodeExpr(input: RequestInfo | URL): string {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url)
  const data = url.searchParams.get('data') ?? ''
  return Buffer.from(data.slice(2), 'hex').toString('utf8')
}

async function withMockFetch<T>(
  handler: (expr: string, url: string) => Response | Promise<Response>,
  fn: () => Promise<T>,
): Promise<T> {
  const prev = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    return handler(decodeExpr(input), url)
  }) as typeof fetch
  try {
    return await fn()
  } finally {
    globalThis.fetch = prev
  }
}

function ledgerRecord(funded: number, available: number, reserved: number, claimable: number, paid: number) {
  return record(gnoNumber(funded), gnoNumber(available), gnoNumber(reserved), gnoNumber(claimable), gnoNumber(paid))
}

function bucketRecord(earmark: string, available: number, contributed = available, donors = 1, redeemable = false) {
  return record(
    gnoString(earmark),
    ledgerRecord(contributed, available, 0, 0, Math.max(0, contributed - available)),
    gnoNumber(contributed),
    gnoInt(donors),
    gnoNumber(0),
    gnoNumber(0),
    gnoBoolean(redeemable),
  )
}

function v6ProgramRecord(opts: {
  id?: number
  status?: string
  asset?: string
  height?: number
  frozen?: boolean
  retired?: boolean
} = {}) {
  const paths = realms('6')
  const asset = opts.asset ?? 'ugnot'
  return record(
    gnoNumber(opts.id ?? 1),
    gnoString('Release 6 Community Grants'),
    gnoAddress(sponsor),
    gnoAddress(''),
    gnoString(opts.status ?? 'active'),
    gnoString(asset),
    gnoString(asset === 'ugnot' ? 'GNOT' : 'WUGNOT'),
    gnoInt(6),
    gnoNumber(100_000),
    gnoNumber(20),
    gnoNumber(0),
    gnoNumber(0),
    gnoNumber(opts.height ?? 1_800_100),
    gnoNumber(1_800_000),
    gnoNumber(1_810_000),
    gnoNumber(0),
    gnoNumber(10_000),
    gnoNumber(500),
    gnoNumber(400),
    gnoNumber(1),
    gnoNumber(0),
    gnoNumber(0),
    gnoBoolean(false),
    gnoNumber(1),
    ledgerRecord(1_000_000, 700_000, 100_000, 0, 200_000),
    list(
      record(
        gnoString('grants'),
        gnoString(paths.openGrants),
        gnoAddress(packageAddress(paths.openGrants)),
        gnoNumber(500_000),
        gnoNumber(250_000),
        gnoBoolean(false),
        gnoBoolean(true),
        gnoNumber(100_000),
        gnoNumber(0),
        gnoNumber(0),
        gnoNumber(0),
        gnoBoolean(Boolean(opts.frozen)),
        gnoNumber(0),
        gnoBoolean(Boolean(opts.retired)),
        bucketRecord('grants', 300_000, 400_000, 2, opts.status === 'closed'),
      ),
    ),
    bucketRecord('', 400_000, 600_000, 1, opts.status === 'closed'),
    list(),
    gnoNumber(0),
  )
}

function v6ReservationRecord(id: number, amount = 100_000, opts: { recipient?: string; status?: string; deadline?: number } = {}) {
  return record(
    gnoNumber(id),
    gnoString('grants'),
    gnoAddress(opts.recipient ?? applicant),
    gnoNumber(amount),
    gnoString(opts.status ?? 'reserved'),
    gnoNumber(0),
    gnoNumber(opts.deadline ?? 1_800_400),
    gnoString('Build Onyx widget'),
    gnoBoolean(false),
    gnoBoolean(false),
    gnoNumber(amount),
    gnoNumber(amount),
    gnoNumber(0),
    gnoString(''),
  )
}

function sampleV6Program(asset = 'ugnot'): Program {
  const paths = realms('6')
  const policy = {
    lane: 'grants',
    path: paths.openGrants,
    address: packageAddress(paths.openGrants),
    registered: true,
    periodCap: '500000',
    itemCap: '250000',
    canBreachFloor: false,
    used: '0',
    pendingPeriodCap: '0',
    pendingItemCap: '0',
    pendingCapsETA: '0',
    frozen: false,
    pendingUnfreezeETA: '0',
    retired: false,
  }
  return {
    id: '1',
    release: '6',
    title: 'Release 6 Fund',
    sponsor,
    status: 'active',
    asset,
    assetSymbol: asset === 'ugnot' ? 'GNOT' : 'WUGNOT',
    assetDecimals: 6,
    govDelay: '20',
    reserveFloor: '100000',
    startHeight: '1800000',
    issueEndHeight: '1810000',
    periodBlocks: '500',
    maxHoldBlocks: '400',
    period: '0',
    activeReservations: '0',
    balance: { funded: '1000000', available: '900000', reserved: '0', claimable: '0', paid: '100000' },
    policies: { grants: policy },
    policyList: [policy],
  }
}

test('release 6 constants, open_grants policy kind, and CURRENT_RELEASE stay consistent', () => {
  assert.equal(CURRENT_RELEASE, RELEASES.find((release) => release === process.env.NEXT_PUBLIC_SHARED_BUDGET_RELEASE) ?? 'mainnet')
  // Mainnet runs the showcases with real GNOT; the Onyx testnet keeps the ones that ran there first.
  assert.deepEqual(SHOWCASES, {
    live: { release: 'mainnet', program: '1' },
    grants: { release: 'mainnet', program: '2' },
    stipends: { release: 'mainnet', program: '3' },
    settled: { release: 'mainnet', program: '4' },
    govdao: { release: 'mainnet', program: '5' },
  })
  assert.deepEqual(TESTNET_SHOWCASES, {
    live: { release: '6', program: '3' },
    settled: { release: '6', program: '1' },
    grants: { release: '6', program: '4' },
    stipends: { release: '6', program: '6' },
    govdao: { release: '6', program: '5' },
  })
  assert.equal(showcasesFor('mainnet'), SHOWCASES)
  assert.equal(showcasesFor('6'), TESTNET_SHOWCASES)
  assert.equal(showcasesFor('4'), TESTNET_SHOWCASES)
  assert.equal(defaultProgramFor('mainnet'), '1')
  assert.equal(defaultProgramFor('6'), '3')
  assert.equal(defaultProgramFor('4'), '1')
  // Funds #5 to #7 (GovDAO return, stipends, one-signature setup) were run by the same showcase sponsor.
  for (const id of ['1', '2', '3', '4', '5', '6', '7']) assert.equal(isOfficialFund('6', id), true, id)
  assert.equal(isOfficialFund('6', '8'), false)
  // On mainnet the same sponsor runs Funds #1 to #5, and nothing else is vouched for.
  for (const id of ['1', '2', '3', '4', '5']) assert.equal(isOfficialFund('mainnet', id), true, id)
  assert.equal(isOfficialFund('mainnet', '6'), false)
  assert.equal(hasOpenFunding('mainnet'), true)
  assert.equal(hasEarmarks('mainnet'), true)
  assert.deepEqual(realms('mainnet'), realms('6'))
  assert.equal(isOfficialFund('5', '3'), true, 'the release 5 fallback showcase')
  assert.equal(hasEarmarks('6'), true)
  assert.equal(hasOpenFunding('6'), true)
  assert.equal(hasOpenFunding('5'), false)
  assert.equal(isPolicyLane('grants', '6'), true)
  assert.equal(isPolicyLane('refund', '6'), false)

  const paths = realms('6')
  assert.equal(knownPolicyKind('6', 'grants', paths.openGrants), 'open_grants')
  assert.equal(knownPolicyKind('6', 'ops', paths.maintenance), 'maintenance')
  const info = policyInfo('grants', 'open_grants')
  assert.equal(info.title, 'Grants')
  assert.equal(policyInfo('open_grants', 'open_grants').title, 'Open grants')
  assert.equal(info.item, 'Application')
  assert.equal(info.color, 'indigo')

  const presets6 = standardPolicyPresets('6')
  assert.ok(presets6.some((p) => p.id === 'open_grants' && p.path === paths.openGrants))
  const presets5 = standardPolicyPresets('5')
  assert.equal(presets5.some((p) => p.id === 'open_grants'), false)
})

test('lib/deposit matches Gno v1.8.0 chain.PackageAddress and chain.DerivePkgSubAddr vectors', () => {
  const paths = realms('6')
  assert.equal(packageAddress(paths.deposit), 'g1psuxffkymn4ae9kjpqevglt8mrzm0n7f0zthzt')
  assert.equal(packageAddress(paths.treasury), 'g17ggz07k7q9r094jds42qjkjc23c9c2jrkgtue4')

  assert.equal(depositSubpath('1', '', deployer), `1/general/${deployer}`)
  assert.equal(depositSubpath('1', 'grants', deployer), `1/grants.lane/${deployer}`)

  // Exact vectors computed directly with Gno v1.8.0 chain.DerivePkgSubAddr
  assert.equal(depositAddress('1', '', deployer, '6'), 'g10aqwfad3pt8z3h68s7y5mjnp2l3ee3q53cat0e')
  assert.equal(depositAddress('1', 'grants', deployer, '6'), 'g1cwkaxhv7hyjs9qmlvmpulqsywqmqdlw3nr40zz')
  assert.equal(
    derivePkgSubAddr(paths.deposit, `1/grants.lane/${deployer}`),
    'g1cwkaxhv7hyjs9qmlvmpulqsywqmqdlw3nr40zz',
  )

  // Validation rejects addresses inside Earmarked and invalid Gno addresses
  assert.equal(validateRefundAddress(deployer, '6'), undefined)
  assert.match(validateRefundAddress(packageAddress(paths.deposit), '6')!, /outside Earmarked/)
  assert.match(validateRefundAddress(packageAddress(paths.treasury), '6')!, /outside Earmarked/)
  assert.match(validateRefundAddress('not-an-address', '6')!, /invalid Gno address/)

  assert.ok(depositExplorerPath('1', '', deployer, '6').endsWith(`:1/general/${deployer}`))
  assert.ok(depositExplorerPath('1', 'grants', deployer, '6').endsWith(`:1/grants/${deployer}`))
  assert.ok(depositFundExplorerPath('1', '6').endsWith(':1'))

  const cmd = gnokeyDepositSendCommand({
    to: 'g1cwkaxhv7hyjs9qmlvmpulqsywqmqdlw3nr40zz',
    release: '6',
    amount: '500000',
    denom: 'ugnot',
    from: 'mykey',
  })
  assert.match(cmd, /gnokey maketx send/)
  assert.match(cmd, /-chainid onyx-1 /)
  const onMainnet = gnokeyDepositSendCommand({ to: 'g1cwkaxhv7hyjs9qmlvmpulqsywqmqdlw3nr40zz', release: 'mainnet' })
  assert.match(onMainnet, /-remote https:\/\/rpc\.gno\.land:443 -chainid gnoland-1 /)
  assert.match(cmd, /-to g1cwkaxhv7hyjs9qmlvmpulqsywqmqdlw3nr40zz/)
  assert.match(cmd, /-send 500000ugnot/)
  // A plain transfer burns about 1.24M gas on mainnet: a 0.01 GNOT fee, never the 1 GNOT it once asked for.
  assert.match(cmd, / -gas-fee 10000ugnot -gas-wanted 2000000 /)
  assert.match(onMainnet, / -gas-fee 10000ugnot -gas-wanted 2000000 /)
  assert.throws(() =>
    gnokeyDepositSendCommand({ to: 'g1cwkaxhv7hyjs9qmlvmpulqsywqmqdlw3nr40zz', release: '6', denom: 'grc20:foo' }),
  )
})

test('the inbox finds a refundable deposit while another fund is open, without a direct donor stake', async () => {
  const subrealm = depositAddress('5', 'grants', deployer, 'mainnet')
  await withMockFetch(
    (expr, url) => {
      if (new URL(url).pathname === '/graphql/query') {
        return Response.json({ data: { latestBlockHeight: 2339034, getTransactions: [{
          block_height: 2339021, index: 0,
          response: { events: [{
            type: 'DepositSwept', pkg_path: realms('mainnet').deposit,
            attrs: [
              { key: 'program', value: '5' }, { key: 'refund_to', value: deployer },
              { key: 'deposit', value: subrealm }, { key: 'actor', value: sponsor },
            ],
          }] },
        }] } })
      }
      const program = expr.match(/GetProgram\((\d+)\)/)?.[1]
      if (program) {
        const record = v6ProgramRecord({ id: Number(program), status: program === '5' ? 'closed' : 'active' })
        return expr.includes('[][]ReservationView') ? qeval(record, list(list())) : qeval(record)
      }
      if (expr.includes('GetCommittee(')) {
        return qeval(record(gnoString('grants'), list(gnoAddress(reviewer1)), gnoInt(1), gnoInt(10), gnoNumber(300)), list())
      }
      if (expr.includes('GetDonor(')) return qeval(record(gnoAddress(deployer), list()))
      if (expr.includes('GetDeposit(')) {
        const ready = expr.includes(`GetDeposit(5, "grants", address("${deployer}"))`)
        return qeval(record(
          gnoAddress(subrealm), gnoString(''), gnoString('ugnot'), gnoNumber(0), gnoString('refund'),
          gnoString(''), gnoNumber(ready ? 200_000 : 0), gnoNumber(0), gnoBoolean(ready),
        ))
      }
      throw new Error(expr)
    },
    async () => {
      const response = await treasuryApiGet(new NextRequest(
        `http://localhost/api/treasury?view=inbox&release=mainnet&program=1&address=${deployer}`,
      ))
      assert.equal(response.status, 200)
      const inbox = await response.json()
      assert.equal(inbox.funds.length, 1)
      assert.equal(inbox.funds[0].id, '5')
      assert.equal(inbox.noFunds, false)
      assert.equal(inbox.anyone.length, 1)
      assert.equal(inbox.anyone[0].kind, 'deposit_return')
      assert.equal(inbox.anyone[0].fundId, '5')
      assert.match(inbox.anyone[0].href, /program=5&release=mainnet/)
    },
  )
})

test('v6 readers decode GetCommittee, GetApplication, OpenApplicationOf, GetDeposit and API route handles v6 views', async () => {
  const paths = realms('6')
  const derivedAddr = depositAddress('1', 'grants', deployer, '6')

  await withMockFetch(
    (expr) => {
      if (expr.includes('GetProgram(1)')) return qeval(v6ProgramRecord())
      if (expr.includes('GetCommittee(1, "grants")')) {
        return qeval(
          record(
            gnoString('grants'),
            list(gnoAddress(reviewer1), gnoAddress(reviewer2), gnoAddress(reviewer3)),
            gnoInt(2),
            gnoInt(10),
            gnoNumber(300),
          ),
          list(gnoNumber(1), gnoNumber(2)),
        )
      }
      if (expr.includes('OpenApplications(1, "grants")')) {
        return qeval(list(gnoNumber(1), gnoNumber(2)))
      }
      if (expr.includes('OpenApplicationOf(1, "grants"')) {
        return qeval(gnoNumber(1))
      }
      if (expr.includes('GetApplication(1, "grants", 1)')) {
        return qeval(
          record(
            gnoBoolean(false),
            gnoString(commitment),
            gnoAddress(applicant),
            list(gnoString('approved'), gnoString(''), gnoString('')),
            list(gnoAddress(reviewer1), gnoAddress(''), gnoAddress('')),
            list(gnoNumber(80_000), gnoNumber(0), gnoNumber(0)),
            list(gnoString('Scope trimmed'), gnoString(''), gnoString('')),
            v6ReservationRecord(1, 100_000),
          ),
        )
      }
      if (expr.includes('GetDeposit(1, "grants"')) {
        return qeval(
          record(
            gnoAddress(derivedAddr),
            gnoString(`1/grants.lane/${deployer}`),
            gnoString('ugnot'),
            gnoNumber(250_000),
            gnoString('fund'),
            gnoString(''),
            gnoNumber(100_000),
            gnoNumber(0),
            gnoBoolean(false),
          ),
        )
      }
      throw new Error(`Unexpected qeval: ${expr}`)
    },
    async () => {
      const roles = await getPolicyDetails('6', '1', 'grants')
      assert.equal(roles.kind, 'open_grants')
      assert.equal(roles.quorum, 2)
      assert.equal(roles.maxOpen, 10)
      assert.equal(roles.maxHoldBlocks, '300')
      assert.deepEqual(roles.reviewers, [reviewer1, reviewer2, reviewer3])
      assert.deepEqual(roles.openApplications, ['1', '2'])

      const item = await getItemDetails('6', '1', 'grants', '1')
      assert.equal(item.applicant, applicant)
      assert.equal(item.evidence, commitment)
      assert.deepEqual(item.votes, ['approved', '', ''])
      assert.deepEqual(item.amounts, ['80000', '0', '0'])
      assert.deepEqual(item.reasons, ['Scope trimmed', '', ''])
      assert.equal(item.reservation.amount, '100000')

      const openId = await getOpenApplicationOf('1', 'grants', applicant, '6')
      assert.equal(openId, '1')

      const dep = await getDeposit('1', 'grants', deployer, '6')
      assert.equal(dep.address, derivedAddr)
      assert.equal(dep.waiting, '250000')
      assert.equal(dep.state, 'fund')
      assert.equal(dep.contributed, '100000')
      assert.equal(dep.redeemable, false)

      // API route: v6 deposit & open-applications succeed, v5 rejects them
      const depRes = await treasuryApiGet(
        new NextRequest(`http://localhost/api/treasury?release=6&view=deposit&program=1&earmark=grants&address=${deployer}`),
      )
      assert.equal(depRes.status, 200)
      const depJson = (await depRes.json()) as { address: string; waiting: string }
      assert.equal(depJson.address, derivedAddr)
      assert.equal(depJson.waiting, '250000')

      const openRes = await treasuryApiGet(
        new NextRequest(`http://localhost/api/treasury?release=6&view=open-applications&program=1&lane=grants&address=${applicant}`),
      )
      assert.equal(openRes.status, 200)
      const openJson = (await openRes.json()) as { openApplicationId: string }
      assert.equal(openJson.openApplicationId, '1')

      const openListRes = await treasuryApiGet(
        new NextRequest(`http://localhost/api/treasury?release=6&view=open-applications&program=1&lane=grants`),
      )
      assert.equal(openListRes.status, 200)
      const openListJson = (await openListRes.json()) as { openApplications: string[] }
      assert.deepEqual(openListJson.openApplications, ['1', '2'])

      const v5DepRes = await treasuryApiGet(
        new NextRequest(`http://localhost/api/treasury?release=5&view=deposit&program=1&address=${deployer}`),
      )
      assert.equal(v5DepRes.status, 400)
      assert.ok(paths.deposit.endsWith('/deposit/v6'))
    },
  )
})

test('v6 actions prepare valid calls for open_grants, deposit, and RegisterFromRegistry and gate v5', () => {
  const prog = sampleV6Program('ugnot')
  const paths = realms('6')
  const roles: PolicyDetails = {
    kind: 'open_grants',
    submitter: '',
    reviewers: [reviewer1, reviewer2, reviewer3],
    quorum: 2,
    maxOpen: 10,
    maxHoldBlocks: '300',
    openApplications: ['1'],
  }
  const reservation: Reservation = {
    id: '1',
    lane: 'grants',
    recipient: applicant,
    amount: '100000',
    status: 'reserved',
    period: '0',
    deadline: '1800400',
    memo: 'Grant',
    canExpire: false,
    paid: false,
  }

  // Configure open_grants (including single-reviewer committee quorum 1)
  const cfg = configurePolicy('grants', prog, 'open_grants').prepare([
    `${reviewer1},${reviewer2}`, '1', '10', '300',
  ])
  assert.equal(cfg.realm, paths.openGrants)
  assert.equal(cfg.method, 'Configure')
  assert.deepEqual(cfg.args, ['1', 'grants', `${reviewer1},${reviewer2}`, '1', '10', '300'])

  // Apply via submitItem and applyOpenGrant
  const applied1 = submitItem(prog, 'grants', roles).prepare(['80000', '200', digest, 'Build widget'])
  const applied2 = applyOpenGrant(prog, 'grants', roles).prepare(['80000', '200', digest, 'Build widget'])
  assert.deepEqual(applied1, applied2)
  assert.equal(applied1.method, 'Apply')
  assert.deepEqual(applied1.args, ['1', 'grants', '80000', '200', digest, 'Build widget'])

  // Approve, ApprovePartial, Reject, CancelApplication, ResolveDeadlock, RotateReviewer, PruneClosed
  const appCall = decideItem(prog, reservation, commitment, true, 'open_grants').prepare([commitment])
  assert.equal(appCall.method, 'Approve')
  assert.deepEqual(appCall.args, ['1', 'grants', '1', commitment])

  const rejCall = decideItem(prog, reservation, commitment, false, 'open_grants').prepare([commitment, 'Out of scope'])
  assert.equal(rejCall.method, 'Reject')
  assert.deepEqual(rejCall.args, ['1', 'grants', '1', commitment, 'Out of scope'])

  const partialCall = decidePartialItem(prog, reservation, commitment, 'open_grants').prepare([commitment, '60000', 'Trimmed scope'])
  assert.equal(partialCall.method, 'ApprovePartial')
  assert.deepEqual(partialCall.args, ['1', 'grants', '1', commitment, '60000', 'Trimmed scope'])

  const cancelCall = cancelItem(prog, reservation, 'open_grants').prepare([])
  assert.equal(cancelCall.method, 'CancelApplication')
  assert.deepEqual(cancelCall.args, ['1', 'grants', '1'])

  const deadlockCall = resolveDeadlock(prog, reservation, 'open_grants').prepare([])
  assert.equal(deadlockCall.method, 'ResolveDeadlock')
  assert.deepEqual(deadlockCall.args, ['1', 'grants', '1'])

  const rotCall = rotateReviewer(prog, 'grants', 3, 'open_grants').prepare(['0', reviewer3])
  assert.equal(rotCall.method, 'RotateReviewer')
  assert.deepEqual(rotCall.args, ['1', 'grants', '0', reviewer3])

  const pruneCall = pruneOpenGrantsClosed(prog, 'grants').prepare([])
  assert.equal(pruneCall.method, 'PruneClosed')
  assert.deepEqual(pruneCall.args, ['1', 'grants'])

  // RegisterFromRegistry
  const regCall = registerFromRegistry('6').prepare(['gno.land/r/gnoland/wugnot.wugnot'])
  assert.equal(regCall.realm, paths.treasury)
  assert.equal(regCall.method, 'RegisterFromRegistry')
  assert.deepEqual(regCall.args, ['gno.land/r/gnoland/wugnot.wugnot'])
  assert.throws(() => registerFromRegistry('5'), /release 6/)

  // Deposit actions
  const sweepCall = sweepDeposit(prog, 'grants', deployer).prepare([])
  assert.equal(sweepCall.realm, paths.deposit)
  assert.equal(sweepCall.method, 'Sweep')
  assert.deepEqual(sweepCall.args, ['1', 'grants', deployer])

  const retCall = returnDeposit(prog, '', deployer).prepare([])
  assert.equal(retCall.method, 'Return')
  assert.deepEqual(retCall.args, ['1', '', deployer])

  const rescueCall = rescueDeposit(prog, 'grants', deployer).prepare(['uother'])
  assert.equal(rescueCall.method, 'Rescue')
  assert.deepEqual(rescueCall.args, ['1', 'grants', deployer, 'uother'])
  assert.throws(() => rescueDeposit(prog, 'grants', deployer).prepare(['ugnot']), /Sweep or Return/)

  // GRC20 fund rejects deposit sweep/return
  const tokenProg = sampleV6Program('grc20:wugnot')
  assert.throws(() => sweepDeposit(tokenProg, '', deployer), /native coins only/)
  assert.throws(() => returnDeposit(tokenProg, '', deployer), /native coins only/)
})

test('release 6 sign links round-trip deposit, openGrants, and RegisterFromRegistry and reject them on release 5', () => {
  const paths = realms('6')
  const cases = [
    { realm: paths.treasury, method: 'RegisterFromRegistry', args: ['gno.land/r/gnoland/wugnot.wugnot'], release: '6' as const },
    { realm: paths.deposit, method: 'Sweep', args: ['1', 'grants', deployer], release: '6' as const, program: '1' },
    { realm: paths.deposit, method: 'Return', args: ['1', '', deployer], release: '6' as const, program: '1' },
    { realm: paths.deposit, method: 'Rescue', args: ['1', 'grants', deployer, 'uother'], release: '6' as const, program: '1' },
    { realm: paths.openGrants, method: 'Configure', args: ['1', 'grants', `${reviewer1},${reviewer2}`, '2', '10', '300'], release: '6' as const, program: '1' },
    { realm: paths.openGrants, method: 'Apply', args: ['1', 'grants', '100000', '200', digest, 'Build widget'], release: '6' as const, program: '1' },
    { realm: paths.openGrants, method: 'Approve', args: ['1', 'grants', '1', commitment], release: '6' as const, program: '1' },
    { realm: paths.openGrants, method: 'ApprovePartial', args: ['1', 'grants', '1', commitment, '60000', 'Smaller scope'], release: '6' as const, program: '1' },
    { realm: paths.openGrants, method: 'Reject', args: ['1', 'grants', '1', commitment, 'Missing milestones'], release: '6' as const, program: '1' },
    { realm: paths.openGrants, method: 'ResolveDeadlock', args: ['1', 'grants', '1'], release: '6' as const, program: '1' },
    { realm: paths.openGrants, method: 'CancelApplication', args: ['1', 'grants', '1'], release: '6' as const, program: '1' },
    { realm: paths.openGrants, method: 'RotateReviewer', args: ['1', 'grants', '0', reviewer3], release: '6' as const, program: '1' },
  ]

  for (const call of cases) {
    const url = buildSignUrl(call, { base: 'https://earmarked.space' })
    assert.ok(url, `expected signUrl for ${call.method}`)
    const parsed = parseSignParams(new URL(url!).searchParams)
    assert.equal(parsed.call.release, '6')
    assert.equal(parsed.call.realm, call.realm)
    assert.equal(parsed.call.method, call.method)
    assert.deepEqual(parsed.call.args, call.args)
  }

  // Release 5 must reject v6-only realms and methods
  assert.throws(() =>
    parseSignParams(new URLSearchParams({
      release: '5',
      realm: 'treasury',
      func: 'RegisterFromRegistry',
      regKey: 'gno.land/r/gnoland/wugnot.wugnot',
    })),
    /cannot be signed|release 6/,
  )
  assert.throws(() =>
    parseSignParams(new URLSearchParams({
      release: '5',
      realm: 'deposit',
      func: 'Sweep',
      programID: '1',
      earmark: '',
      refundTo: deployer,
    })),
    /not available on release 5/,
  )
  assert.throws(() =>
    parseSignParams(new URLSearchParams({
      release: '5',
      realm: 'openGrants',
      func: 'Apply',
      programID: '1',
      lane: 'grants',
      amount: '100',
      holdBlocks: '50',
      proofDigest: digest,
      memo: 'hi',
    })),
    /not available on release 5/,
  )
})

test('MCP tools support release 6 deposit addresses, open grants, and RegisterFromRegistry', async () => {
  const derivedAddr = depositAddress('1', 'grants', deployer, '6')

  await withMockFetch(
    (expr) => {
      if (expr.includes('CheckSpend(1, "grants"')) {
        return qeval(
          gnoBoolean(true), gnoNumber(50_000), gnoNumber(250_000), gnoNumber(250_000), gnoNumber(0), gnoString(''),
          gnoNumber(250_000), gnoNumber(400_000), gnoNumber(600_000), gnoNumber(300_000), gnoNumber(300_000), gnoNumber(0),
          gnoNumber(0), gnoNumber(1_800_100),
        )
      }
      if (expr.includes('[][]ReservationView')) {
        return qeval(v6ProgramRecord(), list(list(v6ReservationRecord(1, 100_000))))
      }
      if (expr.includes('GetProgram(1)')) return qeval(v6ProgramRecord())
      if (expr.includes('GetDeposit(1, "grants"')) {
        return qeval(
          record(
            gnoAddress(derivedAddr),
            gnoString(`1/grants.lane/${deployer}`),
            gnoString('ugnot'),
            gnoNumber(200_000),
            gnoString('fund'),
            gnoString(''),
            gnoNumber(150_000),
            gnoNumber(0),
            gnoBoolean(true),
          ),
        )
      }
      if (expr.includes('GetCommittee(1, "grants")')) {
        return qeval(
          record(
            gnoString('grants'),
            list(gnoAddress(reviewer1), gnoAddress(reviewer2)),
            gnoInt(2),
            gnoInt(10),
            gnoNumber(300),
          ),
          list(gnoNumber(1)),
        )
      }
      if (expr.includes('OpenApplications(1, "grants")')) {
        return qeval(list(gnoNumber(1)))
      }
      if (expr.includes(`OpenApplicationOf(1, "grants", address("${applicant}"))`)) {
        return qeval(gnoNumber(1))
      }
      if (expr.includes('OpenApplicationOf(1, "grants"')) {
        return qeval(gnoNumber(0))
      }
      if (expr.includes('GetApplication(1, "grants", 1)')) {
        return qeval(
          record(
            gnoBoolean(false),
            gnoString(commitment),
            gnoAddress(applicant),
            list(gnoString('approved'), gnoString('')),
            list(gnoAddress(reviewer1), gnoAddress('')),
            list(gnoNumber(100_000), gnoNumber(0)),
            list(gnoString(''), gnoString('')),
            v6ReservationRecord(1, 100_000),
          ),
        )
      }
      if (expr.includes('CheckSpend(1, "grants"')) {
        return qeval(
          gnoBoolean(true), gnoNumber(50_000), gnoNumber(250_000), gnoNumber(250_000), gnoNumber(0), gnoString(''),
          gnoNumber(250_000), gnoNumber(400_000), gnoNumber(600_000), gnoNumber(300_000), gnoNumber(300_000), gnoNumber(0),
          gnoNumber(0), gnoNumber(1_800_100),
        )
      }
      if (expr.includes('ListReservations(')) {
        return qeval(list(v6ReservationRecord(1, 100_000)))
      }
      if (expr.includes('GetDonor(')) {
        return qeval(record(gnoAddress(reviewer2), list()))
      }
      throw new Error(`Unexpected qeval: ${expr}`)
    },
    async () => {
      // 1. get_deposit_address
      const depInfo = await handleGetDepositAddress({ fund: '1', earmark: 'grants', refundTo: deployer, release: '6' })
      assert.equal(depInfo.isError, undefined)
      assert.equal((depInfo.structuredContent as { depositAddress: string }).depositAddress, derivedAddr)

      // 2. prepare_deposit (sweep, return, rescue)
      const sweepRes = await handlePrepareDeposit({ fund: '1', action: 'sweep', earmark: 'grants', refundTo: deployer, release: '6' })
      assert.equal(sweepRes.isError, undefined)
      const sweepData = sweepRes.structuredContent as { method: string; signUrl?: string }
      assert.equal(sweepData.method, 'Sweep')
      assert.ok(sweepData.signUrl)
      assert.doesNotThrow(() => parseSignParams(new URL(sweepData.signUrl!).searchParams))

      const returnRes = await handlePrepareDeposit({ fund: '1', action: 'return', earmark: 'grants', refundTo: deployer, release: '6' })
      assert.equal(returnRes.isError, undefined)
      assert.equal((returnRes.structuredContent as { method: string }).method, 'Return')

      const rescueRes = await handlePrepareDeposit({ fund: '1', action: 'rescue', earmark: 'grants', refundTo: deployer, denom: 'uother', release: '6' })
      assert.equal(rescueRes.isError, undefined)
      assert.equal((rescueRes.structuredContent as { method: string }).method, 'Rescue')

      const badRescue = await handlePrepareDeposit({ fund: '1', action: 'rescue', earmark: 'grants', refundTo: deployer, denom: 'ugnot', release: '6' })
      assert.equal(badRescue.isError, true)

      // 3. prepare_register_token
      const regRes = await handlePrepareRegisterToken({ regKey: 'gno.land/r/gnoland/wugnot.wugnot', release: '6' })
      assert.equal(regRes.isError, undefined)
      const regData = regRes.structuredContent as { method: string; signUrl?: string }
      assert.equal(regData.method, 'RegisterFromRegistry')
      assert.ok(regData.signUrl)
      assert.doesNotThrow(() => parseSignParams(new URL(regData.signUrl!).searchParams))

      const v5Reg = await handlePrepareRegisterToken({ regKey: 'gno.land/r/gnoland/wugnot.wugnot', release: '5' })
      assert.equal(v5Reg.isError, true)

      // 4. prepare_submit_request redirects open_grants callers to prepare_apply_open_grant
      const wrongSubmit = await handlePrepareSubmitRequest({
        fund: '1', team: 'grants', recipient: deployer, amount: '50000', holdBlocks: '100', proofDigest: digest, release: '6',
      })
      assert.equal(wrongSubmit.isError, true)
      assert.match(wrongSubmit.content[0].text, /prepare_apply_open_grant/)

      // 5. prepare_apply_open_grant: succeeds for fresh applicant, blocks duplicate applicant & excessive holdBlocks
      const applyOk = await handlePrepareApplyOpenGrant({
        fund: '1', team: 'grants', amount: '50000', holdBlocks: '200', proofDigest: digest, memo: 'New grant', release: '6', caller: deployer,
      })
      assert.equal(applyOk.isError, undefined)
      const applyData = applyOk.structuredContent as { method: string; signUrl?: string }
      assert.equal(applyData.method, 'Apply')
      assert.ok(applyData.signUrl)
      assert.doesNotThrow(() => parseSignParams(new URL(applyData.signUrl!).searchParams))

      const applyDup = await handlePrepareApplyOpenGrant({
        fund: '1', team: 'grants', amount: '50000', holdBlocks: '200', proofDigest: digest, release: '6', caller: applicant,
      })
      assert.equal(applyDup.isError, true)
      assert.match(applyDup.content[0].text, /already has open application #1/)

      const applyHoldTooLong = await handlePrepareApplyOpenGrant({
        fund: '1', team: 'grants', amount: '50000', holdBlocks: '350', proofDigest: digest, release: '6', caller: deployer,
      })
      assert.equal(applyHoldTooLong.isError, true)
      assert.match(applyHoldTooLong.content[0].text, /lane's maxHoldBlocks \(300\)/)

      // 6. prepare_review on open_grants: approve, approve_partial, reject
      const revApprove = await handlePrepareReview({
        fund: '1', team: 'grants', item: '1', action: 'approve', release: '6', caller: reviewer2,
      })
      assert.equal(revApprove.isError, undefined)
      assert.equal((revApprove.structuredContent as { method: string }).method, 'Approve')

      const revPartial = await handlePrepareReview({
        fund: '1', team: 'grants', item: '1', action: 'approve_partial', approvedAmount: '75000', reason: 'Phase 1 only', release: '6', caller: reviewer2,
      })
      assert.equal(revPartial.isError, undefined)
      assert.equal((revPartial.structuredContent as { method: string }).method, 'ApprovePartial')

      const revReject = await handlePrepareReview({
        fund: '1', team: 'grants', item: '1', action: 'reject', reason: 'Needs tests', release: '6', caller: reviewer2,
      })
      assert.equal(revReject.isError, undefined)
      assert.equal((revReject.structuredContent as { method: string }).method, 'Reject')

      // 7. get_authority & get_next_actions on v6 open_grants
      const revAuth = await handleGetAuthority({ fund: '1', address: reviewer2, release: '6' })
      assert.equal(revAuth.isError, undefined)
      const revAuthData = revAuth.structuredContent as {
        canDoNow: { pendingReviews: { team: string; item: string; actions: string[] }[] }
        hardLimits: string[]
      }
      assert.equal(revAuthData.canDoNow.pendingReviews.length, 1)
      assert.deepEqual(revAuthData.canDoNow.pendingReviews[0].actions, ['approve', 'approve_partial', 'reject'])
      assert.ok(revAuthData.hardLimits.some((line) => /open grants/i.test(line)))

      const nextRev = await handleGetNextActions({ fund: '1', address: reviewer2, release: '6' })
      assert.equal(nextRev.isError, undefined)
      const nextData = nextRev.structuredContent as {
        actions: { kind: string; call: { method: string; signUrl?: string } }[]
        waitingByRole: Record<string, number>
      }
      assert.equal(nextData.waitingByRole['Review committee'], 1)
      const reviewCall = nextData.actions.find((a) => a.kind === 'review')
      assert.equal(reviewCall?.call.method, 'Approve')
      assert.ok(reviewCall?.call.signUrl)
    },
  )

  // 8. prepare_keeper resolve_deadlock on deadlocked open_grants application
  await withMockFetch(
    (expr) => {
      if (expr.includes('CheckSpend(1, "grants"')) {
        return qeval(
          gnoBoolean(true), gnoNumber(50_000), gnoNumber(250_000), gnoNumber(250_000), gnoNumber(0), gnoString(''),
          gnoNumber(250_000), gnoNumber(400_000), gnoNumber(600_000), gnoNumber(300_000), gnoNumber(300_000), gnoNumber(0),
          gnoNumber(0), gnoNumber(1_800_100),
        )
      }
      if (expr.includes('[][]ReservationView')) {
        return qeval(v6ProgramRecord(), list(list(v6ReservationRecord(1, 100_000))))
      }
      if (expr.includes('GetProgram(1)')) return qeval(v6ProgramRecord())
      if (expr.includes('GetCommittee(1, "grants")')) {
        return qeval(
          record(
            gnoString('grants'),
            list(gnoAddress(reviewer1), gnoAddress(reviewer2)),
            gnoInt(2),
            gnoInt(10),
            gnoNumber(300),
          ),
          list(gnoNumber(1)),
        )
      }
      if (expr.includes('OpenApplications(1, "grants")')) return qeval(list(gnoNumber(1)))
      if (expr.includes('GetApplication(1, "grants", 1)')) {
        return qeval(
          record(
            gnoBoolean(false),
            gnoString(commitment),
            gnoAddress(applicant),
            list(gnoString('approved'), gnoString('rejected')),
            list(gnoAddress(reviewer1), gnoAddress(reviewer2)),
            list(gnoNumber(100_000), gnoNumber(0)),
            list(gnoString(''), gnoString('No')),
            v6ReservationRecord(1, 100_000),
          ),
        )
      }
      if (expr.includes('ListReservations(')) return qeval(list(v6ReservationRecord(1, 100_000)))
      throw new Error(`Unexpected qeval: ${expr}`)
    },
    async () => {
      const dl = await handlePrepareKeeper({ fund: '1', duty: 'resolve_deadlock', team: 'grants', item: '1', release: '6' })
      assert.equal(dl.isError, undefined)
      const dlData = dl.structuredContent as { method: string; signUrl?: string }
      assert.equal(dlData.method, 'ResolveDeadlock')
      assert.ok(dlData.signUrl)
      assert.doesNotThrow(() => parseSignParams(new URL(dlData.signUrl!).searchParams))
    },
  )
})

test('registerFromRegistry accepts up to 256-byte keys via readFields while memos stay capped at 80 bytes', () => {
  const action = registerFromRegistry('6')
  const fields = action.fields!
  assert.equal(fields[0].maxBytes, 256)

  // 120-byte valid grc20reg key passes readFields and prepare()
  const key120 = `gno.land/r/${'a'.repeat(100)}.token123`
  assert.equal(key120.length, 120)
  const form120 = new FormData()
  form120.set('regKey', key120)
  const values120 = readFields(form120, fields)
  assert.deepEqual(values120, [key120])
  assert.deepEqual(action.prepare(values120).args, [key120])

  // 257-byte key fails readFields
  const key257 = `gno.land/r/${'a'.repeat(242)}.tok`
  assert.equal(key257.length, 257)
  const form257 = new FormData()
  form257.set('regKey', key257)
  assert.throws(() => readFields(form257, fields), /at most 256 UTF-8 bytes/)

  // Memo fields remain capped at 80 UTF-8 bytes
  const grantAction = applyOpenGrant(sampleV6Program(), 'grants')
  const memoFields = grantAction.fields!
  const okForm = new FormData()
  okForm.set('amount', '50000')
  okForm.set('hold', '100')
  okForm.set('digest', digest)
  okForm.set('memo', 'x'.repeat(80))
  assert.equal(readFields(okForm, memoFields).at(-1), 'x'.repeat(80))

  const tooLongMemo = new FormData()
  tooLongMemo.set('amount', '50000')
  tooLongMemo.set('hold', '100')
  tooLongMemo.set('digest', digest)
  tooLongMemo.set('memo', 'x'.repeat(81))
  assert.throws(() => readFields(tooLongMemo, memoFields), /at most 80 UTF-8 bytes/)
})
