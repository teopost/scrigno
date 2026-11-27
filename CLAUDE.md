# Regole del progetto Scrigno

- È un password manager: la sicurezza viene prima delle funzioni.
  - La decifratura avviene solo nel browser. Il server non deve mai ricevere la password principale o il contenuto in chiaro.
  - Niente script esterni, CDN, font remoti o icone scaricate dai siti. Non allentare la CSP in `server/server.mjs` senza motivo scritto.
  - Mai `{@html}` con dati dell'archivio. I link si aprono solo con `safeHref` (http/https).
  - I valori protetti restano `ProtectedValue` e si decifrano solo quando servono (`reveal`).
  - Passkey (`src/lib/passkey.js`): la chiave privata non si mostra mai nell'interfaccia e non entra nel modulo di modifica;
    l'esportazione `.passkey` chiede conferma. Gli attributi `KPEX_PASSKEY_*` non sono campi personalizzati.
- Il server (`server/server.mjs`) usa solo moduli standard di Node: niente dipendenze. Ogni scrittura resta
  condizionata (If-Match), atomica e preceduta dalla copia della versione precedente.
- Le modifiche alle voci passano da `saveEntry` (che chiama `pushHistory`): la versione precedente va sempre nella cronologia.
- Mai archivi veri nel repository: solo `public/demo.kdbx` (password `demo`) e `tests/fixtures/` (password `test`).
- Ogni modifica al formato deve restare compatibile con KeePassXC: i test in `tests/` devono passare (`npm test`)
  e un file scritto dall'app deve aprirsi con `scripts/check-keepassxc.sh`.
- Dipendenze: versioni esatte, pubblicate da almeno due settimane. Meno dipendenze possibile.
- Niente trattino lungo (U+2014): usa `-`.
