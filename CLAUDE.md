# Regole del progetto Scrigno

- È un password manager: la sicurezza viene prima delle funzioni.
  - La decifratura avviene solo nel browser. Il server non deve mai ricevere la password principale o il contenuto in chiaro.
  - Niente script esterni, CDN, font remoti o icone scaricate dai siti. Non allentare la CSP in `nginx.conf` senza motivo scritto.
  - Mai `{@html}` con dati dell'archivio. I link si aprono solo con `safeHref` (http/https).
  - I valori protetti restano `ProtectedValue` e si decifrano solo quando servono (`reveal`).
- Mai archivi veri nel repository: solo `public/demo.kdbx` (password `demo`) e `tests/fixtures/` (password `test`).
- Ogni modifica al formato deve restare compatibile con KeePassXC: i test in `tests/` devono passare (`npm test`).
- Dipendenze: versioni esatte, pubblicate da almeno due settimane. Meno dipendenze possibile.
- Niente trattino lungo (U+2014): usa `-`.
