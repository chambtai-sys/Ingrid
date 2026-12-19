'use strict';
/*
 * Ingrid Formula Engine 2.0
 * Works in Node (require) and the browser (window.IngridFormula).
 * Backward compatible with Ingrid 1.5 formulas, plus COUNTIF/SUMIF/
 * AVERAGEIF, VLOOKUP, IFERROR, AND/OR/NOT, POWER/SQRT, LEFT/RIGHT/MID,
 * VALUE/TEXT, comparisons, string literals, nested functions, ranges,
 * cross-sheet references (Sheet2!A1) and circular-reference detection.
 */

class FormulaError extends Error {
  constructor(code) { super(code); this.code = code; }
}
function err(code) { throw new FormulaError(code); }

const ERRORS = ['#DIV/0!', '#NAME?', '#REF!', '#VALUE!', '#NUM!', '#CIRC!', '#N/A', '#ERROR!'];
function isErrorValue(v) { return typeof v === 'string' && ERRORS.includes(v); }

/* ---------- cell reference helpers ---------- */
function colToIndex(col) { // A -> 0
  let n = 0;
  for (const ch of col.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
function indexToCol(i) {
  let s = ''; i += 1;
  while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
  return s;
}
function parseRef(ref) {
  const m = /^\$?([A-Za-z]+)\$?([0-9]+)$/.exec(String(ref).trim());
  if (!m) return null;
  const row = parseInt(m[2], 10);
  if (row < 1) return null;
  return { col: colToIndex(m[1]), row: row - 1, ref: m[1].toUpperCase() + row };
}
function makeRef(col, row) { return indexToCol(col) + (row + 1); }

/* ---------- tokenizer ---------- */
function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if (c === '"') {
      let j = i + 1, out = '';
      while (j < src.length) {
        if (src[j] === '"') {
          if (src[j + 1] === '"') { out += '"'; j += 2; continue; }
          break;
        }
        out += src[j]; j++;
      }
      if (j >= src.length) err('#ERROR!');
      tokens.push({ t: 'str', v: out }); i = j + 1; continue;
    }
    if (c === "'") { // quoted sheet name 'My Sheet'!A1
      const end = src.indexOf("'", i + 1);
      if (end === -1) err('#ERROR!');
      tokens.push({ t: 'sheet', v: src.slice(i + 1, end) }); i = end + 1; continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      if (/[eE]/.test(src[j] || '') && /[0-9+-]/.test(src[j + 1] || '')) {
        j += 2; while (j < src.length && /[0-9]/.test(src[j])) j++;
      }
      const num = Number(src.slice(i, j));
      if (Number.isNaN(num)) err('#ERROR!');
      tokens.push({ t: 'num', v: num }); i = j; continue;
    }
    const two = src.slice(i, i + 2);
    if (['<=', '>=', '<>', '!='].includes(two)) { tokens.push({ t: 'op', v: two === '!=' ? '<>' : two }); i += 2; continue; }
    if ('+-*/^&(),:!<>=%'.includes(c)) { tokens.push({ t: 'op', v: c }); i++; continue; }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_$.]/.test(src[j])) j++;
      tokens.push({ t: 'ident', v: src.slice(i, j) }); i = j; continue;
    }
    err('#ERROR!');
  }
  tokens.push({ t: 'eof', v: null });
  return tokens;
}

