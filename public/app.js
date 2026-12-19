'use strict';
/* Ingrid 2.0 frontend — vanilla JS, no build step, no CDN. */
const F = window.IngridFormula;
const $ = (s) => document.querySelector(s);

function demoDoc() {
  const cells = {};
  const put = (ref, value, format) => { cells[ref] = format ? { value, format } : { value }; };
  const head = { bold: true, bg: '#0f9d58', color: '#ffffff', align: 'center' };
  put('A1', 'Month', head); put('B1', 'Income', head); put('C1', 'Expenses', head); put('D1', 'Profit', head);
  const data = [['Jan', 4200, 2600], ['Feb', 4500, 2750], ['Mar', 5100, 2900], ['Apr', 4800, 3100], ['May', 5600, 3300], ['Jun', 6200, 3500]];
  data.forEach(([m, inc, exp], i) => {
    const r = i + 2;
    put('A' + r, m); put('B' + r, inc, { numFmt: 'currency' }); put('C' + r, exp, { numFmt: 'currency' });
    put('D' + r, `=B${r}-C${r}`, { numFmt: 'currency', bold: true });
  });
  put('A8', 'Total', { bold: true });
  put('B8', '=SUM(B2:B7)', { numFmt: 'currency', bold: true });
  put('C8', '=SUM(C2:C7)', { numFmt: 'currency', bold: true });
  put('D8', '=SUM(D2:D7)', { numFmt: 'currency', bold: true });
  put('A9', 'Best month profit', { italic: true });
  put('D9', '=MAX(D2:D7)', { numFmt: 'currency' });
  put('A10', 'Status', { italic: true });
  put('D10', '=IF(D8>10000,"Great year","Keep going")');
  cells['D8'].note = 'Total profit, Jan–Jun';
  return {
    id: null, name: 'Budget Demo', activeSheet: 0,
    sheets: [
      { name: 'Sheet1', rows: 30, cols: 10, cells },
      { name: 'Notes', rows: 30, cols: 10, cells: { A1: { value: 'Cross-sheet test:' }, B1: { value: '=Sheet1!D8', format: { numFmt: 'currency' } } } },
    ],
  };
}

let doc = demoDoc();
let sel = { r: 0, c: 0 };            // active cell
let rangeSel = null;                 // {r1,c1,r2,c2}
let undoStack = [], redoStack = [];
let editing = false;

const sheet = () => doc.sheets[doc.activeSheet];
const refOf = (r, c) => F.makeRef(c, r);
const cellAt = (r, c) => sheet().cells[refOf(r, c)];

function rawSheets() {
  const out = {};
  for (const sh of doc.sheets) {
    out[sh.name] = {};
    for (const [ref, cell] of Object.entries(sh.cells)) out[sh.name][ref] = cell.value;
  }
  return out;
}
function evaluator() { return F.createEvaluator(rawSheets(), { currentSheet: sheet().name }); }
function displayValue(r, c, ev) {
  const cell = cellAt(r, c);
  if (!cell || cell.value === '' || cell.value === undefined) return '';
  try { return ev.evaluateCell(sheet().name, refOf(r, c)); }
  catch (e) { return e.code || '#ERROR!'; }
}
function formatDisplay(v, format) {
  if (typeof v !== 'number') return v === null || v === undefined ? '' : String(v);
  const fmt = format && format.numFmt;
  const dec = format && format.decimals !== undefined ? format.decimals : null;
  if (fmt === 'currency') return '$' + v.toLocaleString('en-US', { minimumFractionDigits: dec ?? 2, maximumFractionDigits: dec ?? 2 });
  if (fmt === 'percent') return (v * 100).toFixed(dec ?? 1) + '%';
  if (dec !== null) return v.toFixed(dec);
  return String(Math.round(v * 1e10) / 1e10);
}

function snapshot() { undoStack.push(JSON.stringify(doc)); if (undoStack.length > 100) undoStack.shift(); redoStack = []; }
function markDirty() { $('#save-state').textContent = doc.id ? 'Unsaved changes' : 'Unsaved'; }

