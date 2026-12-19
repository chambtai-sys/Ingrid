'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const F = require('../lib/formula');

const sheets = {
  Sheet1: {
    A1: 10, A2: 20, A3: 30, A4: 'text',
    B1: 'Jan', B2: 'Feb', B3: 'Mar',
    C1: 5, C2: 15, C3: 25,
    D1: '=SUM(A1:A3)',
  },
  Sheet2: { A1: 7 },
};
const ev = (f, opts) => F.evaluate(f, sheets, { currentSheet: 'Sheet1', now: new Date('2026-12-19T10:30:00Z'), ...opts });

test('v1.5 arithmetic and precedence', () => {
  assert.equal(ev('=(A1 + A2) * 2 ^ 3'), 240);
  assert.equal(ev('=2+3*4'), 14);
  assert.equal(ev('=2^3^2'), 512);
  assert.equal(ev('=-A1+5'), -5);
  assert.equal(ev('=50%'), 0.5);
});

test('v1.5 aggregate functions', () => {
  assert.equal(ev('=SUM(A1:A3)'), 60);
  assert.equal(ev('=AVERAGE(A1:A3)'), 20);
  assert.equal(ev('=COUNT(A1:A4)'), 3);
  assert.equal(ev('=MIN(A1:A3)'), 10);
  assert.equal(ev('=MAX(A1:C3)'), 30);
  assert.equal(ev('=PRODUCT(C1:C3)'), 1875);
  assert.equal(ev('=MEDIAN(A1:A3)'), 20);
  assert.equal(ev('=MEDIAN(1,2,3,4)'), 2.5);
});

test('v1.5 math/text functions', () => {
  assert.equal(ev('=ROUND(3.14159,2)'), 3.14);
  assert.equal(ev('=ABS(-7)'), 7);
  assert.equal(ev('=UPPER("ingrid")'), 'INGRID');
  assert.equal(ev('=LOWER("INGRID")'), 'ingrid');
  assert.equal(ev('=TRIM("  a   b ")'), 'a b');
  assert.equal(ev('=LEN("Ingrid")'), 6);
  assert.equal(ev('=CONCAT("Total: ",D1)'), 'Total: 60');
  assert.equal(ev('=IF(A1>5,"Pass","Fail")'), 'Pass');
  assert.equal(ev('=IF(A1>50,"Pass","Fail")'), 'Fail');
});

test('TODAY/NOW injectable', () => {
  assert.equal(ev('=TODAY()'), '2026-12-19');
  assert.equal(ev('=NOW()'), '2026-12-19 10:30:00');
});

test('new conditional aggregates', () => {
  assert.equal(ev('=COUNTIF(A1:A3,">15")'), 2);
  assert.equal(ev('=COUNTIF(B1:B3,"Feb")'), 1);
  assert.equal(ev('=SUMIF(A1:A3,">15")'), 50);
  assert.equal(ev('=SUMIF(B1:B3,"Feb",C1:C3)'), 15);
  assert.equal(ev('=AVERAGEIF(A1:A3,">=20")'), 25);
  assert.equal(ev('=COUNTIF(B1:B3,"F*")'), 1);
});

test('VLOOKUP exact and approximate', () => {
  assert.equal(ev('=VLOOKUP("Feb",B1:C3,2,FALSE)'), 15);
  assert.equal(ev('=VLOOKUP(18,A1:C3,3,TRUE)'), 5);
  assert.equal(ev('=VLOOKUP("Nope",B1:C3,2,FALSE)'), '#N/A');
  assert.equal(ev('=VLOOKUP("Feb",B1:C3,9,FALSE)'), '#REF!');
});

test('IFERROR, logic, comparisons', () => {
  assert.equal(ev('=IFERROR(1/0,0)'), 0);
  assert.equal(ev('=IFERROR(A1*2,0)'), 20);
  assert.equal(ev('=AND(A1>5,A2>5)'), true);
  assert.equal(ev('=OR(A1>50,A2>5)'), true);
  assert.equal(ev('=NOT(FALSE)'), true);
  assert.equal(ev('=A1<>A2'), true);
  assert.equal(ev('=A1=A1'), true);
  assert.equal(ev('="a"&"b"&1'), 'ab1');
});

test('new math/text functions', () => {
  assert.equal(ev('=POWER(2,10)'), 1024);
  assert.equal(ev('=SQRT(144)'), 12);
  assert.equal(ev('=SQRT(-1)'), '#NUM!');
  assert.equal(ev('=LEFT("Ingrid",3)'), 'Ing');
  assert.equal(ev('=RIGHT("Ingrid",3)'), 'rid');
  assert.equal(ev('=MID("Ingrid",2,3)'), 'ngr');
  assert.equal(ev('=VALUE("$1,234.5")'), 1234.5);
  assert.equal(ev('=VALUE("50%")'), 0.5);
  assert.equal(ev('=TEXT(1234.5,"$#,##0.00")'), '$1,234.50');
  assert.equal(ev('=TEXT(0.256,"0.0%")'), '25.6%');
});

test('nested functions and cross-sheet refs', () => {
  assert.equal(ev('=SUM(A1:A3,MAX(C1:C3),Sheet2!A1)'), 92);
  assert.equal(ev('=IF(SUM(A1:A3)>50,UPPER("yes"),"no")'), 'YES');
  assert.equal(F.evaluateCellSafe(sheets, 'Sheet1', 'D1'), 60);
});

test('errors: div0, name, ref, value', () => {
  assert.equal(ev('=1/0'), '#DIV/0!');
  assert.equal(ev('=AVERAGE(B1:B3)'), '#DIV/0!');
  assert.equal(ev('=NOPE(1)'), '#NAME?');
  assert.equal(ev('=Missing!A1'), '#REF!');
  assert.equal(ev('=A0'), '#REF!');
  assert.equal(ev('=A4+1'), '#VALUE!');
});

test('circular references detected', () => {
  const circ = { S: { A1: '=B1', B1: '=A1', C1: '=C1', D1: '=SUM(A1:B1)' } };
  assert.equal(F.evaluateCellSafe(circ, 'S', 'A1'), '#CIRC!');
  assert.equal(F.evaluateCellSafe(circ, 'S', 'C1'), '#CIRC!');
  assert.equal(F.evaluateCellSafe(circ, 'S', 'D1'), '#CIRC!');
});

test('error propagation through refs', () => {
  const s = { S: { A1: '=1/0', B1: '=A1+1', C1: '=IFERROR(B1,"safe")' } };
  assert.equal(F.evaluateCellSafe(s, 'S', 'B1'), '#DIV/0!');
  assert.equal(F.evaluateCellSafe(s, 'S', 'C1'), 'safe');
});
