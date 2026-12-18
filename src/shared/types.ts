export type DocStatus = 'queued' | 'indexing' | 'ready' | 'error'

export interface DocInfo {
  id: number
  name: string
  size: number
  pages: number
  emptyPages: number
  status: DocStatus
  error: string | null
  progress: number // 0..1 while indexing
}

export interface Source {
  n: number
  docId: number
  docName: string
  page: number
  text: string
}

export interface ChatSummary {
  id: number
  title: string
  createdAt: number
}

export interface Message {
  id: number
  role: 'user' | 'assistant'
  content: string
  sources: Source[]
}

export interface ModelState {
  name: string
  purpose: 'chat' | 'embeddings'
  installed: boolean
}

export interface SetupStatus {
  ollamaRunning: boolean
  models: ModelState[]
  ready: boolean
}

export interface PullProgress {
  model: string
  status: string
  completed: number
  total: number
}

export interface Usage {
  usedBytes: number
  limitBytes: number
  softLimitBytes: number
}

export type AddResult =
  | { ok: true; added: number; skipped: string[]; warning: string | null }
  | { ok: false; reason: 'limit'; message: string }

export interface AskResult {
  chatId: number
  message: Message
}