/* ---------- rendering ---------- */
function render() {
  $('#doc-name').value = doc.name;
  const sh = sheet();
  const ev = evaluator();
  let html = '<thead><tr><th class="row-head"></th>';
  for (let c = 0; c < sh.cols; c++) html += `<th>${F.indexToCol(c)}</th>`;
  html += '</tr></thead><tbody>';
  for (let r = 0; r < sh.rows; r++) {
    html += `<tr><th class="row-head">${r + 1}</th>`;
    for (let c = 0; c < sh.cols; c++) {
      const cell = cellAt(r, c);
      const v = displayValue(r, c, ev);
      const fmt = (cell && cell.format) || {};
      const styles = [];
      if (fmt.bold) styles.push('font-weight:700');
      if (fmt.italic) styles.push('font-style:italic');
      if (fmt.underline) styles.push('text-decoration:underline');
      if (fmt.color) styles.push('color:' + fmt.color);
      if (fmt.bg) styles.push('background:' + fmt.bg);
      if (fmt.align) styles.push('text-align:' + fmt.align);
      const classes = [];
      if (typeof v === 'number') classes.push('num');
      if (F.isErrorValue(v)) classes.push('error');
      if (cell && cell.note) classes.push('has-note');
      if (rangeSel && r >= rangeSel.r1 && r <= rangeSel.r2 && c >= rangeSel.c1 && c <= rangeSel.c2) classes.push('selected');
      if (r === sel.r && c === sel.c) classes.push('active');
      const title = cell && cell.note ? ` title="${escapeHtml(cell.note)}"` : '';
      html += `<td data-r="${r}" data-c="${c}" class="${classes.join(' ')}" style="${styles.join(';')}"${title}>${escapeHtml(formatDisplay(v, fmt))}</td>`;
    }
    html += '</tr>';
  }
  $('#grid').innerHTML = html + '</tbody>';
  renderTabs();
  updateFormulaBar();
  updateStats(ev);
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }

function renderTabs() {
  $('#sheet-tabs').innerHTML = doc.sheets.map((sh, i) =>
    `<button class="tab ${i === doc.activeSheet ? 'active' : ''}" data-sheet="${i}" title="Double-click to rename">${escapeHtml(sh.name)}</button>`).join('');
  document.querySelectorAll('.tab').forEach((el) => {
    el.addEventListener('click', () => { doc.activeSheet = Number(el.dataset.sheet); sel = { r: 0, c: 0 }; rangeSel = null; render(); });
    el.addEventListener('dblclick', () => renameSheet(Number(el.dataset.sheet)));
  });
}
function updateFormulaBar() {
  $('#cell-address').textContent = refOf(sel.r, sel.c);
  const cell = cellAt(sel.r, sel.c);
  if (document.activeElement !== $('#formula-input')) {
    $('#formula-input').value = cell ? String(cell.value ?? '') : '';
  }
}
function updateStats(ev) {
  const vals = [];
  const r = rangeSel || { r1: sel.r, c1: sel.c, r2: sel.r, c2: sel.c };
  for (let i = r.r1; i <= r.r2; i++) for (let j = r.c1; j <= r.c2; j++) {
    const v = displayValue(i, j, ev || evaluator());
    if (typeof v === 'number') vals.push(v);
  }
  $('#selection-stats').textContent = vals.length
    ? `Count: ${vals.length} · Sum: ${formatDisplay(vals.reduce((a, b) => a + b, 0))} · Avg: ${formatDisplay(Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100)}`
    : '';
}

/* ---------- editing ---------- */
function setCell(r, c, raw) {
  const ref = refOf(r, c);
  const existing = sheet().cells[ref] || {};
  let value = raw;
  if (typeof raw === 'string' && raw.trim() !== '' && !raw.startsWith('=') && !Number.isNaN(Number(raw))) value = Number(raw);
  if (value === '' || value === null) {
    if (existing.format || existing.note) sheet().cells[ref] = { ...existing, value: '' };
    else delete sheet().cells[ref];
  } else {
    sheet().cells[ref] = { ...existing, value };
  }
}
function commitEdit(r, c, raw) { snapshot(); setCell(r, c, raw); markDirty(); render(); }

