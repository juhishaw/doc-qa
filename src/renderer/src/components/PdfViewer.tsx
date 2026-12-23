import { useEffect, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { Source } from '../../../shared/types'
import { closestSentences, locate, type Range } from '../highlight'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
const asset = (dir: string) => new URL(`pdfjs/${dir}/`, document.baseURI).href

export interface Reference {
  source: Source
  /** What the answer said when it cited this source. */
  claim: string
}

/** Wraps the given character ranges of the text layer in <mark> elements. */
function mark(divs: HTMLElement[], ranges: Map<number, Range>[], classes: string[]) {
  divs.forEach((div, i) => {
    const hits = ranges.map((r) => r.get(i))
    if (!hits.some(Boolean)) return
    const text = div.textContent ?? ''
    const cuts = [...new Set([0, text.length, ...hits.flatMap((r) => (r ? [r.start, r.end] : []))])].sort((a, b) => a - b)
    div.replaceChildren(
      ...cuts.slice(1).map((end, k) => {
        const part = text.slice(cuts[k], end)
        // Later ranges win, so the closest sentence shows on top of the passage.
        const cls = classes.filter((_, j) => hits[j] && hits[j].start <= cuts[k] && hits[j].end >= end).pop()
        if (!cls) return document.createTextNode(part)
        const el = document.createElement('mark')
        el.className = cls
        el.textContent = part
        return el
      })
    )
  })
}

export default function PdfViewer({ reference, onClose }: { reference: Reference; onClose: () => void }) {
  const { source, claim } = reference
  const [pdf, setPdf] = useState<pdfjs.PDFDocumentProxy | null>(null)
  const [page, setPage] = useState(source.page)
  const [width, setWidth] = useState(0)
  const [found, setFound] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)

  useEffect(() => setPage(source.page), [reference, source.page])

  useEffect(() => {
    let task: pdfjs.PDFDocumentLoadingTask | null = null
    let cancelled = false
    setPdf(null)
    setError(null)
    void (async () => {
      try {
        const data = await window.api.readDoc(source.docId)
        if (cancelled) return
        if (!data) {
          setError('This document is no longer in DocQA. This is the passage the answer used:')
          return
        }
        task = pdfjs.getDocument({
          data,
          cMapUrl: asset('cmaps'),
          standardFontDataUrl: asset('standard_fonts'),
          wasmUrl: asset('wasm'),
          iccUrl: asset('iccs')
        })
        const doc = await task.promise
        if (!cancelled) setPdf(doc)
      } catch (e) {
        console.error(e)
        if (!cancelled) setError('This PDF could not be displayed. This is the passage the answer used:')
      }
    })()
    return () => {
      cancelled = true
      void task?.destroy()
    }
  }, [source.docId])

  useEffect(() => {
    const el = scrollRef.current!
    const ro = new ResizeObserver(() => setWidth(Math.floor(el.clientWidth)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!pdf || !width) return
    let cancelled = false
    let render: pdfjs.RenderTask | null = null
    let layer: pdfjs.TextLayer | null = null
    void (async () => {
      try {
        const p = await pdf.getPage(page)
        if (cancelled) return
        const scale = (width - 32) / p.getViewport({ scale: 1 }).width
        const viewport = p.getViewport({ scale })
        const dpr = window.devicePixelRatio || 1
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width * dpr)
        canvas.height = Math.floor(viewport.height * dpr)
        const textDiv = document.createElement('div')
        textDiv.className = 'textLayer'

        const holder = pageRef.current!
        holder.style.width = `${viewport.width}px`
        holder.style.height = `${viewport.height}px`
        holder.style.setProperty('--total-scale-factor', String(scale))
        holder.replaceChildren(canvas, textDiv)

        render = p.render({ canvas, viewport, transform: [dpr, 0, 0, dpr, 0, 0] })
        layer = new pdfjs.TextLayer({ textContentSource: await p.getTextContent(), container: textDiv, viewport })
        await Promise.all([render.promise, layer.render()])
        if (cancelled) return

        if (page === source.page) {
          const items = layer.textContentItemsStr
          const passage = locate(items, source.text)
          const closest = closestSentences(source.text, claim).map((s) => locate(items, s))
          mark(layer.textDivs, [passage, ...closest], ['passage', ...closest.map(() => 'closest')])
          setFound(passage.size > 0)
          const target = textDiv.querySelector('mark.closest') ?? textDiv.querySelector('mark')
          target?.scrollIntoView({ block: 'center' })
        }
      } catch (e) {
        if (cancelled) return
        console.error(e)
        setError('This page could not be displayed. This is the passage the answer used:')
      }
    })()
    return () => {
      cancelled = true
      render?.cancel()
      layer?.cancel()
    }
  }, [pdf, page, width, source, claim])

  return (
    <aside className="viewer" aria-label={`${source.docName}, page ${page}`}>
      <header className="viewer-head">
        <span className="source-name" title={source.docName}>
          {source.docName}
        </span>
        {!error && (
          <>
            <button className="icon" aria-label="Previous page" disabled={!pdf || page <= 1} onClick={() => setPage(page - 1)}>
              ‹
            </button>
            <span className="muted small">
              {page}
              {pdf && ` of ${pdf.numPages}`}
            </span>
            <button
              className="icon"
              aria-label="Next page"
              disabled={!pdf || page >= pdf.numPages}
              onClick={() => setPage(page + 1)}
            >
              ›
            </button>
          </>
        )}
        <button className="icon" aria-label="Close document" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="viewer-note muted small">
        {error ? (
          `Cited from page ${source.page}`
        ) : page !== source.page ? (
          <button className="link" onClick={() => setPage(source.page)}>
            Back to the cited page ({source.page})
          </button>
        ) : found ? (
          'Highlighted: the passage the AI was given. Darker: the closest match to the answer.'
        ) : (
          'This is the cited page, but the exact passage could not be highlighted.'
        )}
      </div>
      <div className="viewer-scroll" ref={scrollRef}>
        {error ? (
          <div className="viewer-error">
            <p>{error}</p>
            <blockquote>{source.text}</blockquote>
          </div>
        ) : (
          <div className="viewer-page" ref={pageRef} />
        )}
      </div>
    </aside>
  )
}