/* ---------- parser (recursive descent) ---------- */
function parse(src) {
  const tokens = tokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const isOp = (v) => peek().t === 'op' && peek().v === v;
  const expectOp = (v) => { if (!isOp(v)) err('#ERROR!'); next(); };

  function parseComparison() {
    let left = parseConcat();
    while (peek().t === 'op' && ['=', '<>', '<', '<=', '>', '>='].includes(peek().v)) {
      const op = next().v;
      left = { kind: 'bin', op, left, right: parseConcat() };
    }
    return left;
  }
  function parseConcat() {
    let left = parseAdd();
    while (isOp('&')) { next(); left = { kind: 'bin', op: '&', left, right: parseAdd() }; }
    return left;
  }
  function parseAdd() {
    let left = parseMul();
    while (isOp('+') || isOp('-')) { const op = next().v; left = { kind: 'bin', op, left, right: parseMul() }; }
    return left;
  }
  function parseMul() {
    let left = parsePower();
    while (isOp('*') || isOp('/')) { const op = next().v; left = { kind: 'bin', op, left, right: parsePower() }; }
    return left;
  }
  function parsePower() {
    const base = parseUnary();
    if (isOp('^')) { next(); return { kind: 'bin', op: '^', left: base, right: parsePower() }; }
    return base;
  }
  function parseUnary() {
    if (isOp('-')) { next(); return { kind: 'un', op: '-', arg: parseUnary() }; }
    if (isOp('+')) { next(); return parseUnary(); }
    let node = parsePrimary();
    if (isOp('%')) { next(); node = { kind: 'bin', op: '/', left: node, right: { kind: 'num', v: 100 } }; }
    return node;
  }
  function refNode(sheet, ident) {
    const r = parseRef(ident);
    if (!r) err('#REF!');
    if (isOp(':')) {
      next();
      // range end may carry its own sheet prefix; ignore if same, else #REF!
      let endSheet = sheet;
      if (peek().t === 'sheet' || (peek().t === 'ident' && tokens[pos + 1] && tokens[pos + 1].t === 'op' && tokens[pos + 1].v === '!')) {
        endSheet = next().v; expectOp('!');
      }
      const endTok = next();
      if (endTok.t !== 'ident') err('#REF!');
      const r2 = parseRef(endTok.v);
      if (!r2) err('#REF!');
      if (endSheet && sheet && endSheet !== sheet) err('#REF!');
      return { kind: 'range', sheet: sheet || endSheet, from: r, to: r2 };
    }
    return { kind: 'ref', sheet, ref: r.ref };
  }
  function parsePrimary() {
    const tok = next();
    if (tok.t === 'num') return { kind: 'num', v: tok.v };
    if (tok.t === 'str') return { kind: 'str', v: tok.v };
    if (tok.t === 'op' && tok.v === '(') {
      const inner = parseComparison();
      expectOp(')');
      return inner;
    }
    if (tok.t === 'sheet') {
      expectOp('!');
      const refTok = next();
      if (refTok.t !== 'ident') err('#REF!');
      return refNode(tok.v, refTok.v);
    }
    if (tok.t === 'ident') {
      const name = tok.v;
      if (isOp('!')) { // Sheet2!A1
        next();
        const refTok = next();
        if (refTok.t !== 'ident') err('#REF!');
        return refNode(name, refTok.v);
      }
      if (isOp('(')) { // function call
        next();
        const args = [];
        if (!isOp(')')) {
          args.push(parseComparison());
          while (isOp(',')) { next(); args.push(parseComparison()); }
        }
        expectOp(')');
        return { kind: 'call', name: name.toUpperCase(), args };
      }
      if (/^(TRUE|FALSE)$/i.test(name)) return { kind: 'bool', v: /^TRUE$/i.test(name) };
      if (parseRef(name)) return refNode(null, name);
      if (/^\$?[A-Za-z]+\$?[0-9]+$/.test(name)) err('#REF!'); // looks like a ref but invalid, e.g. A0
      err('#NAME?');
    }
    err('#ERROR!');
  }

  const ast = parseComparison();
  if (peek().t !== 'eof') err('#ERROR!');
  return ast;
}

