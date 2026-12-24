import './styles.css';
import type { Lead } from './images';
import { placeIn } from './places';
import { renderArticle } from './reader';
import { spokenBlocks, type Spoken } from './speech';

type Article = { title: string; content: string; url: string; allowedImages?: string[]; lead?: Lead | null; lang?: string; dir?: string; byline?: string; published?: string };
type Prefs = { size: number; font: string; theme: string; images: boolean };
// Injected by MainActivity only into this local page (origin http://tauri.localhost).
declare const letturaNative: { postMessage(message: string): void } | undefined;

const main = document.querySelector('main')!;
// The few words of this view follow the system language: Italian, or English for any other.
const italian = navigator.language.toLowerCase().startsWith('it');
const text = italian
  ? { minutes: 'min di lettura', otherSite: ' (altro sito)', deleted: ' (testo cancellato)', loading: 'Caricamento dell’articolo…', tagline: 'Il web, da leggere.', help: 'Cerca qualcosa o scrivi un indirizzo qui sotto, oppure apri un link da un’altra app.', limits: 'Prosa legge solo ciò che il sito mostra a tutti: non aggira i paywall. Per gli articoli riservati agli abbonati, e per le pagine che non sono articoli, mostra la pagina originale.' }
  : { minutes: 'min read', otherSite: ' (other site)', deleted: ' (deleted text)', loading: 'Loading the article…', tagline: 'The web, for reading.', help: 'Search for something or type an address below, or open a link from another app.', limits: 'Prosa reads only what a site shows to everyone: it does not get around paywalls. For subscriber-only articles, and for pages that are not articles, it shows the original page.' };
document.documentElement.lang = italian ? 'it' : 'en';
if (main.classList.contains('start')) {
  main.querySelector('.tagline')!.textContent = text.tagline;
  main.querySelector('.help')!.textContent = text.help;
  main.querySelector('.limits')!.textContent = text.limits;
}
const send = (message: string) => typeof letturaNative !== 'undefined' && letturaNative.postMessage(message);

let shown: { article: Article; prefs: Prefs } | null = null; // the article on screen
let kept: { url: string; block: number; top: number } | null = null; // where the reader was, for the next show() of that article
let marked: { element: Element; at: number } | null = null; // the paragraph being read aloud (issue #358)
/** Whether the marked paragraph is on screen; so when there is none yet. */
const markInView = () => {
  const box = marked?.element.getBoundingClientRect();
  return !box || (box.bottom > 0 && box.top < innerHeight);
};
/** What to read aloud; the words for a table and for code are said by the voice of the article's language. */
const spoken = () => {
  const inItalian = shown?.article.lang ? shown.article.lang.toLowerCase().startsWith('it') : italian;
  return spokenBlocks(main, inItalian ? 'Tabella' : 'Table', inItalian ? 'Codice' : 'Code');
};
const blocks = () => [...main.querySelectorAll<HTMLElement>('h1, h2, h3, h4, p, li, pre, table')];

/** Text size, typeface and forced theme, through CSSOM and a class on <html> (no style attribute in the HTML). */
function style(prefs: Prefs) {
  // Images turned on or off: the article is drawn again, at the same paragraph (issue #189).
  if (shown && shown.prefs.images !== prefs.images) {
    const reading = marked?.at ?? -1;
    const followed = markInView();
    const place = kept; // from the original page's menu: still to be used, when the person comes back to reading
    lettura.keep();
    lettura.show(shown.article, prefs);
    kept = place;
    if (reading >= 0) lettura.mark(reading, followed);
    return;
  }
  if (shown) shown.prefs = prefs;
  const root = document.documentElement;
  root.style.setProperty('--size', `${prefs.size}px`);
  root.style.setProperty('--font-text', prefs.font === 'atkinson' ? 'var(--font-ui)' : '"Literata", Georgia, serif');
  root.classList.toggle('light', prefs.theme === 'light');
  root.classList.toggle('dark', prefs.theme === 'dark');
}

/** Under each table wider than the screen, a bar to drag with a finger, or to tap where to go. */
function tableBars(article: HTMLElement) {
  for (const table of article.querySelectorAll('table')) {
    const bar = document.createElement('div');
    bar.className = 'table-bar';
    bar.setAttribute('aria-hidden', 'true'); // the table itself scrolls, with TalkBack too
    const thumb = bar.appendChild(document.createElement('div'));
    table.after(bar);
    const rtl = () => getComputedStyle(table).direction === 'rtl';
    const room = () => bar.clientWidth - thumb.offsetWidth;
    const range = () => table.scrollWidth - table.clientWidth;
    let at = 0; // where the thumb starts, from the start of the bar
    const update = () => {
      bar.dir = rtl() ? 'rtl' : 'ltr'; // the table's own direction, which may differ from the article's
      bar.hidden = range() < 1;
      if (bar.hidden) return;
      thumb.style.setProperty('width', `${(100 * table.clientWidth) / table.scrollWidth}%`);
      at = (Math.abs(table.scrollLeft) / range()) * room();
      thumb.style.setProperty('inset-inline-start', `${at}px`);
    };
    // From the start of the bar, whichever side it is on.
    const along = (event: PointerEvent) => {
      const box = bar.getBoundingClientRect();
      return rtl() ? box.right - event.clientX : event.clientX - box.left;
    };
    let grab = 0;
    const drag = (event: PointerEvent) => {
      const x = (Math.min(Math.max(along(event) - grab, 0), room()) / room()) * range();
      table.scrollLeft = rtl() ? -x : x;
    };
    bar.addEventListener('pointerdown', (event) => {
      const x = along(event);
      // On the thumb it moves with the finger; elsewhere on the track it jumps there, centred.
      grab = x >= at && x <= at + thumb.offsetWidth ? x - at : thumb.offsetWidth / 2;
      bar.setPointerCapture(event.pointerId);
      drag(event);
    });
    bar.addEventListener('pointermove', (event) => {
      if (bar.hasPointerCapture(event.pointerId)) drag(event);
    });
    table.addEventListener('scroll', update, { passive: true });
    new ResizeObserver(update).observe(table);
  }
}

