// Apertura dei file KeePass (.kdbx) e conversione in una struttura comoda per l'interfaccia.
// Tutto avviene nel browser: il file arriva cifrato e la password principale non lascia mai la pagina.
import kdbxweb from 'kdbxweb';
import { argon2d, argon2id } from 'hash-wasm';
import { parseOtp } from './totp.js';
import { isPasskeyField, passkeyOf, PASSKEY_TAG } from './passkey.js';

let argon2Ready = false;

/** Argon2 (KDBX 4) non è in WebCrypto: lo calcola hash-wasm in WebAssembly. */
export function initArgon2() {
  if (argon2Ready) return;
  kdbxweb.CryptoEngine.setArgon2Impl(
    async (password, salt, memory, iterations, length, parallelism, type, version) => {
      if (version !== 0x13) throw new Error('Versione di Argon2 non supportata (0x' + version.toString(16) + ')');
      const fn = type === kdbxweb.CryptoEngine.Argon2TypeArgon2id ? argon2id : argon2d;
      const hash = await fn({
        password: new Uint8Array(password),
        salt: new Uint8Array(salt),
        parallelism,
        iterations,
        memorySize: memory, // kdbxweb passa già i KiB
        hashLength: length,
        outputType: 'binary'
      });
      return hash.buffer.slice(hash.byteOffset, hash.byteOffset + hash.byteLength);
    }
  );
  argon2Ready = true;
}

/** Messaggio leggibile per gli errori di apertura. */
export function describeError(err) {
  const code = err && err.code;
  const E = kdbxweb.Consts.ErrorCodes;
  if (code === E.InvalidKey) return 'Password o file chiave non corretti.';
  if (code === E.BadSignature) return 'Questo non sembra un file KeePass (.kdbx).';
  if (code === E.InvalidVersion) return 'Versione del file KeePass non supportata.';
  if (code === E.FileCorrupt) return 'Il file sembra danneggiato.';
  if (code === E.Unsupported) return 'Il file usa una funzione non ancora supportata.';
  return (err && err.message) || String(err);
}

/**
 * Apre un archivio.
 * @param {ArrayBuffer} data contenuto del file .kdbx
 * @param {string} password password principale (può essere vuota se c'è il file chiave)
 * @param {ArrayBuffer|null} keyFile contenuto del file chiave, opzionale
 */
export async function openDatabase(data, password, keyFile = null) {
  initArgon2();
  const pw = kdbxweb.ProtectedValue.fromString(password || '');
  const creds = new kdbxweb.Credentials(password ? pw : null, keyFile || null);
  return kdbxweb.Kdbx.load(data, creds);
}

// Campi standard di KeePass e campi usati per i codici TOTP: non vanno tra i "campi personalizzati"
const STANDARD = new Set(['Title', 'UserName', 'Password', 'URL', 'Notes']);
export const OTP_FIELDS = new Set([
  'otp', 'TOTP Seed', 'TOTP Settings',
  'TimeOtp-Secret', 'TimeOtp-Secret-Hex', 'TimeOtp-Secret-Base32', 'TimeOtp-Secret-Base64',
  'TimeOtp-Length', 'TimeOtp-Period', 'TimeOtp-Algorithm'
]);
export const FAVORITE_TAGS = new Set(['preferiti', 'preferito', 'favorite', 'favorites', 'favourite', 'starred']);

const text = (v) => (v == null ? '' : v instanceof kdbxweb.ProtectedValue ? v.getText() : String(v));

/**
 * Converte il database in gruppi e voci.
 * I valori protetti (password, campi protetti) restano ProtectedValue: si decifrano solo quando servono.
 */
export function mapDatabase(db) {
  const root = db.getDefaultGroup();
  const recycleId = db.meta.recycleBinUuid && db.meta.recycleBinUuid.id;
  const groups = [];
  const entries = [];
  // riferimenti agli oggetti kdbxweb, per la modifica (non reattivi)
  const refs = { entries: new Map(), groups: new Map([[root.uuid.id, root]]) };

  const walk = (group, path, depth) => {
    if (recycleId && group.uuid.id === recycleId) return; // il cestino non si mostra
    const isRoot = group === root;
    const myPath = isRoot ? [] : [...path, group.name || 'Senza nome'];
    const g = { id: group.uuid.id, name: group.name || 'Senza nome', path: myPath, depth, count: 0 };
    if (!isRoot) groups.push(g);
    refs.groups.set(g.id, group);
    for (const e of group.entries) {
      refs.entries.set(e.uuid.id, e);
      entries.push(mapEntry(e, isRoot ? null : g, myPath));
      if (!isRoot) g.count++;
    }
    for (const sub of group.groups) walk(sub, myPath, isRoot ? 0 : depth + 1);
  };
  walk(root, [], 0);

  // conteggi cumulativi: un gruppo include le voci dei sottogruppi
  for (const g of groups) {
    g.total = entries.filter((e) => e.groupPath.length >= g.path.length && g.path.every((p, i) => e.groupPath[i] === p)).length;
  }

  const tagSet = new Map();
  for (const e of entries) for (const t of e.tags) tagSet.set(t, (tagSet.get(t) || 0) + 1);
  const tags = [...tagSet.entries()]
    .filter(([t]) => !FAVORITE_TAGS.has(t.toLowerCase()))
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, 'it'));

  entries.sort((a, b) => a.title.localeCompare(b.title, 'it', { sensitivity: 'base' }));
  return { name: db.meta.name || '', groups, entries, tags, refs, rootId: root.uuid.id };
}

function mapEntry(e, group, groupPath) {
  const f = e.fields;
  const custom = [];
  for (const [key, value] of f) {
    if (STANDARD.has(key) || OTP_FIELDS.has(key) || isPasskeyField(key)) continue;
    custom.push({ key, protected: value instanceof kdbxweb.ProtectedValue, value });
  }
  custom.sort((a, b) => a.key.localeCompare(b.key, 'it'));

  const otpFields = Object.fromEntries([...f].filter(([k]) => OTP_FIELDS.has(k)).map(([k, v]) => [k, text(v)]));
  const otp = parseOtp(otpFields);
  const passkey = passkeyOf(f);
  // l'etichetta Passkey messa da KeePassXC non serve: c'è il filtro apposta
  const tags = (e.tags || []).map((t) => t.trim()).filter((t) => t && !(passkey && t.toLowerCase() === PASSKEY_TAG.toLowerCase()));
  const password = f.get('Password');
  const times = e.times || {};

  return {
    id: e.uuid.id,
    title: text(f.get('Title')) || '(senza titolo)',
    username: text(f.get('UserName')),
    url: text(f.get('URL')),
    notes: text(f.get('Notes')),
    password: password instanceof kdbxweb.ProtectedValue ? password : kdbxweb.ProtectedValue.fromString(text(password)),
    hasPassword: text(password).length > 0,
    custom,
    otp,
    otpRaw: otpFields.otp || '',
    passkey,
    tags: tags.filter((t) => !FAVORITE_TAGS.has(t.toLowerCase())),
    favorite: tags.some((t) => FAVORITE_TAGS.has(t.toLowerCase())),
    attachments: [...(e.binaries ? e.binaries.keys() : [])],
    groupId: group ? group.id : null,
    groupPath,
    created: times.creationTime || null,
    modified: times.lastModTime || null,
    expires: times.expires && times.expiryTime ? times.expiryTime : null
  };
}

/** Rende leggibile un valore protetto, solo quando l'utente lo chiede. */
export const reveal = (v) => text(v);
