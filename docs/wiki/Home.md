# Ingrid 2.0 — Spreadsheet

**Ingrid** is a fast, local-first spreadsheet that runs on your own machine: Google Sheets-style grid, real formula engine, multi-sheet tabs, JSON persistence, CSV import/export. No build step, no account, no cloud.

## Highlights

- 🧮 **Formula Engine 2.0** — `COUNTIF`/`SUMIF`/`AVERAGEIF`, `VLOOKUP`, `IFERROR`, cross-sheet refs (`Sheet2!A1`), circular detection, plus the full 1.5 set
- 📊 Bar charts from a selected range
- 🌙 Dark theme, ❄️ freeze top row
- ⌨️ Keyboard-first grid, copy/paste TSV, selection stats
- ↩️ Undo/redo, sorting, find & replace, cell notes, formatting
- 🔒 Hardened local server + tests + CI

## Pages

- [Getting Started](Getting-Started) — install, run, first spreadsheet
- [Formula Reference](Formula-Reference) — every function, with examples
- [FAQ](FAQ) — storage, security, limits, troubleshooting

## Quick start

```bash
npm install
npm start
# open http://localhost:3000
```

> ⚠️ Local/trusted use only — no authentication. Don't expose Ingrid to the internet.

Created by **Perseu**, originally with Jules (Google Labs); continued as 2.0 by PawOps 🐾. MIT licensed.
