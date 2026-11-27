<script>
  import Unlock from './components/Unlock.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import EntryList from './components/EntryList.svelte';
  import EntryDetail from './components/EntryDetail.svelte';
  import EntryEditor from './components/EntryEditor.svelte';
  import Icon from './components/Icon.svelte';
  import { mapDatabase } from './lib/kdbx.js';
  import { search, indexEntries } from './lib/search.js';
  import { entryForm, saveEntry, deleteEntry, createGroup, attachmentData, moveEntry } from './lib/edit.js';
  import { pushVault } from './lib/sync.js';
  import { exportPasskey, passkeyFileName } from './lib/passkey.js';
  import { ui, clearClipboard, showToast } from './lib/ui.svelte.js';

  const AUTO_LOCK_MINUTES = 5;

  // l'archivio aperto (oggetto kdbxweb): non reattivo, lo si legge attraverso "vault"
  let db = null;
  // $state.raw: le voci contengono valori protetti (ProtectedValue) che non vanno resi "reattivi"
  let vault = $state.raw(null);
  let filter = $state({ type: 'all' });
  let query = $state('');
  let selectedId = $state(null);
  let editing = $state(null); // null | { id: string|null, form }
  let save = $state({ kind: 'idle' }); // idle | saving | ok | error | local
  let sidebarOpen = $state(false);
  let showDetail = $state(false); // su schermi stretti: elenco oppure dettaglio
  let searchInput = $state();

  const counts = $derived(vault ? {
    fav: vault.entries.filter((e) => e.favorite).length,
    otp: vault.entries.filter((e) => e.otp && !e.otp.error).length,
    passkey: vault.entries.filter((e) => e.passkey).length
  } : { fav: 0, otp: 0, passkey: 0 });

  const inFilter = (e, f) => {
    if (f.type === 'fav') return e.favorite;
    if (f.type === 'otp') return e.otp && !e.otp.error;
    if (f.type === 'passkey') return !!e.passkey;
    if (f.type === 'tag') return e.tags.includes(f.id);
    if (f.type === 'group') {
      const g = vault.groups.find((x) => x.id === f.id);
      return g && g.path.every((p, i) => e.groupPath[i] === p);
    }
    return true;
  };

  const visible = $derived(vault ? search(vault.entries.filter((e) => inFilter(e, filter)), query) : []);
  const selected = $derived(vault && selectedId ? vault.entries.find((e) => e.id === selectedId) ?? null : null);
  const listTitle = $derived(
    filter.type === 'fav' ? 'Preferiti'
    : filter.type === 'otp' ? 'Con codice 2FA'
    : filter.type === 'passkey' ? 'Con passkey'
    : filter.type === 'tag' ? filter.id
    : filter.type === 'group' ? (vault?.groups.find((g) => g.id === filter.id)?.name ?? 'Gruppo')
    : 'Tutte le voci'
  );

  // su schermi larghi seleziona sempre una voce, se ce ne sono
  $effect(() => {
    if (!vault || editing) return;
    if (!visible.some((e) => e.id === selectedId)) selectedId = visible[0]?.id ?? null;
  });

  function remap() {
    const m = mapDatabase(db);
    indexEntries(m.entries);
    vault = { ...m, fileName: vault.source.name, source: vault.source };
  }

  function unlocked({ db: opened, map, source }) {
    db = opened;
    vault = { ...map, fileName: source.name, source };
    filter = { type: 'all' };
    query = '';
    selectedId = null;
    editing = null;
    save = { kind: 'idle' };
    showDetail = false;
    if (source.kind === 'demo') showToast('Archivio di prova aperto: le modifiche non vengono salvate');
  }

  function lock(reason) {
    db = null;
    vault = null;
    editing = null;
    query = '';
    selectedId = null;
    sidebarOpen = false;
    showDetail = false;
    clearClipboard();
    if (reason) showToast(reason);
  }

  // --- salvataggio: una scrittura alla volta, nell'ordine delle modifiche
  let queue = Promise.resolve();
  function persist() {
    if (vault.source.kind !== 'server') { save = { kind: 'local' }; return Promise.resolve(); }
    const current = db;
    const source = vault.source;
    queue = queue.then(async () => {
      if (db !== current) return; // archivio bloccato o cambiato nel frattempo
      save = { kind: 'saving' };
      try {
        const { merged } = await pushVault(current, source);
        if (db !== current) return;
        save = { kind: 'ok', at: new Date() };
        if (merged) { remap(); showToast('Unite le modifiche fatte nel frattempo da un altro dispositivo'); }
      } catch (e) {
        if (db === current) save = { kind: 'error', message: e.message };
        showToast(e.message, 'error');
      }
    });
    return queue;
  }

  async function downloadCopy() {
    const data = await db.save();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
    a.download = vault.source.name.replace(/\.kdbx$/i, '') + '.kdbx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  function downloadAttachment(name) {
    const data = attachmentData(vault.refs, selectedId, name);
    if (!data) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data]));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  // il file .passkey contiene la chiave privata in chiaro: si chiede conferma prima di scaricarlo
  function downloadPasskey() {
    const entry = vault.entries.find((e) => e.id === selectedId);
    if (!entry?.passkey) return;
    if (!confirm('Il file .passkey contiene la chiave privata NON cifrata: chi lo ottiene può accedere al sito al posto tuo.\n\n'
      + 'Importalo subito (KeePassXC: Archivio › Importa passkey) e poi cancellalo. Continuare?')) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportPasskey(entry.passkey, entry.url)], { type: 'application/json' }));
    a.download = passkeyFileName(entry.passkey);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  // --- modifica
  function startEdit(id) {
    const entry = id ? vault.entries.find((e) => e.id === id) : null;
    const group = filter.type === 'group' ? filter.id : vault.rootId;
    editing = { id, form: entryForm(entry, group) };
    showDetail = true;
  }

  async function commitEdit(form, files) {
    try {
      const id = await saveEntry(db, vault.refs, editing.id, form, files);
      editing = null;
      remap();
      if (!visible.some((e) => e.id === id)) { filter = { type: 'all' }; query = ''; }
      selectedId = id;
      persist();
    } catch (e) {
      showToast(e.message, 'error');
    }
  }

  function removeEntry() {
    const entry = vault.entries.find((e) => e.id === editing.id);
    if (!confirm(`Spostare "${entry?.title}" nel cestino dell'archivio?`)) return;
    deleteEntry(db, vault.refs, editing.id);
    editing = null;
    selectedId = null;
    showDetail = false;
    remap();
    persist();
    showToast('Voce spostata nel cestino');
  }

  function newGroup() {
    const name = prompt(filter.type === 'group' ? 'Nome del nuovo gruppo (dentro quello selezionato)' : 'Nome del nuovo gruppo');
    if (!name || !name.trim()) return;
    const id = createGroup(db, vault.refs, name, filter.type === 'group' ? filter.id : vault.rootId);
    remap();
    filter = { type: 'group', id };
    persist();
  }

  function moveToGroup(entryId, groupId) {
    if (editing) return;
    const entry = vault.entries.find((e) => e.id === entryId);
    const group = vault.groups.find((g) => g.id === groupId);
    if (!entry || !group) return;
    if (!moveEntry(db, vault.refs, entryId, groupId)) { showToast(`"${entry.title}" è già in ${group.name}`); return; }
    remap();
    showToast(`"${entry.title}" spostata in ${group.path.join(' › ')}`);
    persist();
  }

  function select(id) {
    if (editing) return;
    selectedId = id;
    showDetail = true;
  }

  function setFilter(f) {
    if (editing) return;
    filter = f;
    sidebarOpen = false;
    showDetail = false;
  }

  // avviso se si chiude la pagina con un salvataggio in corso o non riuscito
  $effect(() => {
    const warn = (ev) => { if (save.kind === 'saving' || save.kind === 'error' || save.kind === 'local' || editing) { ev.preventDefault(); ev.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  });

  // blocco automatico dopo qualche minuto senza attività
  $effect(() => {
    if (!vault) return;
    let timer;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => lock(`Bloccato dopo ${AUTO_LOCK_MINUTES} minuti di inattività`), AUTO_LOCK_MINUTES * 60_000);
    };
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    reset();
    return () => { clearTimeout(timer); events.forEach((ev) => window.removeEventListener(ev, reset)); };
  });

  function keydown(ev) {
    if (!vault || editing) return;
    const t = ev.target;
    const typing = (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) && t !== searchInput;
    const inSearch = t === searchInput;
    if ((ev.key === 'k' && (ev.ctrlKey || ev.metaKey)) || (ev.key === '/' && !typing && !inSearch)) {
      ev.preventDefault();
      searchInput?.focus();
      searchInput?.select();
    } else if (ev.altKey && ev.code === 'KeyL') {
      ev.preventDefault();
      lock('Archivio bloccato');
    } else if (!typing && !inSearch && !ev.ctrlKey && !ev.metaKey && !ev.altKey && (ev.key === 'n' || ev.key === 'e')) {
      ev.preventDefault();
      if (ev.key === 'n') startEdit(null);
      else if (selectedId) startEdit(selectedId);
    } else if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && !typing) {
      ev.preventDefault();
      const i = visible.findIndex((e) => e.id === selectedId);
      const next = visible[Math.max(0, Math.min(visible.length - 1, i + (ev.key === 'ArrowDown' ? 1 : -1)))];
      if (next) selectedId = next.id;
    } else if (ev.key === 'Escape') {
      if (sidebarOpen) sidebarOpen = false;
      else if (showDetail) showDetail = false;
      else if (query) query = '';
    }
  }
