<script>
  import { openDatabase, mapDatabase, describeError } from '../lib/kdbx.js';
  import { indexEntries } from '../lib/search.js';
  import { fetchVault } from '../lib/sync.js';
  import Icon from './Icon.svelte';

  let { onunlocked } = $props();

  // Archivi sul server: cartella vault/ servita dal server (elenco JSON). Il file arriva cifrato e si decifra qui.
  const VAULT = './vault/';
  const LAST = 'scrigno.ultimo-archivio';

  let serverFiles = $state.raw([]); // [{ name, mtime, size }]
  let file = $state.raw(null); // { name, server: true, mtime } | { name, data } (locale) | { name, data, demo: true }
  let choosing = $state(false);
  let keyFile = $state.raw(null);
  let password = $state('');
  let showPw = $state(false);
  let busy = $state(false);
  let loading = $state(true);
  let error = $state('');
  let dragging = $state(false);
  let pwInput = $state();

  const secure = typeof window !== 'undefined' && window.isSecureContext && !!globalThis.crypto?.subtle;
  const focusPw = () => queueMicrotask(() => pwInput?.focus());
  const remember = (name) => { try { localStorage.setItem(LAST, name); } catch {} };
  const lastUsed = () => { try { return localStorage.getItem(LAST); } catch { return null; } };
  const fmtDate = (s) => s ? new Date(s).toLocaleString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

  $effect(() => {
    (async () => {
      try {
        const r = await fetch(VAULT, { cache: 'no-store', headers: { Accept: 'application/json' } });
        if (r.ok) {
          const list = await r.json();
          serverFiles = list
            .filter((f) => f.type === 'file' && /\.kdbx$/i.test(f.name))
            .map((f) => ({ name: f.name, mtime: f.mtime, size: f.size }))
            .sort((a, b) => a.name.localeCompare(b.name, 'it'));
        }
      } catch { /* nessun archivio sul server: si può sempre aprire un file locale */ }
      loading = false;
      if (!file && serverFiles.length) {
        const pick = serverFiles.find((f) => f.name === lastUsed()) || serverFiles[0];
        file = { ...pick, server: true };
        focusPw();
      }
    })();
  });

  function choose(f) {
    file = f;
    choosing = false;
    error = '';
    focusPw();
  }
  async function readFile(f) {
    return { name: f.name, data: await f.arrayBuffer() };
  }
  async function pickDb(ev) {
    const input = ev.currentTarget;
    const f = input.files?.[0];
    input.value = '';
    if (f) choose(await readFile(f));
  }
  async function pickKey(ev) {
    const input = ev.currentTarget;
    const f = input.files?.[0];
    input.value = '';
    if (f) keyFile = await readFile(f);
  }
  async function useDemo() {
    error = '';
    try {
      const r = await fetch('./demo.kdbx', { cache: 'no-store' });
      if (!r.ok) throw new Error('Archivio di prova non trovato');
      password = '';
      choose({ name: 'demo.kdbx', data: await r.arrayBuffer(), demo: true });
    } catch (e) { error = e.message; }
  }
  async function drop(ev) {
    ev.preventDefault();
    dragging = false;
    const f = ev.dataTransfer?.files?.[0];
    if (f) choose(await readFile(f));
  }

  async function unlock(ev) {
    ev.preventDefault();
    if (!file || busy) return;
    busy = true;
    error = '';
    try {
      // dal server si scarica a ogni sblocco: si apre sempre la versione più recente
      const remote = file.server ? await fetchVault(file.name) : null;
      const data = remote ? remote.data : file.data.slice(0);
      const db = await openDatabase(data, password, keyFile ? keyFile.data.slice(0) : null);
      const m = mapDatabase(db);
      indexEntries(m.entries);
      password = '';
      if (file.server) remember(file.name);
      const source = remote
        ? { kind: 'server', name: file.name, etag: remote.etag, mtime: remote.mtime }
        : { kind: file.demo ? 'demo' : 'local', name: file.name };
      onunlocked({ db, map: m, source });
    } catch (e) {
      error = e.code ? describeError(e) : e.message;
      queueMicrotask(() => pwInput?.select());
    } finally {
      busy = false;
    }
  }
