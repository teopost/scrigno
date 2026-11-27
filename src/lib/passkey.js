// Passkey nel formato di KeePassXC (2.7.7+, lo usano anche Strongbox e KeePassDX): attributi KPEX_PASSKEY_* nella voce
// e file .passkey (JSON) per esportarle e importarle.
// Scrigno è una pagina web: non può firmare gli accessi agli altri siti (lo fa l'estensione del browser di KeePassXC).
// Qui le passkey si vedono, si spostano tra archivi e programmi, si tolgono, e restano intatte quando si modifica la voce.
import kdbxweb from 'kdbxweb';

export const PASSKEY_PREFIX = 'KPEX_PASSKEY_';
export const PK = {
  username: 'KPEX_PASSKEY_USERNAME',
  credentialId: 'KPEX_PASSKEY_CREDENTIAL_ID',
  legacyCredentialId: 'KPEX_PASSKEY_GENERATED_USER_ID', // KeePassXC 2.7.6
  privateKey: 'KPEX_PASSKEY_PRIVATE_KEY_PEM',
  relyingParty: 'KPEX_PASSKEY_RELYING_PARTY',
  userHandle: 'KPEX_PASSKEY_USER_HANDLE'
};
export const PASSKEY_TAG = 'Passkey';

export const isPasskeyField = (key) => key.startsWith(PASSKEY_PREFIX);
const text = (v) => (v == null ? '' : v instanceof kdbxweb.ProtectedValue ? v.getText() : String(v));

/**
 * Passkey contenuta nei campi di una voce, o null.
 * La chiave privata e lo user handle restano ProtectedValue: si decifrano solo per l'esportazione.
 */
export function passkeyOf(fields) {
  const rp = text(fields.get(PK.relyingParty));
  const key = fields.get(PK.privateKey);
  if (!rp || !text(key)) return null;
  return {
    relyingParty: rp,
    username: text(fields.get(PK.username)),
    credentialId: text(fields.get(PK.credentialId)) || text(fields.get(PK.legacyCredentialId)),
    userHandle: fields.get(PK.userHandle) ?? null,
    privateKey: key,
    algorithm: keyAlgorithm(text(key))
  };
}

/** Contenuto di un file .passkey (stessi nomi e ordine di KeePassXC). */
export function exportPasskey(pk, url) {
  return JSON.stringify({
    relyingParty: pk.relyingParty,
    url: url || 'https://' + pk.relyingParty,
    username: pk.username,
    credentialId: pk.credentialId,
    userHandle: text(pk.userHandle),
    privateKey: text(pk.privateKey)
  }, null, 2);
}

/** Nome del file da scaricare: relyingParty-username.passkey, senza caratteri problematici. */
export function passkeyFileName(pk) {
  const base = [pk.relyingParty, pk.username].filter(Boolean).join('-').replace(/[^\p{L}\p{N}._@-]+/gu, '_');
  return (base || 'passkey') + '.passkey';
}

/**
 * Legge un file .passkey. Restituisce { passkey, url } oppure lancia un errore leggibile.
 * Come KeePassXC richiede tutti i campi; la chiave deve essere un PEM PKCS#8.
 */
export function parsePasskeyFile(content) {
  let o;
  try {
    o = JSON.parse(content);
  } catch {
    throw new Error('Il file non è un .passkey valido (JSON non leggibile).');
  }
  if (!o || typeof o !== 'object') throw new Error('Il file non è un .passkey valido.');
  const str = (k) => (typeof o[k] === 'string' ? o[k].trim() : '');
  const missing = ['relyingParty', 'username', 'credentialId', 'userHandle', 'privateKey'].filter((k) => !str(k));
  if (missing.length) throw new Error('Nel file .passkey mancano: ' + missing.join(', ') + '.');
  const rp = str('relyingParty');
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(rp)) throw new Error('Sito della passkey non valido: ' + rp);
  if (!/^[A-Za-z0-9_-]+=*$/.test(str('credentialId'))) throw new Error('Identificativo della passkey non valido.');
  const pem = str('privateKey').replace(/\r\n/g, '\n');
  if (!pemBody(pem)) throw new Error('La chiave privata non è nel formato PEM atteso (BEGIN PRIVATE KEY).');
  return {
    url: str('url'),
    passkey: {
      relyingParty: rp,
      username: str('username'),
      credentialId: str('credentialId'),
      userHandle: kdbxweb.ProtectedValue.fromString(str('userHandle')),
      privateKey: kdbxweb.ProtectedValue.fromString(pem),
      algorithm: keyAlgorithm(pem)
    }
  };
}

/** Scrive la passkey nella voce (come KeePassXC: chiave privata e user handle protetti, etichetta Passkey). */
export function writePasskey(entry, pk) {
  const f = entry.fields;
  for (const k of [...f.keys()]) if (isPasskeyField(k)) f.delete(k);
  f.set(PK.username, pk.username);
  f.set(PK.credentialId, pk.credentialId);
  f.set(PK.privateKey, pk.privateKey instanceof kdbxweb.ProtectedValue ? pk.privateKey : kdbxweb.ProtectedValue.fromString(text(pk.privateKey)));
  f.set(PK.relyingParty, pk.relyingParty);
  f.set(PK.userHandle, pk.userHandle instanceof kdbxweb.ProtectedValue ? pk.userHandle : kdbxweb.ProtectedValue.fromString(text(pk.userHandle)));
  const tags = entry.tags || [];
  if (!tags.some((t) => t.toLowerCase() === PASSKEY_TAG.toLowerCase())) entry.tags = [...tags, PASSKEY_TAG];
}

/** Toglie la passkey dalla voce (la versione precedente resta nella cronologia, la gestisce saveEntry). */
export function clearPasskey(entry) {
  const f = entry.fields;
  for (const k of [...f.keys()]) if (isPasskeyField(k)) f.delete(k);
  entry.tags = (entry.tags || []).filter((t) => t.toLowerCase() !== PASSKEY_TAG.toLowerCase());
}

function pemBody(pem) {
  const m = /^-----BEGIN PRIVATE KEY-----\n?([A-Za-z0-9+/=\s]+)-----END PRIVATE KEY-----\s*$/.exec(pem);
  if (!m) return null;
  try {
    const der = Uint8Array.from(atob(m[1].replace(/\s+/g, '')), (c) => c.charCodeAt(0));
    return der.length > 16 && der[0] === 0x30 ? der : null;
  } catch {
    return null;
  }
}

// OID dell'algoritmo nella struttura PKCS#8: basta cercarne i byte, non serve un parser ASN.1 completo
const OIDS = [
  ['ES256', [0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01]], // id-ecPublicKey (KeePassXC usa P-256)
  ['EdDSA', [0x2b, 0x65, 0x70]], // Ed25519
  ['RS256', [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01]] // rsaEncryption
];
function keyAlgorithm(pem) {
  const der = pemBody(pem.replace(/\r\n/g, '\n').trim());
  if (!der) return '';
  const head = der.subarray(0, 40);
  for (const [name, oid] of OIDS) {
    outer: for (let i = 0; i + oid.length <= head.length; i++) {
      for (let j = 0; j < oid.length; j++) if (head[i + j] !== oid[j]) continue outer;
      return name;
    }
  }
  return '';
}
