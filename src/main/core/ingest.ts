import fs from 'node:fs'
import path from 'node:path'
import { extractText } from 'unpdf'
import { CHUNK_CHARS, CHUNK_OVERLAP, EMBED_MODEL } from './config'
import { embed } from './ollama'
import type { DB } from './db'

export interface PageChunk {
  page: number
  text: string
}

/** Splits one page's text into overlapping chunks, breaking at sentence or word boundaries. */
export function chunkPage(page: number, raw: string): PageChunk[] {
  const text = raw.replace(/\s+/g, ' ').trim()
  if (!text) return []
  const out: PageChunk[] = []
  let start = 0
  while (start < text.length) {
    let end = Math.min(start + CHUNK_CHARS, text.length)
    if (end < text.length) {
      const window = text.slice(start, end)
      const sentence = Math.max(window.lastIndexOf('. '), window.lastIndexOf('? '), window.lastIndexOf('! '))
      const space = window.lastIndexOf(' ')
      if (sentence > CHUNK_CHARS * 0.5) end = start + sentence + 1
      else if (space > CHUNK_CHARS * 0.5) end = start + space
    }
    out.push({ page, text: text.slice(start, end).trim() })
    if (end >= text.length) break
    start = Math.max(end - CHUNK_OVERLAP, start + 1)
    // Start the overlap on a word boundary.
    const nextSpace = text.indexOf(' ', start)
    if (nextSpace > 0 && nextSpace < end) start = nextSpace + 1
  }
  return out
}

/** Copies a PDF into the library and records it as queued. Returns the new document id. */
export function addToLibrary(db: DB, libraryDir: string, srcPath: string): number {
  const name = path.basename(srcPath)
  const size = fs.statSync(srcPath).size
  const info = db
    .prepare(`INSERT INTO documents (name, file, size, status, created_at) VALUES (?, '', ?, 'queued', ?)`)
    .run(name, size, Date.now())
  const id = Number(info.lastInsertRowid)
  const file = `${id}-${name.replace(/[^\w.\- ]+/g, '_')}`
  fs.copyFileSync(srcPath, path.join(libraryDir, file))
  db.prepare(`UPDATE documents SET file = ? WHERE id = ?`).run(file, id)
  return id
}

const EMBED_BATCH = 16

/** Extracts, chunks and embeds one queued document. */
export async function indexDocument(
  db: DB,
  libraryDir: string,
  docId: number,
  onProgress: (fraction: number) => void
): Promise<void> {
  const doc = db.prepare(`SELECT file FROM documents WHERE id = ?`).get(docId) as { file: string } | undefined
  if (!doc) return
  db.prepare(`UPDATE documents SET status = 'indexing', error = NULL WHERE id = ?`).run(docId)
  db.prepare(`DELETE FROM chunks WHERE doc_id = ?`).run(docId)
  try {
    const bytes = new Uint8Array(fs.readFileSync(path.join(libraryDir, doc.file)))
    const { totalPages, text } = await extractText(bytes, { mergePages: false })
    const chunks: PageChunk[] = []
    let emptyPages = 0
    text.forEach((pageText, i) => {
      const pc = chunkPage(i + 1, pageText)
      if (pageText.replace(/\s/g, '').length < 20) emptyPages++
      chunks.push(...pc)
    })
    db.prepare(`UPDATE documents SET pages = ?, empty_pages = ? WHERE id = ?`).run(totalPages, emptyPages, docId)
    if (chunks.length === 0) {
      throw new Error('No text found. This looks like a scanned PDF, which needs OCR (coming soon).')
    }

    const insert = db.prepare(`INSERT INTO chunks (doc_id, page, text, embedding) VALUES (?, ?, ?, ?)`)
    for (let i = 0; i < chunks.length; i += EMBED_BATCH) {
      // Stop quietly if the document was removed while it was being indexed.
      if (!db.prepare(`SELECT 1 FROM documents WHERE id = ?`).get(docId)) return
      const batch = chunks.slice(i, i + EMBED_BATCH)
      const vectors = await embed(EMBED_MODEL, batch.map((c) => c.text))
      db.transaction(() => {
        batch.forEach((c, j) => insert.run(docId, c.page, c.text, Buffer.from(vectors[j].buffer)))
      })()
      onProgress(Math.min(1, (i + batch.length) / chunks.length))
    }
    db.prepare(`UPDATE documents SET status = 'ready' WHERE id = ?`).run(docId)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    db.prepare(`DELETE FROM chunks WHERE doc_id = ?`).run(docId)
    db.prepare(`UPDATE documents SET status = 'error', error = ? WHERE id = ?`).run(message, docId)
  }
}
