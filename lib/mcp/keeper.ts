// Keeper logic for `npm run keeper` (entry: mcp/keeper.ts).

import { CURRENT_RELEASE, isPositiveInt64, isRelease, networkOf, releasePlace, RELEASES } from '../budget'
import { handleGetNextActions } from './authority'
import type { NextActionEntry, UpcomingDutyEntry } from './authority'
import type { PreparedCallData } from './format'
import { handleSignAndBroadcast, type SignerConfig } from './write-tools'

export type KeeperOptions = {
  funds: string[]
  release: string
  /** Whether --release was given. Broadcasting needs it, so a default that moves never moves a running keeper. */
  releaseGiven: boolean
  broadcast: boolean
  watchSeconds?: number
}

export type KeeperTask = {
  fund: string
  what: string
  why: string
  call: PreparedCallData
}

const USAGE = `Usage: npm run keeper -- --fund <id> [--fund <id> ...] [--release mainnet|1-6] [--broadcast] [--watch <seconds>]

Without a key it prints sign links. With EARMARKED_AGENT_KEY and
EARMARKED_AGENT_PASSWORD_FILE set it simulates each duty, and with
--broadcast it sends them. --release defaults to mainnet; --broadcast
needs it spelled out (--release mainnet, or --release 6 for Onyx).`

export function parseKeeperArgs(argv: string[]): KeeperOptions {
  const options: KeeperOptions = { funds: [], release: CURRENT_RELEASE, releaseGiven: false, broadcast: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const value = () => {
      const next = argv[++i]
      if (next === undefined || next.startsWith('--')) throw new Error(`${arg} needs a value.`)
      return next
    }
    switch (arg) {
      case '--fund':
        for (const raw of value().split(',')) {
          const id = raw.trim()
          if (!isPositiveInt64(id)) throw new Error(`Fund ID "${raw}" is not a positive integer.`)
          if (!options.funds.includes(id)) options.funds.push(id)
        }
        break
      case '--release': {
        const release = value()
        if (!isRelease(release)) throw new Error(`Release "${release}" is not one of ${RELEASES.join(', ')}.`)
        options.release = release
        options.releaseGiven = true
        break
      }
      case '--broadcast':
        options.broadcast = true
        break
      case '--watch': {
        const seconds = Number(value())
        if (!Number.isInteger(seconds) || seconds < 10) throw new Error('--watch needs a whole number of seconds, at least 10.')
        options.watchSeconds = seconds
        break
      }
      case '--help':
      case '-h':
        throw new Error(USAGE)
      default:
        throw new Error(`Unknown option ${arg}.\n\n${USAGE}`)
    }
  }
  if (options.funds.length === 0) throw new Error(`Name at least one fund.\n\n${USAGE}`)
  if (options.broadcast && !options.releaseGiven) {
    throw new Error(
      `--broadcast sends real transactions, so name the chain: add --release mainnet (Gno.land mainnet) or --release 6 (Onyx testnet).\n\n${USAGE}`,
    )
  }
  return options
}

/** Keeper duties are the due actions anyone may run. Personal actions (review, withdraw, redeem) are skipped. */
export function keeperTasks(fund: string, actions: NextActionEntry[]): KeeperTask[] {
  return actions
    .filter((entry) => entry.duty !== undefined && entry.who === 'anyone')
    .map((entry) => ({ fund, what: entry.what, why: entry.why, call: entry.call }))
}

export function callKey(call: PreparedCallData): string {
  return [call.realm, call.method, ...call.args].join('|')
}

function signerFromEnv(): SignerConfig | undefined {
  const agentKey = process.env.EARMARKED_AGENT_KEY?.trim()
  if (!agentKey) return undefined
  const agentMaster = process.env.EARMARKED_AGENT_MASTER?.trim()
  return {
    agentKey,
    ...(agentMaster && { agentMaster }),
    passwordFile: process.env.EARMARKED_AGENT_PASSWORD_FILE?.trim(),
    gnokeyBin: process.env.EARMARKED_GNOKEY_BIN?.trim(),
    gnokeyHome: process.env.EARMARKED_GNOKEY_HOME?.trim(),
  }
}

