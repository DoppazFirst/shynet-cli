import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidColor, hexToRgb, paint, bold, renderMessageText, sanitizeText, stripAnsi, DEFAULT_COLOR,
} from '../src/colors.js';

test('validation #RRGGBB (regex web : /^#[0-9A-F]{6}$/i)', () => {
  assert.ok(isValidColor('#ae00ff'));
  assert.ok(isValidColor('#AE00FF'));
  assert.ok(isValidColor('#000000'));
  assert.ok(isValidColor('#ffffff'));
  assert.ok(!isValidColor('#fff'));
  assert.ok(!isValidColor('fff'));
  assert.ok(!isValidColor('#gg0000'));
  assert.ok(!isValidColor('#ae00ff00'));
  assert.ok(!isValidColor(''));
  assert.ok(!isValidColor(null));
});

test('hexToRgb', () => {
  assert.deepEqual(hexToRgb('#ae00ff'), { r: 174, g: 0, b: 255 });
  assert.deepEqual(hexToRgb('#000000'), { r: 0, g: 0, b: 0 });
});

test('paint produit du ANSI 24-bit', () => {
  const out = paint('X', '#ae00ff', { enabled: true });
  assert.ok(out.includes('\x1b[38;2;174;0;255m'));
  assert.ok(out.endsWith('\x1b[0m'));
  assert.equal(paint('X', '#ae00ff', { enabled: false }), 'X');
  assert.equal(paint('X', 'nope', { enabled: true }), 'X');
});

test('défaut = #ae00ff comme ShyNet', () => {
  assert.equal(DEFAULT_COLOR, '#ae00ff');
});

test('formatage **gras** comme le web', () => {
  assert.equal(renderMessageText('a **b** c', { enabled: false }), 'a b c');
  const on = renderMessageText('a **b** c', { enabled: true });
  assert.ok(on.includes(bold('b', { enabled: true })));
});

test('anti-injection terminal : séquences ANSI et contrôles retirés', () => {
  assert.equal(sanitizeText('a\x1b[31mRED\x1b[0mb'), 'aREDb');
  assert.equal(sanitizeText('a\x1b]0;title\x07b'), 'ab');
  assert.equal(sanitizeText('a\x07b\x1bc'), 'ab');
  assert.equal(stripAnsi('\x1b[1m\x1b[38;2;1;2;3mX\x1b[0m'), 'X');
  // le texte d'un autre utilisateur ne peut pas injecter d'escape
  const injected = renderMessageText('salut\x1b[31m\x1b[2J', { enabled: true });
  assert.ok(!injected.includes('\x1b[31m'));
  assert.ok(!injected.includes('\x1b[2J'));
});
