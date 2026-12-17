'use client'

import { Avatar } from '@/components/avatar'
import { CoinAmount } from '@/components/budget-card'
import { BrandImage, Icon, PolicyTile } from '@/components/ui'
import { programAssetUnit } from '@/lib/assets'
import { chainName, findPolicy, hasEarmarks, isExitWindowOpen, shortenAddress, type PolicyDetails, type Program, type ProgramRoles } from '@/lib/budget'
import { evaluatePolicySpend } from '@/lib/spending'
import { Dialog } from './dialog'
import type { Team } from './workspace'

/** One team as a place to ask for money: who asks there, the most one request could take now, and why not. */
export type RequestOption = {
  team: Team
  details?: PolicyDetails
  max: bigint
  /** The connected wallet is this team's requester. */
  yours: boolean
  /** Why nobody can ask this team right now. Unset when it takes requests. */
  closed?: string
}

export function requestOptions(
  program: Program,
  teams: Team[],
  roles: ProgramRoles,
  signer?: string,
  loading = false,
): RequestOption[] {
  return teams.map((team) => {
    const policy = findPolicy(program, team.lane)
    const details = roles[team.lane]
    const max = policy ? evaluatePolicySpend(program, policy, 0n).maxAllowed : 0n
    const closed = !policy?.registered
      ? 'Needs setting up first'
      : policy.retired
        ? 'This team is retired'
        : policy.frozen
          ? 'This team is frozen'
          : hasEarmarks(program.release) && isExitWindowOpen(policy, program.status)
            ? 'This team is paused while a limit change is queued'
            : team.kind === 'custom'
              ? `Takes requests through its own rules on ${chainName(program.release)}`
              : !details
                ? loading ? 'Reading who asks…' : 'Who asks could not be read'
                : max === 0n && team.kind !== 'stipends'
                  ? 'Nothing left to ask for this period'
                  : undefined
    return {
      team,
      details,
      max,
      yours: Boolean(signer && (
        team.kind === 'open_grants' || details?.submitter === signer ||
        (team.kind === 'stipends' && details?.reviewers.includes(signer))
      )),
      closed,
    }
  })
}

/** The teams the connected wallet can file a request with now. */
export function readyOptions(options: RequestOption[]) {
  return options.filter((option) => option.yours && !option.closed)
}

/** Picks the team a new request goes to. Only a team's requester can ask, so the other teams say who can. */
export function NewRequestDialog({ program, options, connected, signer, onChoose, onConnect, onClose }: {
  program: Program
  options: RequestOption[]
  /** A wallet is connected, on Onyx or not. */
  connected: boolean
  signer?: string
  onChoose: (option: RequestOption) => void
  onConnect: () => void
  onClose: () => void
}) {
  const unit = programAssetUnit(program)
  const ready = readyOptions(options)
  const isRequester = options.some((option) => option.yours)
  const allOpenGrants = options.length > 0 && options.every((option) => option.team.kind === 'open_grants')
  const hasOpenGrants = options.some((option) => option.team.kind === 'open_grants')
  return (
    <Dialog title={allOpenGrants ? 'Apply for a grant' : 'New request'} onClose={onClose}>
      <p className="request-intro muted">
        {allOpenGrants
          ? 'Pick the team to apply to. Anyone with a wallet can submit an application.'
          : hasOpenGrants
            ? 'Pick the team that pays. Open grants teams take applications from any wallet; other teams only accept requests from their requester.'
            : `Pick the team that pays. Each team has one requester, and ${chainName(program.release)} only takes a request from that wallet.`}
      </p>
      <ul className="request-teams" aria-label="Teams">
        {options.map((option) => {
          const { team, details, max, yours, closed } = option
          const body = (
            <>
              <PolicyTile lane={team.lane} kind={team.kind} />
              <span className="request-team-name">
                <strong>{team.title}</strong>
                <small>{team.rule}</small>
              </span>
              <span className="request-team-room">
                {closed ? <small>{closed}</small> : (
                  <>
                    <CoinAmount value={max.toString()} unit={unit} />
                    <small>can be asked for now</small>
                  </>
                )}
              </span>
              {team.kind === 'open_grants' ? (
                <span className="request-team-who">
                  {yours ? <span className="dash-yours">Anyone can apply</span> : <span>Anyone can apply</span>}
                </span>
              ) : team.kind === 'stipends' ? (
                <span className="request-team-who">
                  {yours ? <span className="dash-yours">You propose schedules</span> : <span>Approvers propose schedules</span>}
                </span>
              ) : details?.submitter && (
                <span className="request-team-who">
                  <Avatar address={details.submitter} size={22} />
                  {yours
                    ? <span className="dash-yours">You ask</span>
                    : <span><span className="mono" title={details.submitter}>{shortenAddress(details.submitter)}</span> asks</span>}
                </span>
              )}
            </>
          )
          const selectable = !closed && (yours || (team.kind === 'open_grants' && Boolean(details)))
          return (
            <li key={team.lane}>
              {selectable ? (
                <button type="button" className="request-team" onClick={() => onChoose(option)}>
                  {body}
                  <Icon name="arrow" size={16} className="request-team-arrow" />
                </button>
              ) : (
                <div className="request-team" data-locked="">{body}</div>
              )}
            </li>
          )
        })}
      </ul>
      {!signer ? (
        <div className="request-connect">
          <p>
            {connected
              ? `Switch your wallet to ${chainName(program.release)} to ask for money.`
              : allOpenGrants
                ? 'Connect your wallet to apply for a grant.'
                : hasOpenGrants
                  ? 'Connect your wallet to apply or request money.'
                  : 'Connect the requester’s wallet to ask for money.'}
          </p>
          <button type="button" className="button button-small" onClick={onConnect}>
            <BrandImage brand="adena" size={17} /> {connected ? `Switch to ${chainName(program.release)}` : 'Connect Adena'}
          </button>
        </div>
      ) : ready.length === 0 && (
        <p className="request-connect muted">
          {isRequester
            ? 'None of your teams can take requests right now.'
            : 'This wallet is not a requester in this fund. Ask the person shown for the team, or switch to their wallet.'}
        </p>
      )}
    </Dialog>
  )
}
