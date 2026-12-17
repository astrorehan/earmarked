import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import {
  realms,
  shortenAddress,
  type Claim,
  type Lane,
  type Program,
  type Reservation,
} from '../../lib/budget'
import { TREASURY_READ_TIMEOUT_MS } from '../../components/treasury/read'
import { NETWORKS } from '../../lib/network'

/** These funds live on the Onyx testnet, so the mocked wallet answers on it. */
const { chainId: CHAIN_ID } = NETWORKS.testnet

const wallet = {
  sponsor: 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct',
  coordinator: 'g1zmjt6e8yxu6fnte5kwakj8v8twuc54eqmt94ln',
  reviewer1: 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8',
  reviewer2: 'g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7',
  reviewer3: 'g1774whqzhz722ul0zypu5gv7j9ud76eydg8w9wt',
  clerk: 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6',
  finance: 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p',
  payee: 'g15d6xutfpf8vmk8uymle29606y68c0k8gc8v9jj',
}
const roles = {
  maintenance: {
    submitter: wallet.coordinator,
    reviewers: [wallet.reviewer1, wallet.reviewer2, wallet.reviewer3],
  },
  reimbursements: { submitter: wallet.clerk, reviewers: [wallet.finance] },
}
const committedHash = 'a1'.repeat(32)
const proofFile = {
  name: 'expense.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('Synthetic test expense'),
}
const success = (data: unknown) => ({ status: 'success', type: 'SUCCESS', data })

function programState(release: '1' | '2', id: string): Program {
  const paths = realms(release)
  return {
    id,
    release,
    sponsor: wallet.sponsor,
    status: release === '1' ? 'closed' : 'draft',
    startHeight: '0',
    issueEndHeight: '0',
    period: '0',
    periodBlocks: '300',
    maxHoldBlocks: '300',
    activeReservations: '0',
    balance: { funded: '0', available: '0', reserved: '0', claimable: '0', paid: '0' },
    policies: {
      maintenance: {
        path: paths.maintenance,
        registered: release === '1',
        periodCap: '800000',
        itemCap: '600000',
        used: '0',
      },
      reimbursements: {
        path: paths.reimbursements,
        registered: release === '1',
        periodCap: '500000',
        itemCap: '300000',
        used: '0',
      },
    },
  }
}

type WalletCall = {
  messages: {
    value: { func: string; pkg_path: string; args: string[]; send: string; caller: string }
  }[]
}
type MockItem = { reservation: Reservation; evidence: string; votes: string[] }

