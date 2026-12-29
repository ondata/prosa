import { lettura } from '../src/main.ts';
import { toMarkdown } from '../src/markdown.ts';
import { isoDate, note, noteFileName } from '../src/note.ts';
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
label('share', it ? 'Condividi' : 'Share');
label('more', it ? 'Altre opzioni' : 'More options');
label('images', it ? 'Immagini' : 'Images');
label('pictures', it ? 'Immagini nell’articolo' : 'Images in the article');
byId('original').textContent = it ? 'Originale' : 'Original';
byId('original').title = 'Esc';
byId('copy').textContent = it ? 'Copia in Markdown' : 'Copy as Markdown';
byId('save').textContent = it ? 'Salva in Markdown' : 'Save as Markdown';
byId('auto').nextElementSibling.textContent = it ? 'Lettura automatica su questo sito' : 'Automatic reading on this site';
for (const [value, name] of Object.entries(it
  ? { system: 'Sistema', light: 'Chiaro', dark: 'Scuro' }
  : { system: 'System', light: 'Light', dark: 'Dark' })) byId('theme').add(new Option(name, value));
for (const [value, name] of Object.entries(it
  ? { hidden: 'Immagini nascoste', shown: 'Immagini visibili' }
  : { hidden: 'Images hidden', shown: 'Images shown' })) byId('pictures').add(new Option(name, value));

// The copy event needs no permission, and unlike navigator.clipboard a site's own policy cannot turn it off in this frame.
function copy(text) {
  let copied = false;
  const fill = (event) => {
    event.clipboardData.setData('text/plain', text);
    event.preventDefault();
    copied = true;
  };
  document.addEventListener('copy', fill);
  try {
    return document.execCommand('copy') && copied;
  } finally {
    // A refused command fires no event: the next copy must be the person's own.
    document.removeEventListener('copy', fill);
  }
}

// A jump to a note or a section stops below the header, which is taller when it wraps or Aa is open.
const header = document.querySelector('header');
new ResizeObserver(() => { document.documentElement.style.scrollPaddingTop = header.offsetHeight + 16 + 'px'; }).observe(header);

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

