import { useCallback, useEffect, useRef, useState } from 'react'
import type { AddResult, ChatSummary, DocInfo, Message, Usage } from '../../../shared/types'
import Sidebar from './Sidebar'
import Chat from './Chat'
import Modal from './Modal'
import PdfViewer, { type Reference } from './PdfViewer'

export default function Workspace() {
  const [docs, setDocs] = useState<DocInfo[]>([])
  const [usage, setUsage] = useState<Usage | null>(null)
  const [chats, setChats] = useState<ChatSummary[]>([])
  const [chatId, setChatId] = useState<number | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [alert, setAlert] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reference, setReference] = useState<Reference | null>(null)
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)

  const loadDocs = useCallback(async () => {
    const [d, u] = await Promise.all([window.api.listDocs(), window.api.usage()])
    setDocs(d)
    setUsage(u)
  }, [])
  const loadChats = useCallback(async () => setChats(await window.api.listChats()), [])

  useEffect(() => {
    void loadDocs()
    void loadChats()
    return window.api.onDocsChanged(() => void loadDocs())
  }, [loadDocs, loadChats])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 7000)
    return () => clearTimeout(t)
  }, [notice])

  function handleAdd(res: AddResult | null) {
    if (!res) return
    if (!res.ok) {
      setAlert(res.message)
      return
    }
    const parts: string[] = []
    if (res.warning) parts.push(res.warning)
    if (res.skipped.length) parts.push(`Skipped: ${res.skipped.join(', ')}.`)
    if (parts.length) setNotice(parts.join(' '))
  }

  async function openChat(id: number | null) {
    setReference(null)
    setChatId(id)
    setMessages(id === null ? [] : await window.api.messages(id))
  }

  async function deleteChat(id: number) {
    await window.api.deleteChat(id)
    if (id === chatId) await openChat(null)
    await loadChats()
  }

  return (
    <div
      className={`workspace ${reference ? 'with-viewer' : ''}`}
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        dragDepth.current++
        setDragging(true)
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (dragDepth.current === 0) setDragging(false)
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={async (e) => {
        e.preventDefault()
        dragDepth.current = 0
        setDragging(false)
        const files = [...e.dataTransfer.files]
        if (files.length) handleAdd(await window.api.addFiles(files))
      }}
    >
      <Sidebar
        docs={docs}
        usage={usage}
        chats={chats}
        chatId={chatId}
        onPick={async () => handleAdd(await window.api.pickDocs())}
        onOpenChat={openChat}
        onDeleteChat={deleteChat}
      />
      <Chat
        key={chatId ?? 'new'}
        chatId={chatId}
        messages={messages}
        hasReadyDocs={docs.some((d) => d.status === 'ready')}
        isIndexing={docs.some((d) => d.status === 'queued' || d.status === 'indexing')}
        onPick={async () => handleAdd(await window.api.pickDocs())}
        onMessages={setMessages}
        onReference={setReference}
        onChatCreated={async (id) => {
          setChatId(id)
          await loadChats()
        }}
      />

      {reference && <PdfViewer reference={reference} onClose={() => setReference(null)} />}

      {dragging && (
        <div className="drop-overlay">
          <div>Drop PDFs to add them</div>
        </div>
      )}
      {notice && (
        <div className="toast" onClick={() => setNotice(null)}>
          {notice}
        </div>
      )}
      {alert && (
        <Modal title="Library limit reached" onClose={() => setAlert(null)}>
          {alert}
        </Modal>
      )}
    </div>
  )
}
