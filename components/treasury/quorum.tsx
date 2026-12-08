import { Icon } from '@/components/ui'
import { shortenAddress } from '@/lib/budget'

// Three seats share a narrow row, so each address keeps one line: 5 leading and 4 trailing characters.
const compactAddress = (address: string) => `${address.slice(0, 5)}…${address.slice(-4)}`

type Slot = {
  address?: string
  signer?: string
  vote?: string
  amountLabel?: string
  reason?: string
  blocked?: boolean
  alreadyVoted?: boolean
  current?: boolean
}

export function QuorumStepper({
  slots,
  quorum = 2,
  resolved,
  label = 'Approval quorum',
  seat = 'Approver',
}: {
  slots: Slot[]
  quorum?: number | null
  resolved: boolean
  label?: string
  /** What each voting seat is called on this team, matching the team page. */
  seat?: string
}) {
  const approvals = slots.filter((slot) => slot.vote === 'approved').length
  const rejections = slots.filter((slot) => slot.vote === 'rejected').length
  return (
    <div className="quorum" aria-label={label}>
      <div className="quorum-heading">
        <h3>{quorum ? `${quorum} of ${slots.length} matching votes` : `${seat} votes`}</h3>
        <span>{approvals} approved · {rejections} rejected</span>
      </div>
      <ol className="quorum-steps">
        {slots.map(({ address, signer, vote, amountLabel, reason, blocked, alreadyVoted, current }, index) => {
          const ineligible = blocked || alreadyVoted
          const state = ineligible ? 'blocked' : vote
          return (
            <li key={index} data-vote={state || undefined}>
              <span className="quorum-node">
                <Icon name={ineligible ? 'lock' : vote === 'approved' ? 'tick' : vote === 'rejected' ? 'close' : 'clock'} size={16} />
              </span>
              <strong>{seat} {index + 1}{current ? ' · You' : ''}</strong>
              {address && <small className="mono quorum-address" title={address}>{compactAddress(address)}</small>}
              {signer && signer !== address && <small title={signer}>Signed by {shortenAddress(signer)}</small>}
              <small className="quorum-decision">
                {blocked ? 'Self-review blocked' : alreadyVoted ? 'Already voted' : vote === 'approved'
                  ? amountLabel ? `Approved (${amountLabel})` : 'Approved'
                  : vote === 'rejected' ? 'Rejected' : resolved ? 'No vote' : 'Pending'}
              </small>
              {reason && <small className="muted">“{reason}”</small>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
