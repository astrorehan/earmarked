import { formatAmount, formatGnot, hasMultiAsset, type Program } from './budget'

export function isBankDenom(value: string) {
  return /^[a-z/][a-z0-9_.:/-]{2,273}$/.test(value)
}

export function isTokenAsset(value: string) {
  return /^grc20:[a-z][a-z0-9_-]{0,31}$/.test(value)
}

export function isProgramAsset(value: string) {
  return value.startsWith('grc20:') ? isTokenAsset(value) : isBankDenom(value)
}

export function programDenom(program: Pick<Program, 'release' | 'asset'>) {
  return hasMultiAsset(program.release) ? program.asset || undefined : 'ugnot'
}

export function programAssetUnit(program: Pick<Program, 'release' | 'asset'>) {
  return programDenom(program) ?? 'unknown asset units'
}

export function formatAssetAmount(value: string, unit: string) {
  return `${formatAmount(value)} ${unit}`
}

/** The number people read for an amount: GNOT for ugnot, the asset's own units otherwise. */
export function formatReadableNumber(value: string, unit: string) {
  return unit === 'ugnot' ? formatGnot(value).replace(/ GNOT$/, '') : formatAmount(value)
}

export function readableUnit(unit: string) {
  return unit === 'ugnot' ? 'GNOT' : unit
}

export function formatReadableAmount(value: string, unit: string) {
  return `${formatReadableNumber(value, unit)} ${readableUnit(unit)}`
}

export function formatProgramAmount(value: string, program: Pick<Program, 'release' | 'asset'>) {
  return formatAssetAmount(value, programAssetUnit(program))
}

/** Formats a raw integer amount as a spreadsheet-ready decimal string in the fund's unit. */
export function formatDecimalAmount(raw: string | undefined, denom: string): string {
  if (raw === undefined || raw === '') return ''
  if (denom !== 'ugnot') return raw
  if (!/^-?\d+$/.test(raw)) return raw
  const value = BigInt(raw)
  const negative = value < 0n
  const abs = negative ? -value : value
  const whole = abs / 1_000_000n
  const frac = (abs % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '')
  const sign = negative ? '-' : ''
  return frac ? `${sign}${whole}.${frac}` : `${sign}${whole}`
}