export const lettura = {
  style,
  /** Remembers the paragraph at the top of the screen, not the pixels: images still to load would move those. */
  keep() {
    const all = blocks();
    const block = all.findIndex((element) => element.getBoundingClientRect().bottom > 0);
    kept = shown && block >= 0 ? { url: shown.article.url, block, top: all[block].getBoundingClientRect().top } : null;
  },
  show(article: Article, prefs: Prefs, scrollY = 0, focus = false) {
    shown = null;
    marked = null;
    style(prefs);
    shown = { article, prefs };
    const title = document.createElement('h1');
    title.textContent = article.title;
    const body = document.createElement('article');
    renderArticle(article.content, article.url, body, text.otherSite, prefs.images ? article.allowedImages ?? [] : undefined, article.lead ?? undefined, text.deleted);
    // The article's own language and direction, for hyphenation, screen readers and right-to-left scripts; the meta
    // line stays in the interface language.
    for (const element of [title, body]) {
      if (article.lang) element.lang = article.lang;
      if (article.dir) element.dir = article.dir;
    }
    // "domain · author · date · N min read", from the rendered text at 200 words a minute; author and date only when
    // the page gives them, the date written in the interface language.
    const words = (body.textContent ?? '').split(/\s+/).filter(Boolean).length;
    // A date without a time (2026-12-05) is a calendar day: written as it is, not moved to the local time zone.
    const published = article.published ?? '';
    const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(published);
    const date = new Date(published);
    // No line break inside the date or the reading time; the author may wrap.
    const together = (value: string) => value.replace(/ /g, ' ');
    const domain = new URL(article.url).hostname.replace(/^www\./, '');
    // A byline that is only the site's name (balarm.it) repeats the domain.
    const letters = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const byline = article.byline?.replace(/\s+/g, ' ').trim() ?? '';
    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.textContent = [
      domain,
      letters(byline) === letters(domain) ? '' : byline,
      isNaN(date.getTime()) ? '' : together(date.toLocaleDateString(italian ? 'it' : 'en',
        { day: 'numeric', month: 'long', year: 'numeric', timeZone: dayOnly ? 'UTC' : undefined })),
      together(`${Math.max(1, Math.ceil(words / 200))} ${text.minutes}`),
    ].filter(Boolean).join(' · ');
    main.classList.remove('start');
    main.replaceChildren(title, meta, body);
    tableBars(body);
    document.title = article.title;
    scrollTo(0, scrollY); // where the reader left it, when coming back
    const again = kept?.url === article.url ? blocks()[kept.block] : undefined;
    if (kept && again) scrollTo(0, window.scrollY + again.getBoundingClientRect().top - kept.top);
    kept = null;
    // A screen reader starts from a new article, at its title or where the reader left it: a WebView leaves it on the
    // bar, and it never reads the text (issue #442).
    if (focus) {
      const start = blocks().find((element) => element.getBoundingClientRect().bottom > 0) ?? title;
      start.tabIndex = -1;
      start.focus({ preventScroll: true });
    }
  },
  /** The paragraphs to read aloud, and the first one on screen; null without an article. */
  speech() {
    if (!shown) return null;
    const all = spoken();
    const range = document.createRange();
    const onScreen = ({ last }: Spoken) => {
      range.selectNode(last);
      return range.getBoundingClientRect().bottom > 0;
    };
    return { at: Math.max(0, all.findIndex(onScreen)), blocks: all.map(({ text }) => text) };
  },
  /** Marks the paragraph being read aloud, or none (-1), and keeps it in view, unless the reader scrolled away from the last one. */
  mark(at: number, follow = markInView()) {
    marked?.element.classList.remove('speaking');
    const element = shown && spoken()[at]?.element;
    marked = element ? { element, at } : null;
    if (!element) return;
    element.classList.add('speaking');
    const { top, bottom } = element.getBoundingClientRect();
    if (follow && (top < 0 || bottom > innerHeight)) {
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden;
      scrollTo({ top: scrollY + top - innerHeight * 0.15, behavior: still ? 'instant' : 'smooth' });
    }
  },
  loading() {
    shown = null;
    marked = null;
    const note = document.createElement('p');
    note.textContent = text.loading;
    main.classList.remove('start');
    main.replaceChildren(note);
  },
};
(window as unknown as { lettura: object }).lettura = lettura;

// Android opens links in the site view. The desktop extension lets the browser handle them. A link to a place in the
// article, as a note and its way back, scrolls there (issue #336).
document.addEventListener('click', (event) => {
  const link = (event.target as Element).closest('a[href]') as HTMLAnchorElement | null;
  if (!link) return;
  // A place no longer in the view, as a caption left out with its picture, leaves the reader where they are.
  const place = shown && placeIn(link.href, shown.article.url);
  if (!place && location.protocol.endsWith('-extension:') && link.target === '_top') return;
  event.preventDefault();
  if (place) document.getElementById(place)?.scrollIntoView();
  else send(link.href);
});

send('ready');
