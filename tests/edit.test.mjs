// Test della modifica: voci, 2FA, allegati, cestino, gruppi, cronologia e merge tra due dispositivi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import kdbxweb from 'kdbxweb';
import { openDatabase, mapDatabase, reveal } from '../src/lib/kdbx.js';
import { entryForm, saveEntry, deleteEntry, createGroup, attachmentData, validateForm, normalizeOtp, moveEntry } from '../src/lib/edit.js';

const demo = () => { const b = readFileSync(new URL('../public/demo.kdbx', import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const byTitle = (m, t) => m.entries.find((e) => e.title === t);
const reopen = async (db) => openDatabase(await db.save(), 'demo');

test('modifica di una voce: campi, 2FA, preferiti, allegati, cronologia', async () => {
  const db = await openDatabase(demo(), 'demo');
  let m = mapDatabase(db);
  const bank = byTitle(m, 'Banca Esempio');
  const form = entryForm(bank, m.rootId);
  assert.equal(form.password, 'Qx7!vR2#pLm9@Tz');
  assert.match(form.otp, /^otpauth:\/\/totp\//);
  form.password = 'Nuova-Password-1!';
  form.username = 'mario.rossi2';
  form.favorite = false;
  form.tags = ['finanza', 'banca'];
  form.custom.push({ key: 'IBAN', value: 'IT60X0542811101000000123456', protected: false });
  form.custom = form.custom.filter((c) => c.key !== 'Codice cliente');
  form.otp = 'GEZDGNBVGY3TQOJQ'; // segreto base32
  const id = await saveEntry(db, m.refs, bank.id, form, { add: [{ name: 'contratto.txt', data: new TextEncoder().encode('ciao').buffer }] });

  const db2 = await reopen(db);
  m = mapDatabase(db2);
  const e = m.entries.find((x) => x.id === id);
  assert.equal(reveal(e.password), 'Nuova-Password-1!');
  assert.equal(e.username, 'mario.rossi2');
  assert.equal(e.favorite, false);
  assert.deepEqual(e.tags, ['finanza', 'banca']);
  assert.deepEqual(e.custom.map((c) => c.key), ['IBAN', 'PIN dispositivo']);
  assert.equal(e.custom.find((c) => c.key === 'PIN dispositivo').protected, true);
  assert.match(e.otpRaw, /secret=GEZDGNBVGY3TQOJQ/);
  assert.equal(new TextDecoder().decode(attachmentData(m.refs, id, 'contratto.txt')), 'ciao');
  const raw = m.refs.entries.get(id);
  assert.equal(raw.history.length, 1, 'la versione precedente va nella cronologia');
  assert.equal(reveal(raw.history[0].fields.get('Password')), 'Qx7!vR2#pLm9@Tz');
});

test('2FA non toccato resta nel formato originale', async () => {
  const db = await openDatabase(demo(), 'demo');
  const m = mapDatabase(db);
  const bank = byTitle(m, 'Banca Esempio');
  const form = entryForm(bank, m.rootId);
  form.notes = 'solo la nota';
  await saveEntry(db, m.refs, bank.id, form);
  assert.equal(reveal(m.refs.entries.get(bank.id).fields.get('otp')), bank.otpRaw);
});

test('voce nuova in un gruppo nuovo, poi nel cestino', async () => {
  const db = await openDatabase(demo(), 'demo');
  let m = mapDatabase(db);
  const gid = createGroup(db, m.refs, 'Viaggi', m.rootId);
  m = mapDatabase(db);
  const form = entryForm(null, gid);
  Object.assign(form, { title: 'Compagnia aerea', username: 'mario', password: 'Volo-2026', url: 'volo.example' });
  const id = await saveEntry(db, m.refs, null, form);
  let m2 = mapDatabase(await reopen(db));
  assert.deepEqual(m2.entries.find((e) => e.id === id).groupPath, ['Viaggi']);
  assert.equal(m2.entries.length, 13);
  deleteEntry(db, mapDatabase(db).refs, id);
  m2 = mapDatabase(await reopen(db));
  assert.equal(m2.entries.length, 12, 'nel cestino non si vede');
});

test('validazione del modulo', () => {
  const f = entryForm(null, 'x');
  assert.equal(validateForm(f), 'Il titolo è obbligatorio.');
  f.title = 'x';
  f.custom = [{ key: 'Password', value: '', protected: false }];
  assert.match(validateForm(f), /riservato/);
  f.custom = [{ key: 'a', value: '', protected: false }, { key: 'a', value: '', protected: false }];
  assert.match(validateForm(f), /stesso nome/);
  f.custom = [];
  f.otp = 'non valido!';
  assert.match(validateForm(f), /2FA/);
  assert.equal(normalizeOtp('', 'x'), '');
});

test('merge: due dispositivi modificano voci diverse, nessuna modifica va persa', async () => {
  const base = demo();
  const a = await openDatabase(base.slice(0), 'demo');
  const b = await openDatabase(base.slice(0), 'demo');
  const ma = mapDatabase(a);
  const mb = mapDatabase(b);
  await new Promise((r) => setTimeout(r, 1100));

  // dispositivo B: cambia la password della posta, aggiunge una voce, cancella "Fotogram", e salva per primo
  const fb = entryForm(byTitle(mb, 'Posta personale'), mb.rootId);
  fb.password = 'cambiata-da-B';
  await saveEntry(b, mb.refs, byTitle(mb, 'Posta personale').id, fb);
  const nb = entryForm(null, mb.rootId);
  nb.title = 'Creata da B';
  await saveEntry(b, mb.refs, null, nb);
  deleteEntry(b, mb.refs, byTitle(mb, 'Fotogram').id);
  const remote = await b.save();

  // dispositivo A: cambia lo username della banca, poi scopre il conflitto e fa il merge
  const fa = entryForm(byTitle(ma, 'Banca Esempio'), ma.rootId);
  fa.username = 'cambiato-da-A';
  await saveEntry(a, ma.refs, byTitle(ma, 'Banca Esempio').id, fa);
  a.merge(await kdbxweb.Kdbx.load(remote, a.credentials));
  a.removeLocalEditState();

  const m = mapDatabase(await reopen(a));
  assert.equal(byTitle(m, 'Banca Esempio').username, 'cambiato-da-A');
  assert.equal(reveal(byTitle(m, 'Posta personale').password), 'cambiata-da-B');
  assert.ok(byTitle(m, 'Creata da B'));
  assert.equal(byTitle(m, 'Fotogram'), undefined);
});

test('salva un archivio modificato per la verifica con KeePassXC', async () => {
  const db = await openDatabase(demo(), 'demo');
  const m = mapDatabase(db);
  const form = entryForm(byTitle(m, 'Banca Esempio'), m.rootId);
  form.password = 'Verifica-KeePassXC';
  form.otp = 'GEZDGNBVGY3TQOJQ';
  form.custom.push({ key: 'Campo nuovo', value: 'valore', protected: true });
  await saveEntry(db, m.refs, byTitle(m, 'Banca Esempio').id, form, { add: [{ name: 'nota.txt', data: new TextEncoder().encode('allegato').buffer }] });
  mkdirSync(new URL('../tests/out/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../tests/out/modificato.kdbx', import.meta.url), Buffer.from(await db.save()));
});

test('spostamento in un altro gruppo (trascinamento), anche dopo un merge', async () => {
  const base = demo();
  const a = await openDatabase(base.slice(0), 'demo');
  const b = await openDatabase(base.slice(0), 'demo');
  const ma = mapDatabase(a);
  const mb = mapDatabase(b);
  const casa = ma.groups.find((g) => g.name === 'Casa').id;
  const wifi = byTitle(ma, 'Router di casa');
  assert.equal(moveEntry(a, ma.refs, wifi.id, casa), true);
  assert.equal(moveEntry(a, ma.refs, wifi.id, casa), false, 'già nel gruppo');
  await new Promise((r) => setTimeout(r, 1100));
  // B nel frattempo cambia la password della stessa voce (senza spostarla)
  const fb = entryForm(byTitle(mb, 'Router di casa'), mb.rootId);
  fb.password = 'nuova-da-B';
  await saveEntry(b, mb.refs, fb && byTitle(mb, 'Router di casa').id, fb);
  // A riceve la versione di B: la voce resta in Casa e ha la password di B
  a.merge(await kdbxweb.Kdbx.load(await b.save(), a.credentials));
  const m = mapDatabase(await reopen(a));
  const e = byTitle(m, 'Router di casa');
  assert.deepEqual(e.groupPath, ['Casa']);
  assert.equal(reveal(e.password), 'nuova-da-B');
});
