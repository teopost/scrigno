<script>
  import Unlock from './components/Unlock.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import EntryList from './components/EntryList.svelte';
  import EntryDetail from './components/EntryDetail.svelte';
  import Icon from './components/Icon.svelte';
  import { search } from './lib/search.js';
  import { ui, clearClipboard, showToast } from './lib/ui.svelte.js';

  const AUTO_LOCK_MINUTES = 5;

  // $state.raw: le voci contengono valori protetti (ProtectedValue) che non vanno resi "reattivi"
  let vault = $state.raw(null);
  let filter = $state({ type: 'all' });
  let query = $state('');
  let selectedId = $state(null);
  let sidebarOpen = $state(false);
  let showDetail = $state(false); // su schermi stretti: elenco oppure dettaglio
  let searchInput = $state();

  const counts = $derived(vault ? {
    fav: vault.entries.filter((e) => e.favorite).length,
    otp: vault.entries.filter((e) => e.otp && !e.otp.error).length
  } : { fav: 0, otp: 0 });

  const inFilter = (e, f) => {
    if (f.type === 'fav') return e.favorite;
    if (f.type === 'otp') return e.otp && !e.otp.error;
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
    : filter.type === 'tag' ? filter.id
    : filter.type === 'group' ? (vault?.groups.find((g) => g.id === filter.id)?.name ?? 'Gruppo')
    : 'Tutte le voci'
  );

  // su schermi larghi seleziona sempre una voce, se ce ne sono
  $effect(() => {
    if (!vault) return;
    if (!visible.some((e) => e.id === selectedId)) selectedId = visible[0]?.id ?? null;
  });

  function unlocked(v) {
    vault = v;
    filter = { type: 'all' };
    query = '';
    selectedId = null;
    showDetail = false;
    if (v.demo) showToast('Archivio di prova aperto');
  }

  function lock(reason) {
    vault = null;
    query = '';
    selectedId = null;
    sidebarOpen = false;
    showDetail = false;
    clearClipboard();
    if (reason) showToast(reason);
  }

  function select(id) {
    selectedId = id;
    showDetail = true;
  }

  function setFilter(f) {
    filter = f;
    sidebarOpen = false;
    showDetail = false;
  }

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
    if (!vault) return;
    const typing = ev.target instanceof HTMLInputElement && ev.target !== searchInput;
    if ((ev.key === 'k' && (ev.ctrlKey || ev.metaKey)) || (ev.key === '/' && !typing && ev.target !== searchInput)) {
      ev.preventDefault();
      searchInput?.focus();
      searchInput?.select();
    } else if (ev.altKey && ev.code === 'KeyL') {
      ev.preventDefault();
      lock('Archivio bloccato');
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
  <div class="app" class:detail-open={showDetail} class:sidebar-open={sidebarOpen}>
    <div class="side">
      <Sidebar {vault} {filter} {counts} onfilter={setFilter} onlock={() => lock('Archivio bloccato')} />
    </div>
    <button class="scrim" aria-label="Chiudi" onclick={() => (sidebarOpen = false)}></button>
    <div class="col-list">
      <EntryList entries={visible} {selectedId} onselect={select} bind:query bind:searchInput title={listTitle}
        onmenu={() => (sidebarOpen = true)} />
    </div>
    <div class="col-detail">
      {#if selected}
        {#key selected.id}
          <EntryDetail entry={selected} onback={() => (showDetail = false)} />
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
