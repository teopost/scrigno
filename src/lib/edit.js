// Modifica dell'archivio: voci, gruppi, allegati. Lavora sugli oggetti kdbxweb (refs restituiti da mapDatabase).
// Ogni modifica a una voce esistente salva prima la versione precedente nella cronologia della voce,
// come fa KeePassXC, così si può sempre tornare indietro.
import kdbxweb from 'kdbxweb';
import { OTP_FIELDS, FAVORITE_TAGS, reveal } from './kdbx.js';
import { parseOtp, otpUri, base32Decode } from './totp.js';
import { isPasskeyField, parsePasskeyFile, writePasskey, clearPasskey, passkeyOf, PASSKEY_TAG } from './passkey.js';

const STANDARD = new Set(['Title', 'UserName', 'Password', 'URL', 'Notes']);
const P = (s) => kdbxweb.ProtectedValue.fromString(s);

/** Dati del modulo di modifica per una voce (o vuoti per una voce nuova). */
export function entryForm(entry, defaultGroupId) {
  if (!entry) {
    return { title: '', username: '', password: '', url: '', notes: '', tags: [], favorite: false, custom: [], otp: '', originalOtp: '', groupId: defaultGroupId, attachments: [], ...NO_PASSKEY };
  }
  const otp = entry.otpRaw || (entry.otp && !entry.otp.error ? otpUri(entry.otp, entry.title) : '');
  return {
    title: entry.title === '(senza titolo)' ? '' : entry.title,
    username: entry.username,
    password: reveal(entry.password),
    url: entry.url,
    notes: entry.notes,
    tags: [...entry.tags],
    favorite: entry.favorite,
    custom: entry.custom.map((c) => ({ key: c.key, value: reveal(c.value), protected: c.protected })),
    otp,
    originalOtp: otp,
    groupId: entry.groupId,
    attachments: [...entry.attachments],
    passkey: entry.passkey ? passkeySummary(entry.passkey) : null,
    passkeyAction: 'keep',
    passkeyFile: ''
  };
}

// passkeyAction: keep (lascia com'è) | remove (toglie) | import (sostituisce con passkeyFile, il contenuto del .passkey)
const NO_PASSKEY = { passkey: null, passkeyAction: 'keep', passkeyFile: '' };

/** Dati della passkey visibili nel modulo (mai la chiave privata). */
export function passkeySummary(pk) {
  return { relyingParty: pk.relyingParty, username: pk.username, credentialId: pk.credentialId, algorithm: pk.algorithm };
}

/** Controlla il modulo: restituisce un messaggio di errore o null. */
export function validateForm(form) {
  if (!form.title.trim()) return 'Il titolo è obbligatorio.';
  const keys = form.custom.map((c) => c.key.trim()).filter(Boolean);
  if (keys.some((k) => STANDARD.has(k) || OTP_FIELDS.has(k) || isPasskeyField(k))) return 'Un campo personalizzato usa un nome riservato.';
  if (new Set(keys).size !== keys.length) return 'Due campi personalizzati hanno lo stesso nome.';
  if (form.otp.trim() && normalizeOtp(form.otp, form.title) === null) return 'Codice 2FA non valido: incolla il link otpauth:// o il segreto.';
  if (form.passkeyAction === 'import') {
    try { parsePasskeyFile(form.passkeyFile); } catch (e) { return e.message; }
  }
  return null;
}

/** Accetta un URI otpauth:// o un segreto base32 e restituisce l'URI da salvare (null se non valido). */
export function normalizeOtp(input, title) {
  const raw = input.trim();
  if (!raw) return '';
  if (raw.startsWith('otpauth://')) {
    const cfg = parseOtp({ otp: raw });
    return cfg && !cfg.error ? raw : null;
  }
  try {
    const secret = base32Decode(raw);
    if (secret.length < 5) return null;
    return otpUri({ secret, period: 30, digits: 6, algorithm: 'SHA-1' }, title || 'Scrigno');
  } catch {
    return null;
  }
}

/**
 * Applica il modulo all'archivio. id null = voce nuova.
 * @param {{add: {name: string, data: ArrayBuffer}[]}} files allegati nuovi
 * @returns {Promise<string>} id della voce
 */
