// Codici TOTP (RFC 6238) calcolati con WebCrypto. Supporta i formati di KeePassXC (campo "otp" con URI
// otpauth://), del plugin KeeOtp/KeeTrayTOTP ("TOTP Seed" + "TOTP Settings") e di KeePass 2.47+ ("TimeOtp-*").

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Decode(input) {
  const clean = String(input).toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error('Segreto TOTP non valido');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function base32Encode(bytes) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

/** URI otpauth:// per una configurazione (formato del campo "otp" di KeePassXC). */
export function otpUri(cfg, label = 'Scrigno', issuer = '') {
  const p = new URLSearchParams({ secret: base32Encode(cfg.secret), period: String(cfg.period), digits: String(cfg.digits) });
  const algo = cfg.algorithm.replace('-', '');
  if (algo !== 'SHA1') p.set('algorithm', algo);
  if (cfg.steam) p.set('encoder', 'steam');
  if (issuer) p.set('issuer', issuer);
  return `otpauth://totp/${encodeURIComponent(label)}?${p}`;
}

const hexDecode = (h) => new Uint8Array((h.replace(/\s/g, '').match(/../g) || []).map((b) => parseInt(b, 16)));
const b64Decode = (s) => Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0));
const ALGOS = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' };
// accetta SHA1, SHA-256, HMAC-SHA-512, sha512...
const normAlgo = (a) => ALGOS[String(a || 'SHA1').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^HMAC/, '')] || 'SHA-1';

/**
 * Legge la configurazione TOTP dai campi di una voce. Restituisce null se la voce non ha 2FA
 * o se il segreto non è leggibile (in quel caso {error}).
 * @param {Record<string,string>} fields
 */
export function parseOtp(fields) {
  try {
    if (fields.otp) {
      const raw = fields.otp.trim();
      if (raw.startsWith('otpauth://')) {
        const u = new URL(raw);
        if (u.host !== 'totp') return { error: 'Solo i codici TOTP sono supportati' };
        const p = u.searchParams;
        return make(base32Decode(p.get('secret') || ''), p.get('digits'), p.get('period'), p.get('algorithm'), p.get('encoder'));
      }
      // vecchio formato KeePassXC: "key=...&step=30&size=6"
      const p = new URLSearchParams(raw);
      if (p.get('key')) return make(base32Decode(p.get('key')), p.get('size'), p.get('step'), p.get('otpHashMode'));
      return make(base32Decode(raw));
    }
    if (fields['TOTP Seed']) {
      const [period, digits] = String(fields['TOTP Settings'] || '30;6').split(';');
      return make(base32Decode(fields['TOTP Seed']), digits === 'S' ? 5 : digits, period, null, digits === 'S' ? 'steam' : null);
    }
    const sec = fields['TimeOtp-Secret-Base32'] ? base32Decode(fields['TimeOtp-Secret-Base32'])
      : fields['TimeOtp-Secret-Hex'] ? hexDecode(fields['TimeOtp-Secret-Hex'])
      : fields['TimeOtp-Secret-Base64'] ? b64Decode(fields['TimeOtp-Secret-Base64'])
      : fields['TimeOtp-Secret'] ? new TextEncoder().encode(fields['TimeOtp-Secret'])
      : null;
    if (sec) return make(sec, fields['TimeOtp-Length'], fields['TimeOtp-Period'], fields['TimeOtp-Algorithm']);
    return null;
  } catch (e) {
    return { error: e.message || 'Configurazione TOTP non valida' };
  }
}

function make(secret, digits, period, algorithm, encoder) {
  if (!secret.length) throw new Error('Segreto TOTP vuoto');
  return {
    secret,
    digits: Math.min(10, Math.max(5, parseInt(digits, 10) || 6)),
    period: Math.max(1, parseInt(period, 10) || 30),
    algorithm: normAlgo(algorithm),
    steam: encoder === 'steam'
  };
}

const STEAM = '23456789BCDFGHJKMNPQRTVWXY';

/** Calcola il codice per l'istante dato (millisecondi). */
export async function totpCode(cfg, now = Date.now()) {
  const counter = Math.floor(now / 1000 / cfg.period);
  const msg = new ArrayBuffer(8);
  const view = new DataView(msg);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);
  const key = await crypto.subtle.importKey('raw', cfg.secret, { name: 'HMAC', hash: cfg.algorithm }, false, ['sign']);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const off = h[h.length - 1] & 0x0f;
  let bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  if (cfg.steam) {
    let s = '';
    for (let i = 0; i < 5; i++) { s += STEAM[bin % STEAM.length]; bin = Math.floor(bin / STEAM.length); }
    return s;
  }
  return String(bin % 10 ** cfg.digits).padStart(cfg.digits, '0');
}

/** Secondi rimanenti prima del prossimo codice. */
export const totpRemaining = (cfg, now = Date.now()) => cfg.period - (Math.floor(now / 1000) % cfg.period);
