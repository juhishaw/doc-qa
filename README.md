# DocQA

Ask questions about your PDFs. Answers come only from your documents, with the page they came from.
Everything runs on your own computer through [Ollama](https://ollama.com), so documents never leave it.

## Install and use

You need 8 GB of RAM and about 5 GB of free disk space.

1. **Install DocQA** using the installer you were sent (if it came as a zip, extract it first):
   - **Windows:** run `DocQA-<version>-windows-setup.exe`. If Windows says "Windows protected your PC", click
     **More info**, then **Run anyway**.
   - **Mac:** open the `.dmg` and drag DocQA to Applications. Open it once and dismiss the warning, then go to
     System Settings, Privacy & Security, and click **Open Anyway** next to DocQA.

   The warning appears because the app isn't signed with a paid certificate.
2. **Install Ollama.** Open DocQA and click **Download Ollama**. Install it and open it, and DocQA continues on its own.
3. **Download the AI models.** Click **Download models**. It's about 3 GB, one time only. After that, DocQA works offline.
4. **Add PDFs** with the button, or drop them anywhere in the window, and wait for indexing to finish.
5. **Ask a question.** Click a citation number to open the PDF at the page the answer came from, with the passage
   highlighted.

Ollama needs to be running whenever you use DocQA.

### What to expect

- **The first answer is slow.** It can take 30 seconds or more while the model loads. Later ones are faster.
- **Answers can be wrong.** DocQA uses a small AI model, so check the citation for anything important.
- **Scanned PDFs don't work yet.** DocQA can only read PDFs with selectable text.
- **There are no automatic updates.** To get a newer version, install a newer installer.
- **Windows is lightly tested.** The app is confirmed to open there, but setup, adding PDFs and asking questions
  haven't been fully tested on Windows. If something gets stuck, send a screenshot to whoever gave you the app.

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

GitHub builds and launch-tests the installers for both systems. Start it from the Actions tab, or:

```bash
gh workflow run installers.yml
gh run download --name DocQA-mac       # once it finishes
gh run download --name DocQA-windows
```

To build locally instead, use `npm run dist:mac` on a Mac or `npm run dist:win` on Windows (needs a few GB free).

| File | For |
| --- | --- |
| `DocQA-<version>-mac-arm64.dmg` | Macs with an Apple chip (M1 or later) |
| `DocQA-<version>-mac-x64.dmg` | Intel Macs |
| `DocQA-<version>-windows-setup.exe` | Windows |

Send recipients the installer along with the steps in [Install and use](#install-and-use). While this repository is
private they can't download from it, so share the file another way, such as Google Drive. Build files on GitHub
expire (after 90 days by default), so keep a copy.

Machines with less than 8 GB of RAM get the smaller `llama3.2:1b` model.

## How it works

- **Main process** (`src/main`): copies each PDF into the app's data folder, extracts text per page (`unpdf`),
  splits it into overlapping chunks, embeds them with Ollama and stores everything in SQLite.
- **Search** (`src/main/core/search.ts`): vector similarity and keyword (FTS5/BM25) results merged with
  reciprocal rank fusion, top 6 passages.
- **Answering** (`src/main/core/ask.ts`): the model gets only those passages and must cite them as `[n]`,
  or reply that the documents don't contain the answer.
- **Citations** (`src/renderer/src/components/PdfViewer.tsx`): clicking one opens the PDF at the cited page, with the
  passage given to the model highlighted and the sentence closest to the answer darker (matched by shared words).
- **Limits**: the library holds up to 8 GB of PDFs. Uploads past that are refused with an alert;
  past 1 GB the app warns that indexing and answers get slower.

Data lives in the app's user-data folder (`~/Library/Application Support/DocQA` on Mac,
`%APPDATA%\DocQA` on Windows).

## Not yet

- OCR for scanned pages (pages without text are counted and flagged in the document list)
- 👍/👎 feedback and a learned answer style
- App icon and code signing
