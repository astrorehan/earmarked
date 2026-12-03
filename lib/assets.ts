import { formatAmount, type Program } from './budget'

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
  return program.release === '4' ? program.asset || undefined : 'ugnot'
}

export function programAssetUnit(program: Pick<Program, 'release' | 'asset'>) {
  return programDenom(program) ?? 'unknown asset units'
}

export function formatAssetAmount(value: string, unit: string) {
  return `${formatAmount(value)} ${unit}`
}

export function formatProgramAmount(value: string, program: Pick<Program, 'release' | 'asset'>) {
  return formatAssetAmount(value, programAssetUnit(program))
}
