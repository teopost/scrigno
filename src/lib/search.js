// Ricerca istantanea: tutte le parole cercate devono comparire (senza badare a maiuscole e accenti)
// in titolo, utente, indirizzo, etichette, gruppo, note o sito della passkey. I risultati con la parola nel titolo vengono prima.

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
// versione senza punteggiatura: "wifi" trova "Wi-Fi", "nas1" trova "NAS-1"
const squash = (s) => s.replace(/[^\p{L}\p{N}\s]/gu, '');

export function indexEntries(entries) {
  for (const e of entries) {
    e.searchTitle = norm(e.title);
    const all = norm([e.title, e.username, e.url, e.tags.join(' '), e.groupPath.join(' '), e.notes, e.passkey ? 'passkey ' + e.passkey.relyingParty + ' ' + e.passkey.username : ''].join('\n'));
    e.searchAll = all + '\n' + squash(all);
    e.searchTitle += '\n' + squash(e.searchTitle);
  }
  return entries;
}

export function search(entries, query) {
  const tokens = norm(query).split(/\s+/).filter(Boolean);
  if (!tokens.length) return entries;
  const hits = entries.filter((e) => tokens.every((t) => e.searchAll.includes(t)));
  const score = (e) => (e.searchTitle.startsWith(tokens[0]) ? 0 : tokens.every((t) => e.searchTitle.includes(t)) ? 1 : 2);
  return hits.map((e) => [score(e), e]).sort((a, b) => a[0] - b[0]).map(([, e]) => e);
}

/** Dominio leggibile da un indirizzo, per sottotitoli e colori. */
export function hostOf(url) {
  if (!url) return '';
  try {
    return new URL(url.includes('://') ? url : 'https://' + url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Solo gli indirizzi http/https si aprono come link (mai javascript: o simili). */
export function safeHref(url) {
  if (!url) return null;
  try {
    const u = new URL(url.includes('://') ? url : 'https://' + url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}
