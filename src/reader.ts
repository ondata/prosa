import { isProbablyReaderable, Readability } from '@mozilla/readability';
import createDOMPurify from 'dompurify';
import { getDomain } from 'tldts';
import { keepFormulas, MATH_ATTRS, MATH_SIZES, MATH_SPACES, MATH_TAGS, setsOutEquations } from './formulas.ts';
import { addLeadImage, keepAllowedImages, type Lead } from './images.ts';
import { placeIn } from './places.ts';
import { hasOwnQuotes } from './quotes.ts';

export function webUrl(value: string, base?: string): URL | null {
  try {
    const url = new URL(value, base);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

/**
 * An AMP page (issue #283) says so on <html> (amp or ⚡) and must name its regular page with rel="canonical": often
 * a shorter version, which Prosa leaves for the regular page. null when the page is not AMP, or is the only version.
 */
export function ampCanonical(page: Document): string | null {
  const root = page.documentElement;
  if (!root.hasAttribute('amp') && !root.hasAttribute('⚡')) return null;
  const href = page.querySelector('link[rel~="canonical" i][href]')?.getAttribute('href');
  const url = href ? webUrl(href, page.baseURI) : null; // a relative address follows the page's <base>
  if (!url) return null;
  url.hash = '';
  return url.href === page.URL.split('#')[0] ? null : url.href;
}

/**
 * A page that only frames its article, at the same site, as Open Journal Systems shows a journal's HTML (issue #422):
 * the framed page's address, to be read instead, when its document may be an article. Asked only of a page that is not
 * an article itself. A frame from another site is never followed, nor one beside text of the page's own.
 */
export function framedArticle(page: Document): string | null {
  const frames = page.querySelectorAll('iframe');
  if (frames.length !== 1 || (page.body.textContent ?? '').replace(/\s+/g, ' ').trim().length > FRAME_PAGE_CHARS) return null;
  const url = webUrl(frames[0].getAttribute('src')?.trim() ?? '', page.baseURI);
  const framed = frames[0].contentDocument;
  if (!url || url.origin !== new URL(page.URL).origin || !framed?.body || !mayBeArticle(framed)) return null;
  url.hash = '';
  return url.href === page.URL.split('#')[0] ? null : url.href;
}

/**
 * What a page that frames its article may say beside the frame: a title, a link back. Measured in December 2026 on the
 * 11 HTML articles of an issue of cartographicperspectives.org (#422): 48 to 147 characters, the article's title being
 * most of it. Its PDF views, a viewer in a frame with a toolbar, have 592 to 641 and stay out.
 */
const FRAME_PAGE_CHARS = 300;

/** A link to an app (tel:, mailto:, geo:, intent:...): Prosa hands it to Android. Never page code, files or inline data. */
export function appLink(value: string): string | null {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value.trim())?.[1].toLowerCase();
  return scheme && !['http', 'https', ...UNSAFE_SCHEMES].includes(scheme) ? value.trim() : null;
}
const UNSAFE_SCHEMES = ['javascript', 'vbscript', 'file', 'content', 'data', 'about', 'blob'];

// Containers of the consent managers seen on news sites: iubenda, OneTrust, Didomi, Google Funding Choices,
// Sourcepoint, Quantcast, Usercentrics, Cookiebot, Pubtech, HubSpot, RCS MediaGroup's own.
const CONSENT_SELECTOR = '#iubenda-cs-banner, #onetrust-consent-sdk, #didomi-host, .fc-consent-root, [id^="sp_message_container"], #qc-cmp2-container, #usercentrics-root, #CybotCookiebotDialog, #pubtech-cmp, #hs-eu-cookie-confirmation, .privacy-cp-wall';
// Text-to-speech players that sites put inside the article body: their labels ("You can now listen to…",
// the duration) would open the reading view. BeyondWords.
const AUDIO_PLAYER_SELECTOR = '.beyondwords-wrapper, .beyondwords-player';
const SUBSCRIBE = /abbona|abonn|subscri|suscri/i;
const WITHOUT_ACCEPTING = /continua senza accettare|continue without accepting|continuer sans accepter|weiter ohne|continuar sin aceptar/i;

/**
 * A visible consent message that offers a subscription instead of refusing (accept or pay),
 * or whose choices sit only in a frame that cannot be read. The person decides there, on the original page.
 * A box that also lets you continue without accepting is no wall: the article can be read anyway.
 */
export function isConsentWall(page: Document) {
  const view = page.defaultView!;
  return [...page.querySelectorAll(CONSENT_SELECTOR)].some((box) => {
    const style = view.getComputedStyle(box);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const choices = [...box.querySelectorAll('button, a, [role="button"]')].map((choice) => choice.textContent ?? '');
    if (!choices.some((text) => text.trim()) && box.querySelector('iframe')) return true;
    return choices.some((text) => SUBSCRIBE.test(text)) && !choices.some((text) => WITHOUT_ACCEPTING.test(text));
  });
}

/**
 * Some sites cut the headline in their structured data, and Readability takes it from there (startupitalia.eu, issue
 * #140). A heading that begins with that title and goes on is the whole title, if the tab title or og:title has it too.
 * Apostrophes and quotes count as equal: the cut title may have ' where the heading has ’.
 * Of a title with a colon, Readability keeps what follows it unless a heading has the whole title, and that heading is
 * out of its copy (dropTitleHeadings): a heading that ends with the title, after a colon, is the whole one too (issue #431).
 */
export function fullTitle(title: string, page: Document) {
  const key = (text: string) => text.replace(/[‘’`´]/g, "'").replace(/[“”«»]/g, '"').replace(/\s+/g, ' ').trim();
  const start = key(title);
  const titles = [page.querySelector('meta[property="og:title"]')?.getAttribute('content') ?? '', page.title].map(key);
  for (const heading of page.querySelectorAll('h1')) {
    const text = (heading.textContent ?? '').replace(/\s+/g, ' ').trim();
    const whole = key(text);
    if (whole.length <= start.length) continue;
    if (whole.startsWith(start) && titles.some((tab) => tab.startsWith(whole))) return text;
    if (whole.endsWith(start) && /:\s*$/.test(whole.slice(0, -start.length)) && titles.some((tab) => tab.includes(whole))) return text;
  }
  return title;
}

/**
 * Some sites escape the title in their structured data twice, and Readability takes it from there: "&quot;" would show,
 * or, escaped twice as JSON, \" (tuttosport.com, issue #420). A title never means a backslash before a quote or a slash.
 */
export function plainTitle(title: string, page: Document) {
  title = title.replace(/\\(["'/])/g, '$1');
  if (!/&(#\d+|#x[\da-f]+|[a-z]+);/i.test(title)) return title;
  return new page.defaultView!.DOMParser().parseFromString(title, 'text/html').documentElement.textContent ?? title;
}

/** The WebView can report a page as finished while its document is still being parsed, with no body yet. */
export function isStillLoading(page: Document) {
  return page.readyState === 'loading' || !page.body;
}

/** Whether the page says, in its structured data (schema.org), that the article is for subscribers only. */
/**
 * A page that declares itself for subscribers and gives fewer words than this shows a preview: the site does not
 * send the whole article to everyone. Measured in December 2026: previews up to about 320 words (The Atlantic,
 * Washington Post), full articles from about 1,400 (Corriere, repubblica.it).
 */
const PREVIEW_WORDS = 400;

/**
 * Some sites declare every page not free, short free articles too (ilfattoquotidiano.it). A short article is whole
 * when the page says which part is for subscribers (hasPart with a cssSelector), shows that part, and the extracted
 * text covers the article's declared text (articleBody). The declared text is only a yardstick, never shown. A
 * preview without that declaration stays a preview, even when its articleBody is the preview itself (repubblica.it).
 * The other way round, a page that names its subscribers' part with a cssSelector and does not show it sends a
 * preview, however long (lemonde.fr, 439 words, issue #237), unless the text is past the preview's length and covers
 * the declared text: then nothing is missing (gazzetta.it, 1,081 words for 1,017 declared, issue #315).
 * A page that names no such part is a preview, however long, when it shows its own paywall box (showsPaywall).
 */
const WHOLE_SHARE = 0.9;

export function isSubscriberPreview(page: Document, text: string) {
  const words = (value: string) => value.split(/\s+/).filter(Boolean).length;
  if (!isPaywalled(page)) return words(text) < PREVIEW_WORDS && isCutShort(page, text);
  const gatedParts = (object: Record<string, unknown>) => [object.hasPart].flat()
    .filter((part) => /^false$/i.test(String((part as { isAccessibleForFree?: unknown } | null)?.isAccessibleForFree))
      && typeof (part as { cssSelector?: unknown }).cssSelector === 'string');
  const covers = (article: Record<string, unknown>) => {
    const body = typeof article.articleBody === 'string' ? words(article.articleBody) : 0;
    return body > 0 && words(text) >= WHOLE_SHARE * body;
  };
  const gated = declared(page, 'hasPart').filter((object) => gatedParts(object).length);
  const missing = gated.length > 0 && !showsGatedPart(page, gated.flatMap(gatedParts));
  // The text declared with the subscribers' part itself: another article on the page may declare a shorter one.
  if (words(text) >= PREVIEW_WORDS) return gated.length ? missing && !gated.every(covers) : showsPaywall(page, text);
  // A short text covers it too when the page declares only that part and has nothing of it, not even hidden or empty
  // (gazzetta.it, issue #350), and the declared text does not say it is cut (repubblica.it ends it with "…").
  const cut = (article: Record<string, unknown>) =>
    /(…|\.\.\.|&hellip;|&#8230;|&#x2026;)\W*$/i.test(plain(page, String(article.articleBody)).trim());
  const none = (selector: string) => { try { return !page.querySelector(selector); } catch { return false; } };
  const absent = (article: Record<string, unknown>) => [article.hasPart].flat().every((part) => gatedParts({ hasPart: part }).length
    && none(String((part as { cssSelector: unknown }).cssSelector)));
  if (missing) return !gated.every((article) => absent(article) && covers(article) && !cut(article));
  return !declared(page, 'articleBody').some((article) => covers(article) && showsGatedPart(page, article.hasPart));
}

/**
 * Some sites do not say that an article is for subscribers, but show only its start while their structured data holds
 * all of it (finainews.com). The text is cut short when it begins like the declared one, has less than half of its
 * words, and the declared end is nowhere on the page: if it is there, the extraction missed it, not the site.
 * The declared text is only a yardstick here too, never shown.
 * The start and the end are compared on 60 letters and digits. Measured on 11 December 2026 on 29 texts of 100 words or
 * more declared by articles of nine publishers: the first 60 were on their own page for all 29 and on another page for
 * none, while the first 30 were also on other pages; with 80 or more, one start no longer matched its own page.
 */
const CUT_SHARE = 0.5;
const EDGE_CHARS = 60;

/** A declared text as plain text: without tags, with encoded letters decoded. */
function plain(page: Document, html: string) {
  const text = html.replace(/<[^>]*>/g, ' ');
  // A page that allows only Trusted Types refuses to parse a string: there the encoded letters stay as they are.
  try { return new page.defaultView!.DOMParser().parseFromString(text, 'text/html').documentElement.textContent ?? text; } catch { return text; }
}

function isCutShort(page: Document, text: string, articles = declared(page, 'articleBody')) {
  const words = (value: string) => value.split(/\s+/).filter(Boolean).length;
  const key = (value: string) => value.replace(/[^\p{L}\p{N}]+/gu, '');
  const shown = key(text);
  const longer = articles.map((article) => article.articleBody)
    .filter((body): body is string => typeof body === 'string').map((body) => plain(page, body))
    .filter((body) => words(text) < CUT_SHARE * words(body) && shown.includes(key(body).slice(0, EDGE_CHARS)));
  if (!longer.length) return false;
  const copy = page.cloneNode(true) as Document;
  copy.querySelectorAll('script, style').forEach((code) => code.remove());
  const all = key(copy.body.textContent ?? '');
  return longer.some((body) => !all.includes(key(body).slice(-EDGE_CHARS)));
}

/**
 * A page cut short whose article declares itself free: the site shows only its start until the person presses a button
 * (inc.com, issue #465). The original page stays, as for a preview; only the reason Prosa gives is another.
 */
export function isFreeStart(page: Document, text: string) {
  return !isPaywalled(page) && isSubscriberPreview(page, text)
    && isCutShort(page, text, declared(page, 'articleBody').filter((article) => /^true$/i.test(String(article.isAccessibleForFree))));
}

/** The objects of the page's structured data that declare the given key. */
function declared(page: Document, key: string): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') {
      if (key in value) found.push(value as Record<string, unknown>);
      Object.values(value).forEach(visit);
    }
  };
  for (const script of page.querySelectorAll('script[type="application/ld+json"]')) {
    try { visit(JSON.parse(script.textContent ?? '')); } catch { /* not valid JSON: nothing declared */ }
  }
  return found;
}

/**
 * Whether the page shows a box it calls "paywall" itself, whatever its language: the offer to subscribe in place of
 * the rest of the text (Substack, previews up to 3,303 words, issue #466). A box that holds the end of the text is not
 * the offer but the part for subscribers, shown, unless it is as short as an offer: Readability can keep the offer as
 * the end of the text. Measured on 31 December 2026: offers of 11 to 46 words (Substack, ilfoglio.it); no page with
 * the part for subscribers shown in such a box was found to measure.
 */
const OFFER_WORDS = 100;

function showsPaywall(page: Document, text: string) {
  const key = (value: string) => value.replace(/[^\p{L}\p{N}]+/gu, '');
  const end = key(text).slice(-EDGE_CHARS);
  return [...page.querySelectorAll('.paywall')].some((box) => {
    for (let up: Element | null = box; up; up = up.parentElement) if (page.defaultView!.getComputedStyle(up).display === 'none') return false;
    if (page.defaultView!.getComputedStyle(box).visibility === 'hidden') return false;
    const copy = box.cloneNode(true) as Element;
    copy.querySelectorAll('script, style').forEach((code) => code.remove());
    const held = copy.textContent ?? '';
    return held.split(/\s+/).filter(Boolean).length < OFFER_WORDS || !key(held).includes(end);
  });
}

/** Whether the part the page declares for subscribers is on the page, with text, and not hidden. */
function showsGatedPart(page: Document, parts: unknown) {
  const view = page.defaultView;
  return [parts].flat().some((part) => {
    const selector = (part as { cssSelector?: unknown } | null)?.cssSelector;
    if (typeof selector !== 'string') return false;
    let elements: Element[];
    try { elements = [...page.querySelectorAll(selector)]; } catch { return false; }
    return elements.some((element) => {
      const style = view?.getComputedStyle(element);
      return !!element.textContent?.trim() && style?.display !== 'none' && style?.visibility !== 'hidden';
    });
  });
}

export function isPaywalled(page: Document) {
  return [...page.querySelectorAll('script[type="application/ld+json"]')].some((script) =>
    /"isAccessibleForFree"\s*:\s*"?false"?/i.test(script.textContent ?? ''));
}

/**
 * A block whose text is almost all links (a column of other articles' cards, a menu) is not the article.
 * Readability usually leaves such blocks out, but not one set beside the article in the same row.
 * Links to the page's own sections (#anchor) do not count: a list of them is the article's table of contents.
 */
const LINK_BLOCK_CHARS = 200;
const LINK_BLOCK_SHARE = 0.9;

function dropLinkBlocks(copy: Document) {
  const chars = (node: Node) => (node.textContent ?? '').replace(/\s+/g, '').length;
  for (const block of copy.body.querySelectorAll('div, section, aside, ul, ol, nav')) {
    if (!block.isConnected) continue;
    const text = chars(block);
    if (text < LINK_BLOCK_CHARS) continue;
    const linked = [...block.querySelectorAll('a:not([href^="#"])')].reduce((sum, link) => sum + chars(link), 0);
    if (linked / text >= LINK_BLOCK_SHARE) block.remove();
  }
}

/**
 * Readability takes the page's h1 as the title, but keeps a short line set next to it, such as a description
 * of the subject: in the reading view it looks like a broken first sentence. Such a line is a plain block
 * (div) in the heading's own block, holding a short phrase rather than a sentence. A standfirst written as
 * a sentence stays, and so do bylines and subheadings, which are not plain blocks.
 */
function dropTitleTaglines(copy: Document) {
  const heading = copy.querySelector('h1');
  const block = heading?.parentElement;
  if (!block || block === copy.body || block.querySelector('p')) return;
  for (const line of [...block.children]) {
    const text = line.textContent?.trim() ?? '';
    if (line.tagName === 'DIV' && text && text.length < 150 && !/[.!?…:]$/.test(text)) line.remove();
  }
}

/**
 * What Readability keeps of the article's header before the text starts (cbr.com, howtogeek.com, issue #458): a line
 * that is only the publication date, which the reading view shows under the title, and the label of a control that is
 * not a button, a very short block whose title repeats it ("Follow"). Another date, such as an update, stays.
 * Measured on 27 December 2026 on the 2,008 pages of WCXB (#224), where 33 have such blocks, anywhere on the page: the
 * labels of controls and the counters have 1 to 28 characters ("Follow" 6, "Login or register to search." 28), titles
 * of posts and sentences 32 or more. Shorter text that is no control is there too (a colour, a city): hence only before
 * the text starts, where the rule took nothing from the pages of the "dev" split.
 */
const LABEL_CHARS = 30;

function dropHeaderLines(content: Element, published?: string | null) {
  const text = (element: Element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim();
  const start = [...content.querySelectorAll('p, h1, h2, h3, h4, h5, h6, ul, ol, table, figure, blockquote, pre')]
    .find((element) => element.tagName !== 'P' || text(element).length >= PARAGRAPH_CHARS);
  if (!start) return;
  const lines = [...content.querySelectorAll('time[datetime], div[title], p[title]')]
    .filter((element) => element.compareDocumentPosition(start) === 4 /* it comes after, not inside */);
  for (const line of lines) {
    if (line.tagName !== 'TIME') {
      const label = text(line);
      if (label && label.length <= LABEL_CHARS && label === line.getAttribute('title')?.trim() && !line.querySelector('img')) line.remove();
      continue;
    }
    if (Date.parse(line.getAttribute('datetime')!) !== Date.parse(published ?? '')) continue;
    const block = line.closest('p, div');
    if (block && block !== content && text(block) === text(line) && !block.querySelector('img')) block.remove();
  }
}

/**
 * The elements of the page and those of its copy, in the same order, to find one from the other by its place. Not what
 * is inside <selectedcontent>: the browser fills it with the chosen option of a <select>, and a copy of the page has it
 * empty, so every place after it would be another element's (nd.edu, issue #413).
 */
function pairable(page: Document) {
  return page.body ? [...page.body.querySelectorAll(':not(selectedcontent *)')] : [];
}

/**
 * Text the page hides (display: none, visibility: hidden) is not what it shows: an offer the site withdraws
 * once consent is given, the later steps of a quiz. Readability works on a copy and cannot see the site's
 * styles, so the live page is asked; the copy has the same elements in the same order. Collapsed sections are
 * not hidden text: neither hidden="until-found" nor a block right after its heading, which Wikipedia on phones
 * hides with its style until its scripts make it "until-found" (issue #97). A hidden heading is not a section's
 * content: a copy of the standfirst for large screens, right after the title, stays out (ilsole24ore.com, issue #146).
 * A box fixed off the screen is hidden too: a message that slides in when needed, as "Link copied" (collider.com, issue #456).
 */
function hiddenText(page: Document) {
  const view = page.defaultView;
  if (!view || !page.body) return [];
  const heading = 'h1, h2, h3, h4, h5, h6';
  const isHeading = (element: Element | null) => !!element && (element.matches(heading) ||
    (!!element.querySelector(':scope > :is(h1, h2, h3, h4, h5, h6)') && (element.textContent?.trim().length ?? 0) < 200));
  return pairable(page).flatMap((element, index) => {
    if (element.matches('script, style, noscript, template') || !element.textContent?.trim()) return [];
    const style = view.getComputedStyle(element);
    if (isFixedOffScreen(element, style, view)) return [index];
    if (!element.matches(heading) && isHeading(element.previousElementSibling)) return [];
    return style.display === 'none' || style.visibility === 'hidden' ? [index] : [];
  });
}

/** Scrolling never brings it in, unless a box around it holds it (offsetParent): then it moves with the page. */
function isFixedOffScreen(element: Element, style: CSSStyleDeclaration, view: Window) {
  if (style.position !== 'fixed' || (element as HTMLElement).offsetParent || !view.innerWidth || !view.innerHeight) return false;
  const box = element.getBoundingClientRect();
  if (!box.width || !box.height) return false;
  return box.bottom <= 0 || box.right <= 0 || box.top >= view.innerHeight || box.left >= view.innerWidth;
}

const PARAGRAPH_CHARS = 140;

/**
 * The reading view shows the title above the text, so a heading that repeats it is left out: one equal to the
 * page's title, or to its start followed by a separator, as in "Title - Section - Site". Both the og:title and the
 * tab's title count: a site can give a shorter title to social networks (eurosport.it). Readability leaves out
 * only the first heading that resembles the title, which can be the site's logo.
 */
function dropTitleHeadings(copy: Document) {
  const isTitle = pageTitle(copy);
  for (const heading of copy.querySelectorAll('h1')) if (isTitle(heading)) heading.remove();
}

function pageTitle(copy: Document) {
  const plain = (text: string) => text.replace(/\s+/g, ' ').trim();
  const titles = [copy.querySelector('meta[property="og:title"]')?.getAttribute('content') ?? '', copy.title].map(plain);
  return (heading: Element) => {
    const text = plain(heading.textContent ?? '');
    return !!text && titles.some((title) => title.startsWith(text) && /^(\s*[-|–—:·»]|$)/.test(title.slice(text.length)));
  };
}

const { unlikelyCandidates: UNLIKELY, okMaybeItsACandidate: MAYBE } =
  (Readability.prototype as unknown as { REGEXPS: { unlikelyCandidates: RegExp; okMaybeItsACandidate: RegExp } }).REGEXPS;

/**
 * A page can hold more than one article: the next one of a magazine, or of an endless scroll, added under the one
 * asked for. Readability takes the longest. When only one of them has a heading that is the page's title, that one is
 * the article and the others go (issue #347). Articles inside an article, as comments can be, stay with it.
 * What holds that article is not a menu or a footer, whatever its names say: Readability drops a block whose class or
 * id has such a word in it, and with it the article (class="padding_menu_sm" around the whole page). Those names go.
 * A heading titled as the page outside every article means the title does not tell them apart: a card in a list of
 * stories can repeat it, while the article sits under the heading without it (tomshw.it, issue #356). Then no article
 * goes; the names around the titled one still do.
 * Without such an article, an endless scroll can put each article in a block of its own (mondosanita.it, issue #419):
 * those blocks stand for articles (articleBlocks).
 */
function keepTitledArticle(copy: Document) {
  const isTitle = pageTitle(copy);
  const titledIn = (blocks: Element[]) => blocks.filter((block) => [...block.querySelectorAll('h1, h2, h3')].some(isTitle));
  let articles: Element[] = [...copy.querySelectorAll('article')].filter((article) => !article.parentElement?.closest('article'));
  let titled = titledIn(articles);
  if (titled.length !== 1) {
    articles = articleBlocks(copy, isTitle);
    titled = titledIn(articles);
  }
  if (titled.length !== 1) return;
  const titledOutside = [...copy.querySelectorAll('h1, h2, h3')].some((heading) => isTitle(heading) && !articles.some((article) => article.contains(heading)));
  if (!titledOutside) articles.forEach((article) => article !== titled[0] && article.remove());
  for (let up = titled[0].parentElement; up && up !== copy.body; up = up.parentElement) {
    if (UNLIKELY.test(up.id)) up.removeAttribute('id');
    const names = up.getAttribute('class');
    if (names) up.setAttribute('class', names.split(/\s+/).filter((name) => !UNLIKELY.test(name)).join(' '));
  }
}

/**
 * Articles that are not <article> elements: from an h1 titled as the page up, the first block with siblings of the same
 * tag that share a class with it and hold an h1 of their own, as an endless scroll adds the next article (mondosanita.it,
 * issue #419). An h1 each: the sections of one article have h2 and h3, and stay. And a whole article each, with at least
 * three long paragraphs: a block with only the title, next to the one with the text, is not an article of its own, even
 * when the text has an h1 too: utility classes such as "flex" are shared by any two blocks (five WCXB pages of 1,497).
 */
function articleBlocks(copy: Document, isTitle: (heading: Element) => boolean) {
  const whole = (block: Element) =>
    [...block.querySelectorAll('p')].filter((paragraph) => (paragraph.textContent ?? '').trim().length >= PARAGRAPH_CHARS).length >= 3;
  for (const heading of [...copy.querySelectorAll('h1')].filter(isTitle)) {
    for (let block = heading.parentElement; block?.parentElement && block !== copy.body; block = block.parentElement) {
      const names = [...block.classList];
      const kin = [...block.parentElement.children].filter((other) => other.tagName === block!.tagName
        && [...other.classList].some((name) => names.includes(name)) && other.querySelector('h1'));
      if (kin.length > 1 && kin.every(whole)) return kin;
    }
  }
  return [];
}

/**
 * A page with at least this many headings that link to other pages is a list of articles (a home page, a section),
 * not one. Measured in December 2026: home pages 75 to 194 (ilpost.it, lemonde.fr, repubblica.it), articles at most
 * 9, with their related stories.
 */
const LIST_HEADINGS = 30;

function isListOfArticles(page: Document) {
  const linked = [...page.querySelectorAll('h2, h3')].filter((heading) =>
    heading.querySelector('a[href]:not([href^="#"])') || heading.closest('a[href]:not([href^="#"])'));
  return linked.length >= LIST_HEADINGS;
}

/**
 * The results of a search: a text field that shows holds the same text as a parameter of the page's address, as ?q=
 * (issue #452). With at least one letter: a number can be a page's, in the address and in the field to go to another.
 */
function isSearchResults(page: Document, url: URL) {
  const plain = (text: string) => text.replace(/\s+/g, ' ').trim();
  const asked: string[] = [];
  // Not values(): a Firefox extension cannot go through its iterator.
  url.searchParams.forEach((value) => { if (/\p{L}/u.test(value)) asked.push(plain(value)); });
  return asked.length > 0 && [...page.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].some((field) =>
    ['search', 'text', 'textarea'].includes(field.type) && asked.includes(plain(field.value)) && field.getClientRects().length > 0);
}

/**
 * Whether to try the extraction at all. Readability's quick check counts long paragraphs; a page that declares
 * itself an article (og:type, or a schema.org Article type in JSON-LD) is tried even when its text is not in
 * paragraphs, as on eurosport.it. A list of articles is never tried, unless the page declares itself an article:
 * then its many linked headings are related stories around it (neowin.net, issue #235). A site's root address is
 * its home page, whatever it declares (rivista.nessundogma.it, issue #261); with a query it may be an article
 * (WordPress's /?p=123). If Readability then finds nothing, the original page is shown.
 * Paragraphs in a closed dialog, as the help of a form, or in a closed <details>, as the sources of a map, do not count:
 * the page does not show them (issues #412 and #428).
 * The results of a search are never tried, whatever the page declares (issue #452).
 */
export function mayBeArticle(page: Document) {
  const url = new URL(page.URL);
  if (url.pathname === '/' && !url.search) return false;
  if (isSearchResults(page, url)) return false;
  if (page.querySelector('meta[property="og:type"]')?.getAttribute('content')?.trim().toLowerCase() === 'article') return true;
  if ([...page.querySelectorAll('script[type="application/ld+json"]')].some((script) =>
    /"@type"\s*:\s*\[?[^\]]*"(\w*Article|BlogPosting)"/.test(script.textContent ?? ''))) return true;
  if (isListOfArticles(page)) return false;
  const copy = page.cloneNode(true) as Document;
  copy.querySelectorAll('dialog:not([open]), details:not([open])').forEach((closed) => closed.remove());
  return isProbablyReaderable(copy);
}

/**
 * The types a page gives itself in JSON-LD, not those of the things it mentions. An article can describe the section it
 * is in next to itself: a collection with another page's address is left out.
 */
function declaredTypes(page: Document): string[] {
  const address = (value: unknown) => webUrl(String(value), page.URL)?.href.split('#')[0].replace(/\/$/, '');
  const own = [page.URL, page.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? page.URL].map(address);
  const elsewhere = (item: { url?: unknown; '@id'?: unknown }) => {
    const given = item?.url ?? item?.['@id'];
    return given !== undefined && !own.includes(address(given));
  };
  return [...page.querySelectorAll('script[type="application/ld+json"]')].flatMap((script) => {
    try {
      const items = [JSON.parse(script.textContent ?? '')].flat();
      return items.flatMap((item) => item?.['@graph'] ?? item).flatMap((item) => {
        const types = [item?.['@type'] ?? []].flat().map(String);
        return elsewhere(item) ? types.filter((type) => !/CollectionPage$/.test(type)) : types;
      });
    } catch {
      return [];
    }
  });
}

/** Under this many characters, and a quarter of what the page shows, the text is a leftover: a cookie notice, a footer. */
const FRAGMENT_CHARS = 900;

/** An excerpt is short: with more text than this for each heading that leads to another page, it is an article. */
const EXCERPT_CHARS = 2000;

// Whether a heading links to another page: not to a place in this one, as a section's own permalink does.
function leadsAway(heading: Element, page: Document) {
  return pageLedTo(heading, page) !== undefined;
}

// The other page a heading links to, if any.
function pageLedTo(heading: Element, page: Document) {
  const here = page.URL.split('#')[0];
  for (const link of [heading.closest('a[href]'), ...heading.querySelectorAll('a[href]')]) {
    const address = link && webUrl(link.getAttribute('href')!, page.URL)?.href.split('#')[0];
    if (address && address !== here) return address;
  }
}

const REPEATED_BLOCKS = 5;

// Search results, catalogues, lists without linked headings: blocks one after the other, each with a link to a page of
// its own on this site, that together hold at least half of the extracted text. A block whose heading leads nowhere is
// a section of an article (Wikipedia's have their own "edit" link).
function isRepeated(page: Document, text: string) {
  const here = page.URL.split('#')[0];
  // Not site(): the list of public suffixes would weigh on the script that runs in every page.
  const host = (url: URL) => url.hostname.replace(/^www\./, '');
  const home = host(new URL(here));
  const bare = (value: string | null) => (value ?? '').replace(/\s+/g, '');
  const extracted = bare(text);
  const pages = (block: Element) => new Set([...block.querySelectorAll('a[href]')].flatMap((link) => {
    const url = webUrl(link.getAttribute('href')!, page.URL);
    const address = url?.href.split('#')[0];
    return url && address !== here && host(url) === home ? [address!] : [];
  }));
  const kept = (block: Element) => {
    const walker = page.createTreeWalker(block, 4 /* NodeFilter.SHOW_TEXT */);
    let chars = 0;
    while (walker.nextNode()) {
      const words = bare(walker.currentNode.nodeValue);
      if (words.length >= 20 && extracted.includes(words)) chars += words.length;
    }
    return chars;
  };
  const parents = [...page.body.querySelectorAll('*')].filter((parent) => parent.childElementCount >= REPEATED_BLOCKS);
  return parents.some((parent) => ['DIV', 'ARTICLE', 'SECTION', 'LI'].some((tag) => {
    const blocks = [...parent.children].filter((child) => child.tagName === tag && bare(child.textContent).length >= 40);
    if (blocks.length < REPEATED_BLOCKS) return false;
    if (blocks.some((block) => [...block.querySelectorAll('h1, h2, h3, h4')].some((heading) => !leadsAway(heading, page)))) return false;
    const links = blocks.map(pages);
    const times = new Map<string, number>();
    for (const address of links.flatMap((found) => [...found])) times.set(address, (times.get(address) ?? 0) + 1);
    const own = links.filter((found) => [...found].some((address) => times.get(address) === 1)).length;
    return own >= blocks.length * 0.8 && blocks.reduce((sum, block) => sum + kept(block), 0) * 2 >= extracted.length;
  }));
}

/**
 * A web application, such as a webmail: the page itself does not scroll, only its panes, and it shows a toolbar or a
 * tree of folders. In December 2026 none of 144 articles had either role; role="application" says less, audio players
 * in articles use it (ilpost.it).
 */
export function isApplication(page: Document) {
  return page.documentElement.scrollHeight <= page.defaultView!.innerHeight
    && [...page.querySelectorAll('[role="toolbar"], [role="tree"]')].some((part) => part.getClientRects().length > 0);
}

/**
 * Whether what was extracted shows that the page is not one article but a collection: a list of news, a section, an
 * app (issue #404). Readability takes one item of it, or a notice, and the rest would be lost without a word. Any of:
 * the page says it is a collection, and not an article too; the headings in the text lead to other pages, as many as a
 * third of them, each with little text, and the page does not say it is an article (a short one with a "read also" card,
 * palermotoday.it, issue #418); the text is a fragment of the page, and the page does not say it is an article. og:type is
 * not asked: many sites say "article" on every page. Measured on 350 pages in December 2026 (docs/hard-sites.md).
 */
export function isCollection(page: Document, content: string, text: string) {
  if (isRepeated(page, text)) return true;
  const types = declaredTypes(page);
  const article = types.some((type) => /(Article|BlogPosting)$/.test(type));
  if (!article && types.some((type) => /CollectionPage$/.test(type))) return true;
  const chars = text.replace(/\s+/g, ' ').trim().length;
  // What extractArticle() leaves out, consent banners and menus, does not count as text that was lost.
  // A closed one is not in the body's innerText, though its own innerText still gives its words.
  const left = `${CONSENT_SELECTOR}, nav, [role="navigation"]`;
  const rendered = (element: Element) => {
    for (let up: Element | null = element; up; up = up.parentElement) if (page.defaultView!.getComputedStyle(up).display === 'none') return false;
    return true;
  };
  const length = (element: HTMLElement) => (element.innerText ?? '').replace(/\s+/g, ' ').trim().length;
  const shown = [...page.body.querySelectorAll<HTMLElement>(left)].filter((part) => !part.parentElement?.closest(left) && rendered(part))
    .reduce((sum, part) => sum - length(part), length(page.body));
  if (!article && chars < FRAGMENT_CHARS && chars * 4 < shown) return true;
  if (article) return false;
  let body: HTMLElement;
  try {
    body = new page.defaultView!.DOMParser().parseFromString(content, 'text/html').body;
  } catch {
    return false; // Trusted Types: the page allows no parsing
  }
  const headings = [...body.querySelectorAll('h1, h2, h3, h4')];
  // Pages, not headings: a box's heading and the title in it can both lead to the same story (tg24.sky.it, issue #421).
  const linked = new Set(headings.map((heading) => pageLedTo(heading, page)).filter(Boolean)).size;
  return linked > 0 && linked * 3 >= headings.length && chars < linked * EXCERPT_CHARS;
}

/** Text clipped to a pixel or moved off screen ("visually-hidden", "sr-only"): there for screen readers, not shown. */
function forScreenReaders(style: CSSStyleDeclaration) {
  if (style.position !== 'absolute' && style.position !== 'fixed') return false;
  return /rect\(\s*0/.test(style.clip) || /inset\(\s*50%/.test(style.clipPath) || parseFloat(style.width) <= 1 ||
    parseFloat(style.left) < -999 || parseFloat(style.top) < -999;
}

/** A note's marker as the page writes it: a short number or letter, maybe in brackets, or a sign as * and †. */
const NOTE_MARKER = /^[[(]?(\d{1,3}|[a-z])[\])]?$|^[*†‡§]{1,3}$/i;

/**
 * Notes some pages keep hidden next to their marker, in the running text, and open with a tap (what-if.xkcd.com,
 * Tufte CSS's side notes on phones; issue #322): the hidden element right after a visible marker, or after the label
 * that opens it, in a paragraph or list item that shows. Found on the live page, which knows what shows; the copy's
 * elements, in the same order, are the ones returned, each with its marker's text or the label that stands for it.
 */
function hiddenNotes(page: Document, hidden: number[], elements: Element[]) {
  const view = page.defaultView;
  const live = pairable(page);
  // Shown, and in no part of the page hidden as a whole, as a later step of a quiz (#75).
  const shows = (element: Element) => {
    if (view!.getComputedStyle(element).visibility === 'hidden') return false;
    for (let up: Element | null = element; up; up = up.parentElement) if (view!.getComputedStyle(up).display === 'none') return false;
    return true;
  };
  const notes: { note: Element; marker: string; at: Element; label?: Element }[] = [];
  for (const index of hidden) {
    const element = live[index];
    const block = element.parentElement?.closest('p, li');
    // Inside a formula, a hidden part is the formula's own, as its TeX after an <mi>: never a note.
    if (!view || !block || element.closest('math') || !/\p{L}/u.test(element.textContent ?? '')) continue;
    // Right after its marker: only spaces or comments between them, or the toggle's checkbox, which is hidden too.
    let before = element.previousSibling;
    while (before && (before.nodeType === 8 || (before.nodeType === 3 && !before.textContent?.trim()) || (before.nodeType === 1 &&
      (before as Element).matches('input') && view.getComputedStyle(before as Element).display === 'none'))) before = before.previousSibling;
    const marker = before?.nodeType === 1 ? before as Element : null;
    const text = marker?.textContent?.trim() ?? '';
    const isLabel = !!marker?.matches('label');
    if (!marker || (!isLabel && !NOTE_MARKER.test(text)) || !shows(marker) || !shows(block)) continue;
    const at = elements[live.indexOf(marker)];
    notes.push({ note: elements[index], marker: isLabel ? '' : text, at, label: isLabel ? at : undefined });
  }
  return notes;
}

type HiddenNote = { note: Element; text: string; marker: string; at: Element; label?: Element; block: Element };

/**
 * The hidden notes go at the end of the text, as notes at the end of an article are usually set, each after its
 * marker as the page writes it, so that each still matches its marker. A label that opened one has no text: it becomes
 * the note's number in brackets. A note whose text the article may already show, as in a list of notes of its own,
 * is not added again: what scripts, styles and menus hold is not text the article shows. The marker links to its
 * note, and the note's number back to the marker (issue #336).
 */
function listHiddenNotes(copy: Document, notes: HiddenNote[]) {
  if (!notes.length || !copy.body) return;
  const plain = (text: string) => text.replace(/\s+/g, ' ').trim();
  const walker = copy.createTreeWalker(copy.body, 4 /* NodeFilter.SHOW_TEXT */);
  let shown = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement?.closest('script, style, noscript, template, nav, [role="navigation"]')) shown += node.textContent;
  }
  shown = plain(shown);
  const kept = notes.filter(({ text }) => !shown.includes(plain(text)));
  if (!kept.length) return;
  const box = copy.createElement('div');
  let labels = 0;
  const link = (href: string, id = '') => {
    const a = copy.createElement('a');
    a.setAttribute('href', href);
    if (id) a.id = id;
    return a;
  };
  kept.forEach(({ note, marker, at, label }, i) => {
    const mark = marker || `[${++labels}]`;
    const ref = link(`#prosa-note-${i + 1}`, `prosa-ref-${i + 1}`);
    if (label) {
      const number = copy.createElement('sup');
      ref.textContent = mark;
      number.append(ref);
      label.replaceWith(number);
    } else {
      ref.append(...at.childNodes);
      at.append(ref);
    }
    const item = box.appendChild(copy.createElement('p'));
    item.id = `prosa-note-${i + 1}`;
    const back = item.appendChild(link(`#prosa-ref-${i + 1}`));
    back.textContent = mark;
    item.append(' ', ...note.childNodes);
  });
  // At the end of what holds the text with the notes: a list's item is held by its list.
  const block = kept[kept.length - 1].block;
  (block.matches('li') ? block.parentElement!.parentElement : block.parentElement)?.append(box);
}

/**
 * Readability takes the author's line as bare text, where a line break or the edge of a block leaves nothing: name,
 * university and email would run together (cartographicperspectives.org, issue #434). The elements are the ones it looks
 * at, under 100 characters (_isValidByline): one that the spaces would take past them stays as it is.
 */
function spaceAuthorLines(copy: Document) {
  const names = ['byline', 'author', 'dateline', 'writtenby'].flatMap((name) => [`[class*="${name}" i]`, `[id*="${name}" i]`]);
  const fits = (author: Element) => (author.textContent ?? '').trim().length < 100;
  let done: Element | undefined;
  for (const author of copy.querySelectorAll(['[rel="author"]', '[itemprop*="author"]', ...names].join())) {
    if (done?.contains(author) || !fits(author)) continue;
    done = author;
    const spaces = [...author.querySelectorAll('br, div, p, li')].flatMap((part) => {
      const around = [copy.createTextNode(' '), copy.createTextNode(' ')];
      part.before(around[0]);
      part.after(around[1]);
      return around;
    });
    if (!fits(author)) spaces.forEach((space) => space.remove());
  }
}

export function extractArticle(page: Document) {
  const hidden = hiddenText(page);
  const copy = page.cloneNode(true) as Document;
  const elements = pairable(copy);
  const found = hiddenNotes(page, hidden, elements);
  // Before the hidden text goes: the MathML of a formula is often hidden, next to the drawn one. A formula is kept or
  // left out whole: what is hidden inside it, as mphantom, holds a space.
  const formulas = keepFormulas(copy);
  // Notes hidden next to their marker are taken out after the rest of the hidden text, hidden text in them included,
  // and with their formulas set as any; one that setting the formulas took out of the page was part of a formula's box.
  const kept = found.filter(({ note }) => note.isConnected);
  const isNote = new Set(kept.map(({ note }) => note));
  const inNote = (element: Element) => {
    for (let up = element.parentElement; up; up = up.parentElement) if (isNote.has(up)) return true;
    return false;
  };
  // In a note hidden by its visibility, its words inherit it: only what the page hides on its own goes.
  const live = pairable(page);
  const hiddenOnItsOwn = (index: number) => {
    const style = (element: Element) => page.defaultView!.getComputedStyle(element);
    return style(live[index]).display === 'none' || style(live[index].parentElement!).visibility !== 'hidden';
  };
  for (const index of hidden) {
    const element = elements[index];
    if (isNote.has(element) || formulas.has(element) || element.parentElement?.closest('math')) continue;
    if (inNote(element) && !hiddenOnItsOwn(index)) continue;
    element.remove();
  }
  const notes = kept.map(({ note, marker, at, label }) =>
    ({ note: note.cloneNode(true) as Element, text: note.textContent ?? '', marker, at, label, block: note.parentElement!.closest('p, li')! }));
  isNote.forEach((note) => note.remove());
  listHiddenNotes(copy, notes);
  // Leave consent banners out, or their text can outweigh a short article; and audio players' labels.
  copy.querySelectorAll(`${CONSENT_SELECTOR}, ${AUDIO_PLAYER_SELECTOR}`).forEach((box) => box.remove());
  // Collapsed sections (Wikipedia's on phones) are text the page means to be read: find in page opens them.
  copy.querySelectorAll('[hidden="until-found"]').forEach((part) => part.removeAttribute('hidden'));
  // A site's menus are marked as navigation: never the article, however short (Readability keeps them on short pages).
  copy.querySelectorAll('nav, [role="navigation"]').forEach((menu) => menu.remove());
  // A "skip to content" link jumps to the part of the page that holds the title: in the reading view it leads nowhere.
  // Links to notes stay: their targets do not hold the title.
  for (const link of copy.querySelectorAll('a[href^="#"]')) {
    const target = copy.getElementById(decodeURIComponent(link.getAttribute('href')!.slice(1)));
    if (target?.querySelector('h1')) link.remove();
  }
  // A long paragraph is text, whatever its class says: advertising scripts mark the paragraph they put an ad
  // after (a class with "-ad-" in it), and Readability drops elements with such classes as likely ads.
  for (const paragraph of copy.querySelectorAll('p[class]')) {
    if ((paragraph.textContent ?? '').trim().length >= PARAGRAPH_CHARS) paragraph.removeAttribute('class');
  }
  // Readability drops a block whose class has "hidden" in it as hidden. What the page hides with display or visibility
  // is gone by now, asked of the page itself; text for screen readers only is not, so there the name stays. Elsewhere it
  // says nothing: with Tailwind, overflow-hidden only clips a box's rounded corners.
  const view = page.defaultView;
  pairable(page).forEach((live, index) => {
    if (!/hidden/i.test(live.getAttribute('class') ?? '') || !view || forScreenReaders(view.getComputedStyle(live))) return;
    // A long paragraph has lost its class already, above.
    const names = elements[index].getAttribute('class');
    if (names) elements[index].setAttribute('class', names.split(/\s+/).filter((name) => !/hidden/i.test(name)).join(' '));
  });
  keepTitledArticle(copy);
  joinSplitText(copy);
  dropLinkBlocks(copy);
  unwrapNumberedCode(copy);
  dropTitleTaglines(copy);
  const standfirst = titleStandfirst(copy);
  const lines = shortLines(copy);
  dropTitleHeadings(copy);
  spaceAuthorLines(copy);
  // The elements, not their HTML: a page that allows only Trusted Types would refuse to parse it again.
  const parsed = new Readability(copy, { maxElemsToParse: 30_000, serializer: (node) => node as Element }).parse();
  if (parsed?.content) dropHeaderLines(parsed.content, parsed.publishedTime);
  const article = parsed && { ...parsed, content: parsed.content?.innerHTML, textContent: parsed.content?.textContent };
  for (const text of [standfirst, article?.title ? titleTagline(lines, article.title) : '']) {
    if (!article?.content || !text || article.textContent?.replace(/\s+/g, ' ').includes(text)) continue;
    const lead = copy.createElement('p');
    lead.textContent = text;
    article.content = lead.outerHTML + article.content;
    article.textContent = `${text}\n${article.textContent}`;
  }
  return article;
}

/**
 * Some pages split the article into blocks of the same kind, each in its own box, with an ad between them
 * (arstechnica.com). Readability takes one block and leaves the others: it joins only blocks with the same parent.
 * Blocks with the same classes, each holding at least two long paragraphs of its own, are one text: the later ones
 * are moved, in order, into the first. Not across a heading: Wikipedia's sections are such blocks, each after its
 * heading, and would leave their headings behind; nor across a quote, a figure, a list, a table or code, which would
 * end up after text that came after them. A block in a box Readability drops as unlikely (comments, a sidebar) stays
 * out: moved, it would leave that box, and a comment would read as the article.
 */
function inDroppedBox(block: Element) {
  for (let up: Element | null = block; up && up.tagName !== 'BODY'; up = up.parentElement) {
    const names = `${up.getAttribute('class') ?? ''} ${up.id}`;
    if (UNLIKELY.test(names) && !MAYBE.test(names)) return true;
  }
  return false;
}

function joinSplitText(copy: Document) {
  const groups = new Map<string, Element[]>();
  for (const block of copy.body.querySelectorAll('[class]')) {
    const long = [...block.querySelectorAll(':scope > p')].filter((p) => (p.textContent ?? '').trim().length >= PARAGRAPH_CHARS);
    if (long.length < 2 || inDroppedBox(block)) continue;
    const key = block.getAttribute('class')!.trim().replace(/\s+/g, ' ');
    groups.set(key, [...(groups.get(key) ?? []), block]);
  }
  for (const [first, ...rest] of groups.values()) {
    let into = first;
    for (const block of rest) {
      // Siblings that each have a heading are items, as in a roundup: joined, the first would outweigh the rest of the page
      // and Readability would leave out the introduction before them (health.com, issue #383).
      const headed = (el: Element) => !!el.querySelector('h1, h2, h3, h4, h5, h6');
      if (into.contains(block) || block.contains(into) || (block.parentElement === into.parentElement && headed(into) && headed(block))) continue;
      const between = copy.createRange();
      between.setStartAfter(into);
      between.setEndBefore(block);
      if (between.cloneContents().querySelector('h1, h2, h3, h4, h5, h6, blockquote, figure, ul, ol, table, pre')) {
        into = block;
        continue;
      }
      into.append(...block.childNodes);
      block.remove();
    }
  }
}

/**
 * Code laid out as a table by blog engines' highlighters: one row, the line numbers in the first cell, the code in a
 * block in the second. Kept as the code block alone: the numbers would sit apart, with a scrollbar each (issue #290).
 */
function unwrapNumberedCode(page: Document) {
  for (const table of page.querySelectorAll('table')) {
    const cells = table.rows.length === 1 ? [...table.rows[0].cells] : [];
    const code = cells[1]?.querySelector('pre');
    // Only the code in its cell, and the other cell numbering its lines, from 1: an ID next to a code example is data.
    if (cells.length !== 2 || !code || cells[1].textContent!.trim() !== code.textContent!.trim()) continue;
    const numbers = cells[0].textContent!.trim().split(/\s+/);
    const lines = code.textContent!.replace(/\n$/, '').split('\n').length;
    if (numbers.length === lines && numbers.every((number, i) => number === String(i + 1))) table.replaceWith(code);
  }
}

/**
 * A standfirst is the paragraph right under the title. Some sites set it in the article's header, apart from the
 * body, and Readability leaves the header out with it (artribune.com, issue #143). A short line is not one: a byline.
 */
function titleStandfirst(copy: Document) {
  const next = copy.querySelector('h1')?.nextElementSibling;
  const text = next?.tagName === 'P' ? next.textContent?.replace(/\s+/g, ' ').trim() ?? '' : '';
  return text.length >= STANDFIRST_CHARS ? text : '';
}

const STANDFIRST_CHARS = 60;

/**
 * A short line that begins with the article's title and goes on (a label, the linked title, then what the subject is)
 * sits next to the article, so Readability leaves it out for its links. The short blocks of the page, kept before
 * Readability works on the copy; headings are left to the rules on titles above, and lists and their items are one of
 * several (a series of posts, its current one followed by a date), not the article's header.
 */
function shortLines(copy: Document) {
  const lines: string[] = [];
  for (const element of copy.body.querySelectorAll('*')) {
    const text = element.textContent ?? '';
    if (text.length > 4 * TITLE_LINE_CHARS) continue;
    const line = text.replace(/\s+/g, ' ').trim();
    if (line.length > TITLE_LINE_CHARS || element.matches(HEADINGS) || element.querySelector(HEADINGS)
      || element.closest('li') || element.querySelector('li')) continue;
    lines.push(line);
  }
  return lines;
}

/** What follows the title in the first of those lines that begins with it, without the dash or colon between. */
function titleTagline(lines: string[], title: string) {
  const key = (value: string) => value.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
  const wanted = key(title);
  if (!wanted) return '';
  for (const line of lines) {
    if (!key(line).startsWith(wanted)) continue;
    let at = 0;
    let matched = 0;
    // Whole characters: one outside the basic plane is two UTF-16 units, and neither half alone is a letter.
    for (const char of line) {
      if (matched >= wanted.length) break;
      matched += key(char).length;
      at += char.length;
    }
    const rest = line.slice(at).replace(/^[\s—–\-:|·]+/, '');
    if (rest.length >= TAGLINE_CHARS) return rest;
  }
  return '';
}

const HEADINGS = 'h1, h2, h3, h4, h5, h6';
const TITLE_LINE_CHARS = 200;
const TAGLINE_CHARS = 20;

// The registrable domain (Public Suffix List, private entries too: foo.github.io is not bar.github.io);
// IP addresses and localhost have none, so their exact host name stands in.
const site = (url: URL) => getDomain(url.href, { allowPrivateDomains: true }) ?? url.hostname;

/** A small arrow after the link's last word (kept on its line), and a label for screen readers. */
function markOtherSite(link: Element, label: string) {
  const doc = link.ownerDocument;
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'ext');
  for (const d of ['M7 17L17 7', 'M8 7h9v9']) {
    const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  const walker = doc.createTreeWalker(link, 4 /* NodeFilter.SHOW_TEXT */);
  let last: Text | null = null;
  while (walker.nextNode()) if (walker.currentNode.textContent!.trim()) last = walker.currentNode as Text;
  if (last) {
    // Only the last letter goes with the arrow: a long word, such as a written-out URL, can still wrap.
    const word = last.data.search(/\S\s*$/);
    const tail = word > 0 ? last.splitText(word) : last;
    const nowrap = doc.createElement('span');
    nowrap.className = 'nowrap';
    tail.parentNode!.insertBefore(nowrap, tail);
    nowrap.append(tail, svg);
  } else {
    link.append(svg);
  }
  addSpokenLabel(link, label);
}

/** Words for screen readers only, at the end of an element. */
function addSpokenLabel(element: Element, label: string) {
  const hidden = element.ownerDocument.createElement('span');
  hidden.className = 'sr-only';
  hidden.textContent = label;
  element.append(hidden);
}

// A number in a table cell: sign, currency, digits with their separators, percent.
const NUMBER = /^[-+−–]?[$€£¥]?\s?\d[\d.,'’\s]*(?:%|‰|\s?[$€£¥])?$/;

// Marks the columns of each table for styles.css: "num" when every data cell is a number, to align them right;
// "long" when a cell, header included, holds more than a few words, so the column keeps a readable width instead
// of one word per line.
// Tables with cells spanning rows or columns are left as they are: their columns cannot be told apart by position.
function markTableColumns(fragment: DocumentFragment) {
  for (const table of fragment.querySelectorAll('table')) {
    if (setsOutEquations(table)) {
      table.classList.add('equations');
      continue;
    }
    if (table.querySelector('[colspan]:not([colspan="1"]), [rowspan]:not([rowspan="1"])')) continue;
    if (table.parentElement?.closest('td, th')) continue; // lines of a cell, not columns (issue #290)
    const columns: HTMLTableCellElement[][] = [];
    for (const row of table.rows) [...row.cells].forEach((cell, i) => (columns[i] ??= []).push(cell));
    for (const cells of columns) {
      const text = (cell: Element) => cell.textContent!.replace(/\s+/g, ' ').trim();
      const data = cells.filter((cell) => cell.tagName === 'TD' && text(cell));
      const num = data.length > 0 && data.every((cell) => NUMBER.test(text(cell)));
      const long = cells.some((cell) => text(cell).length > 20);
      for (const cell of cells) {
        if (num) cell.classList.add('num');
        if (long) cell.classList.add('long');
      }
    }
  }
}

// `images`: the image addresses the native side allowed, when images are shown (issue #189); without it, no image.
// `lead`: the page's Open Graph image, put first when images are shown (issue #201).
export function renderArticle(html: string, pageUrl: string, target: HTMLElement, otherSite = ' (altro sito)', images?: string[], lead?: Lead, deleted = ' (testo cancellato)') {
  const pictures = images ? ['img', 'picture', 'source'] : [];
  const purifier = createDOMPurify(target.ownerDocument.defaultView!);
  const fragment = purifier.sanitize(html, {
    ALLOWED_TAGS: ['a', 'abbr', 'article', 'b', 'blockquote', 'br', 'caption', 'code', 'dd', 'del', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'ins', 'li', 'ol', 'p', 'pre', 'q', 's', 'section', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul', ...MATH_TAGS, ...pictures],
    ALLOWED_ATTR: ['href', 'id', 'lang', 'dir', 'colspan', 'rowspan', 'start', 'reversed', 'type', 'value', ...MATH_ATTRS, ...MATH_SIZES, ...(images ? ['src', 'srcset', 'sizes', 'media', 'alt'] : [])],
    // Any address but page code, files and inline data: links to apps (geo:, intent:...) stay.
    ALLOWED_URI_REGEXP: new RegExp(`^(?!(?:${UNSAFE_SCHEMES.join('|')}):)`, 'i'),
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    // Every id gets the prefix "user-content-", so it cannot be one of this view's own, nor a property of the document.
    SANITIZE_NAMED_PROPS: true,
    RETURN_DOM_FRAGMENT: true,
  });
  // Sizes are only for spaces inside a formula and for images, never for a table or its columns.
  for (const element of fragment.querySelectorAll(`:is(${MATH_SIZES.map((name) => `[${name}]`)}):not(${MATH_SPACES}, img, source)`)) {
    MATH_SIZES.forEach((name) => element.removeAttribute(name));
  }
  // The numbers of a list are part of its text, as "letter b" of a law (issue #440); elsewhere these say nothing here.
  for (const element of fragment.querySelectorAll('[start], [reversed], [type]')) {
    if (element.tagName !== 'OL') ['start', 'reversed', 'type'].forEach((name) => element.removeAttribute(name));
  }
  for (const element of fragment.querySelectorAll('[value]:not(li)')) element.removeAttribute('value');
  for (const quote of fragment.querySelectorAll('q')) if (hasOwnQuotes(quote)) quote.replaceWith(...quote.childNodes);
  // Before the links get their hidden "(other site)", which is not part of the cell's text.
  markTableColumns(fragment);

  const page = webUrl(pageUrl);
  // A link to a place in the article itself, as a note, keeps the article's address, for a long press; a tap scrolls to
  // the place (main.ts). One whose place is not in the reading view goes nowhere. Only the ids such links point to
  // stay (issue #336).
  const withId = [...fragment.querySelectorAll('[id]')];
  const ids = new Map<string, Element>();
  for (const element of withId) if (!ids.has(element.id)) ids.set(element.id, element); // the first, as the browser finds
  const targets = new Set<Element>();
  for (const link of fragment.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href')!;
    const url = webUrl(href, pageUrl);
    const place = url && page ? placeIn(url.href, pageUrl) : null;
    if (place) {
      const target = ids.get(place);
      if (!target) {
        link.removeAttribute('href');
        continue;
      }
      targets.add(target);
    }
    if (!url) {
      const app = appLink(href);
      if (app) link.setAttribute('href', app);
      else link.removeAttribute('href');
      continue;
    }
    link.setAttribute('href', url.href);
    const text = link.textContent?.trim();
    if (text && page && !href.startsWith('#') && site(url) !== site(page)) markOtherSite(link, otherSite);
  }
  // Many screen readers do not say that a text is struck through.
  for (const struck of fragment.querySelectorAll('del, s, strike')) {
    if (struck.textContent?.trim() && !struck.parentElement?.closest('del, s, strike')) addSpokenLabel(struck, deleted);
  }
  for (const element of withId) if (!targets.has(element)) element.removeAttribute('id');
  if (images) keepAllowedImages(fragment, pageUrl, images);
  if (images && lead) addLeadImage(fragment, pageUrl, lead, images);
  // A caption without its image describes nothing on screen (issue #190); those of tables and code stay.
  for (const caption of fragment.querySelectorAll('figcaption')) {
    if (!caption.closest('figure')?.querySelector('img, table, pre, code')) caption.remove();
  }
  // Share buttons and icons lose their content to the sanitiser and would show as bare bullets.
  for (const item of fragment.querySelectorAll('li')) {
    if (!item.textContent?.trim()) item.remove();
  }
  for (const list of fragment.querySelectorAll('ul, ol')) {
    if (!list.querySelector('li')) list.remove();
  }
  target.replaceChildren(fragment);
}