</script>

<main class="wrap" ondragover={(e) => { e.preventDefault(); dragging = true; }} ondragleave={() => (dragging = false)} ondrop={drop}>
  <form class="card" class:dragging onsubmit={unlock}>
    <div class="brand">
      <img src="./favicon.svg" alt="" width="48" height="48" />
      <h1>Scrigno</h1>
      <p>Le tue password KeePass, decifrate solo in questo browser.</p>
    </div>

    {#if !secure}
      <p class="msg error"><Icon name="alert" size={16} /> Serve una connessione HTTPS: senza, il browser non permette la cifratura.</p>
    {/if}

    {#if loading}
      <p class="hint center">Cerco gli archivi sul server…</p>
    {:else if file && !choosing}
      <div class="file">
        <Icon name={file.server ? 'lock' : 'file'} />
        <span class="fname">
          {file.name}
          <small>{file.server ? `Sul server · ${fmtDate(file.mtime)}` : file.demo ? 'Archivio di prova' : 'Da questo dispositivo'}</small>
        </span>
        <button type="button" class="link" onclick={() => { choosing = true; error = ''; }}>Cambia</button>
      </div>

      <label class="field">
        <span class="sr-only">Password principale</span>
        <Icon name="key" class="field-ic" />
        <input bind:this={pwInput} type={showPw ? 'text' : 'password'} bind:value={password} placeholder="Password principale"
          autocomplete="current-password" spellcheck="false" disabled={busy} />
        <button type="button" class="icon-btn" onclick={() => (showPw = !showPw)} title={showPw ? 'Nascondi' : 'Mostra'}>
          <Icon name={showPw ? 'eyeOff' : 'eye'} />
        </button>
      </label>
      {#if file.demo}<p class="hint">Archivio di prova: la password è <code>demo</code></p>{/if}

      <div class="keyfile">
        {#if keyFile}
          <Icon name="key" size={16} /> <span>{keyFile.name}</span>
          <button type="button" class="link" onclick={() => (keyFile = null)}>Rimuovi</button>
        {:else}
          <label class="link"><input type="file" class="sr-only" onchange={pickKey} />+ File chiave (facoltativo)</label>
        {/if}
      </div>

      {#if error}<p class="msg error" role="alert"><Icon name="alert" size={16} /> {error}</p>{/if}

      <button class="primary" type="submit" disabled={busy || !secure || (!password && !keyFile)}>
        {#if busy}<span class="spinner"></span> Sblocco in corso…{:else}<Icon name="unlock" /> Sblocca{/if}
      </button>
    {:else}
      {#if serverFiles.length}
        <p class="section">Archivi sul server</p>
        <div class="choices">
          {#each serverFiles as f (f.name)}
            <button type="button" class="choice" class:current={file?.server && file.name === f.name} onclick={() => choose({ ...f, server: true })}>
              <Icon name="lock" />
              <span class="fname">{f.name}<small>{fmtDate(f.mtime)}</small></span>
            </button>
          {/each}
        </div>
        <p class="section">Oppure</p>
      {/if}
      <label class="drop" class:compact={serverFiles.length}>
        <input type="file" accept=".kdbx" class="sr-only" onchange={pickDb} />
        <Icon name="upload" size={serverFiles.length ? 20 : 28} />
        <strong>Apri un file da questo dispositivo</strong>
        <span>oppure trascinalo qui. Non viene caricato sul server.</span>
      </label>
      <button type="button" class="secondary" onclick={useDemo}>Usa l'archivio di prova</button>
      {#if file && choosing}<button type="button" class="link center" onclick={() => (choosing = false)}>Annulla</button>{/if}
      {#if error}<p class="msg error" role="alert"><Icon name="alert" size={16} /> {error}</p>{/if}
    {/if}

    <p class="foot">Il file resta cifrato: password principale e contenuto non vengono mai inviati al server.</p>
  </form>
</main>

<style>
  .wrap { min-height: 100%; display: grid; place-items: center; padding: 24px 16px; }
  .card {
    width: min(400px, 100%); background: var(--surface); border: 1px solid var(--border);
    border-radius: 20px; box-shadow: var(--shadow); padding: 32px 28px 22px; display: grid; gap: 14px;
    transition: border-color .15s;
  }
  .card.dragging { border-color: var(--accent); }
  .brand { text-align: center; display: grid; justify-items: center; gap: 4px; margin-bottom: 8px; }
  .brand img { border-radius: 14px; }
  h1 { font-size: 24px; margin: 8px 0 0; letter-spacing: -0.02em; }
  .brand p { margin: 0; color: var(--muted); font-size: 14px; }
  .file { display: flex; align-items: center; gap: 10px; padding: 10px 12px; background: var(--surface-2); border-radius: 10px; }
  .fname { flex: 1; min-width: 0; font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: grid; text-align: left; }
  .fname small { font-weight: 400; font-size: 12px; color: var(--muted); }
  .section { margin: 2px 0 -6px; font-size: 11px; text-transform: uppercase; letter-spacing: .07em; color: var(--faint); font-weight: 650; }
  .choices { display: grid; gap: 6px; }
  .choice {
    display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; cursor: pointer;
    background: var(--surface-2); border: 1px solid var(--border); text-align: left;
  }
  .choice:hover, .choice.current { border-color: var(--accent); }
  .choice :global(svg) { color: var(--accent); flex: none; }
  .drop.compact { padding: 16px; }
  .center { text-align: center; justify-self: center; }
  .field {
    display: flex; align-items: center; gap: 8px; border: 1px solid var(--border); border-radius: 10px;
    padding: 0 6px 0 12px; background: var(--surface); transition: border-color .15s, box-shadow .15s;
  }
  .field:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
  .field :global(.field-ic) { color: var(--faint); }
  .field input { flex: 1; border: 0; background: none; padding: 12px 0; outline: none; min-width: 0; }
  .icon-btn { border: 0; background: none; padding: 8px; border-radius: 8px; color: var(--muted); cursor: pointer; display: grid; }
  .icon-btn:hover { background: var(--surface-2); color: var(--text); }
  .hint { margin: -6px 0 0; font-size: 13px; color: var(--muted); }
  code { font-family: var(--mono); background: var(--surface-2); padding: 1px 5px; border-radius: 5px; }
  .keyfile { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); }
  .link { background: none; border: 0; padding: 0; color: var(--accent); cursor: pointer; font-size: 13px; }
  .link:hover { text-decoration: underline; }
  .primary, .secondary {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    border-radius: 10px; padding: 12px; font-weight: 600; cursor: pointer; border: 1px solid transparent;
  }
  .primary { background: var(--accent); color: var(--accent-text); }
  .primary:disabled { opacity: .5; cursor: default; }
  .primary:not(:disabled):hover { filter: brightness(1.07); }
  .secondary { background: var(--surface-2); border-color: var(--border); }
  .secondary:hover { border-color: var(--accent); }
  .drop {
    display: grid; justify-items: center; gap: 4px; padding: 28px 16px; border: 1.5px dashed var(--border);
    border-radius: 14px; cursor: pointer; color: var(--muted); text-align: center; transition: border-color .15s, background .15s;
  }
  .drop strong { color: var(--text); margin-top: 6px; }
  .drop span { font-size: 13px; }
  .drop:hover, .drop:focus-within { border-color: var(--accent); background: var(--accent-soft); }
  .msg { display: flex; gap: 8px; align-items: flex-start; margin: 0; font-size: 14px; }
  .msg.error { color: var(--danger); }
  .foot { margin: 6px 0 0; font-size: 12px; color: var(--faint); text-align: center; }
  .spinner {
    width: 16px; height: 16px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent;
    animation: spin .7s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
