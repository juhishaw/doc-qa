import { useEffect, useState } from 'react'
import type { PullProgress, SetupStatus } from '../../../shared/types'
import { formatBytes } from '../format'

const SIZES: Record<string, string> = {
  'qwen2.5:3b': '1.9 GB',
  'llama3.2:1b': '1.3 GB',
  'bge-m3': '1.2 GB'
}

export default function Setup({ status, onRefresh }: { status: SetupStatus; onRefresh: () => Promise<void> }) {
  const [pulling, setPulling] = useState(false)
  const [progress, setProgress] = useState<Record<string, PullProgress>>({})
  const [error, setError] = useState<string | null>(null)

  // While Ollama is missing, keep checking so the screen moves on by itself once it's installed.
  useEffect(() => {
    if (status.ollamaRunning) return
    const t = setInterval(() => void onRefresh(), 3000)
    return () => clearInterval(t)
  }, [status.ollamaRunning, onRefresh])

  useEffect(() => window.api.onPullProgress((p) => setProgress((prev) => ({ ...prev, [p.model]: p }))), [])

  async function download() {
    setPulling(true)
    setError(null)
    try {
      await window.api.pullModels()
      await onRefresh()
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    } finally {
      setPulling(false)
    }
  }

  return (
    <div className="setup">
      <div className="setup-card">
        <h1>Welcome to DocQA</h1>
        <p className="muted">
          Ask questions about your PDFs. Everything runs on this computer, and your documents never leave it.
          Two quick steps to get ready:
        </p>

        <div className={`step ${status.ollamaRunning ? 'done' : 'active'}`}>
          <div className="step-num">{status.ollamaRunning ? '✓' : '1'}</div>
          <div className="step-body">
            <h2>Install Ollama</h2>
            {status.ollamaRunning ? (
              <p className="muted">Ollama is running.</p>
            ) : (
              <>
                <p className="muted">
                  DocQA uses Ollama, a free app that runs AI models locally. Install it, open it, and this screen
                  continues on its own.
                </p>
                <div className="row">
                  <button className="primary" onClick={() => void window.api.installOllama()}>
                    Download Ollama
                  </button>
                  <span className="muted small">
                    <span className="spinner" /> Waiting for Ollama…
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        <div className={`step ${status.ollamaRunning ? 'active' : 'locked'}`}>
          <div className="step-num">2</div>
          <div className="step-body">
            <h2>Download the AI models</h2>
            <p className="muted">A one-time download. After this, DocQA works offline.</p>
            <ul className="models">
              {status.models.map((m) => {
                const p = progress[m.name]
                const pct = p && p.total ? p.completed / p.total : 0
                return (
                  <li key={m.name}>
                    <div className="row between">
                      <span>
                        <strong>{m.name}</strong>{' '}
                        <span className="muted small">
                          {m.purpose === 'chat' ? 'answers questions' : 'searches your documents'}
                        </span>
                      </span>
                      <span className="muted small">
                        {m.installed
                          ? 'Installed'
                          : p?.total
                            ? `${formatBytes(p.completed)} of ${formatBytes(p.total)}`
                            : p
                              ? p.status
                              : SIZES[m.name] ?? ''}
                      </span>
                    </div>
                    {pulling && !m.installed && (
                      <div className="bar">
                        <div style={{ width: `${pct * 100}%` }} />
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            {error && <p className="error">{error}</p>}
            <button className="primary" disabled={!status.ollamaRunning || pulling} onClick={() => void download()}>
              {pulling ? 'Downloading…' : 'Download models'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
