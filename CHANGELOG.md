# Changelog

## 2.0.0 — 2026-12-19

Rescued and continued by PawOps 🐾 after Jules (Google Labs) went read-only ahead of its 2026-12-31 shutdown. Out of beta.

### Added
- Formula Engine 2.0: `COUNTIF`, `SUMIF`, `AVERAGEIF`, `VLOOKUP`, `IFERROR`, `AND`/`OR`/`NOT`, `POWER`, `SQRT`, `INT`, `MOD`, `LEFT`/`RIGHT`/`MID`, `VALUE`, `TEXT`, `COUNTA`; comparisons, `&` concatenation, nested functions, cross-sheet references (`Sheet2!A1`), circular-reference detection (`#CIRC!`) and proper error codes (`#DIV/0!`, `#NAME?`, `#REF!`, `#VALUE!`, `#NUM!`, `#N/A`).
- Bar charts from a selected range.
- Dark theme (persisted) and freeze-top-row.
- Keyboard navigation (arrows/Enter/Tab, type-to-edit, F2, Delete), copy/paste TSV ranges, selection stats.
- `GET /api/health`; env overrides `PORT`, `HOST`, `INGRID_DATA_DIR`.
- Real `node:test` suite + GitHub Actions CI (Node 20/22) and release-zip workflow.
- Wiki (Home, Getting Started, Formula Reference, FAQ).

### Changed
- Version `0.1.0-beta` → `2.0.0`; BETA label dropped.
- Server hardened: validated sheet ids (path-traversal proof), 5 MB JSON limit, atomic writes.
- Frontend rewritten with no CDN dependencies (works fully offline); every menu item wired.
- Tests moved from jest to the built-in `node:test` runner; `cors` dependency dropped.

### Kept from 1.5
- Sheets-style UI, undo/redo, sorting, find & replace, cell notes, formatting, multi-tab sheets, saved manager, CSV import/export, and the full 1.5 formula set + REST API shapes.

## 1.5 BETA — 2026-09

Google Sheets Edition: Sheets-style redesign (menu bar, `fx` formula bar), undo/redo, column sorting, find & replace, cell notes, expanded formulas (`UPPER`, `LOWER`, `LEN`, `TRIM`, `ROUND`, `ABS`, `PRODUCT`, `MEDIAN`, `TODAY`, `NOW`). Built with Jules.

## 1.0 — 2026-07

First Ingrid: localhost spreadsheet with formula engine (`SUM`, `AVERAGE`, `COUNT`, `MIN`, `MAX`, `IF`, `CONCAT`), multi-tab sheets, JSON persistence, CSV import/export. Built with Jules.
