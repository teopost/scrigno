<script>
  import Icon from './Icon.svelte';
  let { vault, filter, onfilter, onlock, counts, save, onnewgroup, onretry, ondownloadcopy, onmoveentry } = $props();
  const DRAG_TYPE = 'application/x-scrigno-entry';
  let dropTarget = $state(null);
  const isEntryDrag = (ev) => onmoveentry && [...(ev.dataTransfer?.types || [])].includes(DRAG_TYPE);
  function dragover(ev, id) {
    if (!isEntryDrag(ev)) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'move';
    dropTarget = id;
  }
  function drop(ev, id) {
    if (!isEntryDrag(ev)) return;
    ev.preventDefault();
    dropTarget = null;
    const entryId = ev.dataTransfer.getData(DRAG_TYPE);
    if (entryId) onmoveentry(entryId, id);
  }
  const hhmm = (d) => d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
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
    {#if counts.passkey}
      <button class:active={is({ type: 'passkey' })} onclick={() => onfilter({ type: 'passkey' })}>
        <Icon name="passkey" /> <span>Con passkey</span> <em>{counts.passkey}</em>
      </button>
    {/if}
  </div>

  <h2 class="with-action">Gruppi <button class="mini" onclick={onnewgroup} title="Nuovo gruppo" aria-label="Nuovo gruppo"><Icon name="plus" size={14} /></button></h2>
  {#if vault.groups.length}
    <div class="section">
      {#each vault.groups as g (g.id)}
        <button class:active={is({ type: 'group', id: g.id })} class:drop={dropTarget === g.id} style:--d={g.depth} class="indent"
          onclick={() => onfilter({ type: 'group', id: g.id })}
          ondragover={(ev) => dragover(ev, g.id)} ondragenter={(ev) => dragover(ev, g.id)}
          ondragleave={() => { if (dropTarget === g.id) dropTarget = null; }} ondrop={(ev) => drop(ev, g.id)}>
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
  <div class="save {save.kind}" role="status">
    {#if save.kind === 'saving'}<span class="dot"></span> Salvataggio…
    {:else if save.kind === 'ok'}<Icon name="cloud" size={16} /> Salvato alle {hhmm(save.at)}
    {:else if save.kind === 'error'}<Icon name="alert" size={16} /> <span title={save.message}>Non salvato</span> <button class="link" onclick={onretry}>Riprova</button>
    {:else if save.kind === 'local'}<Icon name="alert" size={16} /> Modifiche solo in memoria <button class="link" onclick={ondownloadcopy}>Scarica copia</button>
    {:else if vault.source.kind === 'server'}<Icon name="cloud" size={16} /> Sul server
    {:else if vault.source.kind === 'demo'}<Icon name="file" size={16} /> Archivio di prova (non si salva)
    {:else}<Icon name="file" size={16} /> File locale
    {/if}
  </div>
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
  button.drop { background: var(--accent); color: var(--accent-text); box-shadow: 0 0 0 2px var(--accent-soft); }
  button.drop :global(svg), button.drop em { color: var(--accent-text); }
  .spacer { flex: 1; min-height: 16px; }
  .lock { color: var(--muted); }
  .with-action { display: flex; align-items: center; justify-content: space-between; }
  .mini { width: auto; padding: 2px; border-radius: 6px; color: var(--faint); }
  .mini:hover { color: var(--accent); }
  .save { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 8px 10px; font-size: 12.5px; color: var(--muted); }
  .save.error, .save.local { color: var(--warn); }
  .save .link { width: auto; padding: 0; color: var(--accent); font-size: 12.5px; text-decoration: underline; }
  .save .link:hover { background: none; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); animation: pulse 1s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .3; } }
</style>
