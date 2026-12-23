import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  AddResult,
  AskResult,
  ChatSummary,
  DocInfo,
  Message,
  PullProgress,
  SetupStatus,
  Usage
} from '../shared/types'

function on<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: unknown, payload: T) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api = {
  setupStatus: (): Promise<SetupStatus> => ipcRenderer.invoke('setup:status'),
  installOllama: (): Promise<void> => ipcRenderer.invoke('setup:install-ollama'),
  pullModels: (): Promise<void> => ipcRenderer.invoke('setup:pull'),
  onPullProgress: (cb: (p: PullProgress) => void) => on('setup:progress', cb),

  listDocs: (): Promise<DocInfo[]> => ipcRenderer.invoke('docs:list'),
  usage: (): Promise<Usage> => ipcRenderer.invoke('docs:usage'),
  pickDocs: (): Promise<AddResult | null> => ipcRenderer.invoke('docs:pick'),
  addFiles: (files: File[]): Promise<AddResult> =>
    ipcRenderer.invoke('docs:add', files.map((f) => webUtils.getPathForFile(f))),
  readDoc: (id: number): Promise<Uint8Array | null> => ipcRenderer.invoke('docs:read', id),
  removeDoc: (id: number): Promise<void> => ipcRenderer.invoke('docs:remove', id),
  retryDoc: (id: number): Promise<void> => ipcRenderer.invoke('docs:retry', id),
  onDocsChanged: (cb: () => void) => on('docs:changed', cb),

  listChats: (): Promise<ChatSummary[]> => ipcRenderer.invoke('chats:list'),
  messages: (chatId: number): Promise<Message[]> => ipcRenderer.invoke('chats:messages', chatId),
  deleteChat: (chatId: number): Promise<void> => ipcRenderer.invoke('chats:delete', chatId),
  ask: (chatId: number | null, question: string, requestId: string): Promise<AskResult> =>
    ipcRenderer.invoke('chat:ask', { chatId, question, requestId }),
  onToken: (cb: (p: { requestId: string; token: string }) => void) => on('chat:token', cb)
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
