import { CHAT_MODEL } from './config'
import { chatStream, type ChatMessage } from './ollama'
import { search, type VectorCache } from './search'
import type { DB } from './db'
import type { Message, Source } from '../../shared/types'

export const NOT_FOUND = "I couldn't find this in your documents."

function systemPrompt(sources: Source[]): string {
  const blocks = sources.map((s) => `[${s.n}] ${s.docName}, page ${s.page}:\n${s.text}`).join('\n\n')
  return `You are DocQA, an assistant that answers questions using only the user's documents.

Rules:
- Use ONLY the numbered sources below. Do not use outside knowledge, and do not add conditions or details the sources do not state.
- Answer in full sentences. After each sentence, add the numbers of the sources it is based on. Example: "Refunds take 14 days [2]. Shipping is free over 50 EUR [1][3]."
- Include any conditions, exceptions or approvals the sources mention, e.g. "only with manager approval".
- If the sources answer only part of the question, answer that part and say plainly what the documents do not cover.
- Only if the sources contain nothing relevant at all, reply exactly: "${NOT_FOUND}"
- Reply in the same language as the question. Be clear and concise.

Sources:
${blocks || '(no matching passages)'}`
}

export function createChat(db: DB, firstQuestion: string): number {
  const title = firstQuestion.length > 60 ? firstQuestion.slice(0, 57) + '…' : firstQuestion
  return Number(db.prepare(`INSERT INTO chats (title, created_at) VALUES (?, ?)`).run(title, Date.now()).lastInsertRowid)
}

export function getMessages(db: DB, chatId: number): Message[] {
  const rows = db
    .prepare(`SELECT id, role, content, sources FROM messages WHERE chat_id = ? ORDER BY id`)
    .all(chatId) as { id: number; role: 'user' | 'assistant'; content: string; sources: string }[]
  return rows.map((r) => ({ id: r.id, role: r.role, content: r.content, sources: JSON.parse(r.sources) }))
}

function saveMessage(db: DB, chatId: number, role: string, content: string, sources: Source[] = []): number {
  return Number(
    db
      .prepare(`INSERT INTO messages (chat_id, role, content, sources, created_at) VALUES (?, ?, ?, ?, ?)`)
      .run(chatId, role, content, JSON.stringify(sources), Date.now()).lastInsertRowid
  )
}

/** Retrieves passages, streams the model's answer, and stores both turns. */
export async function ask(
  db: DB,
  cache: VectorCache,
  chatId: number,
  question: string,
  onToken: (t: string) => void
): Promise<Message> {
  const history = getMessages(db, chatId).slice(-6)
  saveMessage(db, chatId, 'user', question)

  // Short follow-ups ("and the second one?") need the previous question to retrieve anything useful.
  const lastUser = [...history].reverse().find((m) => m.role === 'user')
  const query = lastUser && question.split(/\s+/).length < 8 ? `${lastUser.content}\n${question}` : question

  const sources = await search(db, cache, query)
  let answer: string
  if (sources.length === 0) {
    answer = NOT_FOUND
    onToken(answer)
  } else {
    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt(sources) },
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: question }
    ]
    answer = (await chatStream(CHAT_MODEL, messages, onToken)).trim()
    // Small models sometimes cite numbers that don't exist; drop those markers.
    const valid = new Set(sources.map((s) => s.n))
    answer = answer.replace(/ ?\[(\d+)\]/g, (m, n) => (valid.has(Number(n)) ? m : ''))
  }

  // Keep only the sources the answer actually cites; show all of them if it cited none.
  const cited = new Set([...answer.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])))
  const shown = answer === NOT_FOUND ? [] : cited.size ? sources.filter((s) => cited.has(s.n)) : sources
  const id = saveMessage(db, chatId, 'assistant', answer, shown)
  return { id, role: 'assistant', content: answer, sources: shown }
}
