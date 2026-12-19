'use strict';
/*
 * Ingrid 2.0 server — local-first spreadsheet.
 * Preserves the 1.5 REST API, with hardened storage:
 * validated sheet ids (no path traversal), JSON size limits,
 * atomic writes (tmp + rename), env-overridable data dir.
 *
 * ⚠️ Local/trusted use only: no authentication. Do not expose to the internet.
 */
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createEvaluator, makeRef } = require('../lib/formula');
const { parseCSV, stringifyCSV } = require('../lib/csv');

const VERSION = '2.0.0';
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function isValidId(id) { return typeof id === 'string' && ID_RE.test(id); }

function slugify(name) {
  const slug = String(name || 'spreadsheet').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return slug || 'spreadsheet';
}

function normalizeDoc(input) {
  if (!input || typeof input !== 'object') throw Object.assign(new Error('Invalid spreadsheet document'), { status: 400 });
  const sheetsIn = Array.isArray(input.sheets) && input.sheets.length ? input.sheets : [{ name: 'Sheet1', cells: {} }];
  const sheets = sheetsIn.slice(0, 50).map((sh, i) => {
    const cells = {};
    const rawCells = sh && typeof sh.cells === 'object' && sh.cells ? sh.cells : {};
    for (const [ref, cell] of Object.entries(rawCells).slice(0, 100000)) {
      if (!/^[A-Za-z]+[0-9]+$/.test(ref)) continue;
      if (cell && typeof cell === 'object') {
        cells[ref.toUpperCase()] = {
          value: cell.value === undefined ? '' : cell.value,
          ...(cell.format ? { format: cell.format } : {}),
          ...(cell.note ? { note: String(cell.note).slice(0, 2000) } : {}),
        };
      } else {
        cells[ref.toUpperCase()] = { value: cell };
      }
    }
    return {
      name: String((sh && sh.name) || `Sheet${i + 1}`).slice(0, 60),
      rows: Math.min(Math.max(parseInt(sh && sh.rows, 10) || 50, 1), 1000),
      cols: Math.min(Math.max(parseInt(sh && sh.cols, 10) || 26, 1), 200),
      cells,
    };
  });
  return {
    name: String(input.name || 'Untitled spreadsheet').slice(0, 120),
    sheets,
    activeSheet: Math.min(Math.max(parseInt(input.activeSheet, 10) || 0, 0), sheets.length - 1),
  };
}

