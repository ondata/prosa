import { lettura } from '../src/main.ts';
import { webUrl } from '../src/reader.ts';
import './reader.css';

const it = navigator.language.toLowerCase().startsWith('it');
const byId = (id) => document.getElementById(id);
const label = (id, value) => {
  byId(id).title = value;
  byId(id).setAttribute('aria-label', value);
};
label('to-top', it ? 'Torna all’inizio' : 'Back to top');
label('progress', it ? 'Avanzamento della lettura' : 'Reading progress');
label('options', it ? 'Preferenze di lettura' : 'Reading preferences');
label('smaller', it ? 'Riduci il testo' : 'Smaller text');
label('larger', it ? 'Ingrandisci il testo' : 'Larger text');
label('font', it ? 'Carattere' : 'Typeface');
label('theme', it ? 'Tema' : 'Theme');
byId('original').textContent = it ? 'Originale' : 'Original';
byId('original').title = 'Esc';
byId('auto').nextElementSibling.textContent = it ? 'Lettura automatica su questo sito' : 'Automatic reading on this site';
for (const [value, name] of Object.entries(it
  ? { system: 'Sistema', light: 'Chiaro', dark: 'Scuro' }
  : { system: 'System', light: 'Light', dark: 'Dark' })) byId('theme').add(new Option(name, value));

function readingProgress() {
  const button = byId('to-top');
  const line = byId('progress');
  const root = document.documentElement;
  let previous = scrollY;
  let run = 0;
  let returning = false;

  function progress() {
    const range = root.scrollHeight - root.clientHeight;
    const fraction = range > 0 ? Math.min(1, Math.max(0, scrollY / range)) : 0;
    line.style.transform = 'scaleX(' + fraction + ')';
    line.setAttribute('aria-valuenow', String(Math.round(fraction * 100)));
  }

  window.addEventListener('scroll', () => {
    progress();
    const delta = scrollY - previous;
    previous = scrollY;
    if (returning || !delta) return;
    // Match Android: count travel in one direction, even with a fine-grained trackpad.
    if (Math.sign(run) !== Math.sign(delta)) run = 0;
    run += delta;
    if (scrollY < innerHeight / 2 || run >= 24) button.inert = true;
    else if (scrollY > innerHeight * 1.5 && run <= -24) button.inert = false;
  }, { passive: true });

  button.onclick = () => {
    button.inert = true;
    run = 0;
    returning = scrollY > 0;
    const title = document.querySelector('main h1');
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    const instant = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: instant ? 'instant' : 'smooth' });
  };
  document.addEventListener('scrollend', () => { returning = false; });

  // Fonts, Aa and viewport changes can move the end without a scroll event.
  new ResizeObserver(progress).observe(document.body);
  window.addEventListener('resize', progress);
  progress();
}

window.addEventListener('message', (event) => {
  if (event.source !== parent || parent === window || !event.ports[0]) return;
  const { article, prefs, auto } = event.data ?? {};
  if (typeof article?.content !== 'string' || typeof article.title !== 'string' ||
      webUrl(article.url)?.origin !== event.origin) return;
  const port = event.ports[0];
  const appearance = {
    size: Number.isInteger(prefs?.size) ? Math.min(24, Math.max(16, prefs.size)) : 19,
    font: prefs?.font === 'atkinson' ? 'atkinson' : 'literata',
    theme: ['light', 'dark'].includes(prefs?.theme) ? prefs.theme : 'system',
    images: false,
  };
  lettura.show(article, appearance);
  readingProgress();
  for (const link of document.querySelectorAll('main a[href]')) {
    if (!webUrl(link.href)) link.removeAttribute('href');
    else {
      link.target = '_top';
      link.rel = 'noopener noreferrer';
    }
  }
  const limits = () => {
    byId('smaller').disabled = appearance.size <= 16;
    byId('larger').disabled = appearance.size >= 24;
  };
  limits();
  function update(change) {
    Object.assign(appearance, change);
    lettura.style(appearance);
    limits();
    port.postMessage({ appearance });
  }
  byId('font').value = appearance.font;
  byId('theme').value = appearance.theme;
  byId('font').onchange = (e) => update({ font: e.target.value });
  byId('theme').onchange = (e) => update({ theme: e.target.value });
  byId('smaller').onclick = () => update({ size: appearance.size - 1 });
  byId('larger').onclick = () => update({ size: appearance.size + 1 });
  byId('auto').checked = auto;
  port.onmessage = ({ data }) => {
    if (typeof data?.auto === 'boolean') byId('auto').checked = data.auto;
  };
  byId('auto').onchange = (e) => port.postMessage(e.target.checked ? 'auto' : 'manual');
  byId('options').onclick = () => {
    const settings = byId('settings');
    settings.hidden = !settings.hidden;
    byId('options').setAttribute('aria-expanded', String(!settings.hidden));
  };
  byId('original').onclick = () => port.postMessage('close');
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      port.postMessage('close');
    }
  });
  port.postMessage('ready');
}, { once: true });
