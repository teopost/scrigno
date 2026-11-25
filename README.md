# Scrigno

Password manager web per file **KeePass (.kdbx)**, con un'interfaccia moderna: barra laterale con categorie,
ricerca istantanea, dettaglio della voce, codici 2FA, modifica, generatore di password, tema chiaro e scuro,
layout per telefono, installabile come app (PWA).

## Come funziona
```
Browser (Svelte + kdbxweb + Argon2 in WebAssembly)          len2: server Node (solo moduli standard)
  scarica il .kdbx cifrato      <--- GET  /vault/x.kdbx ---   vault/x.kdbx
  lo decifra, mostra, modifica
  lo cifra di nuovo             --- PUT  If-Match: ETag --->  controlla che nessuno abbia salvato nel frattempo,
                                                              copia la versione precedente in vault/.versioni/,
                                                              scrive in modo atomico (file temporaneo + rename)
```
- **Il server non vede mai la password principale né il contenuto**: riceve e consegna solo file cifrati.
- **Conflitti**: se un altro dispositivo ha salvato nel frattempo, il server risponde 412; l'app scarica la versione
  nuova, la unisce alla propria con il merge di kdbxweb (voce per voce vince la modifica più recente, le cancellazioni
  restano cancellate) e salva di nuovo. Nessuna modifica va persa.
- **Cronologia**: ogni modifica a una voce salva la versione precedente nella cronologia della voce (come KeePassXC).
  Le voci eliminate vanno nel cestino dell'archivio.
- **Versioni**: il server tiene le ultime 50 versioni dell'intero file in `vault/.versioni/<archivio>/`
  (`KEEP_VERSIONS` per cambiarle), oltre al backup restic orario di /srv/docker.

## Archivi sul server
I file `.kdbx` stanno in `vault/` accanto a `compose.yaml` (fuori da git). L'app li elenca, preseleziona l'ultimo
usato e lo scarica a ogni sblocco: basta scrivere la password. In alternativa si apre un file dal dispositivo
(resta lì: le modifiche si scaricano con «Scarica copia»).

Permessi: `chown -R 1000:1000 vault && chmod 750 vault && chmod 640 vault/*.kdbx` (1000 è l'utente `node` del container).
Non mettere i file chiave nella stessa cartella: chi ha il file e la chiave deve indovinare solo la password.

## Sicurezza
- Decifratura solo nel browser. CSP rigida: niente script esterni o inline (unica eccezione `'wasm-unsafe-eval'`, per Argon2).
- Nessuna richiesta esterna (niente icone dei siti, niente font remoti). Link aperti solo se `http`/`https`.
- Appunti svuotati dopo 30 secondi, blocco automatico dopo 5 minuti di inattività.
- Scritture: richiedono `If-Match` (o `If-None-Match: *`), l'header `X-Scrigno: 1` (le pagine di altri siti non possono
  inviarlo senza un permesso CORS che il server non concede), un `Origin` uguale all'host e un contenuto con la firma KeePass.
  Nomi dei file controllati (niente percorsi, niente file nascosti), massimo 64 MB.
- Davanti a tutto, su len2: solo LAN (`lan-only`) e password d'accesso di Traefik (basic auth, hash in `.env`).
- Serve HTTPS: senza, il browser non mette a disposizione WebCrypto.

## Compatibilità
- KDBX 3.1 e 4 (AES, ChaCha20, Argon2d/id, AES-KDF), password e/o file chiave. I file scritti da Scrigno si aprono
  in KeePassXC (verificato con keepassxc-cli: campi, campi protetti, 2FA, allegati, cronologia).
- TOTP: campo `otp` di KeePassXC (`otpauth://`), `TOTP Seed`/`TOTP Settings` (KeeOtp), `TimeOtp-*` (KeePass 2.47+), Steam.
  Un 2FA non modificato resta nel formato originale; uno nuovo si scrive nel formato di KeePassXC.
- Preferiti: etichetta `Preferiti` (o `favorite`). Il cestino non viene mostrato.

## Scorciatoie
Trascina una voce su un gruppo della barra laterale per spostarla.

`/` o `Ctrl+K` cerca · frecce su e giù · `N` nuova voce · `E` modifica · `Ctrl+S` salva · `Esc` annulla o torna indietro · `Alt+L` blocca.

## App installabile (PWA)
Manifest e service worker ci sono (il service worker tiene in cache solo l'app, mai gli archivi). Il browser li attiva
solo con un certificato valido: con l'indirizzo IP e il certificato autofirmato l'app funziona ma non si installa.

## Sviluppo
Non serve Node sull'host: si usa un container.

```sh
docker run --rm -v "$PWD":/app -w /app node:22-bookworm-slim npm ci
docker run --rm -v "$PWD":/app -w /app node:22-bookworm-slim npm test        # 26 test: nucleo, modifica, merge, generatore, server
docker run --rm -v "$PWD":/app -w /app node:22-bookworm-slim npm run demo    # rigenera public/demo.kdbx (password: demo)
scripts/check-keepassxc.sh tests/out/modificato.kdbx                         # verifica con keepassxc-cli un file scritto da Scrigno
docker compose up -d --build                                                 # build (con i test) e avvio
```

`tests/fixtures/keepassxc.kdbx` (password `test`) è creato con `keepassxc-cli`. Le dipendenze sono fissate a versioni
pubblicate da almeno due settimane e `.npmrc` disattiva gli script di installazione. Il server non ha dipendenze.
