import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';

mount(App, { target: document.getElementById('app') });

// app installabile: il service worker si registra solo con un certificato valido (con quello autofirmato il browser rifiuta)
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js?v=' + __BUILD__, { scope: './' }).catch(() => {});
}
