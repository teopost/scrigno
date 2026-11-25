<script>
  import { totpCode, totpRemaining } from '../lib/totp.js';
  import { copy } from '../lib/ui.svelte.js';
  import Icon from './Icon.svelte';

  let { cfg } = $props();
  let code = $state('');
  let remaining = $state(0);

  $effect(() => {
    let alive = true;
    let lastCounter = -1;
    const tick = async () => {
      const now = Date.now();
      remaining = totpRemaining(cfg, now);
      const counter = Math.floor(now / 1000 / cfg.period);
      if (counter !== lastCounter) {
        lastCounter = counter;
        const c = await totpCode(cfg, now);
        if (alive) code = c;
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => { alive = false; clearInterval(t); };
  });

  const pretty = $derived(code.length === 6 ? code.slice(0, 3) + ' ' + code.slice(3) : code.length === 8 ? code.slice(0, 4) + ' ' + code.slice(4) : code);
  const R = 9;
  const C = 2 * Math.PI * R;
  const offset = $derived(C * (1 - remaining / cfg.period));
</script>

<button class="totp" class:low={remaining <= 5} onclick={() => copy(code, 'Codice 2FA')} title="Copia il codice">
  <span class="code">{pretty}</span>
  <svg class="ring" width="24" height="24" viewBox="0 0 24 24" aria-label="{remaining} secondi">
    <circle cx="12" cy="12" r={R} class="track" />
    <circle cx="12" cy="12" r={R} class="bar" stroke-dasharray={C} stroke-dashoffset={offset} transform="rotate(-90 12 12)" />
  </svg>
  <span class="secs">{remaining}s</span>
  <Icon name="copy" size={16} class="copy-ic" />
</button>

<style>
  .totp {
    display: inline-flex; align-items: center; gap: 10px;
    background: none; border: 0; padding: 0; cursor: pointer; text-align: left;
  }
  .code { font-family: var(--mono); font-size: 22px; font-weight: 600; letter-spacing: 0.06em; color: var(--accent); }
  .low .code { color: var(--warn); }
  .ring circle { fill: none; stroke-width: 2.5; }
  .track { stroke: var(--border); }
  .bar { stroke: var(--accent); transition: stroke-dashoffset 1s linear; stroke-linecap: round; }
  .low .bar { stroke: var(--warn); }
  .secs { font-size: 12px; color: var(--muted); min-width: 2.2em; font-variant-numeric: tabular-nums; }
  .totp :global(.copy-ic) { color: var(--faint); }
  .totp:hover :global(.copy-ic) { color: var(--accent); }
</style>
