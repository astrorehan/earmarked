import {
  formatAmount,
  isPositiveInt64,
  isRealmPath,
  MAX_SCHEDULE_BLOCKS,
  POLICIES,
  realms,
  type Lane,
  type Program,
  type Release,
  type Reservation,
} from './budget'
import { isAddress, type Call } from './wallet'

export type Field = {
  name: string
  label: string
  kind: 'amount' | 'blocks' | 'id' | 'address' | 'digest' | 'realm'
  max?: string
  example?: string
  defaultValue?: string
}

export type Action = {
  title: string
  description: string
  fields?: Field[]
  evidence?: { program: string; lane: Lane; item?: string; commitment?: string }
  prepare: (values: string[]) => Call
}

export function readFields(form: FormData, fields: Field[]) {
  return fields.map(({ name, label, kind, max }) => {
    const value = String(form.get(name) ?? '').trim()
    const valid =
      kind === 'address'
        ? isAddress(value)
        : kind === 'realm'
          ? isRealmPath(value)
          : kind === 'digest'
            ? /^[a-f0-9]{64}$/.test(value)
            : isPositiveInt64(value)
    if (!valid) throw new Error(`Enter a valid ${label.toLowerCase()}.`)
    if (max && BigInt(value) > BigInt(max))
      throw new Error(`${label} can be at most ${formatAmount(max)}.`)
    return value
  })
}

export function createProgram(release: Release): Action {
  const paths = realms(release)
  return {
    title: 'Create a program',
    description:
      'Choose caps and block windows. 1 GNOT equals 1,000,000 ugnot. The issuance window starts when you first fund the program.',
    fields: [
      {
        name: 'maintenancePeriod',
        label: 'Maintenance period cap (ugnot)',
        kind: 'amount',
        example: '800000',
      },
      {
        name: 'maintenanceItem',
        label: 'Maintenance item cap (ugnot)',
        kind: 'amount',
        example: '600000',
      },
      {
        name: 'expensePeriod',
        label: 'Reimbursements period cap (ugnot)',
        kind: 'amount',
        example: '500000',
      },
      {
        name: 'expenseItem',
        label: 'Reimbursements item cap (ugnot)',
        kind: 'amount',
        example: '300000',
      },
      {
        name: 'periodBlocks',
        label: 'Period length (blocks)',
        kind: 'blocks',
        max: MAX_SCHEDULE_BLOCKS,
        example: '300',
      },
      {
        name: 'issueBlocks',
        label: 'Issuance window (blocks)',
        kind: 'blocks',
        max: MAX_SCHEDULE_BLOCKS,
        example: '1800',
      },
      {
        name: 'holdBlocks',
        label: 'Maximum hold (blocks)',
        kind: 'blocks',
        max: MAX_SCHEDULE_BLOCKS,
        example: '300',
      },
      {
        name: 'maintenancePath',
        label: 'Maintenance realm',
        kind: 'realm',
        defaultValue: paths.maintenance,
      },
      {
        name: 'expensePath',
        label: 'Reimbursements realm',
        kind: 'realm',
        defaultValue: paths.reimbursements,
      },
    ],
    prepare: (values) => {
      const [maintenancePeriod, maintenanceItem, expensePeriod, expenseItem] = values
      if (
        BigInt(maintenanceItem) > BigInt(maintenancePeriod) ||
        BigInt(expenseItem) > BigInt(expensePeriod)
      ) {
        throw new Error('Each item cap must fit within its period cap.')
      }
      if (values[7] === values[8]) throw new Error('Choose a different realm for each policy.')
      return {
        realm: paths.treasury,
        method: 'CreateProgram',
        args: [values[7], values[8], ...values.slice(0, 7)],
        release,
      }
    },
  }
}

