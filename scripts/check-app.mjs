// Launches the packaged app with an empty data folder, and fails unless its window renders.
// Usage: node scripts/check-app.mjs <screenshot.png> <executable> [args...]
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const [shot, exe, ...args] = process.argv.slice(2)
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'docqa-check-'))
const res = spawnSync(path.resolve(exe), args, {
  encoding: 'utf8',
  timeout: 60_000,
  env: {
    ...process.env,
    DOCQA_DATA_DIR: data,
    DOCQA_CAPTURE: path.resolve(shot),
    DOCQA_CAPTURE_QUIT: '1',
    DOCQA_CAPTURE_DELAY: '8000',
    DOCQA_CAPTURE_JS: 'document.body.innerText'
  }
})
console.log(res.stdout, res.stderr)
const ok =
  !res.error && res.status === 0 && fs.existsSync(shot) &&
  fs.existsSync(path.join(data, 'docqa.sqlite')) && /\[capture\][^]*DocQA/.test(res.stdout)
console.log(ok ? 'App launches and renders.' : `FAILED: status=${res.status} ${res.error ?? ''}`)
process.exit(ok ? 0 : 1)
