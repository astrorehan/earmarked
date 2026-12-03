import { Icon } from '@/components/ui'
import { shortenAddress } from '@/lib/budget'

type Slot = { address?: string; signer?: string; vote?: string; blocked?: boolean; alreadyVoted?: boolean; current?: boolean }

export function QuorumStepper({ slots, quorum = 2, resolved }: { slots: Slot[]; quorum?: number | null; resolved: boolean }) {
  const approvals = slots.filter((slot) => slot.vote === 'approved').length
  const rejections = slots.filter((slot) => slot.vote === 'rejected').length
  return (
    <div className="quorum" aria-label="Maintenance quorum">
      <div className="quorum-heading">
        <h3>{quorum ? `${quorum} of ${slots.length} matching votes` : 'Reviewer votes'}</h3>
        <span>{approvals} approved · {rejections} rejected</span>
      </div>
      <ol className="quorum-steps">
        {slots.map(({ address, signer, vote, blocked, alreadyVoted, current }, index) => {
          const ineligible = blocked || alreadyVoted
          const state = ineligible ? 'blocked' : vote
          return (
            <li key={index} data-vote={state || undefined}>
              <span className="quorum-node">
                <Icon name={ineligible ? 'lock' : vote === 'approved' ? 'tick' : vote === 'rejected' ? 'close' : 'clock'} size={16} />
              </span>
              <strong>Reviewer {index + 1}{current ? ' · You' : ''}</strong>
              {address && <small className="mono" title={address}>{shortenAddress(address)}</small>}
              {signer && signer !== address && <small title={signer}>Signed by {shortenAddress(signer)}</small>}
              <small className="quorum-decision">
                {blocked ? 'Self-review blocked' : alreadyVoted ? 'Already voted' : vote === 'approved' ? 'Approved'
                  : vote === 'rejected' ? 'Rejected' : resolved ? 'No vote' : 'Pending'}
              </small>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
