#!/bin/sh
# Verifica con keepassxc-cli (in un container) che un archivio scritto da Scrigno si apra e mostri i campi modificati.
# Uso: scripts/check-keepassxc.sh tests/out/modificato.kdbx
set -eu
f=${1:-tests/out/modificato.kdbx}
docker run --rm -v "$(realpath "$(dirname "$f")")":/data:ro debian:trixie-slim sh -c "
  apt-get update -qq >/dev/null && apt-get install -y -qq keepassxc-minimal >/dev/null 2>&1
  db=/data/$(basename "$f")
  echo demo | keepassxc-cli show -s -a Password -a UserName \"\$db\" 'Banche/Banca Esempio' 2>/dev/null
  echo demo | keepassxc-cli show -s -a 'Campo nuovo' \"\$db\" 'Banche/Banca Esempio' 2>/dev/null
  echo demo | keepassxc-cli show -t \"\$db\" 'Banche/Banca Esempio' 2>/dev/null
  echo demo | keepassxc-cli attachment-export --stdout \"\$db\" 'Banche/Banca Esempio' nota.txt 2>/dev/null; echo
  echo demo | keepassxc-cli db-info \"\$db\" 2>/dev/null | grep -E 'entries|KDF|Cipher'
"
