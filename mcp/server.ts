import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createEarmarkedMcpServer } from '../lib/mcp/server'

async function main() {
  const agentKey = process.env.EARMARKED_AGENT_KEY?.trim()
  const agentMaster = process.env.EARMARKED_AGENT_MASTER?.trim()
  const passwordFile = process.env.EARMARKED_AGENT_PASSWORD_FILE?.trim()
  const gnokeyBin = process.env.EARMARKED_GNOKEY_BIN?.trim()
  const gnokeyHome = process.env.EARMARKED_GNOKEY_HOME?.trim()

  const server = createEarmarkedMcpServer({
    mode: 'stdio',
    ...(agentKey && {
      signer: {
        agentKey,
        ...(agentMaster && { agentMaster }),
        passwordFile,
        gnokeyBin,
        gnokeyHome,
      },
    }),
  })

  const transport = new StdioServerTransport()
  await server.connect(transport)

  const shutdown = async () => {
    await server.close().catch(() => undefined)
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write(`earmarked-mcp fatal error: ${message}\n`)
  process.exit(1)
})
