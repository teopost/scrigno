import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generatePassword, strength } from '../src/lib/generator.js';

test('lunghezza e gruppi di caratteri', () => {
  for (let i = 0; i < 200; i++) {
    const p = generatePassword({ length: 16 });
    assert.equal(p.length, 16);
    assert.match(p, /[a-z]/); assert.match(p, /[A-Z]/); assert.match(p, /[0-9]/); assert.match(p, /[^a-zA-Z0-9]/);
    assert.doesNotMatch(p, /[Il1O0o]/);
  }
  assert.match(generatePassword({ length: 6, lower: false, upper: false, symbols: false }), /^[2-9]{6}$/);
});

test('niente ripetizioni tra generazioni', () => {
  const s = new Set(Array.from({ length: 1000 }, () => generatePassword()));
  assert.equal(s.size, 1000);
});

test('stima della robustezza', () => {
  assert.equal(strength('').level, 0);
  assert.equal(strength('1234').label, 'Debole');
  assert.equal(strength('password123').level <= 2, true);
  assert.equal(strength(generatePassword({ length: 20 })).label, 'Ottima');
});