function startEdit(r, c, initial) {
  const td = document.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
  if (!td || editing) return;
  editing = true;
  const cell = cellAt(r, c);
  const startValue = initial !== undefined ? initial : (cell ? String(cell.value ?? '') : '');
  td.innerHTML = '';
  const input = document.createElement('input');
  input.className = 'cell-editor';
  input.value = startValue;
  td.appendChild(input);
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  let done = false;
  const finish = (save, move) => {
    if (done) return; done = true; editing = false;
    if (save) commitEdit(r, c, input.value); else render();
    if (move) moveSel(move.dr, move.dc);
    $('#grid-wrap').focus();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(true, { dr: 1, dc: 0 });
    else if (e.key === 'Tab') { e.preventDefault(); finish(true, { dr: 0, dc: e.shiftKey ? -1 : 1 }); }
    else if (e.key === 'Escape') finish(false);
    e.stopPropagation();
  });
  input.addEventListener('blur', () => finish(true));
}
function moveSel(dr, dc) {
  sel.r = Math.min(Math.max(sel.r + dr, 0), sheet().rows - 1);
  sel.c = Math.min(Math.max(sel.c + dc, 0), sheet().cols - 1);
  rangeSel = null;
  render();
  const td = document.querySelector(`td[data-r="${sel.r}"][data-c="${sel.c}"]`);
  if (td) td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function selectRange(r1, c1, r2, c2) {
  rangeSel = { r1: Math.min(r1, r2), c1: Math.min(c1, c2), r2: Math.max(r1, r2), c2: Math.max(c1, c2) };
  sel = { r: r1, c: c1 };
  render();
}

/* ---------- actions ---------- */
function applyFormat(patch) {
  snapshot();
  const r = rangeSel || { r1: sel.r, c1: sel.c, r2: sel.r, c2: sel.c };
  for (let i = r.r1; i <= r.r2; i++) for (let j = r.c1; j <= r.c2; j++) {
    const ref = refOf(i, j);
    const cell = sheet().cells[ref] || { value: '' };
    cell.format = { ...(cell.format || {}) };
    for (const [k, v] of Object.entries(patch)) {
      if (v === 'toggle') cell.format[k] = !cell.format[k];
      else cell.format[k] = v;
    }
    sheet().cells[ref] = cell;
  }
  markDirty(); render();
}
function sortByColumn(desc) {
  snapshot();
  const sh = sheet();
  const rowsData = [];
  for (let r = 0; r < sh.rows; r++) {
    const rowCells = [];
    let any = false;
    for (let c = 0; c < sh.cols; c++) { const cell = cellAt(r, c); rowCells.push(cell || null); if (cell && cell.value !== '') any = true; }
    if (any) rowsData.push(rowCells);
  }
  const ev = evaluator();
  const keyOf = (rowCells) => {
    const cell = rowCells[sel.c];
    if (!cell) return '';
    // evaluate in place using current sheet context
    try { return F.evaluate(String(cell.value).startsWith('=') ? cell.value : '=' + JSON.stringify(cell.value), rawSheets(), { currentSheet: sh.name }); }
    catch { return cell.value; }
  };
  const header = rowsData.length && typeof keyOf(rowsData[0]) === 'string' ? rowsData.shift() : null;
  rowsData.sort((a, b) => {
    const ka = keyOf(a), kb = keyOf(b);
    const cmp = typeof ka === 'number' && typeof kb === 'number' ? ka - kb : String(ka).localeCompare(String(kb));
    return desc ? -cmp : cmp;
  });
  const all = header ? [header, ...rowsData] : rowsData;
  sh.cells = {};
  all.forEach((rowCells, r) => rowCells.forEach((cell, c) => { if (cell) sh.cells[refOf(r, c)] = cell; }));
  markDirty(); render();
  toast(`Sorted by column ${F.indexToCol(sel.c)} ${desc ? 'Z→A' : 'A→Z'}`);
}
function undo() { if (!undoStack.length) return; redoStack.push(JSON.stringify(doc)); doc = JSON.parse(undoStack.pop()); markDirty(); render(); }
function redo() { if (!redoStack.length) return; undoStack.push(JSON.stringify(doc)); doc = JSON.parse(redoStack.pop()); markDirty(); render(); }

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { el.hidden = true; }, 2600);
}

