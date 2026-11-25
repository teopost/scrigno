// Test del server: elenco, lettura con ETag, scrittura condizionata, versioni, protezioni.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let base, server, vault;
const demo = await readFile(new URL('../public/demo.kdbx', import.meta.url));

before(async () => {
  vault = await mkdtemp(join(tmpdir(), 'scrigno-vault-'));
  const statics = await mkdtemp(join(tmpdir(), 'scrigno-static-'));
  await writeFile(join(statics, 'index.html'), '<!doctype html><title>t</title>');
  await writeFile(join(vault, 'prova.kdbx'), demo);
  await writeFile(join(vault, '.nascosto.kdbx'), demo);
  process.env.VAULT_DIR = vault;
  process.env.STATIC_DIR = statics;
  process.env.KEEP_VERSIONS = '2';
  const { makeServer } = await import('../server/server.mjs');
  server = makeServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const put = (name, body, headers = {}) => fetch(`${base}/vault/${encodeURIComponent(name)}`, { method: 'PUT', body, headers: { 'X-Scrigno': '1', ...headers } });
const changed = () => { const b = Buffer.from(demo); b[b.length - 1] ^= 0xff; return b; };

test('elenco: solo .kdbx con nome valido, niente file nascosti', async () => {
  const list = await (await fetch(`${base}/vault/`)).json();
  assert.deepEqual(list.map((f) => f.name), ['prova.kdbx']);
});

test('lettura con ETag e intestazioni di sicurezza', async () => {
  const r = await fetch(`${base}/vault/prova.kdbx`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('etag'), /^"[0-9a-f]{32}"$/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(Buffer.from(await r.arrayBuffer()).equals(demo), true);
});

test('nomi pericolosi rifiutati', async () => {
  for (const n of ['..%2Fx.kdbx', '..%2F..%2Fetc%2Fpasswd', '.nascosto.kdbx', 'a/b.kdbx', 'x.txt']) {
    const r = await fetch(`${base}/vault/${n}`);
    assert.ok([400, 404].includes(r.status), `${n} -> ${r.status}`);
  }
});

test('scrittura: serve If-Match, X-Scrigno e un file KeePass', async () => {
  assert.equal((await put('prova.kdbx', changed(), {})).status, 428);
  assert.equal((await fetch(`${base}/vault/prova.kdbx`, { method: 'PUT', body: changed(), headers: { 'If-Match': '*' } })).status, 403);
  assert.equal((await put('prova.kdbx', changed(), { 'If-Match': '*', Origin: 'https://altro.example' })).status, 403);
  assert.equal((await put('prova.kdbx', Buffer.from('non sono un kdbx'.repeat(10)), { 'If-Match': '*' })).status, 400);
});

test('scrittura condizionata: ETag vecchio -> 412, ETag giusto -> salva e tiene la versione precedente', async () => {
  const etag = (await fetch(`${base}/vault/prova.kdbx`, { method: 'HEAD' })).headers.get('etag');
  const ok = await put('prova.kdbx', changed(), { 'If-Match': etag });
  assert.equal(ok.status, 200);
  const { etag: newEtag } = await ok.json();
  assert.notEqual(newEtag, etag);
  const stale = await put('prova.kdbx', demo, { 'If-Match': etag });
  assert.equal(stale.status, 412);
  assert.equal((await stale.json()).etag, newEtag);
  const versions = await readdir(join(vault, '.versioni', 'prova'));
  assert.equal(versions.length, 1);
  assert.equal((await readFile(join(vault, '.versioni', 'prova', versions[0]))).equals(demo), true);
  assert.equal((await readFile(join(vault, 'prova.kdbx'))).equals(changed()), true);
});

test('versioni: ne tiene al massimo KEEP_VERSIONS', async () => {
  for (let i = 0; i < 3; i++) {
    const etag = (await fetch(`${base}/vault/prova.kdbx`, { method: 'HEAD' })).headers.get('etag');
    const b = Buffer.from(demo); b[b.length - 2] = i;
    await new Promise((r) => setTimeout(r, 1100)); // nomi delle versioni al secondo
    assert.equal((await put('prova.kdbx', b, { 'If-Match': etag })).status, 200);
  }
  assert.equal((await readdir(join(vault, '.versioni', 'prova'))).length, 2);
});

test('due salvataggi nello stesso secondo: due versioni distinte', async () => {
  const dir = join(vault, '.versioni', 'prova');
  const before = (await readdir(dir)).length;
  process.env.KEEP_VERSIONS = '50';
  for (let i = 0; i < 2; i++) {
    const etag = (await fetch(`${base}/vault/prova.kdbx`, { method: 'HEAD' })).headers.get('etag');
    const b = Buffer.from(demo); b[b.length - 4] = 10 + i;
    assert.equal((await put('prova.kdbx', b, { 'If-Match': etag })).status, 200);
  }
  assert.equal((await readdir(dir)).length, before + 2);
});

test('archivio nuovo con If-None-Match: *', async () => {
  assert.equal((await put('nuovo.kdbx', demo, { 'If-None-Match': '*' })).status, 201);
  assert.equal((await put('nuovo.kdbx', demo, { 'If-None-Match': '*' })).status, 412);
});

test('scritture concorrenti con lo stesso ETag: ne passa una sola', async () => {
  const etag = (await fetch(`${base}/vault/prova.kdbx`, { method: 'HEAD' })).headers.get('etag');
  const a = Buffer.from(demo); a[a.length - 3] = 1;
  const b = Buffer.from(demo); b[b.length - 3] = 2;
  const res = await Promise.all([put('prova.kdbx', a, { 'If-Match': etag }), put('prova.kdbx', b, { 'If-Match': etag })]);
  assert.deepEqual(res.map((r) => r.status).sort(), [200, 412]);
});

test('file statici e ritorno a index.html', async () => {
  assert.equal((await fetch(`${base}/qualcosa`)).status, 200);
  assert.equal((await fetch(`${base}/../../etc/passwd`)).status, 200); // normalizzato: torna index.html, mai file fuori
  assert.match(await (await fetch(`${base}/%2e%2e/%2e%2e/etc/passwd`)).text(), /<title>t<\/title>|Non trovato/);
});
