import fs from 'node:fs'
import path from 'node:path'
import type { DB } from './core/db'
import { addToLibrary, indexDocument } from './core/ingest'
import { VectorCache } from './core/search'
import { LIBRARY_LIMIT_BYTES, LIBRARY_SOFT_LIMIT_BYTES } from './core/config'
import type { AddResult, DocInfo, Usage } from '../shared/types'

const fmtGB = (b: number) => `${(b / 1024 ** 3).toFixed(2)} GB`

/** Owns the PDF library: limits, the background indexing queue and progress. */
export class Library {
  private progress = new Map<number, number>()
  private running = false

  constructor(
    private db: DB,
    private dir: string,
    readonly cache: VectorCache,
    private onChange: () => void
  ) {
    fs.mkdirSync(dir, { recursive: true })
  }

  usage(): Usage {
    const { used } = this.db.prepare(`SELECT COALESCE(SUM(size), 0) AS used FROM documents`).get() as { used: number }
    return { usedBytes: used, limitBytes: LIBRARY_LIMIT_BYTES, softLimitBytes: LIBRARY_SOFT_LIMIT_BYTES }
  }

  list(): DocInfo[] {
    const rows = this.db
      .prepare(`SELECT id, name, size, pages, empty_pages, status, error FROM documents ORDER BY id DESC`)
      .all() as any[]
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      size: r.size,
      pages: r.pages,
      emptyPages: r.empty_pages,
      status: r.status,
      error: r.error,
      progress: this.progress.get(r.id) ?? 0
    }))
  }

  add(paths: string[]): AddResult {
    const pdfs = paths.filter((p) => p.toLowerCase().endsWith('.pdf'))
    const skipped = paths.filter((p) => !p.toLowerCase().endsWith('.pdf')).map((p) => `${path.basename(p)} (not a PDF)`)

    // Skip files already in the library (same name and size).
    const existing = this.db.prepare(`SELECT 1 FROM documents WHERE name = ? AND size = ?`)
    const fresh: { p: string; size: number }[] = []
    for (const p of pdfs) {
      const size = fs.statSync(p).size
      if (existing.get(path.basename(p), size)) skipped.push(`${path.basename(p)} (already added)`)
      else fresh.push({ p, size })
    }

    const { usedBytes } = this.usage()
    const incoming = fresh.reduce((n, f) => n + f.size, 0)
    if (usedBytes + incoming > LIBRARY_LIMIT_BYTES) {
      return {
        ok: false,
        reason: 'limit',
        message:
          `These files add ${fmtGB(incoming)}, but the library has ${fmtGB(LIBRARY_LIMIT_BYTES - usedBytes)} ` +
          `left of its ${fmtGB(LIBRARY_LIMIT_BYTES)} limit. Remove some documents or upload fewer files.`
      }
    }

    for (const f of fresh) addToLibrary(this.db, this.dir, f.p)
    const after = usedBytes + incoming
    const warning =
      fresh.length && after > LIBRARY_SOFT_LIMIT_BYTES
        ? `Your library is ${fmtGB(after)}. Above ${fmtGB(LIBRARY_SOFT_LIMIT_BYTES)}, indexing and answers get slower on most laptops.`
        : null
    this.onChange()
    void this.processQueue()
    return { ok: true, added: fresh.length, skipped, warning }
  }

  /** The stored copy of a PDF, or null if it has been removed. */
  async read(id: number): Promise<Uint8Array | null> {
    const doc = this.db.prepare(`SELECT file FROM documents WHERE id = ?`).get(id) as { file: string } | undefined
    if (!doc?.file) return null
    return fs.promises.readFile(path.join(this.dir, doc.file))
  }

  remove(id: number): void {
    const doc = this.db.prepare(`SELECT file FROM documents WHERE id = ?`).get(id) as { file: string } | undefined
    if (!doc) return
    this.db.prepare(`DELETE FROM documents WHERE id = ?`).run(id)
    if (doc.file) fs.rmSync(path.join(this.dir, doc.file), { force: true })
    this.progress.delete(id)
    this.cache.invalidate()
    this.onChange()
  }

  retry(id: number): void {
    this.db.prepare(`UPDATE documents SET status = 'queued', error = NULL WHERE id = ?`).run(id)
    this.onChange()
    void this.processQueue()
  }

  /** Indexes queued documents one at a time, so an 8 GB machine stays responsive. */
  async processQueue(): Promise<void> {
    if (this.running) return
    this.running = true
    try {
      for (;;) {
        const next = this.db
          .prepare(`SELECT id FROM documents WHERE status = 'queued' ORDER BY id LIMIT 1`)
          .get() as { id: number } | undefined
        if (!next) break
        this.progress.set(next.id, 0)
        let lastSent = 0
        await indexDocument(this.db, this.dir, next.id, (f) => {
          this.progress.set(next.id, f)
          if (Date.now() - lastSent > 250) {
            lastSent = Date.now()
            this.onChange()
          }
        })
        this.progress.delete(next.id)
        this.cache.invalidate()
        this.onChange()
      }
    } finally {
      this.running = false
    }
  }
}
