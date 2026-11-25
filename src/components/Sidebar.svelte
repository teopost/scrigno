<script>
  import Icon from './Icon.svelte';
  let { vault, filter, onfilter, onlock, counts } = $props();
  const is = (f) => filter.type === f.type && filter.id === f.id;
</script>

<nav class="sidebar" aria-label="Categorie">
  <div class="vault">
    <img src="./favicon.svg" alt="" width="28" height="28" />
    <div class="vname">
      <strong>{vault.name || 'Archivio'}</strong>
      <span>{vault.fileName}</span>
    </div>
  </div>

  <div class="section">
    <button class:active={is({ type: 'all' })} onclick={() => onfilter({ type: 'all' })}>
      <Icon name="grid" /> <span>Tutte le voci</span> <em>{vault.entries.length}</em>
    </button>
    <button class:active={is({ type: 'fav' })} onclick={() => onfilter({ type: 'fav' })}>
      <Icon name="star" /> <span>Preferiti</span> <em>{counts.fav}</em>
    </button>
    <button class:active={is({ type: 'otp' })} onclick={() => onfilter({ type: 'otp' })}>
      <Icon name="shield" /> <span>Con codice 2FA</span> <em>{counts.otp}</em>
    </button>
  </div>

  {#if vault.groups.length}
    <h2>Gruppi</h2>
    <div class="section">
      {#each vault.groups as g (g.id)}
        <button class:active={is({ type: 'group', id: g.id })} style:--d={g.depth} class="indent"
          onclick={() => onfilter({ type: 'group', id: g.id })}>
          <Icon name="folder" /> <span>{g.name}</span> <em>{g.total}</em>
        </button>
      {/each}
    </div>
  {/if}

  {#if vault.tags.length}
    <h2>Etichette</h2>
    <div class="section">
      {#each vault.tags as t (t.name)}
        <button class:active={is({ type: 'tag', id: t.name })} onclick={() => onfilter({ type: 'tag', id: t.name })}>
          <Icon name="tag" /> <span>{t.name}</span> <em>{t.count}</em>
        </button>
      {/each}
    </div>
  {/if}

  <div class="spacer"></div>
  <button class="lock" onclick={onlock} title="Blocca (Alt+L)"><Icon name="lock" /> <span>Blocca</span></button>
</nav>

<style>
  .sidebar {
    height: 100%; overflow-y: auto; background: var(--sidebar); padding: 14px 10px;
    display: flex; flex-direction: column; gap: 2px; border-right: 1px solid var(--border);
  }
  .vault { display: flex; align-items: center; gap: 10px; padding: 6px 8px 14px; }
  .vault img { border-radius: 8px; }
  .vname { display: grid; min-width: 0; }
  .vname strong { font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .vname span { font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .07em; color: var(--faint); margin: 16px 10px 4px; font-weight: 650; }
  .section { display: grid; gap: 1px; }
  button {
    display: flex; align-items: center; gap: 10px; width: 100%; border: 0; background: none;
    padding: 7px 10px; border-radius: 8px; cursor: pointer; text-align: left; color: var(--text); font-size: 14px;
  }
  button :global(svg) { color: var(--muted); flex: none; }
  button span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  button em { font-style: normal; font-size: 12px; color: var(--faint); font-variant-numeric: tabular-nums; }
  button:hover { background: color-mix(in srgb, var(--text) 6%, transparent); }
  button.active { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
  button.active :global(svg), button.active em { color: var(--accent); }
  .indent { padding-left: calc(10px + var(--d) * 16px); }
  .spacer { flex: 1; min-height: 16px; }
  .lock { color: var(--muted); }
</style>