/* ---------- modals ---------- */
function openModal(title, bodyHtml) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = bodyHtml;
  $('#modal-backdrop').hidden = false;
}
function closeModal() { $('#modal-backdrop').hidden = true; }
$('#modal-close').addEventListener('click', closeModal);
$('#modal-backdrop').addEventListener('click', (e) => { if (e.target.id === 'modal-backdrop') closeModal(); });

async function saveDoc() {
  doc.name = $('#doc-name').value.trim() || 'Untitled spreadsheet';
  const res = await fetch('/api/sheets', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(doc),
  });
  if (!res.ok) { toast('Save failed: ' + (await res.text())); return; }
  doc = await res.json();
  $('#save-state').textContent = 'Saved ✓';
  render();
  toast('Saved "' + doc.name + '"');
}
async function openManager() {
  const res = await fetch('/api/sheets');
  const items = res.ok ? await res.json() : [];
  openModal('Open spreadsheet', items.length ? items.map((it) => `
    <div class="saved-item">
      <div><b>${escapeHtml(it.name)}</b><small>${it.sheetCount} sheet(s) · updated ${it.updatedAt ? new Date(it.updatedAt).toLocaleString() : '—'}</small></div>
      <div><button class="btn small" data-load="${it.id}">Open</button>
      <button class="btn small" data-del="${it.id}">Delete</button></div>
    </div>`).join('') : '<p>No saved spreadsheets yet. Press Save first.</p>');
  document.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', async () => {
    const r = await fetch('/api/sheets/' + encodeURIComponent(b.dataset.load));
    if (r.ok) { doc = await r.json(); sel = { r: 0, c: 0 }; rangeSel = null; undoStack = []; redoStack = []; $('#save-state').textContent = 'Saved ✓'; closeModal(); render(); }
  }));
  document.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    await fetch('/api/sheets/' + encodeURIComponent(b.dataset.del), { method: 'DELETE' });
    openManager();
  }));
}
function findReplace() {
  openModal('Find & replace', `
    <label>Find<input type="text" id="fr-find"></label>
    <label>Replace with<input type="text" id="fr-replace"></label>
    <div class="row"><button class="btn" id="fr-count">Count</button>
    <button class="btn primary" id="fr-all">Replace all</button></div>
    <p id="fr-result"></p>`);
  const matches = () => {
    const q = $('#fr-find').value;
    if (!q) return [];
    const out = [];
    for (const [ref, cell] of Object.entries(sheet().cells)) {
      if (String(cell.value).includes(q)) out.push(ref);
    }
    return out;
  };
  $('#fr-count').addEventListener('click', () => { $('#fr-result').textContent = matches().length + ' match(es) in ' + sheet().name; });
  $('#fr-all').addEventListener('click', () => {
    const q = $('#fr-find').value, rep = $('#fr-replace').value;
    if (!q) return;
    snapshot();
    let n = 0;
    for (const cell of Object.values(sheet().cells)) {
      if (typeof cell.value === 'string' && cell.value.includes(q)) { cell.value = cell.value.split(q).join(rep); n++; }
    }
    markDirty(); render(); closeModal(); toast(`Replaced in ${n} cell(s)`);
  });
}
function noteEditor() {
  const cell = cellAt(sel.r, sel.c) || {};
  openModal('Note for ' + refOf(sel.r, sel.c), `
    <textarea id="note-text" rows="4" placeholder="Write a note…">${escapeHtml(cell.note || '')}</textarea>
    <div class="row"><button class="btn" id="note-clear">Clear</button>
    <button class="btn primary" id="note-save">Save note</button></div>`);
  $('#note-save').addEventListener('click', () => {
    snapshot();
    const ref = refOf(sel.r, sel.c);
    const c = sheet().cells[ref] || { value: '' };
    const text = $('#note-text').value.trim();
    if (text) c.note = text; else delete c.note;
    sheet().cells[ref] = c;
    markDirty(); render(); closeModal();
  });
  $('#note-clear').addEventListener('click', () => { $('#note-text').value = ''; $('#note-save').click(); });
}
function chart() {
  const r = rangeSel || { r1: 0, c1: 0, r2: Math.min(sheet().rows - 1, 20), c2: Math.min(sheet().cols - 1, 5) };
  const ev = evaluator();
  // find first numeric column in selection; labels from first column if text
  let dataCol = -1;
  for (let c = r.c1; c <= r.c2 && dataCol === -1; c++) {
    for (let i = r.r1; i <= r.r2; i++) if (typeof displayValue(i, c, ev) === 'number') { dataCol = c; break; }
  }
  if (dataCol === -1) { toast('Select a range with numbers first'); return; }
  const points = [];
  for (let i = r.r1; i <= r.r2; i++) {
    const v = displayValue(i, dataCol, ev);
    if (typeof v !== 'number') continue;
    const label = r.c1 !== dataCol ? String(displayValue(i, r.c1, ev) || (i + 1)) : String(i + 1);
    points.push({ label, value: v });
  }
  if (!points.length) { toast('No numeric data in selection'); return; }
  openModal('📊 Bar chart — ' + F.indexToCol(dataCol), '<canvas class="chart" id="chart-canvas" width="720" height="420"></canvas>');
  const canvas = $('#chart-canvas');
  const ctx = canvas.getContext('2d');
  const dark = document.body.classList.contains('dark');
  const max = Math.max(...points.map((p) => p.value), 0);
  const min = Math.min(...points.map((p) => p.value), 0);
  const W = canvas.width, H = canvas.height, pad = 48;
  const zeroY = pad + (H - pad * 2) * (max / (max - min || 1));
  ctx.strokeStyle = dark ? '#a0a0b8' : '#5f6368';
  ctx.beginPath(); ctx.moveTo(pad, zeroY); ctx.lineTo(W - 16, zeroY); ctx.stroke();
  const bw = (W - pad - 24) / points.length;
  points.forEach((p, i) => {
    const h = (H - pad * 2) * (p.value / (max - min || 1));
    const x = pad + 8 + i * bw;
    ctx.fillStyle = '#0f9d58';
    ctx.fillRect(x, p.value >= 0 ? zeroY - h : zeroY, bw * 0.68, Math.abs(h));
    ctx.fillStyle = dark ? '#e6e6f0' : '#202124';
    ctx.font = '13px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(p.value * 100) / 100), x + bw * 0.34, p.value >= 0 ? zeroY - h - 6 : zeroY + Math.abs(h) + 16);
    ctx.fillText(p.label.slice(0, 10), x + bw * 0.34, H - 18);
  });
}
function shortcutsHelp() {
  openModal('Keyboard shortcuts', `<table class="help-table">
    <tr><td>Arrows / Enter / Tab</td><td>Move selection</td></tr>
    <tr><td>Type / F2 / double-click</td><td>Edit cell</td></tr>
    <tr><td>Ctrl+S</td><td>Save</td></tr>
    <tr><td>Ctrl+Z / Ctrl+Y</td><td>Undo / redo</td></tr>
    <tr><td>Ctrl+H</td><td>Find &amp; replace</td></tr>
    <tr><td>Ctrl+B / I / U</td><td>Bold / italic / underline</td></tr>
    <tr><td>Ctrl+C / Ctrl+V</td><td>Copy / paste TSV range</td></tr>
    <tr><td>Delete</td><td>Clear selection</td></tr>
    <tr><td>Shift+click / drag</td><td>Select range</td></tr></table>`);
}
function formulaHelp() {
  openModal('Formula help', `<p>Formulas start with <code>=</code>. Examples:</p>
  <table class="help-table">
  <tr><td><code>=SUM(A1:A10)</code></td><td>Sum a range</td></tr>
  <tr><td><code>=IF(A1&gt;50,"Pass","Fail")</code></td><td>Conditional</td></tr>
  <tr><td><code>=COUNTIF(A1:A10,"&gt;5")</code></td><td>Count matching</td></tr>
  <tr><td><code>=VLOOKUP("Jan",A1:D7,4,FALSE)</code></td><td>Lookup</td></tr>
  <tr><td><code>=Sheet2!A1*2</code></td><td>Cross-sheet reference</td></tr>
  <tr><td><code>=IFERROR(A1/B1,0)</code></td><td>Error fallback</td></tr></table>
  <p>Full reference: SUM AVERAGE COUNT COUNTA MIN MAX PRODUCT MEDIAN COUNTIF SUMIF AVERAGEIF VLOOKUP IF IFERROR AND OR NOT ROUND ABS POWER SQRT INT MOD UPPER LOWER TRIM LEN CONCAT LEFT RIGHT MID VALUE TEXT TODAY NOW.</p>`);
}
function renameSheet(i) {
  const name = prompt('Sheet name', doc.sheets[i].name);
  if (!name || !name.trim()) return;
  if (doc.sheets.some((s, j) => j !== i && s.name.toLowerCase() === name.trim().toLowerCase())) { toast('Sheet name already exists'); return; }
  snapshot(); doc.sheets[i].name = name.trim().slice(0, 60); markDirty(); render();
}

