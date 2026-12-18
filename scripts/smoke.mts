// End-to-end check of the core without the UI: index PDFs, then ask questions.
// Usage: npx tsx scripts/smoke.mts <file.pdf>... -- "question" ["question"...]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openDb } from '../src/main/core/db'
import { addToLibrary, indexDocument } from '../src/main/core/ingest'
import { VectorCache } from '../src/main/core/search'
import { ask, createChat } from '../src/main/core/ask'
import { CHAT_MODEL, EMBED_MODEL } from '../src/main/core/config'

const args = process.argv.slice(2)
const sep = args.indexOf('--')
const pdfs = args.slice(0, sep)
const questions = args.slice(sep + 1)

// DOCQA_DATA_DIR keeps the result, so the app can be opened on it afterwards.
const keep = process.env.DOCQA_DATA_DIR
const dir = keep ?? fs.mkdtempSync(path.join(os.tmpdir(), 'docqa-smoke-'))
const lib = path.join(dir, 'library')
fs.mkdirSync(lib, { recursive: true })
const db = openDb(dir)
const cache = new VectorCache(db)
console.log(`models: chat=${CHAT_MODEL} embed=${EMBED_MODEL}\n`)

for (const p of pdfs) {
  const id = addToLibrary(db, lib, p)
  const t = Date.now()
  await indexDocument(db, lib, id, () => {})
  const d = db.prepare(`SELECT status, pages, empty_pages, error FROM documents WHERE id = ?`).get(id) as any
  const n = (db.prepare(`SELECT COUNT(*) n FROM chunks WHERE doc_id = ?`).get(id) as any).n
  console.log(`${path.basename(p)}: ${d.status}, ${d.pages} pages (${d.empty_pages} without text), ${n} chunks, ${Date.now() - t} ms${d.error ? ', ' + d.error : ''}`)
}

let chatId: number | null = null
for (const q of questions) {
  chatId ??= createChat(db, q)
  const t = Date.now()
  const m = await ask(db, cache, chatId, q, () => {})
  console.log(`\nQ: ${q}\nA: ${m.content}\n   sources: ${m.sources.map((s) => `[${s.n}] ${s.docName} p.${s.page}`).join(', ') || 'none'} (${Date.now() - t} ms)`)
}
if (!keep) fs.rmSync(dir, { recursive: true, force: true })