export async function saveEntry(db, refs, id, form, files = { add: [] }) {
  // la passkey si legge prima di toccare la voce: un file non valido non deve lasciarla a metà
  const imported = form.passkeyAction === 'import' ? parsePasskeyFile(form.passkeyFile).passkey : null;
  const group = refs.groups.get(form.groupId) || db.getDefaultGroup();
  let e;
  if (id) {
    e = refs.entries.get(id);
    if (!e) throw new Error('Voce non trovata');
    e.pushHistory();
  } else {
    e = db.createEntry(group);
  }
  const f = e.fields;
  f.set('Title', form.title.trim());
  f.set('UserName', form.username);
  f.set('Password', P(form.password));
  f.set('URL', form.url.trim());
  f.set('Notes', form.notes);

  // campi personalizzati: si riscrivono tutti
  for (const k of [...f.keys()]) if (!STANDARD.has(k) && !OTP_FIELDS.has(k) && !isPasskeyField(k)) f.delete(k);
  for (const c of form.custom) {
    const key = c.key.trim();
    if (key) f.set(key, c.protected ? P(c.value) : c.value);
  }

  // 2FA: si tocca solo se cambiato (altrimenti restano i campi originali, anche nei formati di altri plugin)
  if (form.otp.trim() !== form.originalOtp.trim()) {
    for (const k of OTP_FIELDS) f.delete(k);
    const uri = normalizeOtp(form.otp, form.title);
    if (uri) f.set('otp', P(uri));
  }

  // etichette, con i preferiti come etichetta "Preferiti"
  const tags = form.tags.map((t) => t.trim()).filter((t) => t && !FAVORITE_TAGS.has(t.toLowerCase()));
  const keptFav = (e.tags || []).filter((t) => FAVORITE_TAGS.has(t.toLowerCase()));
  const isPkTag = (t) => t.toLowerCase() === PASSKEY_TAG.toLowerCase();
  const keptPk = (e.tags || []).filter(isPkTag);
  if (form.favorite) tags.push(keptFav[0] || 'Preferiti');
  // l'etichetta Passkey non è nel modulo (l'app la nasconde): resta finché la voce ha la passkey
  e.tags = [...new Set(tags)];
  if (passkeyOf(f) && keptPk.length && !e.tags.some(isPkTag)) e.tags = [...e.tags, keptPk[0]];

  // passkey
  if (imported) writePasskey(e, imported);
  else if (form.passkeyAction === 'remove') clearPasskey(e);

  // allegati: rimossi quelli non più nel modulo, aggiunti i nuovi
  for (const name of [...e.binaries.keys()]) if (!form.attachments.includes(name)) e.binaries.delete(name);
  for (const a of files.add) e.binaries.set(uniqueName(a.name, e.binaries), await db.createBinary(a.data));

  e.times.update();
  if (e.parentGroup !== group) db.move(e, group);
  return e.uuid.id;
}

function uniqueName(name, map) {
  if (!map.has(name)) return name;
  const dot = name.lastIndexOf('.');
  const [b, x] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let i = 2; ; i++) if (!map.has(`${b} (${i})${x}`)) return `${b} (${i})${x}`;
}

/** Sposta la voce nel cestino (come KeePassXC: si può recuperare). */
export function deleteEntry(db, refs, id) {
  const e = refs.entries.get(id);
  if (!e) return;
  if (!db.meta.recycleBinUuid || !db.getGroup(db.meta.recycleBinUuid)) db.createRecycleBin();
  db.remove(e);
}

/** Crea un gruppo dentro parentId (o nella radice). */
export function createGroup(db, refs, name, parentId) {
  const parent = refs.groups.get(parentId) || db.getDefaultGroup();
  return db.createGroup(parent, name.trim()).uuid.id;
}

/** Contenuto di un allegato. */
export function attachmentData(refs, id, name) {
  const e = refs.entries.get(id);
  const b = e && e.binaries.get(name);
  if (!b) return null;
  const v = b.value !== undefined && b.hash !== undefined ? b.value : b;
  if (v instanceof kdbxweb.ProtectedValue) return v.getBinary();
  return v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer || v);
}

/**
 * Sposta una voce in un altro gruppo (trascinamento). kdbxweb aggiorna la data di spostamento (LocationChanged),
 * che il merge usa per decidere dove sta la voce se due dispositivi la spostano in posti diversi.
 * @returns {boolean} false se la voce era già lì
 */
export function moveEntry(db, refs, id, groupId) {
  const e = refs.entries.get(id);
  const group = refs.groups.get(groupId);
  if (!e || !group || e.parentGroup === group) return false;
  db.move(e, group);
  return true;
}
