// Server di Scrigno: file statici dell'app + archivi .kdbx nella cartella vault.
// Solo moduli standard di Node, nessuna dipendenza. Il server non decifra mai niente: riceve e consegna
// file cifrati. Le scritture sono condizionate (If-Match con ETag), atomiche (file temporaneo + rename)
// e precedute da una copia della versione precedente in vault/.versioni/<archivio>/.
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile, rename, readdir, stat, mkdir, copyFile, unlink, open } from 'node:fs/promises';
import { join, extname, resolve } from 'node:path';

const PORT = Number(process.env.PORT || 8080);
const STATIC_DIR = resolve(process.env.STATIC_DIR || './dist');
const VAULT_DIR = resolve(process.env.VAULT_DIR || './vault');
const MAX_BYTES = Number(process.env.MAX_BYTES || 64 * 1024 * 1024);
const READ_ONLY = process.env.READ_ONLY === '1';

const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'";
const SECURITY = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin'
};
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
  '.kdbx': 'application/octet-stream', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon'
};
// firma dei file KeePass 2.x: 03 D9 A2 9A 67 FB 4B B5
const KDBX_SIG = Buffer.from([0x03, 0xd9, 0xa2, 0x9a, 0x67, 0xfb, 0x4b, 0xb5]);
// nomi ammessi: niente percorsi, niente file nascosti
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.()\-]{0,120}\.kdbx$/u;

const etagOf = (buf) => '"' + createHash('sha256').update(buf).digest('hex').slice(0, 32) + '"';

function send(res, status, body = '', headers = {}) {
  const b = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    ...SECURITY,
    'Content-Type': typeof body === 'object' && !Buffer.isBuffer(body) ? 'application/json' : 'text/plain; charset=utf-8',
    ...headers
  });
  res.end(b);
}

// una scrittura alla volta per archivio
const locks = new Map();
async function withLock(key, fn) {
  const prev = locks.get(key) || Promise.resolve();
  let release;
  const next = new Promise((r) => (release = r));
  locks.set(key, prev.then(() => next));
  await prev;
  try { return await fn(); } finally { release(); if (locks.get(key) === next) locks.delete(key); }
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BYTES) throw Object.assign(new Error('File troppo grande'), { status: 413 });
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

async function listVault() {
  const out = [];
  for (const name of await readdir(VAULT_DIR).catch(() => [])) {
    if (!NAME_RE.test(name)) continue;
    const p = join(VAULT_DIR, name);
    const st = await stat(p).catch(() => null);
    if (!st || !st.isFile()) continue;
    out.push({ name, type: 'file', size: st.size, mtime: st.mtime.toISOString() });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'it'));
}

async function saveVersion(name, current) {
  const dir = join(VAULT_DIR, '.versioni', name.replace(/\.kdbx$/, ''));
  await mkdir(dir, { recursive: true });
  // nome ordinabile e unico anche per più salvataggi nello stesso secondo
  const stamp = new Date().toISOString().replace(/[:]/g, '').replace('Z', '');
  await writeFile(join(dir, `${stamp}-${randomBytes(3).toString('hex')}.kdbx`), current, { mode: 0o640 });
  const old = (await readdir(dir)).filter((f) => f.endsWith('.kdbx')).sort();
  const keep = Number(process.env.KEEP_VERSIONS || 50);
  for (const f of old.slice(0, Math.max(0, old.length - keep))) await unlink(join(dir, f)).catch(() => {});
}

async function writeAtomic(path, data) {
  const tmp = `${path}.${randomBytes(6).toString('hex')}.tmp`;
  const fh = await open(tmp, 'wx', 0o640);
  try { await fh.writeFile(data); await fh.sync(); } finally { await fh.close(); }
  await rename(tmp, path);
}

