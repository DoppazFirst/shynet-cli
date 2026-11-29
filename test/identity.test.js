import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeNumberInput, randomNumber } from '../src/identity.js';

test('sanitizeNumberInput : substring(0,4) + retire les non-chiffres (web /nick)', () => {
  assert.equal(sanitizeNumberInput('1234'), '1234');
  assert.equal(sanitizeNumberInput('12345'), '1234');
  assert.equal(sanitizeNumberInput('12a3'), '123');
  assert.equal(sanitizeNumberInput('abc'), '');
  assert.equal(sanitizeNumberInput('1 2 3'), '12');
  assert.equal(sanitizeNumberInput(''), '');
  assert.equal(sanitizeNumberInput(null), '');
});

test('randomNumber : 4 chiffres 1000-9999', () => {
  for (let i = 0; i < 500; i += 1) {
    const n = randomNumber();
    assert.match(n, /^\d{4}$/);
    const v = Number(n);
    assert.ok(v >= 1000 && v <= 9999);
  }
});
