import test from 'node:test';
import assert from 'node:assert/strict';
import { safeCalc } from '../src/calc.js';

test('arithmétique de base', () => {
  assert.equal(safeCalc('1+1'), 2);
  assert.equal(safeCalc('2*3+4'), 10);
  assert.equal(safeCalc('2*(3+4)'), 14);
  assert.equal(safeCalc('10/4'), 2.5);
  assert.equal(safeCalc('10 % 3'), 1);
  assert.equal(safeCalc('-3+5'), 2);
  assert.equal(safeCalc('-(3+5)'), -8);
  assert.equal(safeCalc('.5 + .5'), 1);
  assert.equal(safeCalc('5. + 1'), 6);
  assert.equal(safeCalc('1e3 + 1'), 1001);
  assert.equal(safeCalc('2 * -3'), -6);
});

test('rejette tout ce qui n\'est pas de l\'arithmétique (anti-eval)', () => {
  assert.throws(() => safeCalc('process.exit(1)'));
  assert.throws(() => safeCalc('1;require("fs")'));
  assert.throws(() => safeCalc('alert(1)'));
  assert.throws(() => safeCalc('1+'));
  assert.throws(() => safeCalc('(1+2'));
  assert.throws(() => safeCalc('1/0'));
  assert.throws(() => safeCalc(''));
  assert.throws(() => safeCalc('a+b'));
});