export function configurePolicy(lane: Lane, program: Program): Action {
  const { id, release } = program
  const maintenance = lane === 'maintenance'
  const fields: Field[] = maintenance
    ? [
        { name: 'coordinator', label: 'Coordinator address', kind: 'address' },
        { name: 'reviewer1', label: 'First reviewer address', kind: 'address' },
        { name: 'reviewer2', label: 'Second reviewer address', kind: 'address' },
        { name: 'reviewer3', label: 'Third reviewer address', kind: 'address' },
      ]
    : [
        { name: 'clerk', label: 'Expense clerk address', kind: 'address' },
        { name: 'officer', label: 'Finance officer address', kind: 'address' },
      ]
  return {
    title: `Configure ${POLICIES[lane].title}`,
    description: `Set the addresses for Program #${id}. The role assignments become permanent when the transaction succeeds.`,
    fields,
    prepare: (values) => {
      if (new Set(values).size !== values.length)
        throw new Error('Enter a distinct address for each role in this policy.')
      return {
        realm: program.policies[lane].path,
        method: 'Configure',
        args: [id, ...values],
        release,
        program: id,
      }
    },
  }
}

export function fundProgram(program: Program): Action {
  const opening = program.status === 'draft'
  return {
    title: opening ? 'Open and fund program' : 'Add funds',
    description: opening
      ? `Fund Program #${program.id} and start its issuance window.`
      : `Add test GNOT to Program #${program.id}. The existing policy caps still apply.`,
    fields: [{ name: 'amount', label: 'Amount (ugnot)', kind: 'amount', example: '1000000' }],
    prepare: ([amount]) => ({
      realm: realms(program.release).treasury,
      method: opening ? 'Open' : 'Fund',
      args: [program.id],
      amount,
      release: program.release,
      program: program.id,
    }),
  }
}

export function submitItem(program: Program, lane: Lane, financeOfficer?: string): Action {
  const maintenance = lane === 'maintenance'
  const policy = program.policies[lane]
  const remaining = BigInt(policy.periodCap) - BigInt(policy.used)
  const limits = [BigInt(program.balance.available), BigInt(policy.itemCap), remaining]
  const max = limits.reduce((lowest, limit) => (limit < lowest ? limit : lowest)).toString()
  return {
    title: maintenance ? 'Submit a milestone' : 'Submit an expense',
    description: `This will reserve funds from Program #${program.id}. Share the proof and nonce privately with the reviewers.`,
    evidence: { program: program.id, lane },
    fields: [
      { name: 'id', label: 'Unused item ID', kind: 'id' },
      { name: 'recipient', label: 'Recipient address', kind: 'address' },
      { name: 'amount', label: 'Amount (ugnot)', kind: 'amount', max },
      { name: 'hold', label: 'Hold length (blocks)', kind: 'blocks', max: program.maxHoldBlocks },
      { name: 'digest', label: 'Proof digest', kind: 'digest' },
    ],
    prepare: (values) => {
      if (values[1] === financeOfficer)
        throw new Error('Choose a recipient other than the finance officer.')
      return {
        realm: policy.path,
        method: maintenance ? 'SubmitMilestone' : 'SubmitExpense',
        args: [program.id, ...values],
        release: program.release,
        program: program.id,
      }
    },
  }
}

export function decideItem(
  program: Program,
  item: Reservation,
  evidence: string,
  approve: boolean,
): Action {
  const vote = item.lane === 'maintenance'
  const { id, release } = program
  return {
    title: approve
      ? vote
        ? 'Vote to approve'
        : 'Approve expense'
      : vote
        ? 'Vote to reject'
        : 'Reject expense',
    description: `Verify the original proof for ${POLICIES[item.lane].item.toLowerCase()} #${item.id} before signing your decision.`,
    evidence: { program: id, lane: item.lane, item: item.id, commitment: evidence },
    fields: [{ name: 'evidence', label: 'Evidence commitment', kind: 'digest' }],
    prepare: ([value]) => {
      if (value !== evidence) throw new Error('The commitment must match the item on Onyx.')
      return {
        realm: program.policies[item.lane].path,
        method: vote ? 'Vote' : 'Decide',
        args: [id, item.id, value, String(approve)],
        release,
        program: id,
      }
    },
  }
}

export function treasuryAction(
  program: Program,
  title: string,
  description: string,
  method: 'Expire' | 'FinalizeClose' | 'CloseIssuance' | 'Withdraw',
  args: string[],
): Action {
  return {
    title,
    description,
    prepare: () => ({
      realm: realms(program.release).treasury,
      method,
      args,
      release: program.release,
      program: program.id,
    }),
  }
}
