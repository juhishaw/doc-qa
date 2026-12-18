import { EMBED_MODEL, TOP_K } from './config'
import { embed } from './ollama'
import type { DB } from './db'
import type { Source } from '../../shared/types'

interface Vec {
  id: number
  v: Float32Array
}

/**
 * Keeps every chunk vector in memory, so a query is one pass of dot products.
 * Fine for a few thousand pages; reloaded lazily whenever the library changes.
 */
export class VectorCache {
  private vecs: Vec[] | null = null
  constructor(private db: DB) {}
  invalidate(): void {
    this.vecs = null
  }
  all(): Vec[] {
    if (!this.vecs) {
      const rows = this.db
        .prepare(
          `SELECT c.id, c.embedding FROM chunks c JOIN documents d ON d.id = c.doc_id WHERE d.status = 'ready'`
        )
        .all() as { id: number; embedding: Buffer }[]
      this.vecs = rows.map((r) => ({
        id: r.id,
        // Copy: SQLite blobs can sit at unaligned offsets in a shared buffer.
        v: new Float32Array(r.embedding.buffer.slice(r.embedding.byteOffset, r.embedding.byteOffset + r.embedding.byteLength))
      }))
    }
    return this.vecs
  }
}

function ftsQuery(q: string): string | null {
  const words = q
    .toLowerCase()
    .match(/[\p{L}\p{N}]{2,}/gu)
  if (!words) return null
  return [...new Set(words)].map((w) => `"${w}"`).join(' OR ')
}

/** Hybrid search: vector similarity and keyword (BM25) results merged with reciprocal rank fusion. */
export async function search(db: DB, cache: VectorCache, query: string): Promise<Source[]> {
  const CANDIDATES = 30
  const [qv] = await embed(EMBED_MODEL, [query])

  const scored = cache.all().map(({ id, v }) => {
    let dot = 0
    for (let i = 0; i < v.length; i++) dot += v[i] * qv[i]
    return { id, dot }
  })
  scored.sort((a, b) => b.dot - a.dot)
  const vectorIds = scored.slice(0, CANDIDATES).map((s) => s.id)

  let keywordIds: number[] = []
  const fq = ftsQuery(query)
  if (fq) {
    keywordIds = (
      db
        .prepare(
          `SELECT f.rowid AS id FROM chunks_fts f
           JOIN chunks c ON c.id = f.rowid JOIN documents d ON d.id = c.doc_id
           WHERE chunks_fts MATCH ? AND d.status = 'ready'
           ORDER BY bm25(chunks_fts) LIMIT ?`
        )
        .all(fq, CANDIDATES) as { id: number }[]
    ).map((r) => r.id)
  }

  const fused = new Map<number, number>()
  const addRanks = (ids: number[]) =>
    ids.forEach((id, rank) => fused.set(id, (fused.get(id) ?? 0) + 1 / (60 + rank)))
  addRanks(vectorIds)
  addRanks(keywordIds)

  const top = [...fused.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP_K).map(([id]) => id)
  if (top.length === 0) return []

  const rows = db
    .prepare(
      `SELECT c.id, c.doc_id, c.page, c.text, d.name FROM chunks c JOIN documents d ON d.id = c.doc_id
       WHERE c.id IN (${top.map(() => '?').join(',')})`
    )
    .all(...top) as { id: number; doc_id: number; page: number; text: string; name: string }[]
  const byId = new Map(rows.map((r) => [r.id, r]))
  return top
    .map((id) => byId.get(id))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .map((r, i) => ({ n: i + 1, docId: r.doc_id, docName: r.name, page: r.page, text: r.text }))
}