/* ---------- menus ---------- */
const MENUS = {
  File: [
    ['New spreadsheet', () => { snapshot(); doc = { id: null, name: 'Untitled spreadsheet', activeSheet: 0, sheets: [{ name: 'Sheet1', rows: 30, cols: 10, cells: {} }] }; sel = { r: 0, c: 0 }; rangeSel = null; markDirty(); render(); }],
    ['Open…', openManager],
    ['Save', saveDoc, 'Ctrl+S'],
    ['Import CSV…', () => $('#csv-file').click()],
    ['Export CSV', exportCSV],
  ],
  Edit: [
    ['Undo', undo, 'Ctrl+Z'], ['Redo', redo, 'Ctrl+Y'],
    ['Find & replace', findReplace, 'Ctrl+H'],
    ['Clear selection', clearSelection, 'Del'],
  ],
  View: [
    ['Toggle dark theme', toggleTheme],
    ['Freeze top row', toggleFreeze],
    ['Add 10 rows', () => { snapshot(); sheet().rows = Math.min(sheet().rows + 10, 1000); render(); }],
    ['Add 5 columns', () => { snapshot(); sheet().cols = Math.min(sheet().cols + 5, 200); render(); }],
  ],
  Insert: [
    ['Bar chart from selection', chart],
    ['Note on cell', noteEditor],
    ['New sheet', addSheet],
  ],
  Format: [
    ['Bold', () => applyFormat({ bold: 'toggle' }), 'Ctrl+B'],
    ['Italic', () => applyFormat({ italic: 'toggle' }), 'Ctrl+I'],
    ['Underline', () => applyFormat({ underline: 'toggle' }), 'Ctrl+U'],
    ['Currency', () => applyFormat({ numFmt: 'currency' })],
    ['Percent', () => applyFormat({ numFmt: 'percent' })],
    ['Plain number', () => applyFormat({ numFmt: null })],
  ],
  Data: [
    ['Sort A → Z by selected column', () => sortByColumn(false)],
    ['Sort Z → A by selected column', () => sortByColumn(true)],
  ],
  Help: [
    ['Keyboard shortcuts', shortcutsHelp],
    ['Formula help', formulaHelp],
    ['About Ingrid 2.0', () => openModal('About Ingrid', '<p><b>Ingrid 2.0</b> — local-first spreadsheet by Perseu.</p><p>Originally made with Jules (Google Labs); continued as 2.0 by PawOps 🐾.</p><p>Local/trusted use only — no authentication.</p>')],
  ],
};
function buildMenus() {
  const bar = $('#menubar');
  bar.innerHTML = '';
  for (const [name, items] of Object.entries(MENUS)) {
    const btn = document.createElement('button');
    btn.className = 'menu-btn'; btn.textContent = name;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeMenus();
      const menu = document.createElement('div');
      menu.className = 'menu';
      menu.style.left = btn.offsetLeft + 'px';
      for (const [label, fn, shortcut] of items) {
        const item = document.createElement('button');
        item.innerHTML = `<span>${escapeHtml(label)}</span>${shortcut ? `<span class="shortcut">${shortcut}</span>` : ''}`;
        item.addEventListener('click', () => { closeMenus(); fn(); });
        menu.appendChild(item);
      }
      bar.appendChild(menu);
    });
    bar.appendChild(btn);
  }
}
function closeMenus() { document.querySelectorAll('.menu').forEach((m) => m.remove()); }
document.addEventListener('click', closeMenus);

