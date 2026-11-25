# Scrigno

Password manager web per file **KeePass (.kdbx)**, con un'interfaccia moderna: barra laterale con categorie,
ricerca istantanea, dettaglio della voce, codici 2FA, tema chiaro e scuro, layout per telefono.

**Stato: prototipo in sola lettura.** Apre e mostra l'archivio, ma non lo modifica.

## Archivi sul server
I file `.kdbx` stanno nella cartella `vault/` accanto a `compose.yaml` (fuori da git, dentro il backup restic di /srv/docker),
montata in sola lettura nel container. L'app li elenca, preseleziona l'ultimo usato e lo scarica a ogni sblocco,
così apre sempre la versione più recente: basta scrivere la password. Il file viaggia cifrato e si decifra nel browser.
In alternativa si può aprire un file dal proprio dispositivo, che non viene caricato sul server.

Permessi: `chgrp -R 101 vault && chmod 750 vault && chmod 640 vault/*.kdbx` (101 è l'utente nginx del container).
Non mettere i file chiave nella stessa cartella: chi ha il file e la chiave deve indovinare solo la password.

## Sicurezza
- Il file `.kdbx` viene **decifrato solo nel browser** (kdbxweb + Argon2 in WebAssembly con hash-wasm).
  Il server serve solo file statici: non riceve mai la password principale né il contenuto.
- CSP rigida: niente script esterni o inline. Unica eccezione `'wasm-unsafe-eval'`, per Argon2.
- Nessuna richiesta esterna (niente icone scaricate dai siti, niente font remoti).
- Appunti svuotati dopo 30 secondi, blocco automatico dopo 5 minuti di inattività.
- Si aprono come link solo gli indirizzi `http`/`https`.
- Serve HTTPS: senza, il browser non mette a disposizione WebCrypto.

## Compatibilità
- KDBX 3.1 e 4 (AES, ChaCha20, Argon2d/id, AES-KDF), password e/o file chiave.
- TOTP: campo `otp` di KeePassXC (`otpauth://`), `TOTP Seed`/`TOTP Settings` (KeeOtp/KeeTrayTOTP),
  `TimeOtp-*` di KeePass 2.47+, codici Steam.
- Preferiti: le voci con etichetta `Preferiti` (o `favorite`).
- Il cestino dell'archivio non viene mostrato.

## Scorciatoie
`/` o `Ctrl+K` cerca, frecce su e giù per scorrere, `Esc` torna indietro, `Alt+L` blocca.

## Sviluppo
Non serve Node sull'host: si usa un container.

```sh
docker run --rm -v "$PWD":/app -w /app node:22-bookworm-slim npm ci
docker run --rm -v "$PWD":/app -w /app node:22-bookworm-slim npm test        # test del nucleo
docker run --rm -v "$PWD":/app -w /app node:22-bookworm-slim npm run demo    # rigenera public/demo.kdbx (password: demo)
docker compose up -d --build                                                 # https://<LAN_IP>/scrigno/
```

`tests/fixtures/keepassxc.kdbx` (password `test`) è creato con `keepassxc-cli` e verifica la compatibilità con KeePassXC.

Le dipendenze sono fissate a versioni pubblicate da almeno due settimane, e `.npmrc` disattiva gli script di installazione.

## Prossimi passi
1. Modifica e salvataggio via WebDAV con controllo di versione (ETag/If-Match), copia `.bak` prima di ogni scrittura,
   test di andata e ritorno con KeePassXC.
2. PWA installabile sul telefono.
3. Generatore di password, allegati scaricabili.
