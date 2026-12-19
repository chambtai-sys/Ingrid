'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');
const { parseCSV, stringifyCSV } = require('../lib/csv');

let server, base, dataDir;
before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ingrid-test-'));
  server = createApp({ dataDir }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const json = async (method, url, body) => {
  const res = await fetch(base + url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

test('health reports version 2.0.0', async () => {
  const { status, body } = await json('GET', '/api/health');
  assert.equal(status, 200);
  assert.equal(body.version, '2.0.0');
  assert.equal(body.ok, true);
});

test('CRUD round-trip with formulas, notes, formatting', async () => {
  const created = await json('POST', '/api/sheets', {
    name: 'Budget',
    sheets: [{ name: 'Sheet1', rows: 30, cols: 10, cells: {
      A1: { value: 'Income', format: { bold: true } },
      B1: { value: 100 }, B2: { value: 50 },
      B3: { value: '=SUM(B1:B2)', note: 'total' },
    } }],
  });
  assert.equal(created.status, 201);
  const id = created.body.id;
  assert.ok(id);

  const list = await json('GET', '/api/sheets');
  assert.ok(list.body.some((s) => s.id === id && s.name === 'Budget'));

  const got = await json('GET', '/api/sheets/' + id);
  assert.equal(got.body.sheets[0].cells.B3.value, '=SUM(B1:B2)');
  assert.equal(got.body.sheets[0].cells.B3.note, 'total');

  const updated = await json('POST', '/api/sheets', { ...got.body, name: 'Budget v2' });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.name, 'Budget v2');
  assert.equal(updated.body.createdAt, created.body.createdAt);

  const del = await json('DELETE', '/api/sheets/' + id);
  assert.equal(del.status, 200);
  assert.equal((await json('GET', '/api/sheets/' + id)).status, 404);
});

test('CSV export evaluates formulas', async () => {
  const created = await json('POST', '/api/sheets', {
    name: 'Export Me',
    sheets: [{ name: 'Sheet1', cells: {
      A1: { value: 'Item' }, B1: { value: 'Qty' },
      A2: { value: 'Apples, green' }, B2: { value: 3 },
      A3: { value: 'Total' }, B3: { value: '=SUM(B2:B2)*2' },
    } }],
  });
  const res = await fetch(`${base}/api/sheets/${created.body.id}/export/csv`);
  assert.equal(res.status, 200);
  const rows = parseCSV(await res.text());
  assert.deepEqual(rows[0], ['Item', 'Qty']);
  assert.deepEqual(rows[1], ['Apples, green', '3']);
  assert.deepEqual(rows[2], ['Total', '6']);
});

test('CSV import with robust quoting, then export round-trip', async () => {
  const csv = 'name,note,amount\r\n"Smith, John","said ""hi""",42\r\nPlain,,3.5\r\n';
  const imported = await json('POST', '/api/sheets/import/csv', { name: 'People', csv });
  assert.equal(imported.status, 201);
  const cells = imported.body.sheets[0].cells;
  assert.equal(cells.A2.value, 'Smith, John');
  assert.equal(cells.B2.value, 'said "hi"');
  assert.equal(cells.C2.value, 42);
  assert.equal(cells.C3.value, 3.5);

  const res = await fetch(`${base}/api/sheets/${imported.body.id}/export/csv`);
  const rows = parseCSV(await res.text());
  assert.deepEqual(rows[1], ['Smith, John', 'said "hi"', '42']);
});

test('path traversal ids rejected', async () => {
  for (const bad of ['..%2Fsecret', '..', 'a/b', 'a%2Fb', 'x'.repeat(65)]) {
    const { status } = await json('GET', '/api/sheets/' + bad);
    assert.ok([400, 404].includes(status), `${bad} -> ${status}`);
  }
  const post = await json('POST', '/api/sheets', { id: '../evil', name: 'Evil', sheets: [{ name: 'S', cells: {} }] });
  assert.equal(post.status, 400);
  assert.ok(!fs.existsSync(path.join(dataDir, '..', 'evil.json')));
});

test('oversized JSON rejected with 413', async () => {
  const res = await fetch(base + '/api/sheets', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'x'.repeat(6 * 1024 * 1024), sheets: [] }),
  });
  assert.equal(res.status, 413);
});

test('csv lib round-trip', () => {
  const rows = [['a', 'b,c'], ['"quoted"', 'line\nbreak'], ['', '42']];
  assert.deepEqual(parseCSV(stringifyCSV(rows)), rows);
});
