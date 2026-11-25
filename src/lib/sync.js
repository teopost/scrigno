// Lettura e scrittura degli archivi sul server. Il file viaggia sempre cifrato.
// Scrittura condizionata: se nel frattempo un altro dispositivo ha salvato (412), si scarica la versione nuova,
// la si unisce alla propria con il merge di kdbxweb (vince la modifica più recente, voce per voce) e si riprova.
import kdbxweb from 'kdbxweb';

const VAULT = './vault/';

export async function fetchVault(name) {
  const r = await fetch(VAULT + encodeURIComponent(name), { cache: 'no-store' });
  if (!r.ok) throw new Error(`Impossibile leggere ${name} dal server (errore ${r.status})`);
  return { data: await r.arrayBuffer(), etag: r.headers.get('ETag'), mtime: r.headers.get('Last-Modified') };
}

async function put(name, data, etag) {
  return fetch(VAULT + encodeURIComponent(name), {
    method: 'PUT',
    body: data,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/octet-stream', 'X-Scrigno': '1', ...(etag ? { 'If-Match': etag } : { 'If-None-Match': '*' }) }
  });
}

async function errorText(r) {
  try { const j = await r.clone().json(); return j.error || r.statusText; } catch { return (await r.text()) || r.statusText; }
}

/**
 * Salva l'archivio sul server.
 * @param {kdbxweb.Kdbx} db
 * @param {{name: string, etag: string|null}} source aggiornato con il nuovo ETag
 * @param {(fn: Function) => Function} [load] per i test: come aprire il file remoto
 * @returns {Promise<{merged: boolean}>}
 */
export async function pushVault(db, source) {
  let r = await put(source.name, await db.save(), source.etag);
  let merged = false;
  if (r.status === 412) {
    const remote = await fetchVault(source.name);
    const remoteDb = await kdbxweb.Kdbx.load(remote.data, db.credentials);
    db.merge(remoteDb);
    merged = true;
    r = await put(source.name, await db.save(), remote.etag);
  }
  if (!r.ok) throw new Error(`Salvataggio non riuscito: ${await errorText(r)} (errore ${r.status})`);
  const j = await r.json();
  source.etag = j.etag;
  source.mtime = j.mtime;
  db.removeLocalEditState();
  return { merged };
}