function log(line = '') {
  process.stdout.write(`${line}\n`)
}

/** Runs one pass over the funds. Returns the calls it sent, so the next pass can skip them while blocks catch up. */
export async function runKeeperRound(
  options: KeeperOptions,
  signer: SignerConfig | undefined,
  recent: Set<string> = new Set(),
): Promise<Set<string>> {
  const sent = new Set<string>()
  for (const fund of options.funds) {
    const result = await handleGetNextActions({ fund, release: options.release })
    const data = result.structuredContent as
      | { height?: string; status?: string; actions?: NextActionEntry[]; upcoming?: UpcomingDutyEntry[] }
      | undefined
    if (result.isError || !data) {
      log(`Fund #${fund}: ${result.content[0]?.text ?? 'could not read the fund.'}`)
      continue
    }
    const tasks = keeperTasks(fund, data.actions ?? []).filter(
      (task) => !recent.has(callKey(task.call)) && !sent.has(callKey(task.call)),
    )
    log(`Fund #${fund} at block ${data.height ?? '?'} (${data.status ?? 'unknown'}): ${tasks.length} ${tasks.length === 1 ? 'duty' : 'duties'} due.`)

    for (const task of tasks) {
      log(`  - ${task.what}`)
      log(`    ${task.why}`)
      if (!signer) {
        log(`    Sign: ${task.call.signUrl ?? task.call.txlinkUrl}`)
        continue
      }
      const outcome = await handleSignAndBroadcast(
        {
          realm: task.call.realm,
          method: task.call.method,
          args: task.call.args,
          ...(task.call.amount !== undefined && { amount: task.call.amount, denom: task.call.denom }),
          confirm: options.broadcast,
          release: options.release,
        },
        signer,
      )
      const text = outcome.content[0]?.text ?? ''
      log(`    ${outcome.isError ? 'Failed' : options.broadcast ? 'Sent' : 'Simulated'}: ${text.split('\n')[0]}`)
      if (!outcome.isError && options.broadcast) sent.add(callKey(task.call))
    }

    for (const duty of data.upcoming ?? []) {
      const wait = duty.timing.blocksUntilDue ? ` in ${duty.timing.blocksUntilDue} blocks` : ''
      log(`  · Later${wait}: ${duty.what}`)
    }
  }
  return sent
}

export async function runKeeper(argv: string[]) {
  let options: KeeperOptions
  try {
    options = parseKeeperArgs(argv)
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 2
    return
  }
  const signer = signerFromEnv()
  if (options.broadcast && !signer) {
    process.stderr.write('--broadcast needs EARMARKED_AGENT_KEY and EARMARKED_AGENT_PASSWORD_FILE.\n')
    process.exitCode = 2
    return
  }
  if (signer && !signer.passwordFile) {
    process.stderr.write('EARMARKED_AGENT_KEY is set, so EARMARKED_AGENT_PASSWORD_FILE must name the file with its password.\n')
    process.exitCode = 2
    return
  }
  if (isRelease(options.release)) {
    log(`Keeper on ${releasePlace(options.release)} (chain ${networkOf(options.release).chainId}).`)
  }
  log(
    signer
      ? `Keeper key "${signer.agentKey}", ${options.broadcast ? 'broadcasting' : 'simulating only'}.`
      : 'No agent key set: printing sign links only.',
  )

  let recent = new Set<string>()
  for (;;) {
    recent = await runKeeperRound(options, signer, recent)
    if (!options.watchSeconds) return
    log(`Next round in ${options.watchSeconds} seconds.`)
    await new Promise((resolve) => setTimeout(resolve, options.watchSeconds! * 1000))
  }
}