function clearSelection() {
  snapshot();
  const r = rangeSel || { r1: sel.r, c1: sel.c, r2: sel.r, c2: sel.c };
  for (let i = r.r1; i <= r.r2; i++) for (let j = r.c1; j <= r.c2; j++) setCell(i, j, '');
  markDirty(); render();
}
function addSheet() {
  snapshot();
  let n = doc.sheets.length + 1;
  while (doc.sheets.some((s) => s.name === 'Sheet' + n)) n++;
  doc.sheets.push({ name: 'Sheet' + n, rows: 30, cols: 10, cells: {} });
  doc.activeSheet = doc.sheets.length - 1;
  sel = { r: 0, c: 0 }; rangeSel = null; markDirty(); render();
}
function toggleTheme() {
  const dark = document.body.classList.toggle('dark');
  localStorage.setItem('ingrid-theme', dark ? 'dark' : 'light');
  $('#btn-theme').textContent = dark ? '☀️' : '🌙';
}
function toggleFreeze() {
  const on = document.body.classList.toggle('freeze');
  $('#btn-freeze').classList.toggle('active', on);
  toast(on ? 'Top row frozen' : 'Top row unfrozen');
}
async function exportCSV() {
  if (!doc.id) { await saveDoc(); if (!doc.id) return; }
  window.location.href = `/api/sheets/${encodeURIComponent(doc.id)}/export/csv?sheet=${encodeURIComponent(sheet().name)}`;
}

