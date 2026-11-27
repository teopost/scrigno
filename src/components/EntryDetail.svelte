<script>
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';
  import Totp from './Totp.svelte';
  import { reveal } from '../lib/kdbx.js';
  import { copy } from '../lib/ui.svelte.js';
  import { hostOf, safeHref } from '../lib/search.js';

  let { entry, onback, onedit, ondownload, onexportpasskey } = $props();

  // campi protetti mostrati in chiaro (si azzera cambiando voce grazie al {#key} nel genitore)
  let shown = $state({});
  const toggle = (k) => (shown[k] = !shown[k]);
  const dots = (v) => '•'.repeat(Math.min(16, Math.max(8, reveal(v).length)));
  const fmt = (d) => d ? d.toLocaleString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
  const href = $derived(safeHref(entry.url));
  const expired = $derived(entry.expires && entry.expires < new Date());
  const ALGO = { ES256: 'ECDSA P-256', EdDSA: 'Ed25519', RS256: 'RSA' };
</script>

<article class="detail">
  <div class="bar">
    <button class="back" onclick={onback}><Icon name="back" /> Voci</button>
    <button class="edit" onclick={onedit}><Icon name="edit" size={16} /> Modifica</button>
  </div>

  <header>
    <Avatar title={entry.title} url={entry.url} size={56} />
    <div class="head">
      <h1>{entry.title}{#if entry.favorite}<Icon name="star" size={18} class="fav" />{/if}</h1>
      {#if entry.groupPath.length}<p class="path"><Icon name="folder" size={14} /> {entry.groupPath.join(' › ')}</p>{/if}
    </div>
    <button class="edit wide" onclick={onedit} title="Modifica (E)"><Icon name="edit" size={16} /> Modifica</button>
  </header>

  {#if expired}
    <p class="warn"><Icon name="alert" size={16} /> Questa voce è scaduta il {fmt(entry.expires)}.</p>
  {/if}

  <div class="card">
    {#if entry.username}
      <div class="row">
        <span class="label">Nome utente</span>
        <span class="value">{entry.username}</span>
        <button class="ic" onclick={() => copy(entry.username, 'Nome utente')} title="Copia"><Icon name="copy" /></button>
      </div>
    {/if}
    {#if entry.hasPassword}
      <div class="row">
        <span class="label">Password</span>
        <span class="value mono" class:masked={!shown.__pw}>{shown.__pw ? reveal(entry.password) : dots(entry.password)}</span>
        <button class="ic" onclick={() => toggle('__pw')} title={shown.__pw ? 'Nascondi' : 'Mostra'}><Icon name={shown.__pw ? 'eyeOff' : 'eye'} /></button>
        <button class="ic" onclick={() => copy(reveal(entry.password), 'Password')} title="Copia"><Icon name="copy" /></button>
      </div>
    {/if}
    {#if entry.otp}
      <div class="row">
        <span class="label">Codice 2FA</span>
        {#if entry.otp.error}
          <span class="value err">{entry.otp.error}</span>
        {:else}
          <span class="value"><Totp cfg={entry.otp} /></span>
        {/if}
      </div>
    {/if}
    {#if entry.url}
      <div class="row">
        <span class="label">Sito web</span>
        {#if href}
          <a class="value link" href={href} target="_blank" rel="noopener noreferrer">{hostOf(entry.url) || entry.url} <Icon name="external" size={14} /></a>
        {:else}
          <span class="value">{entry.url}</span>
        {/if}
        <button class="ic" onclick={() => copy(entry.url, 'Indirizzo')} title="Copia"><Icon name="copy" /></button>
      </div>
    {/if}
    {#each entry.custom as c (c.key)}
      <div class="row">
        <span class="label">{c.key}</span>
        <span class="value" class:mono={c.protected} class:masked={c.protected && !shown[c.key]}>
          {c.protected && !shown[c.key] ? dots(c.value) : reveal(c.value)}
        </span>
        {#if c.protected}
          <button class="ic" onclick={() => toggle(c.key)} title={shown[c.key] ? 'Nascondi' : 'Mostra'}><Icon name={shown[c.key] ? 'eyeOff' : 'eye'} /></button>
        {/if}
        <button class="ic" onclick={() => copy(reveal(c.value), c.key)} title="Copia"><Icon name="copy" /></button>
      </div>
    {/each}
    {#if !entry.username && !entry.hasPassword && !entry.otp && !entry.url && !entry.custom.length && !entry.passkey}
      <div class="row"><span class="value faint">Nessun campo</span></div>
    {/if}
  </div>

  {#if entry.passkey}
    <h2>Passkey</h2>
    <div class="card">
      <div class="row">
        <span class="label">Sito</span>
        <span class="value pk"><Icon name="passkey" size={16} /> {entry.passkey.relyingParty}</span>
        <button class="ic" onclick={() => copy(entry.passkey.relyingParty, 'Sito')} title="Copia"><Icon name="copy" /></button>
      </div>
      {#if entry.passkey.username}
        <div class="row">
          <span class="label">Nome utente della passkey</span>
          <span class="value">{entry.passkey.username}</span>
          <button class="ic" onclick={() => copy(entry.passkey.username, 'Nome utente')} title="Copia"><Icon name="copy" /></button>
        </div>
      {/if}
      <div class="row">
        <span class="label">Chiave</span>
        <span class="value faint small">{ALGO[entry.passkey.algorithm] || 'Formato non riconosciuto'} · ID {entry.passkey.credentialId.slice(0, 12)}…</span>
        <button class="ic" onclick={onexportpasskey} title="Esporta il file .passkey"><Icon name="download" /></button>
      </div>
    </div>
    <p class="hint">Per accedere ai siti con la passkey serve KeePassXC con l'estensione del browser (o Strongbox, KeePassDX):
      Scrigno la conserva e la sincronizza, ma una pagina web non può firmare gli accessi ad altri siti.</p>
  {/if}

  {#if entry.notes}
    <h2>Note</h2>
    <div class="card notes">{entry.notes}</div>
  {/if}

  {#if entry.attachments.length}
    <h2>Allegati</h2>
    <div class="card">
      {#each entry.attachments as a}
        <div class="row"><Icon name="paperclip" size={16} /> <span class="value">{a}</span>
          <button class="ic" onclick={() => ondownload(a)} title="Scarica"><Icon name="download" /></button>
        </div>
      {/each}
    </div>
  {/if}

  {#if entry.tags.length}
    <div class="tags">{#each entry.tags as t}<span class="chip"><Icon name="tag" size={12} /> {t}</span>{/each}</div>
  {/if}

  <footer>
    <span>Modificata {fmt(entry.modified)}</span>
    <span>Creata {fmt(entry.created)}</span>
  </footer>
</article>

<style>
  .detail { height: 100%; overflow-y: auto; padding: 28px clamp(16px, 4vw, 48px) 40px; max-width: 820px; }
  .bar { display: none; margin: -12px 0 12px; justify-content: space-between; }
  .edit { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--border); background: var(--surface); border-radius: 9px; padding: 7px 12px; cursor: pointer; font-size: 14px; font-weight: 550; color: var(--text); }
  .edit:hover { border-color: var(--accent); color: var(--accent); }
  .wide { margin-left: auto; flex: none; }
  .back { display: inline-flex; align-items: center; gap: 4px; border: 0; background: none; color: var(--accent); cursor: pointer; padding: 6px 4px; font-weight: 550; }
  header { display: flex; align-items: center; gap: 16px; margin-bottom: 22px; }
  .head { min-width: 0; }
  h1 { font-size: 24px; margin: 0; letter-spacing: -0.02em; display: flex; align-items: center; gap: 8px; overflow-wrap: anywhere; }
  h1 :global(.fav) { color: var(--warn); fill: var(--warn); flex: none; }
  .path { margin: 4px 0 0; color: var(--muted); font-size: 13px; display: flex; align-items: center; gap: 6px; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .07em; color: var(--faint); margin: 24px 4px 8px; font-weight: 650; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow); overflow: hidden; }
  .row { display: flex; align-items: center; gap: 6px; padding: 10px 10px 10px 16px; min-height: 58px; flex-wrap: wrap; }
  .row + .row { border-top: 1px solid var(--border); }
  .label { width: 100%; font-size: 12px; color: var(--muted); margin-bottom: -2px; }
  .value { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .mono { font-family: var(--mono); font-size: 14.5px; }
  .masked { letter-spacing: .12em; color: var(--muted); }
  .faint { color: var(--faint); }
  .small { font-size: 13px; }
  .pk { display: inline-flex; align-items: center; gap: 6px; }
  .pk :global(svg) { color: var(--accent); flex: none; }
  .hint { font-size: 12px; color: var(--faint); margin: 8px 4px 0; }
  .err { color: var(--danger); font-size: 14px; }
  .link { color: var(--accent); text-decoration: none; display: inline-flex; align-items: center; gap: 4px; flex: 0 1 auto; margin-right: auto; }
  .link:hover { text-decoration: underline; }
  .ic { border: 0; background: none; padding: 7px; border-radius: 8px; cursor: pointer; color: var(--faint); display: grid; }
  .ic:hover { background: var(--surface-2); color: var(--accent); }
  .notes { padding: 14px 16px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 20px; }
  .chip { display: inline-flex; align-items: center; gap: 4px; font-size: 12.5px; padding: 3px 9px; border-radius: 999px; background: var(--surface-2); color: var(--muted); border: 1px solid var(--border); }
  .warn { display: flex; gap: 8px; align-items: center; color: var(--warn); margin: -8px 0 16px; font-size: 14px; }
  footer { margin-top: 28px; display: flex; flex-wrap: wrap; gap: 4px 18px; font-size: 12px; color: var(--faint); }
  @media (max-width: 700px) { .bar { display: flex; } .wide { display: none; } .detail { padding-top: 20px; } }
</style>
