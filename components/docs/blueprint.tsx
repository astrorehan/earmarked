// The blueprint: who calls what, drawn on a dotted sheet in theme colours. Money comes in from sponsors and donors
// along the top, requests go through the policy realms on the left, every hold and decision crosses into the treasury,
// and payouts and redemptions leave along the bottom. Under 900 px the sheet scrolls sideways and the numbered key
// carries the story.
import { RichText } from './rich-text'

const LEGEND = [
  'The sponsor opens the general bucket and anyone can fund general or a lane’s earmark bucket (`Fund`, `FundFromBanker`, `FundToken`, or plain bank sends via `deposit/v6`).',
  'Submitters (or anyone on `open_grants/v6`) file items with their lane’s policy realm, and approvers vote, decide (full or partial), escalate or veto there.',
  'The policy realm calls `treasury/v6` across the realm boundary, `cross(cur)`: `Reserve`, then `Approve`, `ApprovePartial`, `Reject` or `Cancel`.',
  'The treasury asks `budget/v4` (`EvaluateSpend`, `MulDiv`) for earmark-first limits and pro-rata shares, and `Ledger.AssertConserved` checks every bucket and the aggregate after every ledger mutation.',
  'Recipients withdraw approved claims with `Withdraw`, and donors collect their share of each bucket’s unspent money with `Redeem` (or `deposit/v6` `Return`) in bank coins or GRC20 tokens.',
  'gnoweb renders programs, earmarks, donor receipts and spending checks directly from the realm, and the MCP server exposes the same reads to AI agents.',
]

type BoxProps = { x: number; y: number; w: number; h: number; title: string; sub: string; sub2?: string; tone?: string }

function Box({ x, y, w, h, title, sub, sub2, tone }: BoxProps) {
  const top = y + (sub2 ? h / 2 - 14 : h / 2 - 5)
  return (
    <g className={`bp-box${tone ? ` bp-box-${tone}` : ''}`}>
      <rect x={x} y={y} width={w} height={h} rx="14" />
      {tone && tone !== 'key' && <rect className="bp-box-accent" x={x} y={y + 14} width="4" height={h - 28} rx="2" />}
      <text className="bp-box-title" x={x + 18} y={top} fontSize="15">{title}</text>
      <text className="bp-box-sub" x={x + 18} y={top + 21} fontSize="11.5">{sub}</text>
      {sub2 && <text className="bp-box-sub" x={x + 18} y={top + 38} fontSize="11.5">{sub2}</text>}
    </g>
  )
}

function Step({ x, y, n }: { x: number; y: number; n: number }) {
  return (
    <g className="bp-step">
      <circle cx={x} cy={y} r="11.5" />
      <text x={x} y={y + 4} fontSize="11.5" textAnchor="middle">{n}</text>
    </g>
  )
}

const FUND_PATH = 'M214 111 H 688 Q 700 111 700 123 V 146'
const PAY_PATH = 'M700 524 V 568 Q 700 580 688 580 H 218'
const POLICY_CENTERS = [147, 215, 283, 351, 419, 487]

