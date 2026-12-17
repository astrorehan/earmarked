import assert from 'node:assert/strict'
import test from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { handleDraftGovDaoFunding } from '../lib/mcp/read-tools'
import { createEarmarkedMcpServer } from '../lib/mcp/server'

const GOVDAO_TREASURY_ADDR = 'g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t'
// Verified on Onyx against deposit/v6.DepositAddress(5, "ops", g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t).
const ONYX_FUND5_OPS_DEPOSIT_ADDR = 'g1x7puf9rvx78ycj6hyazqyqhh95yz8l6y5sk7a4'

test('draft_govdao_funding computes the Onyx Fund #5 deposit address and returns a valid MsgRun script', async () => {
  const result = await handleDraftGovDaoFunding({
    fund: '5',
    earmark: 'ops',
    amount: '200000',
    reason: 'Fund ops earmark with return to GovDAO',
    release: '6',
  })

  assert.equal(result.isError, undefined)
  const data = result.structuredContent as Record<string, unknown>
  assert.equal(data.govdaoTreasuryAddress, GOVDAO_TREASURY_ADDR)
  assert.equal(data.depositAddress, ONYX_FUND5_OPS_DEPOSIT_ADDR)
  assert.equal(data.subpath, `5/ops.lane/${GOVDAO_TREASURY_ADDR}`)
  assert.equal(data.chainId, 'onyx-1')

  const script = String(data.script)
  assert.match(script, /package main/)
  assert.match(script, /deposit\.DepositAddress\(5, "ops", refundTo\)/)
  assert.match(script, /chain\.NewCoin\("ugnot", 200000\)/)
  assert.match(script, /impl\.NewTreasuryPaymentRequest\(cross\(cur\), payment, "Fund ops earmark with return to GovDAO"\)/)
  assert.match(script, /dao\.MustCreateProposal\(cross\(cur\), req\)/)

  assert.match(String(data.gnokeySimulateCommand), /gnokey maketx run .* -chainid onyx-1 .* -simulate only/)
  assert.match(String(data.gnokeyCommand), /gnokey maketx run .* -chainid onyx-1 .* -broadcast/)
})

test('draft_govdao_funding takes every output from one release, mainnet by default', async () => {
  const outputs = async (args: { network?: 'onyx' | 'mainnet'; release?: string }) => {
    const result = await handleDraftGovDaoFunding({ fund: '5', earmark: 'ops', amount: '150000', ...args })
    assert.equal(result.isError, undefined, result.content[0]?.text)
    const data = result.structuredContent as Record<string, string>
    return { data, chain: data.chainId, explorer: data.explorerUrl, command: data.gnokeyCommand }
  }

  const byDefault = await outputs({})
  assert.equal(byDefault.data.release, 'mainnet')
  assert.equal(byDefault.data.network, 'mainnet')
  assert.equal(byDefault.chain, 'gnoland-1')
  assert.match(byDefault.explorer, /^https:\/\/gno\.land\//)
  assert.match(byDefault.command, /-remote https:\/\/rpc\.gno\.land:443 -chainid gnoland-1 /)

  for (const args of [{ release: 'mainnet' }, { network: 'mainnet' as const }, { network: 'mainnet' as const, release: 'mainnet' }]) {
    const mainnet = await outputs(args)
    assert.equal(mainnet.chain, 'gnoland-1')
    assert.match(mainnet.explorer, /^https:\/\/gno\.land\//)
  }

  for (const args of [{ release: '6' }, { network: 'onyx' as const }, { network: 'onyx' as const, release: '6' }]) {
    const onyx = await outputs(args)
    assert.equal(onyx.data.release, '6')
    assert.equal(onyx.chain, 'onyx-1')
    assert.doesNotMatch(onyx.explorer, /^https:\/\/gno\.land\//)
    assert.match(onyx.command, /-chainid onyx-1 /)
  }

  for (const args of [{ network: 'onyx' as const, release: 'mainnet' }, { network: 'mainnet' as const, release: '6' }]) {
    const contradiction = await handleDraftGovDaoFunding({ fund: '5', amount: '150000', ...args })
    assert.equal(contradiction.isError, true)
    assert.match(String(contradiction.content[0]?.text), /Pass a matching network and release/)
  }
})

test('draft_govdao_funding supports general pool, mainnet commands, and rejects invalid inputs', async () => {
  const mainnet = await handleDraftGovDaoFunding({
    fund: '3',
    amount: '1000000',
    network: 'mainnet',
  })
  assert.equal(mainnet.isError, undefined)
  const data = mainnet.structuredContent as Record<string, unknown>
  assert.equal(data.earmark, 'general')
  assert.equal(data.subpath, `3/general/${GOVDAO_TREASURY_ADDR}`)
  assert.equal(data.chainId, 'gnoland-1')
  assert.match(String(data.gnokeyCommand), /-remote https:\/\/rpc\.gno\.land:443 -chainid gnoland-1/)
  assert.match(String(data.script), /deposit\.DepositAddress\(3, "", refundTo\)/)

  const v5 = await handleDraftGovDaoFunding({ fund: '3', amount: '100000', release: '5' })
  assert.equal(v5.isError, true)

  const badAmount = await handleDraftGovDaoFunding({ fund: '3', amount: '0' })
  assert.equal(badAmount.isError, true)

  const badLane = await handleDraftGovDaoFunding({ fund: '3', earmark: 'general', amount: '100000' })
  assert.equal(badLane.isError, true)
})

test('draft_govdao_funding is registered as a read-only MCP tool on the server', async () => {
  const server = createEarmarkedMcpServer({ mode: 'http' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])

  try {
    const response = await client.callTool({
      name: 'draft_govdao_funding',
      arguments: { fund: '5', earmark: 'ops', amount: '200000' },
    })
    assert.equal(response.isError, undefined)
    const structured = response.structuredContent as Record<string, unknown>
    assert.equal(structured.depositAddress, ONYX_FUND5_OPS_DEPOSIT_ADDR)
  } finally {
    await client.close()
    await server.close()
  }
})
