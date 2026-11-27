// Test delle passkey nel formato di KeePassXC: lettura, importazione ed esportazione .passkey, modifica della voce, rimozione.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import kdbxweb from 'kdbxweb';
import { openDatabase, mapDatabase, reveal } from '../src/lib/kdbx.js';
import { entryForm, saveEntry, validateForm } from '../src/lib/edit.js';
import { parsePasskeyFile, exportPasskey, passkeyFileName, PK } from '../src/lib/passkey.js';
import { search, indexEntries } from '../src/lib/search.js';

const demo = () => { const b = readFileSync(new URL('../public/demo.kdbx', import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const byTitle = (m, t) => m.entries.find((e) => e.title === t);
const reopen = async (db) => openDatabase(await db.save(), 'demo');
const b64url = (u8) => Buffer.from(u8).toString('base64url');

/** Una passkey vera (ECDSA P-256 come KeePassXC) in un file .passkey. */
async function makePasskeyFile(rp = 'negozio.example', username = 'mario@posta.example') {
  const kp = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const der = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', kp.privateKey));
  const pem = '-----BEGIN PRIVATE KEY-----\n' + der.toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n';
  const file = JSON.stringify({
    relyingParty: rp, url: 'https://' + rp + '/login', username,
    credentialId: b64url(webcrypto.getRandomValues(new Uint8Array(16))),
    userHandle: b64url(webcrypto.getRandomValues(new Uint8Array(16))),
    privateKey: pem
  });
  return { file, publicKey: kp.publicKey };
}

/** La chiave salvata deve ancora firmare: si verifica con la chiave pubblica originale. */
async function signsWith(pem, publicKey) {
  const der = Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ''), 'base64');
  const key = await webcrypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const data = new TextEncoder().encode('sfida');
  const sig = await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, data);
  return webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, sig, data);
}

test('importa un .passkey in una voce nuova, la rilegge ed esporta lo stesso file', async () => {
  const { file, publicKey } = await makePasskeyFile();
  const db = await openDatabase(demo(), 'demo');
  let m = mapDatabase(db);
  const form = entryForm(null, m.rootId);
  Object.assign(form, { title: 'Negozio', passkeyAction: 'import', passkeyFile: file });
  assert.equal(validateForm(form), null);
  const id = await saveEntry(db, m.refs, null, form);

  m = mapDatabase(await reopen(db));
  const e = m.entries.find((x) => x.id === id);
  assert.equal(e.passkey.relyingParty, 'negozio.example');
  assert.equal(e.passkey.username, 'mario@posta.example');
  assert.equal(e.passkey.algorithm, 'ES256');
  assert.ok(e.passkey.privateKey instanceof kdbxweb.ProtectedValue, 'la chiave privata resta protetta');
  assert.deepEqual(e.custom, [], 'gli attributi KPEX_PASSKEY_* non sono campi personalizzati');
  assert.deepEqual(e.tags, [], "l'etichetta Passkey non si mostra");
  const raw = m.refs.entries.get(id);
  assert.ok(raw.tags.includes('Passkey'), 'come KeePassXC la voce ha l\'etichetta Passkey');
  assert.ok(raw.fields.get(PK.privateKey) instanceof kdbxweb.ProtectedValue);
  assert.ok(raw.fields.get(PK.userHandle) instanceof kdbxweb.ProtectedValue);

  const out = JSON.parse(exportPasskey(e.passkey, e.url));
  const src = JSON.parse(file);
  for (const k of ['relyingParty', 'username', 'credentialId', 'userHandle']) assert.equal(out[k], src[k], k);
  assert.ok(await signsWith(out.privateKey, publicKey), 'la chiave esportata firma ancora');
  assert.equal(passkeyFileName(e.passkey), 'negozio.example-mario@posta.example.passkey');
  indexEntries(m.entries);
  assert.equal(search(m.entries, 'passkey negozio')[0].id, id);
});