async function handleVault(req, res, name) {
  if (name === '') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Metodo non consentito', { Allow: 'GET' });
    return send(res, 200, await listVault(), { 'Cache-Control': 'no-store' });
  }
  try { name = decodeURIComponent(name); } catch { return send(res, 400, 'Nome non valido'); }
  if (!NAME_RE.test(name)) return send(res, 400, 'Nome non valido');
  const path = join(VAULT_DIR, name);

  if (req.method === 'GET' || req.method === 'HEAD') {
    const data = await readFile(path).catch(() => null);
    if (!data) return send(res, 404, 'Archivio non trovato');
    const st = await stat(path);
    return send(res, 200, req.method === 'HEAD' ? '' : data, {
      'Content-Type': TYPES['.kdbx'], 'Cache-Control': 'no-store', ETag: etagOf(data), 'Last-Modified': st.mtime.toUTCString()
    });
  }

  if (req.method === 'PUT') {
    if (READ_ONLY) return send(res, 403, 'Il server è in sola lettura');
    // protezione dalle richieste di altri siti: header personalizzato (impone il preflight CORS, che non concediamo)
    // e, se presente, Origin uguale all'host
    if (req.headers['x-scrigno'] !== '1') return send(res, 403, 'Richiesta non consentita');
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, 'Origine non consentita');
    const ifMatch = req.headers['if-match'];
    const ifNoneMatch = req.headers['if-none-match'];
    if (!ifMatch && ifNoneMatch !== '*') return send(res, 428, 'Serve If-Match (o If-None-Match: * per un archivio nuovo)');

    let body;
    try { body = await readBody(req); } catch (e) { return send(res, e.status || 400, e.message); }
    if (body.length < 64 || !body.subarray(0, 8).equals(KDBX_SIG)) return send(res, 400, 'Il contenuto non è un file KeePass');

    return withLock(name, async () => {
      const current = await readFile(path).catch(() => null);
      if (ifNoneMatch === '*' && current) return send(res, 412, { error: 'Esiste già un archivio con questo nome' });
      if (ifMatch) {
        if (!current) return send(res, 412, { error: "L'archivio non esiste più" });
        const cur = etagOf(current);
        if (ifMatch !== '*' && ifMatch !== cur) return send(res, 412, { error: 'Archivio modificato da un altro dispositivo', etag: cur });
      }
      if (current) await saveVersion(name, current);
      await writeAtomic(path, body);
      const st = await stat(path);
      console.log(`${new Date().toISOString()} salvato ${name} (${body.length} byte)`);
      return send(res, current ? 200 : 201, { etag: etagOf(body), mtime: st.mtime.toISOString(), size: body.length }, { ETag: etagOf(body) });
    });
  }
  return send(res, 405, 'Metodo non consentito', { Allow: 'GET, HEAD, PUT' });
}

async function handleStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Metodo non consentito');
  let rel = pathname === '/' ? '/index.html' : pathname;
  let file = resolve(join(STATIC_DIR, rel));
  if (!file.startsWith(STATIC_DIR + '/')) return send(res, 404, 'Non trovato');
  let data = await readFile(file).catch(() => null);
  if (!data) { // applicazione a pagina singola
    file = join(STATIC_DIR, 'index.html');
    data = await readFile(file);
  }
  const ext = extname(file);
  const cache = rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
  const extra = rel === '/sw.js' ? { 'Service-Worker-Allowed': './' } : {};
  return send(res, 200, req.method === 'HEAD' ? '' : data, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': cache, ...extra });
}

export function makeServer() {
  return createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://x');
      if (pathname === '/healthz') return send(res, 200, 'ok\n');
      if (pathname === '/vault' || pathname.startsWith('/vault/')) return await handleVault(req, res, pathname.slice('/vault/'.length));
      return await handleStatic(req, res, pathname);
    } catch (e) {
      console.error(e);
      if (!res.headersSent) send(res, 500, 'Errore interno');
      else res.end();
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  makeServer().listen(PORT, () => console.log(`Scrigno in ascolto sulla porta ${PORT} (vault: ${VAULT_DIR}${READ_ONLY ? ', sola lettura' : ''})`));
}