/* ---------- value coercion ---------- */
function isRange(v) { return v && typeof v === 'object' && v.__range === true; }
function flatten(v) {
  if (!isRange(v)) return [v];
  const out = [];
  for (const row of v.rows) for (const cell of row) out.push(cell);
  return out;
}
function toNumber(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'string') {
    if (isErrorValue(v)) err(v);
    const n = Number(v.replace(/[$,]/g, '').replace(/%$/, ''));
    if (v.trim() !== '' && !Number.isNaN(n)) return v.trim().endsWith('%') ? n / 100 : n;
  }
  err('#VALUE!');
}
function tryNumber(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.replace(/[$,]/g, ''));
    if (!Number.isNaN(n)) return n;
  }
  return null;
}
function toText(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return String(Math.round(v * 1e10) / 1e10);
  if (isErrorValue(v)) err(v);
  return String(v);
}
function toBool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') {
    if (/^TRUE$/i.test(v)) return true;
    if (/^FALSE$/i.test(v)) return false;
    const n = tryNumber(v); if (n !== null) return n !== 0;
  }
  if (v === null || v === undefined || v === '') return false;
  err('#VALUE!');
}
function compareValues(a, b) {
  const na = tryNumber(a), nb = tryNumber(b);
  if (na !== null && nb !== null && !(typeof a === 'string' && typeof b === 'string' && (a.trim() === '' || b.trim() === ''))) {
    return na < nb ? -1 : na > nb ? 1 : 0;
  }
  const sa = toText(a).toLowerCase(), sb = toText(b).toLowerCase();
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}
function matchesCriteria(value, criteria) {
  if (typeof criteria === 'string') {
    const m = /^(<=|>=|<>|=|<|>)(.*)$/.exec(criteria.trim());
    if (m) {
      const rhsRaw = m[2].trim();
      const rhs = tryNumber(rhsRaw) !== null ? Number(rhsRaw) : rhsRaw;
      const cmp = compareValues(value, rhs);
      switch (m[1]) {
        case '=': return cmp === 0;
        case '<>': return cmp !== 0;
        case '<': return cmp < 0;
        case '<=': return cmp <= 0;
        case '>': return cmp > 0;
        case '>=': return cmp >= 0;
      }
    }
    if (criteria.includes('*') || criteria.includes('?')) {
      const rx = new RegExp('^' + criteria.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
      return rx.test(toText(value));
    }
  }
  return compareValues(value, criteria) === 0;
}

/* ---------- evaluator ---------- */
/**
 * sheets: { SheetName: { A1: rawValue, ... }, ... }
 * options: { currentSheet, now: Date | () => Date }
 */
function createEvaluator(sheets, options) {
  const opts = options || {};
  const nowFn = typeof opts.now === 'function' ? opts.now : () => (opts.now instanceof Date ? opts.now : new Date());
  const memo = new Map();
  const visiting = new Set();

  function sheetCells(name) {
    if (Object.prototype.hasOwnProperty.call(sheets, name)) return sheets[name];
    const key = Object.keys(sheets).find((k) => k.toLowerCase() === String(name).toLowerCase());
    return key ? sheets[key] : undefined;
  }
  function canonicalSheet(name) {
    if (Object.prototype.hasOwnProperty.call(sheets, name)) return name;
    return Object.keys(sheets).find((k) => k.toLowerCase() === String(name).toLowerCase());
  }

  function evaluateCell(sheetName, ref) {
    const sheet = canonicalSheet(sheetName || opts.currentSheet || Object.keys(sheets)[0]);
    if (!sheet) err('#REF!');
    const parsed = parseRef(ref);
    if (!parsed) err('#REF!');
    const key = sheet + '!' + parsed.ref;
    if (memo.has(key)) return memo.get(key);
    if (visiting.has(key)) err('#CIRC!');
    const raw = sheetCells(sheet)[parsed.ref];
    let result;
    if (raw === undefined || raw === null) result = '';
    else if (typeof raw === 'string' && raw.startsWith('=')) {
      visiting.add(key);
      try { result = evaluateNode(parse(raw.slice(1)), sheet); }
      finally { visiting.delete(key); }
      if (isRange(result)) { const f = flatten(result); result = f.length ? f[0] : ''; }
    } else result = raw;
    memo.set(key, result);
    return result;
  }

  function rangeValues(node, currentSheet) {
    const sheet = canonicalSheet(node.sheet || currentSheet);
    if (!sheet) err('#REF!');
    const c1 = Math.min(node.from.col, node.to.col), c2 = Math.max(node.from.col, node.to.col);
    const r1 = Math.min(node.from.row, node.to.row), r2 = Math.max(node.from.row, node.to.row);
    if ((c2 - c1 + 1) * (r2 - r1 + 1) > 100000) err('#REF!');
    const rows = [];
    for (let r = r1; r <= r2; r++) {
      const row = [];
      for (let c = c1; c <= c2; c++) row.push(evaluateCell(sheet, makeRef(c, r)));
      rows.push(row);
    }
    return { __range: true, rows };
  }

  function numbers(args, currentSheet) {
    const out = [];
    for (const a of args) {
      for (const v of flatten(evaluateNode(a, currentSheet))) {
        if (isErrorValue(v)) err(v);
        const n = tryNumber(v);
        if (n !== null) out.push(n);
      }
    }
    return out;
  }
  function values(args, currentSheet) {
    const out = [];
    for (const a of args) for (const v of flatten(evaluateNode(a, currentSheet))) out.push(v);
    return out;
  }

  function evaluateNode(node, currentSheet) {
    switch (node.kind) {
      case 'num': case 'str': case 'bool': return node.v;
      case 'ref': return evaluateCell(node.sheet || currentSheet, node.ref);
      case 'range': return rangeValues(node, currentSheet);
      case 'un': return -toNumber(evaluateNode(node.arg, currentSheet));
      case 'bin': {
        const op = node.op;
        if (op === '&') return toText(evaluateNode(node.left, currentSheet)) + toText(evaluateNode(node.right, currentSheet));
        if (['=', '<>', '<', '<=', '>', '>='].includes(op)) {
          const cmp = compareValues(evaluateNode(node.left, currentSheet), evaluateNode(node.right, currentSheet));
          return { '=': cmp === 0, '<>': cmp !== 0, '<': cmp < 0, '<=': cmp <= 0, '>': cmp > 0, '>=': cmp >= 0 }[op];
        }
        const a = toNumber(evaluateNode(node.left, currentSheet));
        const b = toNumber(evaluateNode(node.right, currentSheet));
        switch (op) {
          case '+': return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '/': if (b === 0) err('#DIV/0!'); return a / b;
          case '^': return Math.pow(a, b);
        }
        err('#ERROR!');
      }
      case 'call': return callFunction(node, currentSheet);
    }
    err('#ERROR!');
  }

  function callFunction(node, currentSheet) {
    const name = node.name;
    const args = node.args;
    const ev = (i) => evaluateNode(args[i], currentSheet);
    const need = (min, max) => { if (args.length < min || (max !== undefined && args.length > max)) err('#VALUE!'); };

    switch (name) {
      /* lazy / special */
      case 'IF': need(2, 3); return toBool(ev(0)) ? ev(1) : (args.length === 3 ? ev(2) : false);
      case 'IFERROR': need(2, 2); try { const v = ev(0); if (isErrorValue(v)) return ev(1); return v; } catch (e) { if (e instanceof FormulaError) return ev(1); throw e; }
      case 'TODAY': need(0, 0); return nowFn().toISOString().slice(0, 10);
      case 'NOW': need(0, 0); return nowFn().toISOString().replace('T', ' ').slice(0, 19);

      /* aggregates */
      case 'SUM': return numbers(args, currentSheet).reduce((a, b) => a + b, 0);
      case 'PRODUCT': { const ns = numbers(args, currentSheet); return ns.length ? ns.reduce((a, b) => a * b, 1) : 0; }
      case 'AVERAGE': { const ns = numbers(args, currentSheet); if (!ns.length) err('#DIV/0!'); return ns.reduce((a, b) => a + b, 0) / ns.length; }
      case 'COUNT': return numbers(args, currentSheet).length;
      case 'COUNTA': return values(args, currentSheet).filter((v) => v !== '' && v !== null && v !== undefined).length;
      case 'MIN': { const ns = numbers(args, currentSheet); return ns.length ? Math.min(...ns) : 0; }
      case 'MAX': { const ns = numbers(args, currentSheet); return ns.length ? Math.max(...ns) : 0; }
      case 'MEDIAN': {
        const ns = numbers(args, currentSheet).sort((a, b) => a - b);
        if (!ns.length) err('#DIV/0!');
        const mid = Math.floor(ns.length / 2);
        return ns.length % 2 ? ns[mid] : (ns[mid - 1] + ns[mid]) / 2;
      }
      case 'COUNTIF': case 'SUMIF': case 'AVERAGEIF': {
        need(2, 3);
        const criteriaRange = flatten(ev(0));
        const criteria = ev(1);
        const sumRange = args.length === 3 ? flatten(ev(2)) : criteriaRange;
        let count = 0, sum = 0;
        criteriaRange.forEach((v, i) => {
          if (isErrorValue(v)) return;
          if (matchesCriteria(v, criteria)) {
            count++;
            const n = tryNumber(sumRange[i]);
            if (n !== null) sum += n;
          }
        });
        if (name === 'COUNTIF') return count;
        if (name === 'SUMIF') return sum;
        if (!count) err('#DIV/0!');
        return sum / count;
      }
      case 'VLOOKUP': {
        need(3, 4);
        const lookup = ev(0);
        const table = ev(1);
        if (!isRange(table)) err('#VALUE!');
        const colIdx = Math.trunc(toNumber(ev(2)));
        if (colIdx < 1) err('#VALUE!');
        if (table.rows.length && colIdx > table.rows[0].length) err('#REF!');
        const exact = args.length < 4 || toBool(ev(3)) === false ? true : false;
        // 4th arg: FALSE/0 = exact (default), TRUE/1 = approximate (sorted)
        let found = null;
        for (const row of table.rows) {
          const cmp = compareValues(row[0], lookup);
          if (exact) { if (cmp === 0) { found = row; break; } }
          else { if (cmp <= 0) found = row; else break; }
        }
        if (!found) err('#N/A');
        return found[colIdx - 1];
      }

      /* logic */
      case 'AND': need(1); return values(args, currentSheet).every((v) => toBool(v));
      case 'OR': need(1); return values(args, currentSheet).some((v) => toBool(v));
      case 'NOT': need(1, 1); return !toBool(ev(0));

      /* math */
      case 'ROUND': {
        need(1, 2);
        const n = toNumber(ev(0)), places = args.length === 2 ? Math.trunc(toNumber(ev(1))) : 0;
        const f = Math.pow(10, places);
        return Math.sign(n) * Math.round(Math.abs(n) * f) / f;
      }
      case 'ABS': need(1, 1); return Math.abs(toNumber(ev(0)));
      case 'POWER': need(2, 2); return Math.pow(toNumber(ev(0)), toNumber(ev(1)));
      case 'SQRT': need(1, 1); { const n = toNumber(ev(0)); if (n < 0) err('#NUM!'); return Math.sqrt(n); }
      case 'INT': need(1, 1); return Math.floor(toNumber(ev(0)));
      case 'MOD': need(2, 2); { const b = toNumber(ev(1)); if (b === 0) err('#DIV/0!'); return toNumber(ev(0)) % b; }

      /* text */
      case 'UPPER': need(1, 1); return toText(ev(0)).toUpperCase();
      case 'LOWER': need(1, 1); return toText(ev(0)).toLowerCase();
      case 'TRIM': need(1, 1); return toText(ev(0)).trim().replace(/\s+/g, ' ');
      case 'LEN': need(1, 1); return toText(ev(0)).length;
      case 'CONCAT': return values(args, currentSheet).map(toText).join('');
      case 'LEFT': need(1, 2); { const s = toText(ev(0)); const n = args.length === 2 ? Math.trunc(toNumber(ev(1))) : 1; if (n < 0) err('#VALUE!'); return s.slice(0, n); }
      case 'RIGHT': need(1, 2); { const s = toText(ev(0)); const n = args.length === 2 ? Math.trunc(toNumber(ev(1))) : 1; if (n < 0) err('#VALUE!'); return n === 0 ? '' : s.slice(-n); }
      case 'MID': need(3, 3); {
        const s = toText(ev(0)), start = Math.trunc(toNumber(ev(1))), n = Math.trunc(toNumber(ev(2)));
        if (start < 1 || n < 0) err('#VALUE!');
        return s.slice(start - 1, start - 1 + n);
      }
      case 'VALUE': need(1, 1); {
        const v = ev(0);
        if (typeof v === 'number') return v;
        const n = tryNumber(String(v).replace(/[$,]/g, '').replace(/%$/, ''));
        if (n === null) err('#VALUE!');
        return String(v).trim().endsWith('%') ? n / 100 : n;
      }
      case 'TEXT': need(2, 2); return formatText(ev(0), toText(ev(1)));

      default: err('#NAME?');
    }
  }

  function evaluateFormula(formula, sheetName) {
    const src = String(formula).startsWith('=') ? String(formula).slice(1) : String(formula);
    const result = evaluateNode(parse(src), sheetName || opts.currentSheet || Object.keys(sheets)[0]);
    if (isRange(result)) { const f = flatten(result); return f.length ? f[0] : ''; }
    return result;
  }

  return { evaluateCell, evaluateFormula };
}

function formatText(value, format) {
  const n = tryNumber(value);
  if (n === null) return toText(value);
  const fmt = format.trim();
  if (fmt.endsWith('%')) {
    const decimals = (fmt.split('.')[1] || '').replace(/[^0]/g, '').length;
    return (n * 100).toFixed(decimals) + '%';
  }
  const decimals = fmt.includes('.') ? (fmt.split('.')[1].match(/0/g) || []).length : 0;
  let out = Math.abs(n).toFixed(decimals);
  if (fmt.includes(',')) {
    const [int, frac] = out.split('.');
    out = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac ? '.' + frac : '');
  }
  if (fmt.includes('$')) out = '$' + out;
  return (n < 0 ? '-' : '') + out;
}

/** Convenience: evaluate one formula against a sheets map; returns error code string on failure. */
function evaluate(formula, sheets, options) {
  try {
    return createEvaluator(sheets || { Sheet1: {} }, options).evaluateFormula(formula);
  } catch (e) {
    if (e instanceof FormulaError) return e.code;
    throw e;
  }
}
/** Evaluate a cell, returning error code string on failure. */
function evaluateCellSafe(sheets, sheetName, ref, options) {
  try {
    return createEvaluator(sheets, options).evaluateCell(sheetName, ref);
  } catch (e) {
    if (e instanceof FormulaError) return e.code;
    throw e;
  }
}

const api = { createEvaluator, evaluate, evaluateCellSafe, parse, parseRef, makeRef, colToIndex, indexToCol, isErrorValue, FormulaError, ERRORS };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.IngridFormula = api;
