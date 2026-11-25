// Stato condiviso dell'interfaccia: avvisi temporanei e appunti con cancellazione automatica.

export const ui = $state({ toast: null });

let toastTimer;
export function showToast(message, kind = 'info') {
  ui.toast = { message, kind, id: Date.now() };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (ui.toast = null), 2600);
}

export const CLIPBOARD_SECONDS = 30;
let clipTimer;
let pending = false;

/** Copia negli appunti e programma la cancellazione dopo 30 secondi. */
export async function copy(value, label = 'Valore') {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    showToast('Impossibile copiare: il browser lo consente solo su HTTPS', 'error');
    return;
  }
  pending = true;
  showToast(`${label} copiato. Si cancella tra ${CLIPBOARD_SECONDS} s`);
  clearTimeout(clipTimer);
  clipTimer = setTimeout(clearClipboard, CLIPBOARD_SECONDS * 1000);
}

/**
 * Svuota gli appunti. Non li legge prima (il browser chiederebbe un permesso): li sovrascrive.
 * Se la pagina non ha il focus il browser rifiuta: riprova quando la finestra torna attiva.
 */
export async function clearClipboard() {
  if (!pending) return;
  clearTimeout(clipTimer);
  try {
    await navigator.clipboard.writeText('');
    pending = false;
  } catch {
    window.addEventListener('focus', clearClipboard, { once: true });
  }
}
