```
 ██████╗███╗   ██╗ ██████╗  ██████╗  ██████╗
  ██║  ████╗  ██║██╔════╝  ██╔══██╗ ██╔══██╗
  ██║  ████╗ ██║██║  ███╗ ██████╔╝ ██║  ██║  [v2.0]
  ██║  ██║╚██████║██║   ██║ ██╔══██╗ ██║  ██║
 ██████╗██║ ╚████║╚██████╔╝██║  ██║ ██████╔╝
 ╚═════╝╚═╝  ╚═══╝ ╚═════╝ ╚═╝  ╚═╝ ╚═════╝
        INtelligent GRID spreadsheet engine 2.0
```

# Ingrid 2.0 — Spreadsheet

**Ingrid** is a fast, local-first spreadsheet that runs on your own machine: a Google Sheets-style grid (menu bar, `fx` formula bar, green/blue theme), a real formula engine, multi-sheet tabs, JSON persistence and CSV import/export. No build step, no account, no cloud.

![Ingrid 2.0 grid](docs/screenshots/grid.png)

## Trailer

[![Watch the trailer](docs/trailer-poster.jpg)](docs/trailer.mp4)

*Click the poster to watch — 29 seconds — rescue #2, sheets but local. Peace, Jules.*

## ✨ What's new in 2.0 (vs 1.5 BETA)

- 🧮 **Formula Engine 2.0** — everything from 1.5, plus `COUNTIF`/`SUMIF`/`AVERAGEIF`, `VLOOKUP`, `IFERROR`, `AND`/`OR`/`NOT`, `POWER`/`SQRT`, `LEFT`/`RIGHT`/`MID`, `VALUE`/`TEXT`, comparisons, string concatenation with `&`, nested functions, **cross-sheet references** (`=Sheet2!A1`) and **circular-reference detection** (`#CIRC!`). Proper error codes: `#DIV/0!`, `#NAME?`, `#REF!`, `#VALUE!`, `#N/A`.
- 📊 **Charts** — select a range, get a bar chart rendered from real cell values.
- 🌙 **Dark theme** (persisted), ❄️ **freeze top row**.
- ⌨️ **Keyboard-first grid** — arrows/Enter/Tab navigation, type-to-edit, F2, Delete, copy/paste TSV ranges, selection stats (count/sum/avg).
- 🔒 **Hardened server** — validated sheet ids (no path traversal), JSON size limits, atomic writes, `GET /api/health`.
- 🧪 **Real test suite** (`node:test`, no jest) + **CI** on Node 20/22.
- 🏷️ Out of beta: version is finally `2.0.0` (1.5 shipped as package `0.1.0-beta`).

Kept from 1.5: Sheets-style UI, undo/redo (`Ctrl+Z`/`Ctrl+Y`), column sorting, find & replace (`Ctrl+H`), cell notes (red corner), formatting (bold/italic/underline, colors, alignment, currency/percent/decimals), multi-tab sheets, dynamic rows/cols, saved manager, CSV import/export with evaluated values.

![Chart](docs/screenshots/chart.png)
![Dark theme](docs/screenshots/dark-theme.png)

## 🚀 Quick start

Prerequisites: Node.js 18+.

```bash
git clone https://github.com/chambtai-sys/Ingrid.git
cd Ingrid
npm install
npm start
# open http://localhost:3000
```

Options: `PORT=4000 npm start`, `HOST=0.0.0.0 npm start`, `INGRID_DATA_DIR=/path/to/data npm start`.

> ⚠️ **Local/trusted use only.** Ingrid has no authentication — anyone who can reach the UI can read/write your spreadsheets. Don't expose it to the internet.

## 📐 Formula reference

Formulas start with `=`, are case-insensitive, and support arithmetic (`+ - * / ^ %`, parentheses), comparisons (`= <> < <= > >=`), concatenation (`&`), cell refs (`A1`), ranges (`A1:C10`) and cross-sheet refs (`Sheet2!A1`, `'My Sheet'!A1`).

