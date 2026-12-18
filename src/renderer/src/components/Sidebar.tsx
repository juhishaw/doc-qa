import type { ChatSummary, DocInfo, Usage } from '../../../shared/types'
import { formatBytes } from '../format'

interface Props {
  docs: DocInfo[]
  usage: Usage | null
  chats: ChatSummary[]
  chatId: number | null
  onPick: () => void
  onOpenChat: (id: number | null) => void
  onDeleteChat: (id: number) => void
}

function DocRow({ d }: { d: DocInfo }) {
  let status: string
  if (d.status === 'queued') status = 'Waiting to index'
  else if (d.status === 'indexing') status = `Indexing ${Math.round(d.progress * 100)}%`
  else if (d.status === 'error') status = d.error ?? 'Could not index'
  else status = `${d.pages} pages · ${formatBytes(d.size)}`
  const partlyScanned = d.status === 'ready' && d.emptyPages > 0

  return (
    <li className={`doc ${d.status}`}>
      <div className="doc-main">
        <span className="doc-name" title={d.name}>
          {d.name}
        </span>
        <span className="doc-status" title={status}>
          {status}
        </span>
        {partlyScanned && (
          <span className="doc-warn" title="These pages have no readable text, probably scans. OCR is coming soon.">
            {d.emptyPages} page{d.emptyPages === 1 ? '' : 's'} without text
          </span>
        )}
        {d.status === 'indexing' && (
          <div className="bar thin">
            <div style={{ width: `${d.progress * 100}%` }} />
          </div>
        )}
      </div>
      <div className="doc-actions">
        {d.status === 'error' && (
          <button className="link" onClick={() => void window.api.retryDoc(d.id)}>
            Retry
          </button>
        )}
        <button
          className="icon"
          aria-label={`Remove ${d.name}`}
          title="Remove"
          onClick={() => {
            if (confirm(`Remove “${d.name}” from DocQA? The original file on your computer is not touched.`))
              void window.api.removeDoc(d.id)
          }}
        >
          ×
        </button>
      </div>
    </li>
  )
}

export default function Sidebar({ docs, usage, chats, chatId, onPick, onOpenChat, onDeleteChat }: Props) {
  const pct = usage ? Math.min(1, usage.usedBytes / usage.limitBytes) : 0
  const overSoft = usage ? usage.usedBytes > usage.softLimitBytes : false

  return (
    <aside className="sidebar">
      <div className="brand">DocQA</div>

      <button className="new-chat" onClick={() => onOpenChat(null)}>
        + New chat
      </button>

      <section className="chats">
        <h3>Chats</h3>
        {chats.length === 0 && <p className="muted small pad">No chats yet.</p>}
        <ul>
          {chats.map((c) => (
            <li key={c.id} className={c.id === chatId ? 'active' : ''}>
              <button className="chat-link" onClick={() => onOpenChat(c.id)} title={c.title}>
                {c.title}
              </button>
              <button className="icon" aria-label="Delete chat" title="Delete chat" onClick={() => onDeleteChat(c.id)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="docs">
        <div className="row between">
          <h3>Documents</h3>
          <button className="link" onClick={onPick}>
            + Add PDFs
          </button>
        </div>
        {docs.length === 0 && <p className="muted small pad">Add PDFs, or drop them anywhere in the window.</p>}
        <ul>
          {docs.map((d) => (
            <DocRow key={d.id} d={d} />
          ))}
        </ul>
        {usage && (
          <div className="usage" title="DocQA keeps its own copy of each PDF. The library holds up to 8 GB.">
            <div className={`bar thin ${overSoft ? 'warn' : ''}`}>
              <div style={{ width: `${pct * 100}%` }} />
            </div>
            <span className="muted small">
              {formatBytes(usage.usedBytes)} of {formatBytes(usage.limitBytes)} used
            </span>
          </div>
        )}
      </section>
    </aside>
  )
}
