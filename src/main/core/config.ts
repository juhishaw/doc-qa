import os from 'node:os'

const GB = 1024 ** 3

export const OLLAMA_URL = process.env.DOCQA_OLLAMA_URL ?? 'http://127.0.0.1:11434'

/** Hard cap on the total size of the PDF library. Uploads that would exceed it are refused. */
export const LIBRARY_LIMIT_BYTES = 8 * GB
/** Past this size indexing and search get slow on an 8 GB laptop, so the user gets a warning. */
export const LIBRARY_SOFT_LIMIT_BYTES = 1 * GB

export const EMBED_MODEL = process.env.DOCQA_EMBED_MODEL ?? 'bge-m3'

/** qwen2.5:3b fits comfortably in 8 GB of RAM; smaller machines fall back to a 1B model. */
export const CHAT_MODEL =
  process.env.DOCQA_CHAT_MODEL ?? (os.totalmem() >= 7.5 * GB ? 'qwen2.5:3b' : 'llama3.2:1b')

export const CHUNK_CHARS = 1000
export const CHUNK_OVERLAP = 200
export const TOP_K = 6
