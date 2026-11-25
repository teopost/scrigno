<script>
  // Iniziale del titolo su un colore stabile ricavato dal dominio (o dal titolo).
  // Niente icone scaricate dai siti: nessuna richiesta esterna che riveli quali account hai.
  import { hostOf } from '../lib/search.js';
  let { title = '', url = '', size = 36 } = $props();
  const key = $derived(hostOf(url) || title.toLowerCase());
  const hue = $derived([...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 360);
  const letter = $derived((title.trim()[0] || '?').toUpperCase());
</script>

<span class="avatar" style:--h={hue} style:--s="{size}px" aria-hidden="true">{letter}</span>

<style>
  .avatar {
    flex: none;
    width: var(--s);
    height: var(--s);
    border-radius: calc(var(--s) * 0.28);
    display: grid;
    place-items: center;
    font-weight: 650;
    font-size: calc(var(--s) * 0.44);
    color: hsl(var(--h) 62% 34%);
    background: hsl(var(--h) 80% 92%);
    letter-spacing: -0.02em;
  }
  @media (prefers-color-scheme: dark) {
    .avatar { color: hsl(var(--h) 85% 80%); background: hsl(var(--h) 35% 22%); }
  }
</style>
