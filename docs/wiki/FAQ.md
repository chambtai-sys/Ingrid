# FAQ

## Is Ingrid safe to expose on the internet?

**No.** Ingrid is local/trusted-use: there is no authentication, so anyone who can reach the UI can read and write your spreadsheets. It binds to `127.0.0.1` by default. Sheet ids are validated (no path traversal) and writes are atomic, but that is not a substitute for auth.

## Where do my spreadsheets live?

As JSON files in the `data/` folder next to the project (override with `INGRID_DATA_DIR`). Theme preference lives in your browser's `localStorage`. Back up `data/` and you've backed up everything.

## Do my 1.5 spreadsheets/formulas still work?

Formulas: yes, the full 1.5 set is backward compatible. Documents use the same JSON shape (`name`, `sheets[]` with `cells` keyed by ref, formatting and notes preserved).

## Why does my formula show #CIRC! / #DIV/0! / #NAME?

`#CIRC!` = circular reference (a cell depending on itself, directly or through others). `#DIV/0!` = division by zero or average of no numbers. `#NAME?` = unknown function. See the [Formula Reference](Formula-Reference) for all codes; `IFERROR` gives you a fallback.

## Does sorting rewrite formula references?

No. Sorting moves rows of cells as-is; formulas keep pointing at the same addresses. Sort data tables, not formula-heavy layouts — or use absolute thinking before sorting.

## How do charts work?

Select a range containing numbers (labels in the first column, values in the first numeric column), then 📊 Chart. It's a bar chart rendered from live cell values.

## CSV import/export details

Import accepts `{name, csv}` JSON or a raw `text/csv` body, handles quoted fields/commas/newlines, and converts numeric fields to numbers. Export writes **evaluated** values for the active sheet (or `?sheet=Name`).

## Limits

5 MB request bodies; up to 50 sheets per document; storage caps sheets at 1000 rows × 200 cols. The grid adds rows/cols on demand.

## Tests / CI

`npm test` locally (built-in `node:test`); GitHub Actions runs the suite on Node 20 and 22. Pushing a `v*` tag publishes a release with a source zip.