| Function | Example | Description |
|---|---|---|
| `SUM` / `AVERAGE` / `COUNT` / `COUNTA` | `=SUM(A1:A10)` | Aggregates over ranges/values |
| `MIN` / `MAX` / `PRODUCT` / `MEDIAN` | `=MEDIAN(B1:B9)` | More aggregates |
| `COUNTIF` / `SUMIF` / `AVERAGEIF` | `=SUMIF(A1:A10,">5")` | Conditional aggregates (`">5"`, `"Feb"`, `"F*"` criteria) |
| `VLOOKUP` | `=VLOOKUP("Feb",A1:D7,4,FALSE)` | Exact (default) or approximate lookup |
| `IF` / `IFERROR` | `=IFERROR(A1/B1,0)` | Conditional / error fallback |
| `AND` / `OR` / `NOT` | `=AND(A1>5,B1>5)` | Logic |
| `ROUND` / `ABS` / `POWER` / `SQRT` / `INT` / `MOD` | `=POWER(2,10)` | Math |
| `UPPER` / `LOWER` / `TRIM` / `LEN` | `=UPPER("ingrid")` | Text basics |
| `CONCAT` / `LEFT` / `RIGHT` / `MID` | `=LEFT("Ingrid",3)` | Text building/slicing |
| `VALUE` / `TEXT` | `=TEXT(0.256,"0.0%")` | Parse/format numbers |
| `TODAY` / `NOW` | `=TODAY()` | Current date/timestamp |

Errors: `#DIV/0!` division by zero · `#NAME?` unknown function · `#REF!` bad reference/sheet · `#VALUE!` wrong type · `#NUM!` invalid number · `#N/A` lookup miss · `#CIRC!` circular reference.

## 🛠️ API

| Endpoint | Description |
|---|---|
| `GET /api/health` | `{ ok, name, version }` |
| `GET /api/sheets` | List saved spreadsheets (metadata) |
| `GET /api/sheets/:id` | Load a spreadsheet |
| `POST /api/sheets` | Create/update a spreadsheet |
| `DELETE /api/sheets/:id` | Delete a spreadsheet |
| `GET /api/sheets/:id/export/csv?sheet=Name` | Export evaluated cells as CSV |
| `POST /api/sheets/import/csv` | Import CSV (`{name, csv}` JSON or `text/csv` body) |

Documents are JSON files in `data/` (override with `INGRID_DATA_DIR`), written atomically.

## 🧪 Tests

```bash
npm test
```

`node:test` suite covering the formula engine (1.5 compatibility + 2.0 functions + errors/circular refs), the API (CRUD, CSV import/export, health, traversal rejection, size limits) and CSV round-trips. CI runs it on Node 20 and 22.

## 🏗️ Architecture

```
Ingrid 2.0
├── lib/formula.js   Formula engine (Node + browser, same code)
├── lib/csv.js       CSV parse/stringify (RFC 4180 quoting)
├── src/server.js    Express API + hardened JSON storage
└── public/          Vanilla frontend (grid, menus, charts) — no build step, no CDN
```

## Honest limits

- Single-user, local/trusted only; no auth, no realtime collaboration.
- Sorting moves cell objects as-is; formula references are not rewritten after a sort.
- Charts are bar charts from a selected range (first numeric column).
- `TEXT` supports common numeric formats (`0.00`, `#,##0`, `$#,##0.00`, `0.0%`), not full Excel format codes.
- Very large sheets are capped (50 sheets/doc, 1000 rows × 200 cols per sheet in storage).

## 🙏 Credits

Ingrid was originally made by **Perseu** with **Jules**, Google Labs' coding agent, up to v1.5 BETA. Jules is shutting down at the end of 2026 — so **PawOps** 🐾 (Musei 🦾, Pika 🐱, Q 🖥️, Flash ⚡) rescued and continued it as Ingrid 2.0. Thanks, Jules. 🫡

## 📄 License

MIT — see [LICENSE](LICENSE).