</script>

<svelte:window onkeydown={keydown} />

{#if !vault}
  <Unlock onunlocked={unlocked} />
{:else}
  <div class="app" class:detail-open={showDetail} class:sidebar-open={sidebarOpen} class:editing={!!editing}>
    <div class="side">
      <Sidebar {vault} {filter} {counts} {save} onfilter={setFilter} onlock={() => lock('Archivio bloccato')}
        onnewgroup={newGroup} onretry={persist} ondownloadcopy={downloadCopy} onmoveentry={moveToGroup} />
    </div>
    <button class="scrim" aria-label="Chiudi" onclick={() => (sidebarOpen = false)}></button>
    <div class="col-list">
      <EntryList entries={visible} {selectedId} onselect={select} bind:query bind:searchInput title={listTitle}
        onmenu={() => (sidebarOpen = true)} onnew={() => startEdit(null)} canDrag={!editing} />
    </div>
    <div class="col-detail">
      {#if editing}
        {#key editing}
          <EntryEditor initial={editing.form} groups={vault.groups} rootId={vault.rootId} isNew={!editing.id}
            onsave={commitEdit} oncancel={() => { editing = null; if (!selectedId) showDetail = false; }} ondelete={removeEntry} />
        {/key}
      {:else if selected}
        {#key selected.id}
          <EntryDetail entry={selected} onback={() => (showDetail = false)} onedit={() => startEdit(selected.id)} ondownload={downloadAttachment} onexportpasskey={downloadPasskey} />
        {/key}
      {:else}
        <div class="placeholder"><Icon name="lock" size={40} /><p>Seleziona una voce</p></div>
      {/if}
    </div>
  </div>
{/if}

{#if ui.toast}
  {#key ui.toast.id}
    <div class="toast" class:error={ui.toast.kind === 'error'} role="status">{ui.toast.message}</div>
  {/key}
{/if}

<style>
  .app { height: 100%; display: grid; grid-template-columns: 250px minmax(280px, 360px) 1fr; }
  .side, .col-list, .col-detail { min-height: 0; height: 100%; }
  .col-detail { overflow: hidden; background: var(--bg); }
  .scrim { display: none; }
  /* durante la modifica elenco e categorie restano visibili ma inattivi */
  .editing .side, .editing .col-list { opacity: .55; pointer-events: none; }
  .placeholder { height: 100%; display: grid; place-content: center; justify-items: center; color: var(--faint); gap: 4px; }

  /* tablet: la barra laterale diventa un pannello a scomparsa */
  @media (max-width: 1000px) {
    .app { grid-template-columns: minmax(260px, 340px) 1fr; }
    .side {
      position: fixed; inset: 0 auto 0 0; width: min(290px, 85vw); z-index: 20;
      transform: translateX(-100%); transition: transform .22s ease; box-shadow: var(--shadow);
    }
    .sidebar-open .side { transform: none; }
    .scrim { position: fixed; inset: 0; z-index: 10; border: 0; background: rgb(0 0 0 / 35%); }
    .sidebar-open .scrim { display: block; }
  }
  /* telefono: una colonna, elenco oppure dettaglio */
  @media (max-width: 700px) {
    .app { grid-template-columns: 1fr; }
    .col-detail { display: none; }
    .detail-open .col-list { display: none; }
    .detail-open .col-detail { display: block; }
  }

  .toast {
    position: fixed; left: 50%; bottom: max(24px, env(safe-area-inset-bottom)); transform: translateX(-50%);
    background: var(--text); color: var(--bg); padding: 10px 16px; border-radius: 10px; font-size: 14px;
    box-shadow: var(--shadow); z-index: 50; animation: up .2s ease; max-width: calc(100vw - 32px);
  }
  .toast.error { background: var(--danger); color: #fff; }
  @keyframes up { from { opacity: 0; transform: translate(-50%, 8px); } }
</style>
