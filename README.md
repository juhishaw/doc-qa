# DocQA

Ask questions about your PDFs. Answers come only from your documents, with the page they came from.
Everything runs on your own computer through [Ollama](https://ollama.com), so documents never leave it.

## Develop

Needs Node 22 (`nvm use` picks it up from `.nvmrc`) and Ollama running.

```bash
npm install
npm run dev
```

The first launch walks through installing Ollama and downloading the models
(`qwen2.5:3b` for answers, `bge-m3` for search, about 3.1 GB together).

Other commands:

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Type-check main, preload and UI |
| `npm run build` | Build into `out/` |
| `npx tsx scripts/smoke.mts a.pdf -- "question"` | Index PDFs and ask questions without the UI |
| `python3 scripts/make-sample-pdf.py sample.pdf` | Write a small test PDF |

Dev-only environment variables: `DOCQA_DATA_DIR` (use a separate data folder), `DOCQA_CHAT_MODEL`,
`DOCQA_EMBED_MODEL`, `DOCQA_OLLAMA_URL`, and `DOCQA_CAPTURE=/path.png` (save a screenshot after launch).

## Package for other people

```bash
npm run dist:mac   # on a Mac: dist/DocQA-<version>.dmg
npm run dist:win   # on Windows: dist/DocQA Setup <version>.exe
```

Build each installer on its own OS. The installers are unsigned, so recipients see a warning the first time:

- **Mac:** right-click DocQA in Applications, choose Open, then Open again.
- **Windows:** on "Windows protected your PC", click More info, then Run anyway.

Recipients need 8 GB of RAM and about 5 GB of free disk. Machines with less RAM get the smaller `llama3.2:1b` model.

## How it works

- **Main process** (`src/main`): copies each PDF into the app's data folder, extracts text per page (`unpdf`),
  splits it into overlapping chunks, embeds them with Ollama and stores everything in SQLite.
- **Search** (`src/main/core/search.ts`): vector similarity and keyword (FTS5/BM25) results merged with
  reciprocal rank fusion, top 6 passages.
- **Answering** (`src/main/core/ask.ts`): the model gets only those passages and must cite them as `[n]`,
  or reply that the documents don't contain the answer.
- **Limits**: the library holds up to 8 GB of PDFs. Uploads past that are refused with an alert;
  past 1 GB the app warns that indexing and answers get slower.

Data lives in the app's user-data folder (`~/Library/Application Support/DocQA` on Mac,
`%APPDATA%\DocQA` on Windows).

## Not yet

- OCR for scanned pages (pages without text are counted and flagged in the document list)
- 👍/👎 feedback and a learned answer style
- App icon and code signing
