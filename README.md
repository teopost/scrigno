<div align="center">

<img src="public/favicon.svg" width="72" alt="">

# Scrigno

**Le tue password KeePass, nel browser. Decifrate solo sul tuo dispositivo.**

Password manager web self-hosted per file **KeePass (.kdbx)**: barra laterale con categorie, ricerca istantanea,
codici 2FA, modifica con cronologia, generatore di password, tema chiaro e scuro, layout per telefono, installabile come app.

![Versione](https://img.shields.io/badge/versione-1.0.0-3d6df2)
![Licenza](https://img.shields.io/badge/licenza-MIT-1f9d55)
![KeePass](https://img.shields.io/badge/formato-KDBX%203.1%20%2F%204-6b7280)
![Docker](https://img.shields.io/badge/deploy-Docker%20Compose-2496ED)

**[Sito del progetto](https://teopost.github.io/scrigno/) · [Prova la demo](https://teopost.github.io/scrigno/demo/)** (archivio di prova, password `demo`)

<img src="docs/assets/desktop-light.webp" alt="Scrigno: categorie a sinistra, elenco delle voci al centro e dettaglio di una voce con codice 2FA" width="900">

</div>

---

## Indice

- [Funzionalità](#funzionalità)
- [Come funziona](#come-funziona)
- [Installazione](#installazione)
- [Accesso dagli altri dispositivi (HTTPS)](#accesso-dagli-altri-dispositivi-https)
- [Configurazione](#configurazione)
- [Sicurezza](#sicurezza)
- [Compatibilità](#compatibilità)
- [Scorciatoie](#scorciatoie)
- [Sviluppo](#sviluppo)
- [Licenza](#licenza)

## Funzionalità

- **Archivi sul server**: l'app elenca i file `.kdbx` della cartella `vault/`, preseleziona l'ultimo usato e lo scarica a ogni
  sblocco. In alternativa apri un file dal dispositivo (resta lì: le modifiche si scaricano con «Scarica copia»).
- **Elenco e ricerca**: tutte le voci, preferiti, voci con 2FA o passkey, gruppi e sottogruppi, etichette; ricerca istantanea su titolo,
  utente, sito, note ed etichette.
- **Dettaglio**: copia di utente, password e campi con un clic (appunti svuotati dopo 30 secondi), valori protetti nascosti
  finché non li mostri, link aperti solo se `http`/`https`.
- **Codici 2FA (TOTP)** pronti da copiare, con il tempo rimasto.
- **Passkey** nel formato di KeePassXC: filtro «Con passkey», sito e utente nel dettaglio, importazione di un file `.passkey`
  (anche in una voce nuova, che si compila da sola), esportazione `.passkey` (con avviso: contiene la chiave privata in chiaro),
  rimozione con la versione precedente nella cronologia. Modificare la voce non tocca la passkey.
  Per *accedere* ai siti con la passkey serve KeePassXC con l'estensione del browser, Strongbox o KeePassDX:
  una pagina web non può firmare gli accessi ad altri siti.
- **Modifica**: titolo, utente, password, sito, 2FA, campi personalizzati (anche protetti), note, etichette, preferiti,
  allegati, nuovi gruppi. Trascina una voce su un gruppo della barra laterale per spostarla.
- **Generatore di password** con lunghezza, tipi di caratteri, esclusione dei caratteri ambigui e misura della forza.
- **Cronologia**: ogni modifica salva la versione precedente nella cronologia della voce (come KeePassXC);
  le voci eliminate vanno nel cestino dell'archivio.
- **Più dispositivi**: se un altro dispositivo ha salvato nel frattempo, Scrigno unisce le modifiche invece di sovrascriverle.
- **Versioni**: il server tiene le ultime 50 versioni di ogni archivio in `vault/.versioni/`.
- **Telefono e PWA**: layout per smartphone, installabile sulla schermata iniziale (serve un certificato valido).
- **Blocco automatico** dopo 5 minuti di inattività, tema chiaro e scuro automatico.

<p align="center">
  <img src="docs/assets/mobile-list.webp" width="240" alt="Elenco delle voci sul telefono">
  &nbsp;
  <img src="docs/assets/mobile-detail.webp" width="240" alt="Dettaglio di una voce sul telefono">
</p>

## Come funziona

```
Browser (Svelte + kdbxweb + Argon2 in WebAssembly)            Server Node (solo moduli standard)
  scarica il .kdbx cifrato      <--- GET  /vault/x.kdbx ---     vault/x.kdbx
  lo decifra, mostra, modifica
  lo cifra di nuovo             --- PUT  If-Match: ETag --->    controlla che nessuno abbia salvato nel frattempo,
                                                                copia la versione precedente in vault/.versioni/,
                                                                scrive in modo atomico (file temporaneo + rename)
```

- **Il server non vede mai la password principale né il contenuto**: riceve e consegna solo file cifrati.
- **Conflitti**: se un altro dispositivo ha salvato nel frattempo, il server risponde 412; l'app scarica la versione nuova,
  la unisce alla propria con il merge di kdbxweb (voce per voce vince la modifica più recente, le cancellazioni restano
  cancellate) e salva di nuovo. Nessuna modifica va persa.

## Installazione

Serve Docker con Compose.

```sh
git clone https://github.com/teopost/scrigno && cd scrigno
mkdir -p vault && cp ~/Passwords.kdbx vault/
sudo chown -R 1000:1000 vault && chmod 750 vault && chmod 640 vault/*.kdbx   # 1000 è l'utente node del container

# immagine pronta (amd64 e arm64, anche Raspberry Pi)...
SCRIGNO_IMAGE=ghcr.io/teopost/scrigno:latest docker compose up -d
# ...oppure build locale (esegue anche i test)
docker compose up -d --build
```

Scrigno risponde su `http://localhost:8080`. Per provarlo senza archivi tuoi usa **«Usa l'archivio di prova»** (password `demo`).

Non mettere i file chiave nella cartella `vault`: chi ha il file e la chiave deve indovinare solo la password.
Usa una password principale lunga e Argon2id come funzione di derivazione (in KeePassXC: Impostazioni dell'archivio → Sicurezza).

Aggiornamento: `git pull && docker compose pull && docker compose up -d` (oppure `--build`).

## Accesso dagli altri dispositivi (HTTPS)

Il browser mette a disposizione la crittografia (WebCrypto) solo su `https://` o su `localhost`: per usare Scrigno dal
telefono o da un altro computer serve un reverse proxy con HTTPS.

**Il server di Scrigno non ha un login**: chi lo raggiunge può scaricare gli archivi (cifrati) e salvarne di nuovi.
Per questo la porta è aperta solo su `127.0.0.1`, e davanti va messa una **password d'accesso**. Non sostituisce la password
principale, ma impedisce a chi non la conosce di scaricare il file per attaccarlo offline o di sovrascriverlo.

Esempio con [Caddy](https://caddyserver.com) (certificato automatico):

```caddy
scrigno.example.com {
    basic_auth {
        # caddy hash-password
        mario $2a$14$...
    }
    reverse_proxy 127.0.0.1:8080
}
```

Esempio con Traefik (etichette in un `compose.override.yaml`, che Compose unisce da solo):

```yaml
services:
  scrigno:
    networks: [proxy]
    ports: !reset []
    labels:
      - traefik.enable=true
      - traefik.http.routers.scrigno.rule=Host(`scrigno.example.com`)
      - traefik.http.routers.scrigno.entrypoints=websecure
      - traefik.http.routers.scrigno.middlewares=scrigno-auth
      # htpasswd -nB mario  (raddoppia i $ dentro il compose)
      - traefik.http.middlewares.scrigno-auth.basicauth.users=mario:$$2y$$05$$...
      - traefik.http.services.scrigno.loadbalancer.server.port=8080
networks:
  proxy:
    external: true
```

L'app usa percorsi relativi, quindi funziona anche sotto un prefisso (es. `https://example.com/scrigno/`).
Con un certificato valido il browser offre di installarla come app (PWA).

## Configurazione

Variabili in `.env` accanto a `compose.yaml` (vedi `.env.example`), tutte facoltative:

| Variabile | Predefinito | Significato |
|---|---|---|
| `SCRIGNO_PORT` | `8080` | porta su `127.0.0.1` |
| `SCRIGNO_IMAGE` | `scrigno:local` | immagine da usare, es. `ghcr.io/teopost/scrigno:latest` |
| `KEEP_VERSIONS` | `50` | versioni precedenti tenute per ogni archivio in `vault/.versioni/` |
| `READ_ONLY` | `0` | `1` = il server rifiuta ogni scrittura |

## Sicurezza

- Decifratura solo nel browser. CSP rigida: niente script esterni o inline (unica eccezione `'wasm-unsafe-eval'`, per Argon2).
- Nessuna richiesta esterna: niente icone dei siti, niente font remoti, niente CDN.
- Appunti svuotati dopo 30 secondi, blocco automatico dopo 5 minuti di inattività. I valori protetti restano cifrati in
  memoria e si decifrano solo quando li mostri o li copi.
- Il service worker tiene in cache solo l'app, mai gli archivi; gli archivi si servono con `Cache-Control: no-store`.
- Scritture: richiedono `If-Match` (o `If-None-Match: *`), l'header `X-Scrigno: 1` (le pagine di altri siti non possono
  inviarlo senza un permesso CORS che il server non concede), un `Origin` uguale all'host e un contenuto con la firma KeePass.
  Nomi dei file controllati (niente percorsi, niente file nascosti), massimo 64 MB.
- Server di poche centinaia di righe con i soli moduli standard di Node, in un container in sola lettura, senza privilegi
  (`cap_drop: all`, `no-new-privileges`), utente non root.
- Dipendenze del frontend ridotte al minimo (kdbxweb, hash-wasm), a versioni esatte; `.npmrc` disattiva gli script di installazione.

Hai trovato un problema di sicurezza? Scrivimi in privato invece di aprire una issue pubblica
(GitHub → Security → *Report a vulnerability*).

## Compatibilità

- KDBX 3.1 e 4 (AES, ChaCha20, Argon2d/id, AES-KDF), password e/o file chiave. I file scritti da Scrigno si aprono in
  KeePassXC (verificato con `keepassxc-cli`: campi, campi protetti, 2FA, allegati, cronologia, passkey).
- TOTP: campo `otp` di KeePassXC (`otpauth://`), `TOTP Seed`/`TOTP Settings` (KeeOtp), `TimeOtp-*` (KeePass 2.47+), Steam.
  Un 2FA non modificato resta nel formato originale; uno nuovo si scrive nel formato di KeePassXC.
- Passkey: attributi `KPEX_PASSKEY_*` di KeePassXC 2.7.7+ (anche `GENERATED_USER_ID` della 2.7.6), usati anche da Strongbox
  e KeePassDX; file `.passkey` di KeePassXC (Archivio › Importa/Esporta passkey). Chiave privata e user handle restano protetti.
- Preferiti: etichetta `Preferiti` (o `favorite`). Il cestino non viene mostrato.
- L'interfaccia è in italiano.

## Scorciatoie

`/` o `Ctrl+K` cerca · frecce su e giù · `N` nuova voce · `E` modifica · `Ctrl+S` salva · `Esc` annulla o torna indietro · `Alt+L` blocca.

## Sviluppo

Non serve Node sull'host: si usa un container.

```sh
docker run --rm -v "$PWD":/app -w /app node:22-bookworm-slim npm ci
docker run --rm -v "$PWD":/app -w /app node:22-bookworm-slim npm test        # 30 test: nucleo, modifica, merge, passkey, generatore, server
docker run --rm -v "$PWD":/app -w /app node:22-bookworm-slim npm run demo    # rigenera public/demo.kdbx (password: demo)
scripts/check-keepassxc.sh tests/out/modificato.kdbx                         # verifica con keepassxc-cli un file scritto da Scrigno
scripts/check-keepassxc.sh tests/out/passkey.kdbx                            # idem, con una passkey importata
docker compose up -d --build                                                 # build (con i test) e avvio
```

`tests/fixtures/keepassxc.kdbx` (password `test`) è creato con `keepassxc-cli`. Le dipendenze sono fissate a versioni
pubblicate da almeno due settimane. Il server (`server/server.mjs`) non ha dipendenze.

Le regole del progetto sono in [CLAUDE.md](CLAUDE.md). La CI pubblica l'immagine su `ghcr.io/teopost/scrigno` a ogni push
su `main` e a ogni tag `v*`, e aggiorna il sito con la demo.

## Licenza

[MIT](LICENSE) © 2026 Stefano Teodorani
