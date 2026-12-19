# Getting Started

## Prerequisites

Node.js 18 or higher. Nothing else — the frontend has no CDN dependencies and works offline.

## Install and run

```bash
git clone https://github.com/chambtai-sys/Ingrid.git
cd Ingrid
npm install
npm start
```

Open <http://localhost:3000>. A demo budget sheet loads so you can poke at formulas immediately — edit cells, select the table, press **📊 Chart**.

Options: `PORT=4000 npm start` changes the port; `INGRID_DATA_DIR=/path/to/data npm start` changes where spreadsheet JSON files live.

## Everyday workflow

- **Edit** — click a cell and type, double-click / F2 to edit in place, or use the `fx` formula bar. Enter moves down, Tab moves right.
- **Select ranges** — drag, or Shift+click. The status bar shows count/sum/average.
- **Copy/paste** — Ctrl+C / Ctrl+V moves TSV ranges (works with Sheets/Excel too).
- **Format** — toolbar: bold/italic/underline, text/fill color, alignment, currency `$`, percent `%`, decimals.
- **Notes** — 💬 Note button; noted cells get a red corner.
- **Sheets** — tabs at the bottom; ＋ Sheet adds one, double-click a tab to rename. Reference other sheets with `=Sheet2!A1`.
- **Save/Open** — 💾 Save stores JSON on the server; 📁 Open lists saved spreadsheets.
- **CSV** — File → Import CSV / Export CSV (export contains evaluated values).
- **Find & replace** — Ctrl+H. **Undo/redo** — Ctrl+Z / Ctrl+Y. **Dark theme** — 🌙 top right.

## Tests

```bash
npm test
```

Runs the `node:test` suite: formula engine, API, CSV.
