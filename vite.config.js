import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';

const stub = fileURLToPath(new URL('./src/lib/node-stub.js', import.meta.url));

export default defineConfig({
  // percorsi relativi: l'app funziona sotto qualsiasi prefisso (es. https://<LAN_IP>/scrigno/)
  base: './',
  plugins: [svelte()],
  // identificativo della build: cambia il nome della cache del service worker a ogni versione
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },
  resolve: {
    // kdbxweb usa "crypto" e "@xmldom/xmldom" solo sotto Node: nel browser usa WebCrypto e il DOMParser nativo.
    // Li sostituiamo con un modulo vuoto, così non finiscono nel bundle.
    alias: { crypto: stub, '@xmldom/xmldom': stub }
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    // niente file inline in base64 negli asset: la CSP non consente data: per gli script
    assetsInlineLimit: 0
  }
});
