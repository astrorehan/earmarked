import {
  approveFull,
  checkLaneSpend,
  closeIssuance,
  createEarmarkFund,
  finalizeClose,
  fundBucket,
  redeem,
  reserveItem,
  withdrawClaim,
} from './earmark-model'

/** Immutable snapshots let visitors go back and replay a decision without spending twice. */
export function buildGuidedDemo() {
  const opening = createEarmarkFund({ sponsor: 'You', openingAmount: 600_000n, reserveFloor: 100_000n })
  const funded = fundBucket(opening, 'Nora', 'reimbursements', 300_000n)
  const request = checkLaneSpend(funded, 'maintenance', 700_000n)

  // The visitor plays the finance officer. Once approved, only the vendor can collect.
  const { state: held, item: bill } = reserveItem(funded, 'reimbursements', 'CloudHost', 200_000n)
  const approved = approveFull(held, bill.lane, bill.id)
  const paid = withdrawClaim(approved, bill.recipient, bill.lane, bill.id)

  const closed = finalizeClose(closeIssuance(paid, opening.sponsor))
  const nora = redeem(closed, 'Nora', 'reimbursements')
  const sponsor = redeem(nora.state, opening.sponsor, '')
  return {
    opening, funded, request, bill, paid,
    settled: sponsor.state, donorRefund: nora.amount, sponsorRefund: sponsor.amount,
  }
}
