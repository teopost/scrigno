<script>
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';
  import { hostOf } from '../lib/search.js';

  let { entries, selectedId, onselect, query = $bindable(), title, onmenu, onnew, searchInput = $bindable(), canDrag = true } = $props();

  // trascinamento verso un gruppo della barra laterale
  const DRAG_TYPE = 'application/x-scrigno-entry';
  let dragging = $state(null);
  function dragstart(ev, e) {
    ev.dataTransfer.setData(DRAG_TYPE, e.id);
    ev.dataTransfer.setData('text/plain', e.title); // niente password: solo il titolo, se finisce altrove
    ev.dataTransfer.effectAllowed = 'move';
    dragging = e.id;
  }

  // la voce selezionata resta visibile quando ci si muove con le frecce
  $effect(() => {
    if (!selectedId) return;
    document.getElementById('e-' + selectedId)?.scrollIntoView({ block: 'nearest' });
  });
</script>

<section class="list" aria-label="Voci">
  <header>
    <div class="top">
      <button class="menu" onclick={onmenu} aria-label="Categorie"><Icon name="menu" /></button>
      <h1>{title}</h1>
      <span class="count">{entries.length}</span>
      <button class="new" onclick={onnew} title="Nuova voce (N)" aria-label="Nuova voce"><Icon name="plus" /></button>
    </div>
    <label class="search">
      <Icon name="search" size={16} />
      <span class="sr-only">Cerca</span>
      <input bind:this={searchInput} bind:value={query} type="search" placeholder="Cerca" spellcheck="false" autocomplete="off" />
      {#if !query}<kbd>/</kbd>{/if}
    </label>
  </header>

  <ul>
    {#each entries as e (e.id)}
      <li>
        <button id={'e-' + e.id} class:selected={e.id === selectedId} class:dragging={dragging === e.id} onclick={() => onselect(e.id)}
          draggable={canDrag} ondragstart={(ev) => dragstart(ev, e)} ondragend={() => (dragging = null)}
          title={canDrag ? 'Trascina su un gruppo per spostarla' : undefined}>
          <Avatar title={e.title} url={e.url} />
          <span class="text">
            <span class="t">{e.title}</span>
            <span class="s">{e.username || hostOf(e.url) || e.groupPath.join(' › ') || ' '}</span>
          </span>
          <span class="badges">
            {#if e.passkey}<Icon name="passkey" size={14} />{/if}
            {#if e.otp && !e.otp.error}<Icon name="shield" size={14} />{/if}
            {#if e.favorite}<Icon name="star" size={14} class="fav" />{/if}
          </span>
        </button>
      </li>
    {:else}
      <li class="empty">{query ? 'Nessuna voce trovata' : 'Nessuna voce'}</li>
    {/each}
  </ul>
</section>

<style>
  .list { height: 100%; display: flex; flex-direction: column; min-width: 0; background: var(--surface); border-right: 1px solid var(--border); }
  header { padding: 16px 14px 10px; display: grid; gap: 12px; border-bottom: 1px solid var(--border); }
  .top { display: flex; align-items: center; gap: 8px; }
  h1 { font-size: 18px; margin: 0; letter-spacing: -0.01em; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .count { font-size: 13px; color: var(--faint); font-variant-numeric: tabular-nums; }
  .menu { display: none; border: 0; background: none; padding: 6px; border-radius: 8px; cursor: pointer; color: var(--muted); }
  .menu:hover { background: var(--surface-2); }
  .new { display: grid; border: 0; background: var(--accent); color: var(--accent-text); width: 30px; height: 30px; place-items: center; border-radius: 9px; cursor: pointer; margin-left: 4px; }
  .new:hover { filter: brightness(1.08); }
  .search {
    display: flex; align-items: center; gap: 8px; background: var(--surface-2); border-radius: 10px; padding: 0 10px;
    color: var(--faint); border: 1px solid transparent; transition: border-color .15s, box-shadow .15s;
  }
  .search:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); background: var(--surface); }
  .search input { flex: 1; border: 0; background: none; outline: none; padding: 9px 0; min-width: 0; }
  .search input::-webkit-search-cancel-button { cursor: pointer; }
  kbd { font-family: var(--mono); font-size: 11px; border: 1px solid var(--border); border-radius: 5px; padding: 0 5px; color: var(--faint); }
  ul { list-style: none; margin: 0; padding: 6px; overflow-y: auto; flex: 1; }
  li button {
    display: flex; align-items: center; gap: 12px; width: 100%; border: 0; background: none; text-align: left;
    padding: 9px 10px; border-radius: 10px; cursor: pointer;
  }
  li button:hover { background: var(--surface-2); }
  li button.selected { background: var(--accent-soft); }
  li button.dragging { opacity: .45; }
  li button[draggable='true'] { -webkit-user-drag: element; }
  .text { flex: 1; min-width: 0; display: grid; }
  .t { font-weight: 560; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .s { font-size: 13px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .badges { display: flex; gap: 4px; color: var(--faint); }
  .badges :global(.fav) { color: var(--warn); fill: var(--warn); }
  .empty { padding: 40px 16px; text-align: center; color: var(--muted); }
  @media (max-width: 1000px) { .menu { display: grid; } }
</style>