window.addEventListener('message', async (event) => {
  if (event.source !== parent || parent === window || !event.ports[0]) return;
  const { article, prefs, auto, back } = event.data ?? {};
  if (typeof article?.content !== 'string' || typeof article.title !== 'string' ||
      webUrl(article.url)?.origin !== event.origin) return;
  const port = event.ports[0];
  const appearance = {
    size: Number.isInteger(prefs?.size) ? Math.min(24, Math.max(16, prefs.size)) : 19,
    font: prefs?.font === 'atkinson' ? 'atkinson' : 'literata',
    theme: ['light', 'dark'].includes(prefs?.theme) ? prefs.theme : 'system',
    images: prefs?.images === true,
  };
  // The page's own image addresses, https only. The browser, not Prosa's lists, blocks what it blocks.
  const allowedImages = Array.isArray(article.images)
    ? article.images.filter((url) => typeof url === 'string' && url.startsWith('https:')) : [];
  const lead = typeof article.lead?.src === 'string' && typeof article.lead.alt === 'string'
    ? { src: article.lead.src, alt: article.lead.alt } : null;
  // As on Android (readerScroll): the background keeps how far each article was read, for the browser session.
  // Back or Forward to the page opens the reader there again; any other visit starts at the top.
  const saved = back === true ? await chrome.runtime.sendMessage({ place: article.url }).catch(() => 0) : 0;
  const start = Number.isFinite(saved) && saved > 0 ? saved : 0;
  // Copies: style() compares the new choice with the one on screen to know when to draw the article again.
  lettura.show({ ...article, allowedImages, lead }, { ...appearance });
  addEventListener('scrollend', () => {
    chrome.runtime.sendMessage({ place: article.url, scroll: Math.round(scrollY) }).catch(() => {});
  });
  readingProgress();
  // Turning images on or off draws the article again: its links need this each time. The browser opens web, email and
  // phone links; a link to another program, which Android would hand over, is left as text.
  function links() {
    for (const link of document.querySelectorAll('main a[href]')) {
      if (!webUrl(link.href) && !['mailto:', 'tel:'].includes(link.protocol)) link.removeAttribute('href');
      else {
        link.target = '_top';
        link.rel = 'noopener noreferrer';
      }
    }
  }
  links();
  const limits = () => {
    byId('smaller').disabled = appearance.size <= 16;
    byId('larger').disabled = appearance.size >= 24;
    byId('images').setAttribute('aria-pressed', String(appearance.images));
    byId('pictures').value = appearance.images ? 'shown' : 'hidden';
  };
  limits();
  function update(change) {
    Object.assign(appearance, change);
    lettura.style({ ...appearance });
    links();
    limits();
    port.postMessage({ appearance });
  }
  byId('font').value = appearance.font;
  byId('theme').value = appearance.theme;
  byId('font').onchange = (e) => update({ font: e.target.value });
  byId('theme').onchange = (e) => update({ theme: e.target.value });
  byId('smaller').onclick = () => update({ size: appearance.size - 1 });
  byId('larger').onclick = () => update({ size: appearance.size + 1 });
  byId('images').onclick = () => update({ images: !appearance.images });
  byId('pictures').onchange = (e) => update({ images: e.target.value === 'shown' });
  byId('auto').checked = auto;
  port.onmessage = ({ data }) => {
    if (typeof data?.auto === 'boolean') byId('auto').checked = data.auto;
    // A reader still hidden cannot scroll, nor one just shown that has no size yet (issue #454): go back to the place
    // at its first frame, once its fonts have loaded.
    if (data?.shown === true && start) requestAnimationFrame(() => document.fonts.ready.then(() => scrollTo(0, start)));
  };
  byId('auto').onchange = (e) => port.postMessage(e.target.checked ? 'auto' : 'manual');
  byId('options').onclick = () => {
    const settings = byId('settings');
    settings.hidden = !settings.hidden;
    byId('options').setAttribute('aria-expanded', String(!settings.hidden));
  };
  let notice;
  function say(text) {
    byId('said').textContent = text;
    clearTimeout(notice);
    notice = setTimeout(() => { byId('said').textContent = ''; }, 4000);
  }
  // As on Android: the copy is title, address and text; the saved note has the frontmatter too.
  byId('copy').onclick = () => {
    byId('actions').hidePopover();
    let copied = false;
    try {
      copied = copy('# ' + article.title + '\n\n' + article.url + '\n\n' + toMarkdown(article.content, article.url));
    } catch (error) {
      console.error(error);
    }
    say(copied ? (it ? 'Articolo copiato' : 'Article copied')
      : (it ? 'Non è stato possibile copiare l’articolo' : 'The article could not be copied'));
  };
  byId('save').onclick = async () => {
    byId('actions').hidePopover();
    say('');
    const created = isoDate(String(new Date()));
    const saved = await chrome.runtime.sendMessage({
      save: { text: note({ ...article, created }), name: noteFileName(article.title, created) },
    }).catch(() => false);
    if (!saved) say(it ? 'Non è stato possibile salvare l’articolo' : 'The article could not be saved');
  };
  // The system's share window, with the title and the address as in the app. Some browsers have none (Firefox 156 on a
  // computer), and a site's own policy can turn it off in this frame: then the address is copied.
  byId('share').onclick = async () => {
    if (navigator.share) {
      try {
        return await navigator.share({ title: article.title, url: article.url });
      } catch (error) {
        if (error.name !== 'NotAllowedError') return; // closed without choosing
      }
    }
    say(copy(article.url) ? (it ? 'Link copiato' : 'Link copied')
      : (it ? 'Non è stato possibile copiare il link' : 'The link could not be copied'));
  };
  byId('original').onclick = () => port.postMessage('close');
  document.addEventListener('keydown', (event) => {
    // With the menu open, Esc is the browser's: it closes the menu alone.
    if (event.key === 'Escape' && !byId('actions').matches(':popover-open')) {
      event.preventDefault();
      port.postMessage('close');
    }
    // The browser would print the tab: the original under one screen of the reader. Print the article.
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'p') {
      event.preventDefault();
      print();
    }
  });
  port.postMessage('ready');
}, { once: true });