test('modificare la voce non tocca la passkey; toglierla la lascia nella cronologia', async () => {
  const { file } = await makePasskeyFile();
  let db = await openDatabase(demo(), 'demo');
  let m = mapDatabase(db);
  const posta = byTitle(m, 'Posta personale');
  let form = entryForm(posta, m.rootId);
  Object.assign(form, { passkeyAction: 'import', passkeyFile: file });
  await saveEntry(db, m.refs, posta.id, form);

  db = await reopen(db);
  m = mapDatabase(db);
  form = entryForm(byTitle(m, 'Posta personale'), m.rootId);
  assert.equal(form.passkey.relyingParty, 'negozio.example');
  assert.ok(!('privateKey' in form.passkey), 'il modulo non contiene la chiave privata');
  form.password = 'cambiata';
  form.tags = ['email'];
  await saveEntry(db, m.refs, posta.id, form);
  db = await reopen(db);
  m = mapDatabase(db);
  let e = byTitle(m, 'Posta personale');
  assert.equal(e.passkey.relyingParty, 'negozio.example');
  assert.equal(reveal(e.password), 'cambiata');
  assert.ok(m.refs.entries.get(e.id).tags.includes('Passkey'));
  assert.equal(e.favorite, true);

  form = entryForm(e, m.rootId);
  form.passkeyAction = 'remove';
  await saveEntry(db, m.refs, e.id, form);
  db = await reopen(db);
  m = mapDatabase(db);
  e = byTitle(m, 'Posta personale');
  const raw = m.refs.entries.get(e.id);
  assert.equal(e.passkey, null);
  assert.ok(![...raw.fields.keys()].some((k) => k.startsWith('KPEX_PASSKEY_')));
  assert.ok(!raw.tags.includes('Passkey'));
  assert.ok(raw.history.at(-1).fields.get(PK.relyingParty), 'la versione con la passkey resta nella cronologia');
});

test('file .passkey non validi e nomi riservati', async () => {
  assert.throws(() => parsePasskeyFile('non json'), /JSON/);
  assert.throws(() => parsePasskeyFile('{"relyingParty":"a.example"}'), /mancano: username, credentialId, userHandle, privateKey/);
  const good = JSON.parse((await makePasskeyFile()).file);
  assert.throws(() => parsePasskeyFile(JSON.stringify({ ...good, privateKey: 'ciao' })), /PEM/);
  assert.throws(() => parsePasskeyFile(JSON.stringify({ ...good, relyingParty: 'javascript:alert(1)' })), /Sito/);
  assert.throws(() => parsePasskeyFile(JSON.stringify({ ...good, credentialId: 'a b' })), /Identificativo/);
  const f = entryForm(null, 'x');
  f.title = 'x';
  f.custom = [{ key: 'KPEX_PASSKEY_RELYING_PARTY', value: 'x', protected: false }];
  assert.match(validateForm(f), /riservato/);
  f.custom = [];
  Object.assign(f, { passkeyAction: 'import', passkeyFile: '{}' });
  assert.match(validateForm(f), /mancano/);
});

test('legge le passkey di KeePassXC 2.7.6 (GENERATED_USER_ID) e salva un archivio per keepassxc-cli', async () => {
  const { file } = await makePasskeyFile('vecchio.example', 'mario');
  const src = JSON.parse(file);
  const db = await openDatabase(demo(), 'demo');
  const e = db.createEntry(db.getDefaultGroup());
  e.fields.set('Title', 'Vecchia passkey');
  e.fields.set(PK.relyingParty, src.relyingParty);
  e.fields.set(PK.username, src.username);
  e.fields.set(PK.legacyCredentialId, src.credentialId);
  e.fields.set(PK.privateKey, kdbxweb.ProtectedValue.fromString(src.privateKey));
  e.fields.set(PK.userHandle, kdbxweb.ProtectedValue.fromString(src.userHandle));
  const m = mapDatabase(db);
  assert.equal(byTitle(m, 'Vecchia passkey').passkey.credentialId, src.credentialId);

  // archivio per scripts/check-keepassxc.sh: passkey importata con Scrigno in "Banca Esempio"
  const bank = byTitle(m, 'Banca Esempio');
  const form = entryForm(bank, m.rootId);
  Object.assign(form, { passkeyAction: 'import', passkeyFile: (await makePasskeyFile('banca.example', 'mario.rossi')).file });
  await saveEntry(db, m.refs, bank.id, form);
  mkdirSync(new URL('../tests/out/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../tests/out/passkey.kdbx', import.meta.url), Buffer.from(await db.save()));
});