/* ---------- events ---------- */
let dragStart = null;
$('#grid').addEventListener('mousedown', (e) => {
  const td = e.target.closest('td');
  if (!td) return;
  const r = Number(td.dataset.r), c = Number(td.dataset.c);
  if (e.shiftKey) { selectRange(sel.r, sel.c, r, c); return; }
  dragStart = { r, c };
  sel = { r, c }; rangeSel = null; render();
});
$('#grid').addEventListener('mouseover', (e) => {
  if (!dragStart || e.buttons !== 1) return;
  const td = e.target.closest('td');
  if (!td) return;
  selectRange(dragStart.r, dragStart.c, Number(td.dataset.r), Number(td.dataset.c));
});
document.addEventListener('mouseup', () => { dragStart = null; });
$('#grid').addEventListener('dblclick', (e) => {
  const td = e.target.closest('td');
  if (td) startEdit(Number(td.dataset.r), Number(td.dataset.c));
});
$('#formula-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { commitEdit(sel.r, sel.c, e.target.value); moveSel(1, 0); }
  e.stopPropagation();
});
$('#doc-name').addEventListener('change', (e) => { doc.name = e.target.value; markDirty(); });
$('#btn-save').addEventListener('click', saveDoc);
$('#btn-open').addEventListener('click', openManager);
$('#btn-theme').addEventListener('click', toggleTheme);
$('#btn-add-sheet').addEventListener('click', addSheet);
$('#btn-add-rows').addEventListener('click', () => { snapshot(); sheet().rows = Math.min(sheet().rows + 10, 1000); render(); });
$('#btn-add-cols').addEventListener('click', () => { snapshot(); sheet().cols = Math.min(sheet().cols + 5, 200); render(); });
$('#csv-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const text = await file.text();
  const res = await fetch('/api/sheets/import/csv', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: file.name.replace(/\.csv$/i, ''), csv: text }),
  });
  if (res.ok) { doc = await res.json(); sel = { r: 0, c: 0 }; rangeSel = null; $('#save-state').textContent = 'Saved ✓'; render(); toast('Imported ' + file.name); }
  else toast('Import failed');
  e.target.value = '';
});
document.querySelectorAll('.toolbar button[data-act]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const act = btn.dataset.act;
    const actions = {
      undo, redo,
      bold: () => applyFormat({ bold: 'toggle' }),
      italic: () => applyFormat({ italic: 'toggle' }),
      underline: () => applyFormat({ underline: 'toggle' }),
      'align-left': () => applyFormat({ align: 'left' }),
      'align-center': () => applyFormat({ align: 'center' }),
      'align-right': () => applyFormat({ align: 'right' }),
      currency: () => applyFormat({ numFmt: 'currency' }),
      percent: () => applyFormat({ numFmt: 'percent' }),
      'dec-up': () => { const f = (cellAt(sel.r, sel.c) || {}).format || {}; applyFormat({ decimals: Math.min((f.decimals ?? 2) + 1, 10) }); },
      'dec-down': () => { const f = (cellAt(sel.r, sel.c) || {}).format || {}; applyFormat({ decimals: Math.max((f.decimals ?? 2) - 1, 0) }); },
      note: noteEditor, chart, freeze: toggleFreeze,
    };
    if (actions[act]) actions[act]();
  });
});
$('#text-color').addEventListener('input', (e) => applyFormat({ color: e.target.value }));
$('#fill-color').addEventListener('input', (e) => applyFormat({ bg: e.target.value }));

