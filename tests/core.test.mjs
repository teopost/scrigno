// Test del nucleo (Node): apertura dell'archivio di prova, mappatura delle voci, codici TOTP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDatabase, mapDatabase, reveal, describeError } from '../src/lib/kdbx.js';
import { totpCode, base32Decode, parseOtp } from '../src/lib/totp.js';

const demo = () => { const b = readFileSync(new URL('../public/demo.kdbx', import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

test('apre l\'archivio di prova e mappa le voci', async () => {
  const m = mapDatabase(await openDatabase(demo(), 'demo'));
  assert.equal(m.entries.length, 12);
  assert.ok(!m.entries.some((e) => e.title.startsWith('Vecchio')), 'il cestino non va mostrato');
  const bank = m.entries.find((e) => e.title === 'Banca Esempio');
  assert.equal(bank.username, 'mario.rossi');
  assert.equal(reveal(bank.password), 'Qx7!vR2#pLm9@Tz');
  assert.equal(bank.favorite, true);
  assert.deepEqual(bank.tags, ['finanza']);
  assert.deepEqual(bank.groupPath, ['Banche']);
  assert.ok(bank.otp && !bank.otp.error);
  assert.deepEqual(bank.custom.map((c) => [c.key, c.protected]), [['Codice cliente', false], ['PIN dispositivo', true]]);
  assert.deepEqual(m.entries.find((e) => e.title === 'Codici di recupero').attachments, ['codici-recupero.txt']);
  assert.deepEqual(m.groups.find((g) => g.name === 'Server').path, ['Lavoro', 'Server']);
  assert.equal(m.groups.find((g) => g.name === 'Lavoro').total, 3);
  const foto = m.entries.find((e) => e.title === 'Fotogram');
  assert.equal(foto.passkey.relyingParty, 'fotogram.example', 'passkey di prova nel formato di KeePassXC');
  assert.deepEqual(foto.tags, []);
});

test('password sbagliata: messaggio chiaro', async () => {
  await assert.rejects(openDatabase(demo(), 'sbagliata'), (e) => describeError(e) === 'Password o file chiave non corretti.');
});

test('TOTP: vettori RFC 6238 (SHA-1, SHA-256, SHA-512)', async () => {
  const enc = (s) => new TextEncoder().encode(s);
  const cases = [
    ['SHA-1', '12345678901234567890', 59, '94287082'],
    ['SHA-256', '12345678901234567890123456789012', 59, '46119246'],
    ['SHA-512', '1234567890123456789012345678901234567890123456789012345678901234', 59, '90693936'],
    ['SHA-1', '12345678901234567890', 1111111109, '07081804'],
    ['SHA-1', '12345678901234567890', 20000000000, '65353130']
  ];
  for (const [algorithm, secret, t, expected] of cases) {
    assert.equal(await totpCode({ secret: enc(secret), digits: 8, period: 30, algorithm }, t * 1000), expected, `${algorithm} t=${t}`);
  }
});

test('TOTP: formati dei campi', () => {
  assert.deepEqual([...base32Decode('JBSWY3DPEHPK3PXP')], [...new TextEncoder().encode('Hello!\xde\xad\xbe\xef')].slice(0, 6).concat([0xde, 0xad, 0xbe, 0xef]));
  const a = parseOtp({ otp: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&digits=8&period=60&algorithm=SHA256' });
  assert.equal(a.digits, 8); assert.equal(a.period, 60); assert.equal(a.algorithm, 'SHA-256');
  const b = parseOtp({ 'TOTP Seed': 'JBSWY3DPEHPK3PXP', 'TOTP Settings': '30;6' });
  assert.equal(b.digits, 6);
  const c = parseOtp({ 'TimeOtp-Secret-Base32': 'JBSWY3DPEHPK3PXP', 'TimeOtp-Algorithm': 'HMAC-SHA-512' });
  assert.equal(c.algorithm, 'SHA-512');
  assert.ok(parseOtp({ otp: 'otpauth://hotp/x?secret=AAAA' }).error);
  assert.equal(parseOtp({}), null);
});

test('apre un archivio creato da KeePassXC (keepassxc-cli 2.7)', async () => {
  const b = readFileSync(new URL('./fixtures/keepassxc.kdbx', import.meta.url));
  const m = mapDatabase(await openDatabase(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), 'test'));
  const e = m.entries.find((x) => x.title === 'Sito con accenti');
  assert.equal(reveal(e.password), 'Pàss wörd €!');
  assert.equal(e.notes, 'Nota con àccenti');
  assert.deepEqual(e.groupPath, ['Siti']);
  assert.equal(reveal(m.entries.find((x) => x.title === 'Generata').password).length, 24);
});

test('ricerca: accenti, punteggiatura, più parole', async () => {
  const { indexEntries, search } = await import('../src/lib/search.js');
  const m = mapDatabase(await openDatabase(demo(), 'demo'));
  indexEntries(m.entries);
  const titles = (q) => search(m.entries, q).map((e) => e.title);
  assert.deepEqual(titles('wifi'), ['Wi-Fi di casa']);
  assert.deepEqual(titles('WI-FI'), ['Wi-Fi di casa']);
  assert.ok(titles('posta lavoro').includes('Posta lavoro'));
  assert.equal(titles('posta')[0].startsWith('Posta'), true);
  assert.deepEqual(titles('chitarre'), ['Forum chitarristi']);
});