async function treasuryFixture(page: Page, options: { stallReads?: boolean } = {}) {
  const archived = programState('1', '1')
  const program = programState('2', '7')
  const items: Record<Lane, MockItem[]> = { maintenance: [], reimbursements: [] }
  const methods: string[] = []
  let refund: Claim | null = null
  let allowConfirmation = false
  let allowSigning = true
  let nonceProof: string | undefined
  // Every read stalls until the test lets Onyx answer, however many reads the page starts while it waits.
  let stalling = options.stallReads ?? false

  await page.exposeFunction('demoSign', (call: WalletCall) => {
    if (!allowSigning)
      return { status: 'failure', type: 'REJECTED', message: 'Signing was canceled.' }
    const { func, pkg_path, args, send, caller } = call.messages[0].value
    const lane = pkg_path.endsWith('/maintenance/v2') ? 'maintenance' : 'reimbursements'
    methods.push(func)
    switch (func) {
      case 'CreateProgram':
        expect(args.slice(0, 2)).toEqual([realms('2').maintenance, realms('2').reimbursements])
        return success({ hash: committedHash })
      case 'Configure':
        expect(caller).toBe(wallet.sponsor)
        expect(args).toEqual(['7', roles[lane].submitter, ...roles[lane].reviewers])
        program.policies[lane].registered = true
        break
      case 'Open':
        expect(send).toBe('1000000ugnot')
        program.status = 'active'
        program.startHeight = '1000'
        program.issueEndHeight = '2800'
        program.balance.funded = '1000000'
        program.balance.available = '1000000'
        break
      case 'SubmitExpense':
      case 'SubmitMilestone': {
        const [, id, recipient, amount, , proof] = args
        expect(caller).toBe(roles[lane].submitter)
        expect(proof).toMatch(/^[0-9a-f]{64}$/)
        if (lane === 'reimbursements') nonceProof = proof
        const evidence = createHash('sha256')
          .update(`shared-budget/v1\n7\n${lane}\n${id}\n${proof}\n`)
          .digest('hex')
        items[lane].push({
          evidence,
          votes: roles[lane].reviewers.map(() => ''),
          reservation: {
            id,
            lane,
            recipient,
            amount,
            period: '0',
            deadline: '1200',
            status: 'reserved',
            canExpire: false,
            paid: false,
          },
        })
        program.activeReservations = (BigInt(program.activeReservations) + 1n).toString()
        program.balance.available = (BigInt(program.balance.available) - BigInt(amount)).toString()
        program.balance.reserved = (BigInt(program.balance.reserved) + BigInt(amount)).toString()
        break
      }
      case 'Vote':
      case 'Decide': {
        const item = items[lane].find(({ reservation }) => reservation.id === args[1])!
        expect(args[2]).toBe(item.evidence)
        const reviewer = roles[lane].reviewers.indexOf(caller)
        expect(reviewer).toBeGreaterThanOrEqual(0)
        item.votes[reviewer] = 'approved'
        if (item.votes.filter(Boolean).length >= (lane === 'maintenance' ? 2 : 1)) {
          item.reservation.status = 'approved'
          program.activeReservations = (BigInt(program.activeReservations) - 1n).toString()
          const amount = BigInt(item.reservation.amount)
          program.balance.reserved = (BigInt(program.balance.reserved) - amount).toString()
          program.balance.claimable = (BigInt(program.balance.claimable) + amount).toString()
        }
        break
      }
      case 'Withdraw': {
        const claim = args[1] === 'refund' ? refund : items[args[1] as Lane][0].reservation
        expect(claim?.recipient).toBe(caller)
        claim!.paid = true
        program.balance.claimable = (
          BigInt(program.balance.claimable) - BigInt(claim!.amount)
        ).toString()
        program.balance.paid = (BigInt(program.balance.paid) + BigInt(claim!.amount)).toString()
        break
      }
      case 'CloseIssuance':
        program.status = 'issuance_closed'
        break
      case 'FinalizeClose':
        program.status = 'closed'
        refund = { recipient: wallet.sponsor, amount: program.balance.available, paid: false }
        program.balance.claimable = (
          BigInt(program.balance.claimable) + BigInt(refund.amount)
        ).toString()
        program.balance.available = '0'
        break
      default:
        throw new Error(`Unexpected test call ${func}`)
    }
    return success({ height: 1100 })
  })
  await page.addInitScript(
    ({ sponsor, chain }) => {
      const provider = {
        address: sponsor,
        activeChain: 'other-network',
        AddEstablish: async () => ({ status: 'success', type: 'CONNECTED' }),
        SwitchNetwork: async () => {
          provider.activeChain = chain
          return { status: 'success', type: 'SWITCHED' }
        },
        GetAccount: async () => ({
          status: 'success',
          data: { address: provider.address, chainId: provider.activeChain },
        }),
        GetNetwork: async () => ({ status: 'success', data: { chainId: provider.activeChain } }),
        DoContract: (call: unknown) =>
          (window as unknown as { demoSign(call: unknown): unknown }).demoSign(call),
      }
      Object.assign(window, { adena: provider })
    },
    { sponsor: wallet.sponsor, chain: CHAIN_ID },
  )

  await page.route('**/api/treasury?*', async (route) => {
    if (stalling) {
      await new Promise((resolve) => setTimeout(resolve, TREASURY_READ_TIMEOUT_MS + 1_000))
      await route.abort().catch(() => undefined)
      return
    }
    const params = new URL(route.request().url()).searchParams
    const lane = (params.get('lane') ?? 'maintenance') as Lane
    const release = params.get('release') === '2' ? '2' : '1'
    const current = release === '2' && params.get('program') === '7' ? program : archived
    const records = release === '2' && params.get('program') === '7' ? items : { maintenance: [], reimbursements: [] }
    const data = (items: MockItem[]) => ({
      items: items.map(({ reservation }) => reservation),
      next: null,
    })
    const view = params.get('view')
    let json: unknown
    switch (view) {
      case 'transaction':
        json = allowConfirmation
          ? { status: 'confirmed', id: '7', release: '2' }
          : { status: 'submitted', id: null }
        break
      case 'balance':
        json = { balance: '10000000' }
        break
      case 'directory':
        json = { programs: [current], next: null }
        break
      case 'wallet-programs':
        json = { ids: [current.id], next: null }
        break
      case 'policy':
        json = roles[lane]
        break
      case 'item':
        json = records[lane].find(({ reservation }) => reservation.id === params.get('item'))
        break
      case 'period':
        json = {
          period: params.get('period'), currentPeriod: '0', startHeight: '100', endHeight: '400', status: 'recorded',
          lanes: [
            { lane: 'maintenance', used: '600000', periodCap: '800000', capBasis: 'fixed' },
            { lane: 'reimbursements', used: '300000', periodCap: '500000', capBasis: 'fixed' },
          ],
        }
        break
      case 'history':
        json = {
          indexedHeight: 1120,
          next: null,
          transactions: [
            {
              hash: committedHash,
              height: 1100,
              index: 0,
              events: [{ type: 'ProgramOpened', amount: '1000000' }],
            },
          ],
        }
        break
      case 'activity':
        json = data(
          records[lane].filter(({ reservation }) => {
            const filter = params.get('filter')
            if (filter === 'mine')
              return (
                reservation.recipient === params.get('address') &&
                reservation.status === 'approved' &&
                !reservation.paid
              )
            if (filter === 'pending' || filter === 'review')
              return reservation.status === 'reserved' && !reservation.canExpire
            return true
          }),
        )
        break
      default:
        json = {
          height: '1110',
          program: current,
          refund: release === '2' ? refund : null,
          activity: {
            maintenance: data(records.maintenance),
            reimbursements: data(records.reimbursements),
          },
        }
    }
    await route.fulfill({
      json: json ?? { error: 'Reservation not found.' },
      status: json ? 200 : 404,
    })
  })
  return {
    methods,
    confirm: () => {
      allowConfirmation = true
    },
    signing: (enabled: boolean) => {
      allowSigning = enabled
    },
    proof: () => nonceProof,
    answer: () => {
      stalling = false
    },
  }
}

