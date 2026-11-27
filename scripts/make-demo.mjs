// Genera un archivio KeePass di PROVA (password: "demo") con voci finte, per sviluppo e test.
// Uso: node scripts/make-demo.mjs public/demo.kdbx
import { writeFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import kdbxweb from 'kdbxweb';
import { initArgon2 } from '../src/lib/kdbx.js';
import { writePasskey } from '../src/lib/passkey.js';

const out = process.argv[2] || 'public/demo.kdbx';
initArgon2();

const P = (s) => kdbxweb.ProtectedValue.fromString(s);
const db = kdbxweb.Kdbx.create(new kdbxweb.Credentials(P('demo')), 'Archivio di prova');
// Argon2id come KeePassXC: 64 MiB, 2 iterazioni, 2 thread (lo sblocco richiede un tempo realistico)
db.setKdf(kdbxweb.Consts.KdfId.Argon2id);
const VT = kdbxweb.VarDictionary.ValueType;
db.header.kdfParameters.set('M', VT.UInt64, kdbxweb.Int64.from(64 * 1024 * 1024));
db.header.kdfParameters.set('I', VT.UInt64, kdbxweb.Int64.from(2));
db.header.kdfParameters.set('P', VT.UInt32, 2);

const root = db.getDefaultGroup();
root.name = 'Archivio di prova';
const g = {};
for (const name of ['Banche', 'Email', 'Social', 'Lavoro', 'Casa']) g[name] = db.createGroup(root, name);
g.Server = db.createGroup(g.Lavoro, 'Server');

function add(group, f) {
  const e = db.createEntry(group);
  e.fields.set('Title', f.title);
  if (f.user) e.fields.set('UserName', f.user);
  e.fields.set('Password', P(f.pass || ''));
  if (f.url) e.fields.set('URL', f.url);
  if (f.notes) e.fields.set('Notes', f.notes);
  if (f.otp) e.fields.set('otp', P(f.otp));
  for (const [k, v, prot] of f.custom || []) e.fields.set(k, prot ? P(v) : v);
  if (f.tags) e.tags = f.tags;
  return e;
}

const otp = (label) => `otpauth://totp/${encodeURIComponent(label)}?secret=JBSWY3DPEHPK3PXP&period=30&digits=6&issuer=Demo`;

add(g.Banche, { title: 'Banca Esempio', user: 'mario.rossi', pass: 'Qx7!vR2#pLm9@Tz', url: 'https://banca.example', otp: otp('Banca Esempio'),
  tags: ['Preferiti', 'finanza'], custom: [['Codice cliente', '00123456'], ['PIN dispositivo', '48213', true]],
  notes: 'Numero verde assistenza: 800 000 000\nLa chiavetta fisica sta nel cassetto della scrivania.' });
add(g.Banche, { title: 'Carta di credito', user: '', pass: '', tags: ['finanza'],
  custom: [['Numero', '4000 1234 5678 9010', true], ['Scadenza', '09/29'], ['CVV', '123', true]] });
add(g.Email, { title: 'Posta personale', user: 'mario.rossi@posta.example', pass: 'correct-horse-battery-staple', url: 'https://posta.example',
  otp: otp('Posta personale'), tags: ['Preferiti'] });
add(g.Email, { title: 'Posta lavoro', user: 'm.rossi@azienda.example', pass: 'Lavoro#2026!', url: 'https://mail.azienda.example', tags: ['lavoro'] });
const fotogram = add(g.Social, { title: 'Fotogram', user: 'mariorossi', pass: 'sole-mare-123', url: 'https://fotogram.example' });
// passkey di prova (ECDSA P-256 come KeePassXC), con chiave generata qui: non vale per nessun sito vero
const kp = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
const der = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64');
const rnd = () => Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString('base64url');
writePasskey(fotogram, {
  relyingParty: 'fotogram.example', username: 'mariorossi', credentialId: rnd(), userHandle: rnd(),
  privateKey: '-----BEGIN PRIVATE KEY-----\n' + der.match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n'
});
add(g.Social, { title: 'Forum chitarristi', user: 'mario_plays', pass: 'Fender1965', url: 'https://forum.chitarre.example', tags: ['musica'] });
add(g.Lavoro, { title: 'Gestionale', user: 'mrossi', pass: 'G3st!onale', url: 'https://gestionale.azienda.example', tags: ['lavoro'] });
add(g.Server, { title: 'Server di casa (SSH)', user: 'mario', pass: 'esempio-non-reale', url: 'ssh://192.168.1.10', tags: ['lavoro', 'server'],
  notes: 'Accesso solo con chiave. Password di riserva per la console fisica.' });
add(g.Server, { title: 'Router di casa', user: 'admin', pass: 'Rtr-9xK2-pQ7m', url: 'http://192.168.1.1', tags: ['casa'] });
add(g.Casa, { title: 'Wi-Fi di casa', user: '', pass: 'una-password-wifi-lunga', tags: ['casa', 'Preferiti'], custom: [['SSID', 'CasaRossi']] });
add(g.Casa, { title: 'Allarme', user: '', pass: '', custom: [['Codice', '7391', true]], tags: ['casa'] });
const withFile = add(root, { title: 'Codici di recupero', notes: 'Codici di emergenza stampati e conservati qui.', tags: ['finanza'] });
withFile.binaries.set('codici-recupero.txt', P('1111-2222\n3333-4444\n5555-6666'));

// una voce nel cestino: non deve comparire nell'app
db.createRecycleBin();
const old = add(g.Social, { title: 'Vecchio account cancellato', user: 'x', pass: 'x' });
db.remove(old);

const buf = await db.save();
writeFileSync(out, Buffer.from(buf));
console.log(`Scritto ${out} (${buf.byteLength} byte), password: demo`);
