import { OLLAMA_URL } from './config'
import type { PullProgress } from '../../shared/types'

export async function isRunning(): Promise<boolean> {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/version`, { signal: AbortSignal.timeout(2000) })
    return res.ok
  } catch {
    return false
  }
}

/** Names of installed models, with and without the implicit ":latest" tag. */
export async function installedModels(): Promise<Set<string>> {
  const res = await fetch(`${OLLAMA_URL}/api/tags`)
  if (!res.ok) throw new Error(`Ollama returned ${res.status}`)
  const body = (await res.json()) as { models: { name: string }[] }
  const names = new Set<string>()
  for (const m of body.models) {
    names.add(m.name)
    if (m.name.endsWith(':latest')) names.add(m.name.slice(0, -':latest'.length))
  }
  return names
}

async function* readJsonLines(res: Response): AsyncGenerator<any> {
  if (!res.body) return
  const decoder = new TextDecoder()
  let buf = ''
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    buf += decoder.decode(part, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (line) yield JSON.parse(line)
    }
  }
  if (buf.trim()) yield JSON.parse(buf)
}

export async function pull(model: string, onProgress: (p: PullProgress) => void): Promise<void> {
  const res = await fetch(`${OLLAMA_URL}/api/pull`, {
    method: 'POST',
    body: JSON.stringify({ model, stream: true })
  })
  if (!res.ok) throw new Error(`Could not download ${model}: ${await res.text()}`)
  for await (const ev of readJsonLines(res)) {
    if (ev.error) throw new Error(`Could not download ${model}: ${ev.error}`)
    onProgress({ model, status: ev.status ?? '', completed: ev.completed ?? 0, total: ev.total ?? 0 })
  }
}

/** Embeds texts and returns unit-length vectors, so cosine similarity is a plain dot product. */
export async function embed(model: string, texts: string[]): Promise<Float32Array[]> {
  const res = await fetch(`${OLLAMA_URL}/api/embed`, {
    method: 'POST',
    body: JSON.stringify({ model, input: texts })
  })
  if (!res.ok) throw new Error(`Embedding failed: ${await res.text()}`)
  const body = (await res.json()) as { embeddings: number[][] }
  return body.embeddings.map((v) => {
    const out = Float32Array.from(v)
    let norm = 0
    for (const x of out) norm += x * x
    norm = Math.sqrt(norm) || 1
    for (let i = 0; i < out.length; i++) out[i] /= norm
    return out
  })
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export async function chatStream(
  model: string,
  messages: ChatMessage[],
  onToken: (t: string) => void
): Promise<string> {
  const res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: 'POST',
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      options: { temperature: 0.2, num_ctx: 6144 }
    })
  })
  if (!res.ok) throw new Error(`Chat failed: ${await res.text()}`)
  let full = ''
  for await (const ev of readJsonLines(res)) {
    if (ev.error) throw new Error(ev.error)
    const t: string = ev.message?.content ?? ''
    if (t) {
      full += t
      onToken(t)
    }
  }
  return full
}
