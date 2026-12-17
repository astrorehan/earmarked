// Earmarked keeper: runs the permissionless upkeep a fund needs.
//
// It reads due duties with the same code as the MCP tool get_next_actions
// (expire, settle, run due stipend payments, execute queued changes, finalize
// close) and then either prints sign links (no key), simulates them with a
// local gnokey key, or broadcasts them with --broadcast. The key never leaves
// this machine.
//
//   npm run keeper -- --fund 1                          (Gno.land mainnet, the default)
//   npm run keeper -- --fund 3 --fund 1 --release mainnet --broadcast
//   npm run keeper -- --fund 6 --release 6 --broadcast --watch 60   (Onyx testnet)
//
// --broadcast needs an explicit --release, so a keeper left running never follows a changed default.
//
// Environment (only needed to simulate or broadcast):
//   EARMARKED_AGENT_KEY            gnokey key name, for example earmarked-keeper
//   EARMARKED_AGENT_PASSWORD_FILE  file holding that key's password
//   EARMARKED_AGENT_MASTER         master key, when EARMARKED_AGENT_KEY is a gnokey session key
//   EARMARKED_GNOKEY_BIN           gnokey binary (default: gnokey on PATH)
//   EARMARKED_GNOKEY_HOME          gnokey home, if not the default

import { runKeeper } from '../lib/mcp/keeper'

runKeeper(process.argv.slice(2)).catch((error) => {
  process.stderr.write(`earmarked-keeper: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(1)
})