export function Blueprint() {
  return (
    <section className="docs-blueprint below-fold" aria-labelledby="blueprint-title">
      <div className="docs-blueprint-head">
        <div>
          <p className="docs-kicker">/ Who calls what</p>
          <h2 className="docs-heading" id="blueprint-title">Policies decide. The treasury keeps the money.</h2>
        </div>
        <a className="docs-quicklink" href="#part-built">
          How it’s built
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
            <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
      </div>

      <figure className="bp">
        <div className="bp-frame" tabIndex={0} aria-label="Architecture drawing. Scroll sideways on a narrow screen.">
          <svg className="bp-svg" viewBox="0 0 1160 640" role="img" aria-labelledby="bp-title bp-desc">
            <title id="bp-title">The Earmarked release 6 contract suite</title>
            <desc id="bp-desc">
              Sponsors and donors fund Treasury v6 general and earmark buckets directly or through Deposit v6.
              Submitters, grant applicants and approvers act on five policy realms and any custom policy, which call
              the treasury across the realm boundary. The treasury uses the Budget v4 package for limits and pro-rata
              math, pays recipients and donors, and is read by gnoweb and the MCP server.
            </desc>

            <g className="bp-zone">
              <rect x="20" y="20" width="212" height="600" rx="22" />
              <text className="bp-zone-label" x="40" y="48" fontSize="11">/ PEOPLE, DAOS &amp; AGENTS</text>
            </g>
            <g className="bp-zone bp-zone-policies">
              <rect x="272" y="20" width="248" height="516" rx="22" />
              <text className="bp-zone-label" x="292" y="48" fontSize="11">/ POLICY REALMS (V6)</text>
            </g>
            <g className="bp-zone">
              <rect x="868" y="20" width="272" height="600" rx="22" />
              <text className="bp-zone-label" x="888" y="48" fontSize="11">/ PACKAGES AND READERS</text>
            </g>

            {/* People */}
            <Box x={36} y={72} w={178} h={78} title="Sponsors & Donors" sub="EOA, DAO or bank send" />
            <Box x={36} y={230} w={178} h={70} title="Submitters" sub="file, apply (or MCP)" />
            <Box x={36} y={340} w={178} h={70} title="Approvers" sub="vote · decide · veto" />
            <Box x={36} y={545} w={178} h={70} title="Payees & Donors" sub="withdraw · redeem" />

            {/* Policy realms */}
            <Box x={290} y={118} w={210} h={58} title="Maintenance v6" sub="M-of-N quorum" tone="violet" />
            <Box x={290} y={186} w={210} h={58} title="Reimbursements v6" sub="submitter + finance · partial" tone="amber" />
            <Box x={290} y={254} w={210} h={58} title="Escalation v6" sub="3-tier approval matrix" tone="teal" />
            <Box x={290} y={322} w={210} h={58} title="Open Grants v6" sub="anyone applies · committee" tone="violet" />
            <Box x={290} y={390} w={210} h={58} title="Optimistic v6" sub="challenge-veto" tone="teal" />
            <Box x={290} y={458} w={210} h={58} title="Your policy" sub="any realm you deploy" tone="custom" />

            {/* Treasury */}
            <g className="bp-box bp-box-key">
              <rect x="580" y="146" width="240" height="378" rx="18" />
              <text className="bp-box-title" x="604" y="184" fontSize="17">Treasury v6</text>
              <text className="bp-box-sub" x="604" y="206" fontSize="11.5">buckets · ledger · lanes</text>
              <line className="bp-rule" x1="604" y1="224" x2="796" y2="224" />
              {[
                'general + earmark buckets',
                'reserve floor & caps',
                'ApprovePartial & freeze',
                'timelocks & exit windows',
                'CheckSpend & donor page',
                'grc20reg · FinalizeClose',
                'Withdraw · Redeem · Prune',
              ].map((line, index) => (
                <g key={line} className="bp-item">
                  <circle cx="609" cy={253 + index * 36} r="3" />
                  <text x="622" y={257 + index * 36} fontSize="12.5">{line}</text>
                </g>
              ))}
            </g>

            {/* Packages and readers */}
            <Box x={886} y={190} w={236} h={96} title="Budget v4" sub="pure package" sub2="EvaluateSpend · MulDiv" />
            <Box x={886} y={372} w={236} h={96} title="gnoweb & MCP" sub="Render · /api/mcp" sub2=":3/donor · :3/check" />
            <text className="bp-zone-label" x="1004" y="518" fontSize="10" textAnchor="middle">ALSO IMPORTS</text>
            <text className="bp-note" x="1004" y="540" fontSize="11" textAnchor="middle">p/nt/avl · p/nt/grc20 · r/nt/grc20reg</text>
            <text className="bp-note" x="1004" y="558" fontSize="11" textAnchor="middle">p/nt/svg · r/sys/users</text>

            {/* Money in */}
            <path className="bp-edge bp-edge-fund" d={FUND_PATH} />
            <path className="bp-arrow bp-arrow-fund" d="M694 140 L700 147 L706 140" />
            <text className="bp-note bp-note-fund" x="455" y="99" fontSize="11" textAnchor="middle">Open · Fund (earmark) · deposit/v6 Sweep · OpenFromBanker</text>

            {/* People to policies, along a bus */}
            <path className="bp-edge bp-edge-call" d="M214 265 H 252 M214 375 H 252 M252 147 V 487" />
            {POLICY_CENTERS.map((y) => (
              <g key={y}>
                <path className="bp-edge bp-edge-call" d={`M252 ${y} H 284`} />
                <path className="bp-arrow bp-arrow-call" d={`M279 ${y - 5} L285 ${y} L279 ${y + 5}`} />
              </g>
            ))}

            {/* Policies to treasury */}
            {POLICY_CENTERS.map((y) => (
              <g key={y}>
                <path className={`bp-edge ${y === 487 ? 'bp-edge-custom' : 'bp-edge-cross'}`} d={`M500 ${y} H 574`} />
                <path className="bp-arrow bp-arrow-cross" d={`M568 ${y - 5} L574 ${y} L568 ${y + 5}`} />
              </g>
            ))}
            <text className="bp-note bp-note-halo" x="540" y="253" fontSize="11" textAnchor="middle">cross(cur)</text>

            {/* Treasury to packages and readers */}
            <path className="bp-edge bp-edge-call" d="M820 238 H 880" />
            <path className="bp-arrow bp-arrow-call" d="M874 233 L880 238 L874 243" />
            <path className="bp-edge bp-edge-read" d="M820 420 H 880" />
            <path className="bp-arrow bp-arrow-call" d="M874 415 L880 420 L874 425" />

            {/* Money out */}
            <path className="bp-edge bp-edge-pay" d={PAY_PATH} />
            <path className="bp-arrow bp-arrow-pay" d="M226 574 L219 580 L226 586" />
            <text className="bp-note bp-note-pay" x="470" y="568" fontSize="11" textAnchor="middle">Withdraw · Redeem · deposit/v6 Return · bank or GRC20</text>

            <g className="bp-beads" aria-hidden>
              <circle className="bp-bead bp-bead-fund" r="4.5">
                <animateMotion dur="4.2s" repeatCount="indefinite" path={FUND_PATH} />
              </circle>
              <circle className="bp-bead bp-bead-pay" r="4.5" visibility="hidden">
                <set attributeName="visibility" to="visible" begin="2.1s" />
                <animateMotion dur="4.2s" begin="2.1s" repeatCount="indefinite" path={PAY_PATH} />
              </circle>
            </g>

            <Step x={252} y={111} n={1} />
            <Step x={252} y={320} n={2} />
            <Step x={540} y={317} n={3} />
            <Step x={850} y={238} n={4} />
            <Step x={330} y={580} n={5} />
            <Step x={850} y={420} n={6} />
          </svg>
        </div>
        <p className="bp-hint" aria-hidden>
          Swipe the drawing sideways <span>→</span>
        </p>
        <figcaption className="bp-legend">
          <ol>
            {LEGEND.map((text, index) => (
              <li key={index}>
                <span className="bp-legend-num" aria-hidden>{index + 1}</span>
                <span><RichText text={text} /></span>
              </li>
            ))}
          </ol>
        </figcaption>
      </figure>
    </section>
  )
}
