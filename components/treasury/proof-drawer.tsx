'use client'

import { useState, type ReactNode } from 'react'
import { Icon, Status } from '@/components/ui'
import { formatAmount, formatGnot, networkOf, releasePlace, transactionLink, type ProofDetails, type Release } from '@/lib/budget'
import { proofQuery } from '@/lib/treasury-queries'
import { Address, Dialog } from './dialog'
import { prepareOnIntent, useTreasuryRead } from './read'
import { EmptyState, Skeleton } from './states'

export function ProofLink({ hash, release, onInspect, children, className }: {
  hash: string
  /** The fund's release: it names the chain the transaction is on. */
  release: Release
  onInspect: (hash: string, release: Release) => void
  children: ReactNode
  className?: string
}) {
  return (
    <a
      href={transactionLink(hash, release)}
      className={className}
      aria-haspopup="dialog"
      onClick={(event) => {
        if (
          event.defaultPrevented || event.button !== 0 ||
          event.metaKey || event.ctrlKey || event.altKey || event.shiftKey
        ) return
        event.preventDefault()
        onInspect(hash, release)
      }}
      {...prepareOnIntent(proofQuery(hash, release))}
    >
      {children}
    </a>
  )
}

const nativeEventLabels: Record<string, string> = {
  '/bank.TransferEvent': 'Bank transfer',
  '/tm.StorageDepositEvent': 'Storage deposit',
}

export function ProofDrawer({ hash, release, onClose }: { hash: string; release: Release; onClose: () => void }) {
  const [retry, setRetry] = useState(0)
  const { data, error, loading } = useTreasuryRead<ProofDetails>(proofQuery(hash, release), retry, { remember: true })
  const chain = networkOf(release)

  return (
    <Dialog title="On-chain transaction receipt" className="proof-drawer" onClose={onClose}>
      <p className="dialog-intro">Decoded from {releasePlace(release).replace(/ \(release \d\)$/, '')} RPC</p>
      <div className="proof-header">
        <p className="label-mono">Transaction hash</p>
        <Address key={hash} address={hash} copyLabel="Copy transaction hash" />
        {data && (
          <div className="proof-metadata">
            <span className="mono">Block {formatAmount(data.height)}</span>
            <Status tone={data.status === 'success' ? 'green' : 'red'}>
              {data.status === 'success' ? 'Success' : 'Rejected'}
            </Status>
          </div>
        )}
      </div>
      <a
        className="button button-outline"
        href={data?.rawRpcUrl ?? transactionLink(hash, release)}
        target="_blank"
        rel="noreferrer"
      >
        Open raw {chain.short} RPC JSON <Icon name="external" size={15} />
      </a>
      {loading && !data && <Skeleton label={`Reading ${chain.short} transaction…`} />}
      {error && (
        <div className="form-error" role="alert">
          <p>{error}</p>
          <button className="quiet-link" type="button" onClick={() => setRetry((n) => n + 1)}>
            Retry receipt <Icon name="refresh" size={15} />
          </button>
        </div>
      )}
      {data?.error && <p className="form-error" role="alert">{data.error}</p>}
      {data && data.transfers.length > 0 && (
        <section className="proof-transfers" aria-label="Transaction movements">
          {data.transfers.map((transfer, index) => (
            <div className="proof-transfer" key={index}>
              <span className="candy-tile candy-green"><Icon name="bank" /></span>
              <div>
                <p className="label-mono">{
                  transfer.source === 'bank' ? 'Bank transfer' : transfer.source === 'grc20' ? 'GRC20 transfer' : 'Treasury ledger event'
                }</p>
                <strong>
                  {formatAmount(transfer.amount)} {transfer.denom ?? '· Asset unknown'}
                  {transfer.denom === 'ugnot' && ` (${formatGnot(transfer.amount)})`}
                </strong>
                {transfer.sender && <p>From <code>{transfer.sender}</code></p>}
                {transfer.recipient && <p>To <code>{transfer.recipient}</code></p>}
              </div>
            </div>
          ))}
        </section>
      )}
      {data && (
        <section className="proof-events" aria-labelledby="decoded-events">
          <h3 id="decoded-events">Decoded events</h3>
          {data.events.length === 0 ? (
            <EmptyState icon="receipt" title={`${chain.short} returned no events for this transaction.`} />
          ) : (
            <ol className="proof-timeline">
              {data.events.map((event, index) => (
                <li key={index}>
                  <strong>{nativeEventLabels[event.type] ?? event.type}</strong>
                  {event.pkg_path && <p className="mono muted">{event.pkg_path}</p>}
                  {event.attrs.length > 0 && (
                    <dl>
                      {event.attrs.map(({ key, value }, attrIndex) => (
                        <div key={attrIndex}>
                          <dt>{key.replaceAll('_', ' ')}</dt>
                          <dd className="mono">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </Dialog>
  )
}
