import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { openDb } from './core/db'
import { VectorCache } from './core/search'
import { ask, createChat, getMessages } from './core/ask'
import { CHAT_MODEL, EMBED_MODEL } from './core/config'
import * as ollama from './core/ollama'
import { Library } from './library'
import type { AskResult, ChatSummary, SetupStatus } from '../shared/types'

// Dev aid: run against a separate data folder (used for tests and screenshots).
if (process.env.DOCQA_DATA_DIR) app.setPath('userData', process.env.DOCQA_DATA_DIR)

let win: BrowserWindow | null = null
const send = (channel: string, payload?: unknown) => win?.webContents.send(channel, payload)

async function setupStatus(): Promise<SetupStatus> {
  const wanted = [
    { name: CHAT_MODEL, purpose: 'chat' as const },
    { name: EMBED_MODEL, purpose: 'embeddings' as const }
  ]
  if (!(await ollama.isRunning())) {
    return { ollamaRunning: false, models: wanted.map((m) => ({ ...m, installed: false })), ready: false }
  }
  const have = await ollama.installedModels()
  const models = wanted.map((m) => ({ ...m, installed: have.has(m.name) }))
  return { ollamaRunning: true, models, ready: models.every((m) => m.installed) }
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 860,
    minHeight: 560,
    title: 'DocQA',
    backgroundColor: '#f7f7f5',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: false
    }
  })
  // On Mac the app outlives its window; background indexing must not message a closed one.
  win.on('closed', () => {
    win = null
  })
  // Links never open inside the app window.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())

  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(path.join(__dirname, '../renderer/index.html'))

  // Dev aid: DOCQA_CAPTURE=/path/shot.png saves a screenshot a few seconds after load,
  // optionally after running DOCQA_CAPTURE_JS in the page.
  const capture = process.env.DOCQA_CAPTURE
  if (capture) {
    win.webContents.once('did-finish-load', () =>
      setTimeout(async () => {
        if (process.env.DOCQA_CAPTURE_JS) {
          console.log('[capture]', await win!.webContents.executeJavaScript(process.env.DOCQA_CAPTURE_JS))
          await new Promise((r) => setTimeout(r, 800))
        }
        const img = await win!.webContents.capturePage()
        fs.writeFileSync(capture, img.toPNG())
        if (process.env.DOCQA_CAPTURE_QUIT) app.quit()
      }, Number(process.env.DOCQA_CAPTURE_DELAY ?? 4000))
    )
  }
}

app.whenReady().then(() => {
  const dataDir = app.getPath('userData')
  const db = openDb(dataDir)
  const cache = new VectorCache(db)
  const library = new Library(db, path.join(dataDir, 'library'), cache, () => send('docs:changed'))

  ipcMain.handle('setup:status', () => setupStatus())
  ipcMain.handle('setup:install-ollama', () => shell.openExternal('https://ollama.com/download'))
  ipcMain.handle('setup:pull', async () => {
    const status = await setupStatus()
    for (const m of status.models.filter((m) => !m.installed)) {
      await ollama.pull(m.name, (p) => send('setup:progress', p))
    }
  })

  ipcMain.handle('docs:list', () => library.list())
  ipcMain.handle('docs:usage', () => library.usage())
  ipcMain.handle('docs:add', (_e, paths: string[]) => library.add(paths))
  ipcMain.handle('docs:pick', async () => {
    const res = await dialog.showOpenDialog(win!, {
      title: 'Add PDFs',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PDF documents', extensions: ['pdf'] }]
    })
    return res.canceled ? null : library.add(res.filePaths)
  })
  ipcMain.handle('docs:read', (_e, id: number) => library.read(id))
  ipcMain.handle('docs:remove', (_e, id: number) => library.remove(id))
  ipcMain.handle('docs:retry', (_e, id: number) => library.retry(id))

  ipcMain.handle('chats:list', () =>
    (db.prepare(`SELECT id, title, created_at FROM chats ORDER BY id DESC`).all() as any[]).map(
      (r): ChatSummary => ({ id: r.id, title: r.title, createdAt: r.created_at })
    )
  )
  ipcMain.handle('chats:messages', (_e, chatId: number) => getMessages(db, chatId))
  ipcMain.handle('chats:delete', (_e, chatId: number) => {
    db.prepare(`DELETE FROM chats WHERE id = ?`).run(chatId)
  })
  ipcMain.handle(
    'chat:ask',
    async (_e, req: { chatId: number | null; question: string; requestId: string }): Promise<AskResult> => {
      const chatId = req.chatId ?? createChat(db, req.question)
      const message = await ask(db, cache, chatId, req.question, (token) =>
        send('chat:token', { requestId: req.requestId, token })
      )
      return { chatId, message }
    }
  )

  createWindow()
  void library.processQueue()
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow())
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