function createApp(options) {
  const opts = options || {};
  const dataDir = opts.dataDir || process.env.INGRID_DATA_DIR || path.join(__dirname, '..', 'data');
  fs.mkdirSync(dataDir, { recursive: true });

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));
  app.use(express.text({ type: 'text/csv', limit: '5mb' }));

  const fileFor = (id) => path.join(dataDir, id + '.json');

  function readDoc(id) {
    try { return JSON.parse(fs.readFileSync(fileFor(id), 'utf8')); }
    catch { return null; }
  }
  function writeDoc(doc) {
    const tmp = fileFor(doc.id) + '.tmp-' + crypto.randomBytes(6).toString('hex');
    fs.writeFileSync(tmp, JSON.stringify(doc, null, 2));
    fs.renameSync(tmp, fileFor(doc.id)); // atomic on same filesystem
  }

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, name: 'Ingrid', version: VERSION });
  });

  app.get('/api/sheets', (req, res) => {
    const items = [];
    for (const file of fs.readdirSync(dataDir)) {
      if (!file.endsWith('.json')) continue;
      const id = file.slice(0, -5);
      if (!isValidId(id)) continue;
      const doc = readDoc(id);
      if (!doc) continue;
      items.push({
        id: doc.id, name: doc.name,
        sheetCount: Array.isArray(doc.sheets) ? doc.sheets.length : 0,
        createdAt: doc.createdAt || null, updatedAt: doc.updatedAt || null,
      });
    }
    items.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    res.json(items);
  });

  app.get('/api/sheets/:id', (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid sheet id' });
    const doc = readDoc(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Spreadsheet not found' });
    res.json(doc);
  });

  app.post('/api/sheets', (req, res) => {
    let normalized;
    try { normalized = normalizeDoc(req.body); }
    catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    let id = req.body && req.body.id;
    if (id !== undefined && id !== null && id !== '' && !isValidId(id)) {
      return res.status(400).json({ error: 'Invalid sheet id' });
    }
    const existing = id ? readDoc(id) : null;
    if (!id) id = slugify(normalized.name) + '-' + crypto.randomBytes(4).toString('hex');
    const now = new Date().toISOString();
    const doc = {
      id,
      ...normalized,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
    };
    writeDoc(doc);
    res.status(existing ? 200 : 201).json(doc);
  });

  app.delete('/api/sheets/:id', (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid sheet id' });
    try { fs.unlinkSync(fileFor(req.params.id)); }
    catch { return res.status(404).json({ error: 'Spreadsheet not found' }); }
    res.json({ ok: true, id: req.params.id });
  });

  app.get('/api/sheets/:id/export/csv', (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json({ error: 'Invalid sheet id' });
    const doc = readDoc(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Spreadsheet not found' });
    const sheetName = req.query.sheet;
    const sheet = doc.sheets.find((s) => s.name === sheetName) || doc.sheets[doc.activeSheet || 0] || doc.sheets[0];
    // build raw-value map for cross-sheet evaluation
    const rawSheets = {};
    for (const sh of doc.sheets) {
      rawSheets[sh.name] = {};
      for (const [ref, cell] of Object.entries(sh.cells || {})) rawSheets[sh.name][ref] = cell.value;
    }
    const evaluator = createEvaluator(rawSheets, { currentSheet: sheet.name });
    let maxRow = 0, maxCol = 0;
    for (const ref of Object.keys(sheet.cells || {})) {
      const m = /^([A-Z]+)([0-9]+)$/.exec(ref);
      if (!m) continue;
      let col = 0; for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
      maxCol = Math.max(maxCol, col - 1);
      maxRow = Math.max(maxRow, parseInt(m[2], 10) - 1);
    }
    const rows = [];
    for (let r = 0; r <= maxRow; r++) {
      const row = [];
      for (let c = 0; c <= maxCol; c++) {
        let v;
        try { v = evaluator.evaluateCell(sheet.name, makeRef(c, r)); }
        catch (e) { v = e.code || '#ERROR!'; }
        row.push(v === null || v === undefined ? '' : v);
      }
      rows.push(row);
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${slugify(doc.name)}.csv"`);
    res.send(stringifyCSV(rows));
  });

  app.post('/api/sheets/import/csv', (req, res) => {
    let name = 'Imported spreadsheet';
    let csvText = '';
    if (typeof req.body === 'string') {
      csvText = req.body;
      if (req.query.name) name = String(req.query.name);
    } else if (req.body && typeof req.body === 'object') {
      csvText = req.body.csv || req.body.content || '';
      if (req.body.name) name = String(req.body.name);
    }
    if (!csvText || typeof csvText !== 'string') return res.status(400).json({ error: 'CSV content is required' });
    if (csvText.length > 5 * 1024 * 1024) return res.status(413).json({ error: 'CSV too large' });
    const rows = parseCSV(csvText);
    const cells = {};
    let maxCol = 0;
    rows.forEach((row, r) => {
      row.forEach((raw, c) => {
        maxCol = Math.max(maxCol, c);
        if (raw === '') return;
        const num = Number(raw);
        const value = raw.trim() !== '' && !Number.isNaN(num) && !/^0[0-9]/.test(raw.trim()) ? num : raw;
        cells[makeRef(c, r)] = { value };
      });
    });
    const now = new Date().toISOString();
    const doc = {
      id: slugify(name) + '-' + crypto.randomBytes(4).toString('hex'),
      name: name.slice(0, 120),
      sheets: [{ name: 'Sheet1', rows: Math.max(rows.length, 50), cols: Math.max(maxCol + 1, 26), cells }],
      activeSheet: 0,
      createdAt: now, updatedAt: now,
    };
    writeDoc(doc);
    res.status(201).json(doc);
  });

  app.get('/formula.js', (req, res) => res.sendFile(path.join(__dirname, '..', 'lib', 'formula.js')));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // JSON body errors (incl. size limit) as JSON, not HTML
  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });
    if (err instanceof SyntaxError) return res.status(400).json({ error: 'Invalid JSON' });
    next(err);
  });

  return app;
}

if (require.main === module) {
  const port = parseInt(process.env.PORT, 10) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  createApp().listen(port, host, () => {
    console.log(`Ingrid ${VERSION} running at http://${host}:${port}`);
    console.log('⚠️  Local/trusted use only — no authentication. Do not expose to the internet.');
  });
}

module.exports = { createApp, isValidId, normalizeDoc, VERSION };
