export interface Range {
  start: number
  end: number
}

/** The parts of an answer that cite source n: the text leading up to each "[n]" marker, or only the last one. */
export function claimFor(answer: string, n: number, lastOnly = false): string {
  return answer
    .split(/(?<=\])(?!\s*\[)/)
    .filter((part) => part.includes(`[${n}]`))
    .slice(lastOnly ? -1 : 0)
    .map((part) => part.replace(/\[\d+\]/g, ' '))
    .join(' ')
}

const words = (s: string) =>
  (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 3 || /\d/.test(w))

/** The sentences of a passage that share the most words with the claim. Numbers count extra. */
export function closestSentences(passage: string, claim: string): string[] {
  const wanted = new Set(words(claim))
  const scored = [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(passage)].map(({ segment }) => {
    const own = new Set(words(segment))
    let score = 0
    for (const w of own) if (wanted.has(w)) score += /\d/.test(w) ? 3 : 1
    return { segment, score }
  })
  const best = Math.max(0, ...scored.map((s) => s.score))
  return best < 2 ? [] : scored.filter((s) => s.score >= best * 0.7).map((s) => s.segment)
}

/**
 * Finds text across a page's text items, ignoring whitespace because PDFs break lines and words freely.
 * Returns the matched character range per item index, or an empty map if the text isn't on the page.
 */
export function locate(items: string[], text: string): Map<number, Range> {
  const out = new Map<number, Range>()
  let flat = ''
  const pos: [item: number, char: number][] = []
  items.forEach((item, i) => {
    for (let c = 0; c < item.length; c++) {
      if (/\s/.test(item[c])) continue
      flat += item[c]
      pos.push([i, c])
    }
  })
  const needle = text.replace(/\s+/g, '')
  const at = needle ? flat.indexOf(needle) : -1
  if (at < 0) return out
  for (let k = at; k < at + needle.length; k++) {
    const [i, c] = pos[k]
    const r = out.get(i)
    if (r) r.end = c + 1
    else out.set(i, { start: c, end: c + 1 })
  }
  return out
}