document.addEventListener('keydown', (e) => {
  if (editing || e.target.matches('input, textarea, select')) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveDoc(); return; }
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (mod && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); redo(); return; }
  if (mod && e.key.toLowerCase() === 'h') { e.preventDefault(); findReplace(); return; }
  if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); applyFormat({ bold: 'toggle' }); return; }
  if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); applyFormat({ italic: 'toggle' }); return; }
  if (mod && e.key.toLowerCase() === 'u') { e.preventDefault(); applyFormat({ underline: 'toggle' }); return; }
  if (mod) return; // let copy/paste handlers below / browser defaults work
  switch (e.key) {
    case 'ArrowUp': e.preventDefault(); moveSel(-1, 0); break;
    case 'ArrowDown': e.preventDefault(); moveSel(1, 0); break;
    case 'ArrowLeft': e.preventDefault(); moveSel(0, -1); break;
    case 'ArrowRight': e.preventDefault(); moveSel(0, 1); break;
    case 'Enter': e.preventDefault(); moveSel(1, 0); break;
    case 'Tab': e.preventDefault(); moveSel(0, e.shiftKey ? -1 : 1); break;
    case 'F2': e.preventDefault(); startEdit(sel.r, sel.c); break;
    case 'Delete': case 'Backspace': e.preventDefault(); clearSelection(); break;
    default:
      if (e.key.length === 1) { e.preventDefault(); startEdit(sel.r, sel.c, e.key); }
  }
});
document.addEventListener('copy', (e) => {
  if (editing || e.target.matches('input, textarea')) return;
  const r = rangeSel || { r1: sel.r, c1: sel.c, r2: sel.r, c2: sel.c };
  const ev = evaluator();
  const lines = [];
  for (let i = r.r1; i <= r.r2; i++) {
    const row = [];
    for (let j = r.c1; j <= r.c2; j++) row.push(String(displayValue(i, j, ev) ?? ''));
    lines.push(row.join('\t'));
  }
  e.clipboardData.setData('text/plain', lines.join('\n'));
  e.preventDefault();
  toast('Copied ' + lines.length + ' row(s) as TSV');
});
document.addEventListener('paste', (e) => {
  if (editing || e.target.matches('input, textarea')) return;
  const text = e.clipboardData.getData('text/plain');
  if (!text) return;
  e.preventDefault();
  snapshot();
  text.replace(/\r/g, '').split('\n').forEach((line, di) => {
    line.split('\t').forEach((val, dj) => {
      const r = sel.r + di, c = sel.c + dj;
      if (r < sheet().rows && c < sheet().cols) setCell(r, c, val);
    });
  });
  markDirty(); render();
  toast('Pasted TSV');
});

/* ---------- init ---------- */
if (localStorage.getItem('ingrid-theme') === 'dark') {
  document.body.classList.add('dark');
  $('#btn-theme').textContent = '☀️';
}
buildMenus();
selectRange(0, 0, 7, 3); // demo selection so stats/chart are one click away
sel = { r: 0, c: 0 };
render();

/* small hook for automated screenshot/verification tooling */
window.IngridApp = { selectRange, chart, toggleTheme, findReplace, getDoc: () => doc };
