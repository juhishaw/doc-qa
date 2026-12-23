import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Message, Source } from '../../../shared/types'
import { claimFor } from '../highlight'
import type { Reference } from './PdfViewer'

interface Props {
  chatId: number | null
  messages: Message[]
  hasReadyDocs: boolean
  isIndexing: boolean
  onPick: () => void
  onMessages: (m: Message[]) => void
  onReference: (r: Reference) => void
  onChatCreated: (id: number) => void
}

/** Turns "[1]" markers in an answer into citation buttons that open the PDF at the cited passage. */
function withCitations(text: string, sources: Source[], onReference: Props['onReference']): ReactNode[] {
  const byN = new Map(sources.map((s) => [s.n, s]))
  let read = ''
  return text.split(/(\[\d+\])/g).map((part, i) => {
    read += part
    const m = part.match(/^\[(\d+)\]$/)
    const s = m ? byN.get(Number(m[1])) : undefined
    if (!s) return part
    // Only the text up to this marker, so each citation points at its own sentence.
    const claim = claimFor(read, s.n, true)
    return (
      <button
        key={i}
        className="cite"
        title={`${s.docName}, page ${s.page}\n\n${s.text}`}
        aria-label={`Show source ${s.n}: ${s.docName}, page ${s.page}`}
        onClick={() => onReference({ source: s, claim })}
      >
        {s.n}
      </button>
    )
  })
}

function SourceList({ message, onReference }: { message: Message; onReference: Props['onReference'] }) {
  if (!message.sources.length) return null
  return (
    <div className="sources">
      {message.sources.map((s) => (
        <button
          key={s.n}
          className="source-head"
          title="Show in document"
          onClick={() => onReference({ source: s, claim: claimFor(message.content, s.n) })}
        >
          <span className="cite">{s.n}</span>
          <span className="source-name">{s.docName}</span>
          <span className="muted small">page {s.page}</span>
        </button>
      ))}
    </div>
  )
}

export default function Chat({ chatId, messages, hasReadyDocs, isIndexing, onPick, onMessages, onReference, onChatCreated }: Props) {
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const requestRef = useRef<string>('')

  useEffect(
    () =>
      window.api.onToken(({ requestId, token }) => {
        if (requestId === requestRef.current) setStreaming((s) => (s ?? '') + token)
      }),
    []
  )
  useEffect(() => {
    // Block body on purpose: scrollIntoView returns a Promise in newer Chromium, and React would call it as a cleanup.
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, streaming])

  async function send() {
    const question = input.trim()
    if (!question || busy) return
    setInput('')
    setError(null)
    setBusy(true)
    const pending: Message = { id: -Date.now(), role: 'user', content: question, sources: [] }
    const base = [...messages, pending]
    onMessages(base)
    setStreaming('')
    requestRef.current = crypto.randomUUID()
    try {
      const res = await window.api.ask(chatId, question, requestRef.current)
      onMessages([...base, res.message])
      if (chatId === null) onChatCreated(res.chatId)
    } catch (e) {
      setError(
        (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') +
          ' Is Ollama still running?'
      )
    } finally {
      setStreaming(null)
      setBusy(false)
    }
  }

  const empty = messages.length === 0 && streaming === null

  return (
    <main className="chat">
      <div className="messages">
        {empty && (
          <div className="empty">
            {hasReadyDocs ? (
              <>
                <h2>Ask about your documents</h2>
                <p className="muted">Answers come only from your PDFs, with the page they came from.</p>
              </>
            ) : isIndexing ? (
              <>
                <h2>Reading your documents…</h2>
                <p className="muted">You can ask questions as soon as the first one finishes indexing.</p>
              </>
            ) : (
              <>
                <h2>Add a PDF to get started</h2>
                <p className="muted">Drop PDFs anywhere in this window, or choose them from your computer.</p>
                <button className="primary" onClick={onPick}>
                  Choose PDFs
                </button>
              </>
            )}
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`msg ${m.role}`}>
            <div className="bubble">{m.role === 'assistant' ? withCitations(m.content, m.sources, onReference) : m.content}</div>
            {m.role === 'assistant' && <SourceList message={m} onReference={onReference} />}
          </div>
        ))}
        {streaming !== null && (
          <div className="msg assistant">
            <div className="bubble">
              {streaming || (
                <span className="muted">
                  <span className="spinner" /> Searching your documents…
                </span>
              )}
            </div>
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <div ref={endRef} />
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <textarea
          value={input}
          placeholder={hasReadyDocs ? 'Ask a question about your documents…' : 'Add a PDF first'}
          disabled={!hasReadyDocs}
          rows={1}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void send()
            }
          }}
        />
        <button className="primary" type="submit" disabled={!hasReadyDocs || busy || !input.trim()}>
          {busy ? 'Answering…' : 'Ask'}
        </button>
      </form>
    </main>
  )
}
