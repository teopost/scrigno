<script>
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';
  import Generator from './Generator.svelte';
  import { validateForm, passkeySummary } from '../lib/edit.js';
  import { parsePasskeyFile } from '../lib/passkey.js';
  import { strength } from '../lib/generator.js';

  let { initial, groups, rootId, isNew, onsave, oncancel, ondelete, busy = false } = $props();

  // copia di lavoro: le modifiche diventano effettive solo con "Salva"
  // svelte-ignore state_referenced_locally
  let form = $state($state.snapshot(initial));
  // svelte-ignore state_referenced_locally
  let tagsText = $state(initial.tags.join(', '));
  let newFiles = $state.raw([]); // [{ name, data, size }]
  // svelte-ignore state_referenced_locally
  let showPw = $state(isNew);
  let showGen = $state(false);
  let error = $state('');
  let titleInput = $state();
  const MAX_FILE = 10 * 1024 * 1024;

  const s = $derived(strength(form.password));
  $effect(() => { titleInput?.focus(); });

  function submit(ev) {
    ev?.preventDefault();
    form.tags = tagsText.split(',').map((t) => t.trim()).filter(Boolean);
    const err = validateForm(form);
    if (err) { error = err; return; }
    error = '';
    onsave($state.snapshot(form), { add: newFiles });
  }
  function addField() {
    form.custom.push({ key: '', value: '', protected: false });
  }
  async function addFiles(ev) {
    const input = ev.currentTarget;
    const picked = [...(input.files || [])];
    input.value = '';
    for (const f of picked) {
      if (f.size > MAX_FILE) { error = `${f.name} supera i 10 MB.`; continue; }
      newFiles = [...newFiles, { name: f.name, size: f.size, data: await f.arrayBuffer() }];
    }
  }
  function keydown(ev) {
    if ((ev.ctrlKey || ev.metaKey) && (ev.key === 's' || ev.key === 'Enter')) { ev.preventDefault(); submit(); }
    else if (ev.key === 'Escape' && !showGen) { ev.stopPropagation(); oncancel(); }
  }
  // passkey: file .passkey letto nel browser, salvato solo con "Salva"
  async function importPasskey(ev) {
    const input = ev.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > 64 * 1024) { error = 'Il file è troppo grande per essere un .passkey.'; return; }
    const content = await file.text();
    try {
      const { passkey, url } = parsePasskeyFile(content);
      form.passkeyFile = content;
      form.passkeyAction = 'import';
      form.passkey = passkeySummary(passkey);
      // voce nuova o vuota: si compilano titolo, utente e sito dal file
      if (!form.title.trim()) form.title = passkey.relyingParty;
      if (!form.username.trim()) form.username = passkey.username;
      if (!form.url.trim()) form.url = url || 'https://' + passkey.relyingParty;
      error = '';
    } catch (e) {
      error = e.message;
    }
  }
  function removePasskey() {
    form.passkeyAction = initial.passkey ? 'remove' : 'keep';
    form.passkeyFile = '';
    form.passkey = null;
  }
  function undoPasskey() {
    form.passkeyAction = 'keep';
    form.passkeyFile = '';
    form.passkey = initial.passkey ? { ...initial.passkey } : null;
  }
  const kb = (n) => n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form class="editor" onsubmit={submit} onkeydown={keydown}>
  <div class="top">
    <button type="button" class="btn ghost" onclick={oncancel}>Annulla</button>
    <span class="what">{isNew ? 'Nuova voce' : 'Modifica'}</span>
    <button type="submit" class="btn primary" disabled={busy}><Icon name="check" size={16} /> Salva</button>
  </div>

  <header>
    <Avatar title={form.title || '?'} url={form.url} size={56} />
    <input bind:this={titleInput} class="title" bind:value={form.title} placeholder="Titolo" aria-label="Titolo" />
    <button type="button" class="star" class:on={form.favorite} onclick={() => (form.favorite = !form.favorite)}
      title={form.favorite ? 'Togli dai preferiti' : 'Aggiungi ai preferiti'} aria-pressed={form.favorite}>
      <Icon name="star" size={22} />
    </button>
  </header>

  {#if error}<p class="err" role="alert"><Icon name="alert" size={16} /> {error}</p>{/if}

  <div class="card">
    <label class="row">
      <span class="label">Nome utente</span>
      <input bind:value={form.username} autocomplete="off" spellcheck="false" />
    </label>
    <div class="row">
      <label class="label" for="pw">Password</label>
      <div class="inline">
        <input id="pw" class="mono" type={showPw ? 'text' : 'password'} bind:value={form.password} autocomplete="new-password" spellcheck="false" />
        <button type="button" class="ic" onclick={() => (showPw = !showPw)} title={showPw ? 'Nascondi' : 'Mostra'}><Icon name={showPw ? 'eyeOff' : 'eye'} /></button>
        <button type="button" class="ic" onclick={() => (showGen = !showGen)} title="Genera una password"><Icon name="wand" /></button>
      </div>
      {#if form.password}
        <div class="strength l{s.level}"><span class="bar"><span></span></span> {s.label}</div>
      {/if}
      {#if showGen}
        <Generator onuse={(v) => { form.password = v; showPw = true; showGen = false; }} onclose={() => (showGen = false)} />
      {/if}
    </div>
    <label class="row">
      <span class="label">Sito web</span>
      <input bind:value={form.url} placeholder="https://" autocomplete="off" spellcheck="false" inputmode="url" />
    </label>
    <label class="row">
      <span class="label">Codice 2FA <small>link otpauth:// oppure il segreto</small></span>
      <input class="mono" bind:value={form.otp} autocomplete="off" spellcheck="false" placeholder="Facoltativo" />
    </label>
  </div>

  <h2>Campi personalizzati</h2>
  <div class="card">
    {#each form.custom as c, i}
      <div class="row field">
        <input class="key" bind:value={c.key} placeholder="Nome del campo" aria-label="Nome del campo" />
        <div class="inline">
          <input class:mono={c.protected} type={c.protected ? 'password' : 'text'} bind:value={c.value} placeholder="Valore" aria-label="Valore" autocomplete="off" />
          <button type="button" class="ic" class:active={c.protected} onclick={() => (c.protected = !c.protected)}
            title={c.protected ? 'Campo protetto (nascosto)' : 'Rendi protetto'}><Icon name="lock" /></button>
          <button type="button" class="ic danger" onclick={() => form.custom.splice(i, 1)} title="Rimuovi"><Icon name="trash" /></button>
        </div>
      </div>
    {/each}
    <button type="button" class="add" onclick={addField}><Icon name="plus" size={16} /> Aggiungi un campo</button>
  </div>

  <h2>Passkey</h2>
  <div class="card">
    {#if form.passkey}
      <div class="row file"><Icon name="passkey" size={16} />
        <span class="fname">{form.passkey.relyingParty}{#if form.passkey.username}{" · " + form.passkey.username}{/if}
          {#if form.passkeyAction === 'import'}<small>{initial.passkey ? 'sostituisce quella attuale' : 'nuova'}</small>{/if}</span>
        {#if form.passkeyAction === 'import' && initial.passkey}
          <button type="button" class="ic" onclick={undoPasskey} title="Tieni quella attuale"><Icon name="refresh" /></button>
        {/if}
        <button type="button" class="ic danger" onclick={removePasskey} title="Togli la passkey dalla voce"><Icon name="trash" /></button>
      </div>
    {:else if form.passkeyAction === 'remove'}
      <div class="row file"><Icon name="passkey" size={16} /> <span class="fname faint">La passkey verrà tolta (resta nella cronologia della voce)</span>
        <button type="button" class="ic" onclick={undoPasskey} title="Annulla"><Icon name="refresh" /></button>
      </div>
    {/if}
    <label class="add"><input type="file" accept=".passkey,application/json" class="sr-only" onchange={importPasskey} /><Icon name="upload" size={16} />
      {form.passkey ? 'Sostituisci con un file .passkey' : 'Importa un file .passkey'}</label>
  </div>

  <h2>Note</h2>
  <div class="card"><textarea bind:value={form.notes} rows="4" aria-label="Note"></textarea></div>

  <h2>Organizzazione</h2>
  <div class="card">
    <label class="row">
      <span class="label">Gruppo</span>
      <select bind:value={form.groupId}>
        <option value={rootId}>Nessun gruppo</option>
        {#each groups as g (g.id)}<option value={g.id}>{'  '.repeat(g.depth)}{g.name}</option>{/each}
      </select>
    </label>
    <label class="row">
      <span class="label">Etichette <small>separate da virgole</small></span>
      <input bind:value={tagsText} placeholder="lavoro, casa" autocomplete="off" />
    </label>
  </div>

  <h2>Allegati</h2>
  <div class="card">
    {#each form.attachments as a}
      <div class="row file"><Icon name="paperclip" size={16} /> <span class="fname">{a}</span>
        <button type="button" class="ic danger" onclick={() => (form.attachments = form.attachments.filter((x) => x !== a))} title="Rimuovi"><Icon name="trash" /></button>
      </div>
    {/each}
    {#each newFiles as f}
      <div class="row file"><Icon name="paperclip" size={16} /> <span class="fname">{f.name} <small>nuovo · {kb(f.size)}</small></span>
        <button type="button" class="ic danger" onclick={() => (newFiles = newFiles.filter((x) => x !== f))} title="Rimuovi"><Icon name="trash" /></button>
      </div>
    {/each}
    <label class="add"><input type="file" multiple class="sr-only" onchange={addFiles} /><Icon name="plus" size={16} /> Aggiungi un allegato</label>
  </div>

  {#if !isNew}
    <button type="button" class="delete" onclick={ondelete}><Icon name="trash" size={16} /> Sposta nel cestino</button>
  {/if}
  <p class="hint">Ctrl+S per salvare, Esc per annullare. La versione precedente resta nella cronologia della voce.</p>
</form>

<style>
  .editor { height: 100%; overflow-y: auto; padding: 0 clamp(16px, 4vw, 48px) 40px; max-width: 820px; }
  .top {
    position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 8px;
    padding: 14px 0; background: var(--bg); margin-bottom: 8px;
  }
  .what { flex: 1; text-align: center; font-weight: 600; color: var(--muted); font-size: 14px; }
  header { display: flex; align-items: center; gap: 14px; margin-bottom: 18px; }
  .title { flex: 1; min-width: 0; font-size: 22px; font-weight: 600; border: 0; border-bottom: 2px solid var(--border); background: none; padding: 6px 2px; outline: none; letter-spacing: -0.01em; }
  .title:focus { border-color: var(--accent); }
  .star { border: 0; background: none; cursor: pointer; color: var(--faint); padding: 6px; border-radius: 8px; display: grid; }
  .star.on { color: var(--warn); }
  .star.on :global(svg) { fill: var(--warn); }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .07em; color: var(--faint); margin: 22px 4px 8px; font-weight: 650; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow); overflow: hidden; }
  .row { display: grid; gap: 4px; padding: 10px 12px 10px 16px; }
  .row + .row, .card > .add { border-top: 1px solid var(--border); }
  .label { font-size: 12px; color: var(--muted); }
  .label small { color: var(--faint); margin-left: 4px; }
  input:not([type=checkbox]):not([type=range]):not(.title), select, textarea {
    width: 100%; border: 1px solid transparent; background: var(--surface-2); border-radius: 8px; padding: 8px 10px; outline: none; font: inherit; color: inherit;
  }
  input:focus, select:focus, textarea:focus { border-color: var(--accent) !important; background: var(--surface) !important; }
  textarea { border: 0; border-radius: 0; background: none; resize: vertical; padding: 12px 16px; display: block; }
  .card > textarea { background: none !important; }
  .mono { font-family: var(--mono); font-size: 14.5px; }
  .inline { display: flex; align-items: center; gap: 4px; }
  .inline input { flex: 1; min-width: 0; }
  .field { grid-template-columns: minmax(100px, 200px) 1fr; align-items: center; gap: 8px; }
  .key { font-size: 13px; }
  .ic { border: 0; background: none; padding: 7px; border-radius: 8px; cursor: pointer; color: var(--faint); display: grid; flex: none; }
  .ic:hover { background: var(--surface-2); color: var(--accent); }
  .ic.active { color: var(--accent); }
  .ic.danger:hover { color: var(--danger); }
  .add { display: flex; align-items: center; gap: 6px; width: 100%; border: 0; background: none; padding: 12px 16px; cursor: pointer; color: var(--accent); font-size: 14px; text-align: left; }
  .add:hover { background: var(--surface-2); }
  .file { display: flex; align-items: center; gap: 8px; }
  .fname { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .fname small { color: var(--faint); margin-left: 4px; }
  .faint { color: var(--faint); }
  .strength { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); }
  .strength .bar { width: 120px; height: 4px; border-radius: 4px; background: var(--border); overflow: hidden; }
  .strength .bar span { display: block; height: 100%; }
  .l1 .bar span { width: 25%; background: var(--danger); } .l2 .bar span { width: 50%; background: var(--warn); }
  .l3 .bar span { width: 75%; background: var(--accent); } .l4 .bar span { width: 100%; background: var(--ok); }
  .btn { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--border); background: var(--surface); border-radius: 9px; padding: 8px 14px; cursor: pointer; font-size: 14px; font-weight: 550; }
  .btn.primary { background: var(--accent); color: var(--accent-text); border-color: transparent; }
  .btn.primary:disabled { opacity: .6; }
  .btn.ghost { border-color: transparent; background: none; color: var(--accent); }
  .delete { margin-top: 24px; display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--border); background: var(--surface); color: var(--danger); border-radius: 9px; padding: 9px 14px; cursor: pointer; }
  .delete:hover { border-color: var(--danger); }
  .err { display: flex; gap: 8px; align-items: center; color: var(--danger); margin: -6px 0 12px; font-size: 14px; }
  .hint { font-size: 12px; color: var(--faint); margin-top: 16px; }
  @media (max-width: 560px) { .field { grid-template-columns: 1fr; } }
</style>
