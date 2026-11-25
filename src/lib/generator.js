// Generatore di password con crypto.getRandomValues (campionamento senza distorsioni) e stima della robustezza.

const SETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!#$%&*+-=?@^_.:;~'
};
const AMBIGUOUS = /[Il1O0o]/g;

function randomInt(max) {
  // rifiuta i valori oltre il multiplo più grande di max: distribuzione uniforme
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % max;
}

export const DEFAULTS = { length: 20, lower: true, upper: true, digits: true, symbols: true, avoidAmbiguous: true };

export function generatePassword(opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const sets = Object.keys(SETS).filter((k) => o[k]).map((k) => (o.avoidAmbiguous ? SETS[k].replace(AMBIGUOUS, '') : SETS[k]));
  if (!sets.length) sets.push(SETS.lower);
  const length = Math.max(sets.length, Math.min(128, o.length | 0));
  const all = sets.join('');
  // almeno un carattere per ogni gruppo scelto, poi il resto a caso, poi mescolati (Fisher-Yates)
  const chars = sets.map((s) => s[randomInt(s.length)]);
  while (chars.length < length) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/** Stima della robustezza in bit (alfabeto usato x lunghezza, con penalità per ripetizioni e sequenze). */
export function strength(pw) {
  if (!pw) return { bits: 0, level: 0, label: '' };
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/[0-9]/.test(pw)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 20;
  const unique = new Set(pw).size;
  const effective = Math.min(pw.length, unique * 1.5 + 1);
  let bits = Math.log2(pool) * effective;
  if (/(.)\1{2,}/.test(pw) || /(0123|1234|2345|3456|4567|5678|6789|abcd|qwer|asdf|password)/i.test(pw)) bits *= 0.7;
  bits = Math.round(bits);
  const level = bits < 35 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  return { bits, level, label: ['', 'Debole', 'Discreta', 'Buona', 'Ottima'][level] };
}