test('a stalled treasury read stops loading and can be retried', async ({ page }) => {
  const fixture = await treasuryFixture(page, { stallReads: true })
  await page.goto('/treasury?program=7&release=2')
  const main = page.getByRole('main')
  await expect(main.getByRole('alert')).toContainText('Onyx is temporarily unavailable. Try again.', {
    timeout: TREASURY_READ_TIMEOUT_MS + 3_000,
  })
  await expect(main.getByRole('button', { name: 'Retry', exact: true })).toBeVisible()
  fixture.answer()
  await main.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(main.getByRole('region', { name: 'Fund balance' })).toBeVisible()
  await expect(main.getByRole('alert')).toHaveCount(0)
})

function workspaceLink(page: Page, name: string) {
  return page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name, exact: true })
}

async function connect(page: Page) {
  await page.getByRole('button', { name: 'Connect Adena wallet', exact: true }).click()
  await page.getByRole('button', { name: 'Connect Adena', exact: true }).click()
  await page.getByRole('button', { name: 'Switch to Onyx', exact: true }).click()
}

async function changeWallet(page: Page, address: string) {
  await page.evaluate((next) => {
    const provider = (window as unknown as { adena: { address: string; activeChain: string } })
      .adena
    provider.address = next
    provider.activeChain = 'onyx-1'
    window.dispatchEvent(new Event('focus'))
  }, address)
  await expect(
    page.getByRole('button', { name: shortenAddress(address), exact: true }),
  ).toBeVisible()
}

