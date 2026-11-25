<script>
  import { generatePassword, strength, DEFAULTS } from '../lib/generator.js';
  import Icon from './Icon.svelte';

  let { onuse, onclose } = $props();
  const KEY = 'scrigno.generatore';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch {}
  let opts = $state({ ...DEFAULTS, ...saved });
  let value = $state('');
  const regen = () => (value = generatePassword(opts));
  $effect(() => {
    regen();
    try { localStorage.setItem(KEY, JSON.stringify(opts)); } catch {}
  });
  const s = $derived(strength(value));
</script>

<div class="gen" role="group" aria-label="Generatore di password">
  <div class="preview">
    <span class="pw">{value}</span>
    <button type="button" class="ic" onclick={regen} title="Rigenera"><Icon name="refresh" /></button>
  </div>
  <div class="meter l{s.level}"><span></span></div>
  <label class="len">
    <span>Lunghezza <strong>{opts.length}</strong></span>
    <input type="range" min="8" max="64" bind:value={opts.length} />
  </label>
  <div class="opts">
    <label><input type="checkbox" bind:checked={opts.lower} /> a-z</label>
    <label><input type="checkbox" bind:checked={opts.upper} /> A-Z</label>
    <label><input type="checkbox" bind:checked={opts.digits} /> 0-9</label>
    <label><input type="checkbox" bind:checked={opts.symbols} /> !#$%</label>
    <label title="Esclude I, l, 1, O, 0, o"><input type="checkbox" bind:checked={opts.avoidAmbiguous} /> Senza caratteri ambigui</label>
  </div>
  <div class="actions">
    <button type="button" class="btn" onclick={onclose}>Annulla</button>
    <button type="button" class="btn primary" onclick={() => onuse(value)}><Icon name="check" size={16} /> Usa questa</button>
  </div>
</div>

<style>
  .gen { border: 1px solid var(--border); background: var(--surface-2); border-radius: 12px; padding: 12px; display: grid; gap: 10px; margin-top: 8px; }
  .preview { display: flex; align-items: center; gap: 6px; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 6px 6px 6px 12px; }
  .pw { flex: 1; font-family: var(--mono); font-size: 15px; overflow-wrap: anywhere; }
  .ic { border: 0; background: none; padding: 6px; border-radius: 8px; cursor: pointer; color: var(--muted); display: grid; }
  .ic:hover { color: var(--accent); background: var(--surface-2); }
  .len { display: grid; gap: 4px; font-size: 13px; color: var(--muted); }
  .len strong { color: var(--text); }
  .len input { accent-color: var(--accent); }
  .opts { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 13px; }
  .opts label { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
  .opts input { accent-color: var(--accent); }
  .actions { display: flex; justify-content: flex-end; gap: 8px; }
  .meter { height: 4px; border-radius: 4px; background: var(--border); overflow: hidden; }
  .meter span { display: block; height: 100%; width: 0; transition: width .2s, background .2s; }
  .l1 span { width: 25%; background: var(--danger); } .l2 span { width: 50%; background: var(--warn); }
  .l3 span { width: 75%; background: var(--accent); } .l4 span { width: 100%; background: var(--ok); }
  .btn { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--border); background: var(--surface); border-radius: 8px; padding: 7px 12px; cursor: pointer; font-size: 14px; }
  .btn.primary { background: var(--accent); color: var(--accent-text); border-color: transparent; font-weight: 600; }
</style>
