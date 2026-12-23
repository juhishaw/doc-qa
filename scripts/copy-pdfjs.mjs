// Copies the fonts, character maps and image decoders pdf.js loads at runtime, so the viewer works offline.
import fs from 'node:fs'
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  fs.cpSync(`node_modules/pdfjs-dist/${dir}`, `src/renderer/public/pdfjs/${dir}`, { recursive: true })
}