async function sign(page: Page) {
  await page.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('sponsor, clerk, finance officer, reviewers and recipient complete the web workflow', async ({
  page,
}) => {
  const fixture = await treasuryFixture(page)
  await page.goto('/treasury?program=1&release=2')
  await connect(page)
  await page.getByRole('button', { name: 'Create a fund' }).click()
  await page.getByRole('button', { name: 'Fill sample budgets and timing' }).click()
  fixture.signing(false)
  await page.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Signing was canceled.')
  fixture.signing(true)
  await sign(page)
  await expect(page.getByText('Waiting for Onyx confirmation.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Waiting for Onyx confirmation.')).toBeVisible()
  fixture.confirm()
  await page.getByRole('button', { name: 'Open fund #7' }).click()
  await expect(page).toHaveURL(/program=7&release=2/)
  await changeWallet(page, wallet.sponsor)

  await page.getByRole('button', { name: 'Set up Maintenance', exact: true }).click()
  await page.getByRole('button', { name: 'Choose the people' }).click()
  await page.getByLabel('Requester address').fill(wallet.coordinator)
  await page.getByLabel('First approver address').fill(wallet.reviewer1)
  await page.getByLabel('Second approver address').fill(wallet.reviewer2)
  await page.getByLabel('Third approver address').fill(wallet.reviewer3)
  await sign(page)
  await page.getByRole('button', { name: 'Set up Reimbursements', exact: true }).click()
  await page.getByRole('button', { name: 'Choose the people' }).click()
  await page.getByLabel('Requester address').fill(wallet.clerk)
  await page.getByLabel('Finance approver address').fill(wallet.finance)
  await sign(page)
  await page.getByRole('button', { name: 'Add money and open', exact: true }).click()
  await page.getByRole('button', { name: 'Use 1 test GNOT' }).click()
  await sign(page)

  await changeWallet(page, wallet.clerk)
  await page.getByRole('button', { name: 'Choose a team', exact: true }).click()
  await workspaceLink(page, 'Reimbursements').click()
  await page.getByRole('button', { name: 'New expense', exact: true }).click()
  await page.getByLabel('Unused item ID').fill('1')
  await page.getByLabel('Payee address').fill(wallet.payee)
  await page.getByLabel('Amount (GNOT)').fill('0.3')
  await page.getByLabel('Time to decide (blocks)', { exact: true }).fill('100')
  await page.getByLabel('Receipt file').setInputFiles(proofFile)
  await page.getByRole('button', { name: 'Make the fingerprint' }).click()
  const nonce = await page.getByLabel('Secret code to share').inputValue()
  // "0,3" is three tenths in much of the world and 3 elsewhere: the dialog refuses it instead of guessing.
  await page.getByLabel('Amount (GNOT)').fill('0,3')
  await page.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Use a dot for decimals and no commas')
  await page.getByLabel('Amount (GNOT)').fill('0.3')
  await sign(page)
  expect(fixture.proof()).toBe(
    createHash('sha256').update(Buffer.from(nonce, 'hex')).update(proofFile.buffer).digest('hex'),
  )

  await changeWallet(page, wallet.finance)
  await page.getByRole('button', { name: 'Review reimbursements', exact: true }).click()
  await page.getByRole('button', { name: /Expense #1/ }).click()
  await expect(page).toHaveURL(/lane=reimbursements&item=1/)
  await page.evaluate(() => { localStorage.removeItem('earmarked-wallet'); sessionStorage.removeItem('earmarked-wallet') })
  await page.reload()
  await page.getByRole('dialog').getByRole('button', { name: 'Connect wallet to act' }).click()
  await page.evaluate(
    ({ address, chain }) => {
      const provider = (window as unknown as { adena: { address: string; activeChain: string } })
        .adena
      provider.address = address
      provider.activeChain = chain
    },
    { address: wallet.finance, chain: CHAIN_ID },
  )
  await page.getByRole('dialog').getByRole('button', { name: 'Connect Adena', exact: true }).click()
  await expect(page).toHaveURL(/lane=reimbursements&item=1/)
  await page.getByRole('button', { name: 'Approve', exact: true }).click()
  await page.getByLabel('Receipt file').setInputFiles(proofFile)
  await page.getByLabel('Secret code from the requester').fill('0'.repeat(64))
  await page.getByRole('button', { name: 'Check receipt and code' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('do not match')
  await page.getByLabel('Secret code from the requester').fill(nonce)
  await page.getByRole('button', { name: 'Check receipt and code' }).click()
  await expect(page.getByText('Matches the fingerprint on Onyx.')).toBeVisible()
  await sign(page)

  await changeWallet(page, wallet.coordinator)
  await page.getByRole('button', { name: 'Choose a team', exact: true }).click()
  await workspaceLink(page, 'Maintenance').click()
  await page.getByRole('button', { name: 'New milestone', exact: true }).click()
  await page.getByLabel('Unused item ID').fill('1')
  await page.getByLabel('Payee address').fill(wallet.payee)
  await page.getByLabel('Amount (GNOT)').fill('0.6')
  await page.getByLabel('Time to decide (blocks)', { exact: true }).fill('100')
  await page.getByRole('button', { name: 'Type the fingerprint instead' }).click()
  const proof = '2a'.repeat(32)
  await page.getByLabel('Receipt fingerprint').fill(proof)
  await sign(page)
  const commitment = createHash('sha256')
    .update(`shared-budget/v1\n7\nmaintenance\n1\n${proof}\n`)
    .digest('hex')
  for (const reviewer of [wallet.reviewer1, wallet.reviewer2]) {
    await changeWallet(page, reviewer)
    await page.getByRole('button', { name: 'Review maintenance', exact: true }).click()
    await page.getByRole('button', { name: /Milestone #1/ }).click()
    await page.getByRole('button', { name: 'Vote to approve' }).click()
    await page.getByRole('button', { name: 'I checked the receipt elsewhere' }).click()
    await page.getByLabel('Fingerprint checked outside this app').fill(commitment)
    await sign(page)
  }

  await changeWallet(page, wallet.payee)
  await page.getByRole('combobox', { name: 'Filter', exact: true }).selectOption('mine')
  await page.getByRole('button', { name: /Milestone #1/ }).click()
  await page.getByRole('button', { name: 'Collect payment', exact: true }).click()
  await sign(page)
  await page.getByRole('button', { name: 'Choose a team', exact: true }).click()
  await workspaceLink(page, 'Reimbursements').click()
  await page.getByRole('button', { name: /Expense #1/ }).click()
  await page.getByRole('button', { name: 'Collect payment', exact: true }).click()
  await sign(page)

  await changeWallet(page, wallet.sponsor)
  await workspaceLink(page, 'Settings').click()
  await page.getByRole('button', { name: 'Manage fund' }).click()
  await page.getByRole('button', { name: 'Stop new requests' }).click()
  await sign(page)
  await page.getByRole('button', { name: 'Manage fund' }).click()
  await page.getByRole('button', { name: 'Close the fund' }).click()
  await sign(page)
  await page.getByRole('button', { name: 'Collect leftover', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Collect leftover', exact: true })
    .click()
  await sign(page)
  expect(fixture.methods).toEqual([
    'CreateProgram',
    'Configure',
    'Configure',
    'Open',
    'SubmitExpense',
    'Decide',
    'SubmitMilestone',
    'Vote',
    'Vote',
    'Withdraw',
    'Withdraw',
    'CloseIssuance',
    'FinalizeClose',
    'Withdraw',
  ])
})

test('a visitor can read transaction history and period usage on a phone', async ({ page }) => {
  await treasuryFixture(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/treasury?program=1&release=1')
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('dialog', { name: 'Workspace navigation' }).getByRole('link', { name: 'Transactions' }).click()
  await expect(page).toHaveURL('/treasury/transactions?program=1&release=1')
  await expect(page.getByText('Fund opened with money')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download page CSV' }).click()
  expect((await download).suggestedFilename()).toBe('earmarked-v1-1.csv')
  await page.getByRole('button', { name: /^(This period|Past periods)/ }).click()
  await expect(page.getByRole('dialog').getByText('Maintenance · Period 0')).toBeVisible()
  await expect(page.getByRole('dialog').getByText('Blocks 100–399')).toBeVisible()
  await expect(page.getByRole('dialog').getByText('of 0.80 GNOT', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
