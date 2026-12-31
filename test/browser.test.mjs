import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { ampCanonical, extractArticle, fullTitle, isApplication, isCollection, isConsentWall, isPaywalled, isStillLoading, framedArticle, isFreeStart, isSubscriberPreview, mayBeArticle, plainTitle, renderArticle } from '../src/reader.ts';
import { imageUrls, openGraphImage } from '../src/images.ts';
import { toMarkdown } from '../src/markdown.ts';
import { placeIn } from '../src/places.ts';
import { extract } from '../src/extract.ts';

// A consent banner whose long text outweighs a short article, as on repubblica.it (iubenda).
const ARTICLE = '<article><h1>La cena dei piloti</h1>' + '<p>Ad Abu Dhabi i piloti si sono riuniti per il tradizionale banchetto di fine stagione, e il conto lo ha pagato il campione.</p>'.repeat(3) + '</article>';
const CONSENT_TEXT = '<p>Noi e terze parti selezionate utilizziamo cookie o tecnologie simili per finalità tecniche e, con il tuo consenso, anche per altre finalità di misurazione, pubblicità e personalizzazione dei contenuti.</p>'.repeat(6);
const page = (banner) => new JSDOM(`<html><head><title>La cena dei piloti</title></head><body>${banner}${ARTICLE}</body></html>`, { url: 'https://example.test/sport/cena' }).window.document;
// jsdom throws when asked for the style of MathML elements; a browser answers: they inherit the visibility, and mphantom is hidden.
const pageWithFormulas = (text) => {
  const doc = page(text);
  const view = doc.defaultView;
  const { getComputedStyle } = view;
  view.getComputedStyle = (element) => {
    const box = element.closest('math')?.parentElement;
    return box ? { display: 'inline', visibility: element.closest('mphantom') ? 'hidden' : getComputedStyle.call(view, box).visibility } : getComputedStyle.call(view, element);
  };
  return doc;
};

test('a page that requires Trusted Types still gives its article (issue #200)', () => {
  // As on lemonde.fr: a string assigned to innerHTML throws. A short article makes Readability try again, and a
  // placeholder with its real image in <noscript> makes it unwrap that image.
  const doc = page('<p><img class="lazy"><noscript><img src="https://example.test/cena.jpg" alt="La cena"></noscript></p>');
  const { Element } = doc.defaultView;
  const { get } = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  Object.defineProperty(Element.prototype, 'innerHTML', { get, set() { throw new TypeError("This document requires 'TrustedHTML' assignment."); } });
  const article = extractArticle(doc);
  assert.match(article.textContent, /banchetto di fine stagione/);
});

test('consent banners are left out of the article', () => {
  const doc = page(`<div id="iubenda-cs-banner">${CONSENT_TEXT}<button>Continua senza accettare</button><button>Accetta</button></div>`);
  const article = extractArticle(doc);
  assert.match(article.textContent, /banchetto di fine stagione/);
  assert.doesNotMatch(article.textContent, /terze parti/);
  assert.ok(doc.getElementById('iubenda-cs-banner'), 'the live page keeps its banner');
  assert.equal(isConsentWall(doc), false);
});

test('list items left empty by sanitising are dropped, with lists that end up empty', () => {
  const { window } = new JSDOM('<article></article>');
  const target = window.document.querySelector('article');
  renderArticle(`<ul class="share"><li><button><svg></svg></button></li><li><a href="https://x.test/share"><svg></svg></a></li></ul>
    <ul><li>uno</li><li> </li><li>due</li></ul><p>testo</p>`, 'https://example.test/a', target);
  assert.equal(target.querySelectorAll('ul').length, 1);
  assert.deepEqual([...target.querySelectorAll('li')].map((li) => li.textContent), ['uno', 'due']);
});

test('table columns of numbers are marked to align right, columns of wrapping text to keep a readable width', () => {
  const { window } = new JSDOM('<article></article>');
  const target = window.document.querySelector('article');
  renderArticle(`<table><thead><tr><th>Città</th><th>Abitanti all'ultimo censimento</th><th>Variazione</th><th>Nota</th></tr></thead><tbody>
    <tr><td>Palermo</td><td>630.167</td><td>−2,1%</td><td>Capoluogo di regione dal 1946</td></tr>
    <tr><td><a href="https://other.test/bz">Bolzano</a></td><td><a href="https://other.test/n">107 436</a></td><td></td><td>n.d.</td></tr></tbody></table>
    <table><tr><td colspan="2">1</td></tr><tr><td>2</td><td>3</td></tr></table><p>testo</p>`, 'https://example.test/a', target);
  const [cities, spans] = target.querySelectorAll('table');
  const classes = (row) => [...cities.rows[row].cells].map((cell) => cell.className);
  assert.deepEqual(classes(0), ['', 'num long', 'num', 'long']);
  assert.deepEqual(classes(2), ['', 'num long', 'num', 'long']);
  assert.equal(spans.querySelectorAll('[class]').length, 0, 'cells spanning columns leave the table as it is');
});

test('a table inside a cell sets out lines of that cell, not columns (issue #290)', () => {
  // As arXiv writes a header on two lines.
  const { window } = new JSDOM('<article></article>');
  const target = window.document.querySelector('article');
  renderArticle(`<table><tr><td>Model</td><td><table><tr><td>1990</td></tr><tr><td>2020</td></tr></table></td></tr>
    <tr><td>MPT</td><td>57.4</td></tr><tr><td>Falcon</td><td>56.1</td></tr></table>`, 'https://example.test/a', target);
  assert.equal(target.querySelectorAll('table table [class]').length, 0);
});

test('captions of images go with the images; captions of tables and code stay (issue #190)', () => {
  const { window } = new JSDOM('<article></article>');
  const target = window.document.querySelector('article');
  renderArticle(`<figure><img src="https://example.test/faro.jpg" alt=""><figcaption>Il Faro di Punta Imperatore</figcaption></figure>
    <figure><table><tr><td>1</td></tr></table><figcaption>Tabella dei fari</figcaption></figure>
    <figure><pre><code>x = 1</code></pre><figcaption>Codice di esempio</figcaption></figure><p>testo</p>`, 'https://example.test/a', target);
  assert.deepEqual([...target.querySelectorAll('figcaption')].map((c) => c.textContent), ['Tabella dei fari', 'Codice di esempio']);
  assert.doesNotMatch(target.textContent, /Punta Imperatore/);
});

test('with images on, an allowed https image stays with its text alternative and caption (issue #189)', () => {
  const { window } = new JSDOM('<article></article>');
  const target = window.document.querySelector('article');
  renderArticle(`<figure><img src="/faro.jpg" alt="Il faro" width="800" height="600"><figcaption>Il Faro</figcaption></figure><p>testo</p>`,
    'https://example.test/a', target, ' (altro sito)', ['https://example.test/faro.jpg']);
  const image = target.querySelector('img');
  assert.equal(image.getAttribute('src'), 'https://example.test/faro.jpg');
  assert.equal(image.getAttribute('alt'), 'Il faro');
  assert.equal(image.getAttribute('loading'), 'lazy');
  assert.equal(target.querySelector('figcaption').textContent, 'Il Faro');
});

test('with images on, images not allowed, not https or tracking pixels go with their captions (issue #189)', () => {
  const { window } = new JSDOM('<article></article>');
  const target = window.document.querySelector('article');
  const allowed = ['https://x.test/ok.jpg', 'https://x.test/pixel.gif', 'http://x.test/plain.jpg', 'https://x.test/big.jpg'];
  renderArticle(`<figure><img src="https://x.test/tracker.gif"><figcaption>Uno</figcaption></figure>
    <figure><img src="http://x.test/plain.jpg"><figcaption>Due</figcaption></figure>
    <figure><img src="https://x.test/pixel.gif" width="1" height="1"><figcaption>Tre</figcaption></figure>
    <figure><img src="data:image/png;base64,AAAA"><figcaption>Quattro</figcaption></figure>
    <picture><source srcset="https://x.test/big.jpg 2x, https://ads.test/a.jpg 1x"><img src="https://x.test/ok.jpg" srcset="https://x.test/ok.jpg 1x, https://ads.test/b.jpg 2x"></picture>
    <p>testo</p>`, 'https://x.test/a', target, ' (altro sito)', allowed);
  assert.equal(target.querySelectorAll('figcaption').length, 0);
  assert.deepEqual([...target.querySelectorAll('img')].map((i) => i.getAttribute('src')), ['https://x.test/ok.jpg']);
  assert.equal(target.querySelector('img').hasAttribute('srcset'), false);
  assert.equal(target.querySelector('source'), null);
});

test('a srcset written without spaces after its commas cannot slip an address past the check (issue #189)', () => {
  const { window } = new JSDOM('<article></article>');
  const target = window.document.querySelector('article');
  renderArticle('<p><img src="https://x.test/ok.jpg" srcset="https://x.test/ok.jpg 1x,https://ads.test/b.jpg 2x">testo</p>',
    'https://x.test/a', target, ' (altro sito)', ['https://x.test/ok.jpg']);
  assert.equal(target.querySelector('img').hasAttribute('srcset'), false);
  const { window: page } = new JSDOM('<div><img srcset="https://x.test/1.jpg 1x,https://x.test/2.jpg 2x"></div>');
  assert.deepEqual(imageUrls(page.document.querySelector('div'), 'https://x.test/p'), ['https://x.test/1.jpg', 'https://x.test/2.jpg']);
});

test('with images off, no image is shown even when allowed (issue #189)', () => {
  const { window } = new JSDOM('<article></article>');
  const target = window.document.querySelector('article');
  renderArticle('<p><img src="https://x.test/ok.jpg" alt="foto">testo</p>', 'https://x.test/a', target);
  assert.equal(target.querySelector('img'), null);
});

test('the image addresses of an article: src and srcset, resolved against the page (issue #189)', () => {
  const { window } = new JSDOM('<div><img src="/a.jpg" srcset="/a.jpg 1x, https://cdn.test/a-2x.jpg 2x"><picture><source srcset="https://cdn.test/b.webp"></picture></div>');
  assert.deepEqual(imageUrls(window.document.querySelector('div'), 'https://x.test/p'),
    ['https://x.test/a.jpg', 'https://cdn.test/a-2x.jpg', 'https://cdn.test/b.webp']);
});

test('the Open Graph image of a page, with its text alternative (issue #201)', () => {
  const doc = new JSDOM(`<head><meta property="og:image" content="/img/torta_1200x800.jpg"><meta property="og:image:alt" content="Una crostata"></head>`).window.document;
  assert.deepEqual(openGraphImage(doc, 'https://x.test/ricetta'), { src: 'https://x.test/img/torta_1200x800.jpg', alt: 'Una crostata' });
  assert.equal(openGraphImage(new JSDOM('<p>no</p>').window.document, 'https://x.test/'), null);
});

test('with images on, the Open Graph image opens the article when the text has no picture of the same name (issue #201)', () => {
  const render = (html, lead, allowed = [lead.src], images = true) => {
    const { window } = new JSDOM('<article></article>');
    const target = window.document.querySelector('article');
    renderArticle(html, 'https://x.test/a', target, ' (altro sito)', images ? allowed : undefined, lead);
    return target;
  };
  const lead = { src: 'https://x.test/up/torta%20al%20cacao.jpg', alt: 'Una crostata' };
  const first = render('<p>testo</p><p><img src="https://x.test/logo.png">logo</p>', lead, [lead.src, 'https://x.test/logo.png']).firstElementChild;
  assert.equal(first.tagName, 'IMG');
  assert.equal(first.getAttribute('src'), lead.src);
  assert.equal(first.getAttribute('alt'), 'Una crostata');
  // The same picture in the text, at another size or encoded twice: no second copy.
  assert.equal(render('<p><img src="https://cdn.test/343/192/torta%2520al%2520cacao.jpg">testo</p>', lead, [lead.src, 'https://cdn.test/343/192/torta%2520al%2520cacao.jpg'])
    .querySelectorAll('img').length, 1);
  assert.equal(render('<p>testo</p>', lead, []).querySelector('img'), null, 'not allowed');
  assert.equal(render('<p>testo</p>', lead, [lead.src], false).querySelector('img'), null, 'images off');
});

test('a consent wall that asks to subscribe is recognised', () => {
  const doc = page(`<div id="iubenda-cs-banner">${CONSENT_TEXT}<a href="/login">ACCEDI</a><button>RIFIUTA E ABBONATI</button></div>`);
  assert.equal(isConsentWall(doc), true);
});

test('the consent wall of gazzetta.it is recognised (issue #315)', () => {
  const wall = (style) => page(`<div class="privacy-cp-wall"${style}>${CONSENT_TEXT}<a href="/login">Accedi</a><button>accetta e continua</button><button>Rifiuta e abbonati</button><a>Preferenze</a></div>`);
  assert.equal(isConsentWall(wall('')), true);
  assert.equal(isConsentWall(wall(' style="display: none"')), false);
});

test('a consent box that also lets you continue without accepting is not a wall (repubblica.it, issue #5)', () => {
  const doc = page(`<div id="iubenda-cs-banner">${CONSENT_TEXT}<button>Continua senza accettare</button><button>Rifiuta e abbonati</button><button>Accetta</button></div>`);
  assert.equal(isConsentWall(doc), false);
});

test('a consent message in a frame counts as a wall, a hidden one does not', () => {
  assert.equal(isConsentWall(page('<div id="sp_message_container_1476394"><iframe src="https://consent.example.test/"></iframe></div>')), true);
  assert.equal(isConsentWall(page('<div id="sp_message_container_1476394" style="display: none"><iframe src="https://consent.example.test/"></iframe></div>')), false);
});

test('the Pubtech consent banner is left out of the article (palermo.gds.it)', () => {
  const doc = page(`<div id="pubtech-cmp">${CONSENT_TEXT}<button>Accetta tutti</button><button>Gestisci opzioni</button></div>`);
  const article = extractArticle(doc);
  assert.match(article.textContent, /banchetto di fine stagione/);
  assert.doesNotMatch(article.textContent, /terze parti/);
});

test('a title escaped twice by the site shows plain characters (balarm.it)', () => {
  const doc = page('');
  assert.equal(plainTitle('Il palco per &quot;L&#x27;Anno che verr&#x00E0;&quot;', doc), "Il palco per \"L'Anno che verrà\"");
  assert.equal(plainTitle('Tom & Jerry <3', doc), 'Tom & Jerry <3');
});

test('a title escaped twice as JSON by the site shows no backslashes (tuttosport.com, issue #420)', () => {
  const doc = page('');
  assert.equal(plainTitle('Braghin: \\"L’Italia al Mondiale\\" e l\\\'Europa 1\\/2', doc), 'Braghin: "L’Italia al Mondiale" e l\'Europa 1/2');
  assert.equal(plainTitle('C:\\Windows', doc), 'C:\\Windows');
});

test('a title cut short in the structured data is taken whole from the heading (startupitalia.eu, issue #140)', () => {
  const whole = 'L’ex di OpenAI aiuta i ricercatori con l’Intelligenza artificiale. «Sam Altman non è l’Anticristo»';
  const prose = '<p>Entrato nel colosso tech poco prima del licenziamento del Ceo, ha lavorato nell’azienda che ha dato il via alla rivoluzione dell’AI.</p>'.repeat(4);
  const doc = new JSDOM(`<html><head><title>${whole} - StartupItalia</title>
    <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"BlogPosting","headline":"L&#039;ex di OpenAI aiuta i ricercatori con l&#039;Intelligenza"}]}</script>
    <script type="application/ld+json">{"@context":"http://schema.org","@type":"Article","headline":"${whole}"}</script>
    </head><body><article><h1>${whole}</h1>${prose}</article></body></html>`, { url: 'https://example.test/ex' }).window.document;
  const cut = plainTitle(extractArticle(doc).title, doc);
  assert.equal(cut, "L'ex di OpenAI aiuta i ricercatori con l'Intelligenza", 'Readability takes the first, cut headline');
  assert.equal(fullTitle(cut, doc), whole);
  const other = new JSDOM('<html><head><title>Faro - Wikipedia</title></head><body><h1>Faro di Punta Imperatore</h1></body></html>').window.document;
  assert.equal(fullTitle('Faro', other), 'Faro', 'a heading that goes on is taken only if the tab title has it too');
  assert.equal(fullTitle(whole, doc), whole);
});

test('a title with a colon keeps its first part when the heading has it too (cartographicperspectives.org, issue #431)', () => {
  const prose = '<p>Many cartography programs are pressed for space in the curriculum, which constrains the breadth and depth that can be covered in class.</p>'.repeat(5);
  const title = (tab, h1) => {
    const doc = new JSDOM(`<html><head><title>${tab}</title></head><body><h1>${h1}</h1>${prose}</body></html>`, { url: 'https://example.test/a' }).window.document;
    return fullTitle(extractArticle(doc).title, doc);
  };
  const whole = 'Teaching Cartography: Reflections on Courses and Resources';
  assert.equal(title(whole, whole), whole);
  assert.equal(title(`The Journal: ${whole}`, whole), whole, 'the site before a title that has a colon of its own');
  assert.equal(title('The Journal: Reflections on Courses and Resources', 'Reflections on Courses and Resources'), 'Reflections on Courses and Resources', 'the name of the site stays out');
  assert.equal(title('The Journal: Reflections on Courses and Resources', 'The Journal'), 'Reflections on Courses and Resources', 'a heading with the site alone');
});

test('the lines of the author stay apart when they become one (cartographicperspectives.org, issue #434)', () => {
  const prose = '<p>Many cartography programs are pressed for space in the curriculum, which constrains the breadth and depth that can be covered in class.</p>'.repeat(5);
  const byline = (author) => extractArticle(new JSDOM(`<html><head><title>Teaching with maps</title></head><body><h1>Teaching with maps</h1>${author}${prose}</body></html>`, { url: 'https://example.test/a' }).window.document).byline?.replace(/\s+/g, ' ');
  assert.equal(byline('<div class="Authors"><p class="Article-Author"><span>Amy Rock</span><br><span>Humboldt</span><br><a href="mailto:amy@example.test">amy@example.test</a></p></div>'), 'Amy Rock Humboldt amy@example.test');
  assert.equal(byline('<div class="byline"><div>Amy Rock</div><div>Humboldt</div></div>'), 'Amy Rock Humboldt', 'blocks with no space between them');
  assert.equal(byline('<p class="author">Amy <b>R</b>ock</p>'), 'Amy Rock', 'a word is not split');
  const long = 'a'.repeat(97);
  assert.equal(byline(`<div class="author"><p>${long}</p><p>b</p></div>`), `${long}b`, 'still the author when the spaces would make it too long');
});

test('a standfirst set apart from the body, under the title, comes first (artribune.com, issue #143)', () => {
  const prose = '<p>Da oltre mezzo secolo, con l’arte generativa e la net art, artisti e teorici riconoscono nel codice un medium espressivo e una forma di scrittura.</p>'.repeat(4);
  const doc = (after) => new JSDOM(`<html><head><title>L’estetica del software</title></head><body><article>
    <header><nav><a href="/">Home</a></nav><h1>L’estetica del software</h1>${after}<ul><li><a href="/author/dg/">di Donatella Giordano</a></li><li><time>21/08/2026</time></li></ul></header>
    <div class="body">${prose}</div></article></body></html>`, { url: 'https://example.test/antirez' }).window.document;
  const article = extractArticle(doc('<p class="u-text:m">«La programmazione è una forma di letteratura». Il creatore di Redis riflette sul software come linguaggio espressivo</p>'));
  assert.match(article.textContent.trim(), /^«La programmazione è una forma di letteratura»/);
  assert.match(article.content, /<p>«La programmazione/);
  assert.match(article.textContent, /Da oltre mezzo secolo/);
  assert.doesNotMatch(extractArticle(doc('<p>di Donatella Giordano</p>')).textContent, /^\s*di Donatella/, 'a short line under the title is not a standfirst');
});

test('of several articles on a page, the one titled as the page is read, not the longest (theitalianreview.com, issue #347)', () => {
  const asked = '<p>Guglielmo Minervini aveva un’espressione che tornava nei suoi discorsi: politica generativa, il nome di un rovesciamento.</p>'.repeat(3);
  const next = '<p>Una conversazione con Andrés Montero, narratore orale e scrittore, intorno al suo saggio appena uscito per Edicola.</p>'.repeat(8);
  const comment = '<article class="comment"><p>Un ricordo bellissimo, grazie per averlo scritto.</p></article>';
  const doc = new JSDOM(`<html><head><title>Annibale e la politica generativa | The Review</title></head><body>
    <article><h2>Annibale e la politica generativa</h2>${asked}${comment}</article>
    <article><h2>Un falò nella stanza dell’immaginazione</h2>${next}</article></body></html>`, { url: 'https://example.test/annibale/' }).window.document;
  const text = extractArticle(doc).textContent;
  assert.match(text, /Guglielmo Minervini/);
  assert.doesNotMatch(text, /Andrés Montero/);
  // With no article titled as the page, or more than one, none is taken out: Readability chooses, as before.
  const read = (first, second) => extractArticle(new JSDOM(`<html><head><title>Annibale e la politica generativa | The Review</title></head><body>
    <article><h2>${first}</h2>${asked}</article><article><h2>${second}</h2>${next}</article></body></html>`, { url: 'https://example.test/annibale/' }).window.document).textContent;
  assert.match(read('Un altro titolo', 'Un falò nella stanza dell’immaginazione'), /Andrés Montero/, 'no article titled as the page');
  assert.match(read('Annibale e la politica generativa', 'Annibale e la politica generativa'), /Andrés Montero/, 'two articles titled as the page');
});

test('of the articles an endless scroll adds in blocks of its own, not <article>, the one titled as the page is read (mondosanita.it, issue #419)', () => {
  const asked = '<p>Per decenni la medicina ha considerato il declino cognitivo una malattia legata quasi soltanto alla vecchiaia avanzata, ma nuove ricerche cambiano prospettiva.</p>'.repeat(3);
  const next = '<p>C’è chi da decenni non rinuncia alle parole crociate del mattino e chi preferisce un sudoku prima di andare a dormire, convinto che alleni la mente.</p>'.repeat(5);
  const block = (classes, title, text) => `<div class="${classes}"><div class="header"><h1>${title}</h1></div><div class="testo">${text}</div></div>`;
  const read = (first, second) => extractArticle(new JSDOM(`<html><head><title>La demenza non inizia a settant’anni - Mondosanità</title></head><body>
    <div id="scroll">${block('wrapper', first, asked)}${block('wrapper appended-article', second, next)}</div></body></html>`,
  { url: 'https://example.test/news/119693/demenza.html' }).window.document).textContent;
  const text = read('La demenza non inizia a settant’anni', 'Cruciverba o sudoku: quale allena meglio il cervello?');
  assert.match(text, /Per decenni la medicina/);
  assert.doesNotMatch(text, /parole crociate/);
  // With no block titled as the page, or more than one, none is taken out: Readability chooses, as before.
  assert.match(read('Un altro titolo', 'Cruciverba o sudoku: quale allena meglio il cervello?'), /parole crociate/, 'no block titled as the page');
  assert.match(read('La demenza non inizia a settant’anni', 'La demenza non inizia a settant’anni'), /parole crociate/, 'two blocks titled as the page');
});

test('a block with only the title, next to the block with the text and its own h1, is not an article of its own (issue #419)', () => {
  // As on WCXB page 4668: the title in a hero block, the text in a sibling with a shared class and an h1 of its own.
  const text = '<p>I have been producing this podcast for over five years now, and it has become one of my favourite parts of the business, with listeners all over the world.</p>'.repeat(4);
  const doc = new JSDOM(`<html><head><title>Podcast Equipment Guide</title></head><body>
    <div class="sb post-title-hero"><h1>Podcast Equipment Guide</h1><p>Starting a podcast does not have to be expensive, and the tech is way less confusing than you would think it is.</p></div>
    <div class="sb post-contents"><h1>Listen to this episode now:</h1>${text}</div></body></html>`,
  { url: 'https://example.test/podcast-equipment' }).window.document;
  assert.match(extractArticle(doc).textContent, /over five years now/);
});

test('the sections of one article, blocks of the same kind with a heading each, all stay when the first is titled as the page (issue #419)', () => {
  const section = (title, text) => `<div class="section"><h2>${title}</h2>${`<p>${text} Il resto del capitolo racconta come il progetto è cambiato negli anni successivi.</p>`.repeat(2)}</div>`;
  const doc = new JSDOM(`<html><head><title>Storia del progetto</title></head><body><main>
    ${section('Storia del progetto', 'Il progetto nasce nel 2010 da un piccolo gruppo di volontari.')}
    ${section('Gli anni della crescita', 'Nel 2015 il gruppo apre una sede e assume i primi collaboratori.')}
    ${section('Oggi', 'Oggi il progetto conta centinaia di partecipanti in tutta Italia.')}</main></body></html>`,
  { url: 'https://example.test/storia' }).window.document;
  const text = extractArticle(doc).textContent;
  assert.match(text, /primi collaboratori/);
  assert.match(text, /centinaia di partecipanti/);
});

test('a card in a list of stories that repeats the page title does not replace the article, titled outside it (tomshw.it, issue #356)', () => {
  const asked = '<p>Circa 1,01 TB di scritture in dieci minuti, attribuite da macOS ai processi di Google Antigravity, secondo alcuni utenti.</p>'.repeat(3);
  const card = (title) => `<article><img alt="${title}"><h2>${title}</h2><span>2 ore fa</span></article>`;
  const footer = '<footer><p>Testata giornalistica associata all’USPI Unione Stampa Periodica Italiana, registrata presso il Tribunale di Milano.</p></footer>';
  const doc = new JSDOM(`<html><head><title>Antigravity di Google scrive 1,01 TB in dieci minuti - Tom’s Hardware</title></head><body>
    <h1>Antigravity di Google scrive 1,01 TB in dieci minuti</h1><article id="article-show">${asked}</article>
    <section>${card('Chip AI, gli USA limitano il calcolo remoto')}${card('Antigravity di Google scrive 1,01 TB in dieci minuti')}</section>
    ${footer}</body></html>`, { url: 'https://example.test/hardware/antigravity' }).window.document;
  const text = extractArticle(doc).textContent;
  assert.match(text, /attribuite da macOS/);
  assert.doesNotMatch(text, /Tribunale di Milano/);
});

test('what holds the article titled as the page is kept, even with "menu" in its class (theitalianreview.com, issue #347)', () => {
  const asked = '<p>Guglielmo Minervini aveva un’espressione che tornava nei suoi discorsi: politica generativa, il nome di un rovesciamento.</p>'.repeat(3);
  const cookies = '<div><p>Utilizziamo cookies tecnici necessari per garantire il corretto funzionamento del sito e cookies di terze parti per le statistiche.</p>'.repeat(5) + '</div>';
  const doc = new JSDOM(`<html><head><title>Annibale e la politica generativa | The Review</title></head><body>
    <section class="padding_menu_sm"><div class="padding_menu_sm"><article><h2>Annibale e la politica generativa</h2>${asked}</article></div></section>
    ${cookies}</body></html>`, { url: 'https://example.test/annibale/' }).window.document;
  const text = extractArticle(doc).textContent;
  assert.match(text, /^\s*Guglielmo Minervini/);
  // With the title also in a heading above the article, as many pages have it, outside every article (issue #356).
  const titledAbove = new JSDOM(`<html><head><title>Annibale e la politica generativa | The Review</title></head><body>
    <h1>Annibale e la politica generativa</h1>
    <section class="padding_menu_sm"><div class="padding_menu_sm"><article><h2>Annibale e la politica generativa</h2>${asked}</article></div></section>
    ${cookies}</body></html>`, { url: 'https://example.test/annibale/' }).window.document;
  assert.match(extractArticle(titledAbove).textContent, /Guglielmo Minervini/);
});

test('an article split into two blocks of the same kind, an ad between them, is read whole (arstechnica.com, issue #330)', () => {
  const para = (text) => `<p>${text} The figures come from an analysis of the realized gains of more than three hundred chief executives.</p>`;
  const first = ['From hefty hospital bills to costly drugs, Americans pay more for care than anyone else.', 'Insurers and hospital chains reported record profits for the year.'].map(para).join('');
  const second = ['With those high prices, many Americans have turned to cheaper sources of drugs.', 'Sources include online clinics and compounding pharmacies.', 'Regulators have warned about the risks of those versions.'].map(para).join('');
  const doc = new JSDOM(`<html><head><title>Healthcare CEOs made $17M on average last year</title></head><body><main>
    <h1>Healthcare CEOs made $17M on average last year</h1>
    <div class="grid"><div class="col"><div class="post-content post-content-double">${first}</div></div><div class="rail"></div></div>
    <div class="ad-wrapper with-label">Advertisement</div>
    <div class="grid"><div class="col"><div class="post-content post-content-double">${second}</div></div></div>
    </main></body></html>`, { url: 'https://example.test/health/ceos/' }).window.document;
  const text = extractArticle(doc).textContent;
  assert.match(text, /^\s*From hefty hospital bills/);
  assert.match(text, /Regulators have warned/);
  assert.doesNotMatch(text, /Advertisement/);
  // Sections of the same kind, each after its heading (Wikipedia on phones), stay with their headings.
  const section = (name, text) => `<section><div class="mw-heading"><h2>${name}</h2></div><div class="mw-collapsible-content">${text}</div></section>`;
  const sections = new JSDOM(`<html><head><title>Lighthouse</title></head><body><main><h1>Lighthouse</h1>
    <section><p>A lighthouse is a tower that emits light to guide ships at sea.</p></section>
    ${section('History', first)}${section('Technology', second)}${section('Maintenance', first.replaceAll('<p>', '<p>Again: '))}</main></body></html>`, { url: 'https://example.test/wiki/Lighthouse' }).window.document;
  const sectioned = extractArticle(sections).textContent.replace(/\s+/g, ' ');
  assert.match(sectioned, /Technology ?With those high prices/);
  // A comment written in a block of the same kind stays in the comments' box, which Readability drops.
  const comment = para('I disagree with this analysis of the figures, and I will say why in a few words.') + para('Hospital bills are high everywhere, and the chief executives are paid well in every country I know.');
  const commented = new JSDOM(`<html><head><title>Healthcare CEOs</title></head><body><main><h1>Healthcare CEOs</h1>
    <div class="post-content">${first}${second}</div></main>
    <section id="comments"><div class="post-content">${comment}</div></section></body></html>`, { url: 'https://example.test/health/ceos/' }).window.document;
  assert.doesNotMatch(extractArticle(commented).textContent, /I disagree/);
  // A quote between two blocks is not left behind after text that came after it: the blocks stay apart.
  const quoted = new JSDOM(`<html><head><title>Healthcare CEOs</title></head><body><main><h1>Healthcare CEOs</h1>
    <div class="my-2 grid"><div class="post-content">${first}</div></div><blockquote><p>Pull quote between the parts.</p></blockquote>
    <div class="mt-2 grid"><div class="post-content">${second}</div></div></main></body></html>`, { url: 'https://example.test/health/ceos/' }).window.document;
  const quotedText = extractArticle(quoted).textContent;
  assert.equal(/From hefty/.test(quotedText) && /Regulators/.test(quotedText), false, 'not joined across the quote');
});

test('items of the same kind side by side, as in a roundup, are not joined: the introduction before them stays (health.com, issue #383)', () => {
  const para = (text) => `<p>${text} We used it twice a day for two weeks, at home and while travelling, and noted how clean our teeth felt, how loud it was, and how long the battery lasted.</p>`;
  const item = (name, first, second) => `<div class="list-item"><h2>${name}</h2>${para(first)}${para(second)}</div>`;
  const doc = new JSDOM(`<html><head><title>The best electric toothbrushes</title></head><body>
    <h1>The best electric toothbrushes</h1>
    <div><div><div><p>Electric toothbrushes remove plaque with rotating, oscillating or vibrating heads. A manual brush can do the job, but many electric ones add pressure sensors, timers and even apps, which give feedback while you brush and make the routine easier. Studies suggest that people who switch to one may, over time, have healthier gums, fewer cavities and less build-up between visits to the dentist.</p></div></div>
    <div><span></span>${item('Best budget', 'The budget pick is light, and its handle is the right width.', 'Its timer marks each quarter of the mouth.')}${item('Best for travel', 'The travel pick looks good on a shelf, and its case is small.', 'Its app scores each brushing session.')}</div></div>
    </body></html>`, { url: 'https://example.test/best-toothbrushes' }).window.document;
  const text = extractArticle(doc).textContent;
  assert.match(text, /remove plaque with rotating/, 'the introduction stays');
  assert.match(text, /The budget pick/);
  assert.match(text, /scores each brushing session/);
});

test('a consent box in a frame with choices that can be read is a banner, not a wall (databricks.com, OneTrust, issue #67)', () => {
  assert.equal(isConsentWall(page('<div id="onetrust-consent-sdk"><iframe src="https://consent.example.test/"></iframe><button>Reject all cookies</button><button>Accept all cookies</button></div>')), false);
});

test('a page for subscribers that gives only a preview is recognised, a full one is not (theinformation.com, issue #67)', () => {
  const declared = new JSDOM('<html><head><script type="application/ld+json">{"isAccessibleForFree": false}</script></head><body></body></html>').window.document;
  const words = (n) => 'parola '.repeat(n);
  assert.equal(isSubscriberPreview(declared, words(300)), true);
  assert.equal(isSubscriberPreview(declared, words(1500)), false);
  assert.equal(isSubscriberPreview(page(''), words(60)), false, 'a short page that does not declare itself for subscribers');
});

test('a short article whose page shows the part it declares for subscribers is whole, a preview is not (ilfattoquotidiano.it, repubblica.it, issue #99)', () => {
  const words = (n) => 'parola '.repeat(n).trim();
  const declared = (data, body) => new JSDOM(`<html><head><script type="application/ld+json">${JSON.stringify({ '@type': 'NewsArticle', isAccessibleForFree: 'False', ...data })}</script></head><body>${body}</body></html>`).window.document;
  const gated = { hasPart: { '@type': 'WebPageElement', isAccessibleForFree: 'False', cssSelector: '.post-content' } };
  assert.equal(isSubscriberPreview(declared({ ...gated, articleBody: words(311) }, `<div class="post-content">${words(330)}</div>`), words(330)), false, 'the gated part is shown and covers the declared text');
  assert.equal(isSubscriberPreview(declared({ articleBody: words(64) }, `<div>${words(64)}</div>`), words(64)), true, 'no gated part declared: the declared text may be the preview itself');
  assert.equal(isSubscriberPreview(declared({ ...gated, articleBody: words(64) }, `<div class="post-content" style="display: none">${words(64)}</div>`), words(64)), true, 'the gated part is hidden');
  assert.equal(isSubscriberPreview(declared({ ...gated, articleBody: words(1200) }, `<div class="post-content">${words(300)}</div>`), words(300)), true, 'only the start of a longer declared text');
});

test('a preview longer than the word limit is a preview when the part declared for subscribers is not on the page (lemonde.fr, issue #237)', () => {
  const words = (n) => 'mot '.repeat(n).trim();
  const declared = (body) => new JSDOM(`<html><head><script type="application/ld+json">${JSON.stringify({ '@type': 'NewsArticle', isAccessibleForFree: false, hasPart: { '@type': 'WebPageElement', isAccessibleForFree: false, cssSelector: '.article__reserved-content' } })}</script></head><body>${body}</body></html>`).window.document;
  assert.equal(isSubscriberPreview(declared(`<article>${words(439)}</article>`), words(439)), true, 'the declared part is missing');
  assert.equal(isSubscriberPreview(declared(`<article>${words(200)}<div class="article__reserved-content"></div></article>`), words(439)), true, 'the declared part is empty');
  assert.equal(isSubscriberPreview(declared(`<article>${words(200)}<div class="article__reserved-content">${words(1200)}</div></article>`), words(1400)), false, 'the declared part is on the page: the article is whole');
});

test('a declared page that shows its own paywall box is a preview, however long (Substack, issue #466)', () => {
  const words = (from, to) => Array.from({ length: to - from }, (_, i) => `parola${from + i}`).join(' ');
  const declared = (body, data = {}) => new JSDOM(`<html><head><script type="application/ld+json">${JSON.stringify({ '@type': 'NewsArticle', isAccessibleForFree: false, ...data })}</script></head><body>${body}</body></html>`).window.document;
  const text = words(0, 2700);
  const box = '<div class="paywall"><h2>This post is for paid subscribers</h2><a href="/subscribe">Subscribe</a></div>';
  assert.equal(isSubscriberPreview(declared(`<article>${text}</article>${box}`), text), true, 'the box follows the text');
  assert.equal(isSubscriberPreview(declared(`<article>${text}</article>`), text), false, 'no box: a whole article');
  assert.equal(isSubscriberPreview(declared(`<article>${text}</article><div style="display: none">${box}</div>`), text), false, 'the box is there, but not shown');
  assert.equal(isSubscriberPreview(declared(`<article>${words(0, 200)}<div class="paywall">${words(200, 2700)}</div></article>`), text), false, 'the name is on the part for subscribers, and it is shown');
  const offer = 'Subscribe to keep reading this post and get access to the full archive of everything we have published so far, every week.';
  const inline = declared(`<article><h1>Un titolo</h1><p>${text}</p><div class="paywall"><style>${'.offer { color: red } '.repeat(100)}</style><p>${offer}</p></div></article>`);
  const extracted = extractArticle(inline).textContent;
  assert.ok(extracted.trim().endsWith(offer), 'Readability keeps the offer as the end of the text');
  assert.equal(isSubscriberPreview(inline, extracted), true, 'the box is only the offer, kept at the end of the text');
  const gated = { hasPart: { '@type': 'WebPageElement', isAccessibleForFree: false, cssSelector: '.paywall-content' } };
  assert.equal(isSubscriberPreview(declared(`<article class="paywall-content">${text}</article>${box}`, gated), text), false, 'the declared part is shown: the box says the article is unlocked (foreignaffairs.com)');
  const free = new JSDOM(`<body><article>${text}</article>${box}</body>`).window.document;
  assert.equal(isSubscriberPreview(free, text), false, 'the page does not declare itself for subscribers');
});

test('a long text that covers the declared text is whole, even without the part declared for subscribers (gazzetta.it, issue #315)', () => {
  const words = (n) => 'parola '.repeat(n).trim();
  const declared = (articleBody) => new JSDOM(`<html><head><script type="application/ld+json">${JSON.stringify({ '@type': 'NewsArticle', isAccessibleForFree: false, articleBody, hasPart: { '@type': 'WebPageElement', isAccessibleForFree: 'False', cssSelector: '.bck-freemium__wall' } })}</script></head><body></body></html>`).window.document;
  assert.equal(isSubscriberPreview(declared(words(1017)), words(1081)), false, 'the whole declared text');
  assert.equal(isSubscriberPreview(declared(words(1017)), words(500)), true, 'half of the declared text');
  assert.equal(isSubscriberPreview(declared(words(294)), words(343)), false, 'short, the whole declared text (gazzetta.it, issue #350)');
  assert.equal(isSubscriberPreview(declared(`${words(64)}…`), words(64)), true, 'short, a declared text that says it is cut');
  for (const end of ['&hellip;', '&#8230;', '…</p>']) {
    assert.equal(isSubscriberPreview(declared(`<p>${words(64)}${end}`), words(64)), true, `short, cut with ${end}`);
  }
  assert.equal(isSubscriberPreview(declared(words(294)), words(150)), true, 'short, half of the declared text');
});

test('the declared text of another article on the page does not make a preview whole (issue #315)', () => {
  const words = (n) => 'parola '.repeat(n).trim();
  const gated = { '@type': 'NewsArticle', isAccessibleForFree: false, hasPart: { '@type': 'WebPageElement', isAccessibleForFree: false, cssSelector: '.reserved' } };
  const declared = (...articles) => new JSDOM(`<html><head><script type="application/ld+json">${JSON.stringify(articles)}</script></head><body></body></html>`).window.document;
  const related = { '@type': 'NewsArticle', articleBody: words(100) };
  assert.equal(isSubscriberPreview(declared({ ...gated, articleBody: words(1200) }, related), words(500)), true, 'this article declares a longer text');
  assert.equal(isSubscriberPreview(declared(gated, related), words(500)), true, 'this article declares no text');
  assert.equal(isSubscriberPreview(declared({ ...gated, articleBody: words(1200) }, { ...gated, articleBody: words(100) }), words(500)), true, 'the other one is for subscribers too');
  assert.equal(isSubscriberPreview(declared({ ...gated, articleBody: words(1200) }, related), words(1250)), false, 'this article is whole');
});

test('the HubSpot cookie banner is left out of the article (finainews.com)', () => {
  const doc = page(`<div id="hs-banner-parent"><div id="hs-eu-cookie-confirmation">${CONSENT_TEXT}<button>Accept</button><button>Decline</button></div></div>`);
  assert.equal(isConsentWall(doc), false);
  const article = extractArticle(doc);
  assert.match(article.textContent, /banchetto di fine stagione/);
  assert.doesNotMatch(article.textContent, /terze parti/);
});

test('the start of an article whose whole text is only in the structured data is a preview, even when the page does not say so (finainews.com)', () => {
  const sentences = (from, to) => Array.from({ length: to - from }, (_, i) => `Sentence number ${from + i} of this story.`).join(' ');
  const declared = (articleBody, body) => new JSDOM(`<html><head></head><body>${body}<script type="application/ld+json">${JSON.stringify({ '@type': 'NewsArticle', articleBody })}</script></body></html>`).window.document;
  const whole = `<span class="a">${sentences(0, 50)}</span>\r\n\r\n<b>${sentences(50, 100)}</b>&nbsp;`;
  const start = sentences(0, 8);
  assert.equal(isSubscriberPreview(declared(whole, `<p>${start} […]</p>`), `${start} […]`), true, 'only the start is on the page');
  assert.equal(isSubscriberPreview(declared(whole, `<p>${start}</p><div>${sentences(8, 100)}</div>`), start), false, 'the rest is on the page: the extraction missed it');
  assert.equal(isSubscriberPreview(declared(whole, '<p>Another short story.</p>'), 'Another short story.'), false, 'the declared text is another article');
  assert.equal(isSubscriberPreview(declared(sentences(0, 8), `<p>${start}</p>`), start), false, 'a short article, whole');
  assert.equal(isSubscriberPreview(declared(whole, ''), ''), false, 'nothing was read');

  // Letters the structured data encodes, at the start and at the end.
  const encoded = `Perch&eacute; la citt&#224; di notte? ${sentences(0, 100)} Cos&#xEC; la citt&agrave; dorm&igrave; pi&ugrave; tranquilla.`;
  const opening = `Perché la città di notte? ${start}`;
  assert.equal(isSubscriberPreview(declared(encoded, `<p>${opening}</p>`), opening), true, 'encoded letters at the start');
  assert.equal(isSubscriberPreview(declared(encoded, `<p>${opening}</p><div>${sentences(8, 100)} Così la città dormì più tranquilla.</div>`), opening), false, 'encoded letters at the end: the extraction missed the rest');
  // A page that allows only Trusted Types refuses to parse a string (lemonde.fr, issue #200).
  const strict = declared(encoded, `<p>${opening}</p>`);
  strict.defaultView.DOMParser.prototype.parseFromString = () => { throw new TypeError("This document requires 'TrustedHTML' assignment."); };
  assert.equal(isSubscriberPreview(strict, opening), false, 'no error, and the article is read');
});

test('a free article that shows only its start until a button is pressed is told from a subscribers\' preview (inc.com, issue #465)', () => {
  const sentences = (from, to) => Array.from({ length: to - from }, (_, i) => `Sentence number ${from + i} of this story.`).join(' ');
  const start = sentences(0, 8);
  const page = (articles, rest = '') => new JSDOM(`<html><head></head><body><p>${start}</p>${rest}<button>Expand</button><script type="application/ld+json">${JSON.stringify({ '@graph': articles })}</script></body></html>`).window.document;
  const article = { '@type': 'Article', articleBody: sentences(0, 100) };
  const free = page([{ ...article, isAccessibleForFree: true }]);
  assert.equal(isSubscriberPreview(free, start), true, 'the reading view still does not open with the start alone');
  assert.equal(isFreeStart(free, start), true);
  assert.equal(isFreeStart(page([{ ...article, isAccessibleForFree: 'True' }]), start), true, 'as text');
  assert.equal(isFreeStart(page([article]), start), false, 'it does not say it is free (finainews.com)');
  assert.equal(isFreeStart(page([{ ...article, isAccessibleForFree: false }]), start), false, 'for subscribers');
  assert.equal(isFreeStart(page([article, { '@type': 'Article', isAccessibleForFree: true, articleBody: 'Another story.' }]), start), false, 'another article is the free one');
  assert.equal(isFreeStart(page([{ ...article, isAccessibleForFree: true }], `<p>${sentences(8, 100)}</p>`), start), false, 'the rest is on the page');
});

test('a short text stays a preview when only the free part it declares is on the page (issue #315)', () => {
  const words = (n) => 'parola '.repeat(n).trim();
  const data = { '@type': 'NewsArticle', isAccessibleForFree: false, articleBody: words(64), hasPart: [{ isAccessibleForFree: true, cssSelector: '.free' }, { isAccessibleForFree: false, cssSelector: '.reserved' }] };
  const page = new JSDOM(`<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head><body><div class="free">${words(64)}</div></body></html>`).window.document;
  assert.equal(isSubscriberPreview(page, words(64)), true);
});

test('a block of links to other articles is left out of the article (rivistastudio.com, issue #69)', () => {
  const card = (n) => `<a href="/altro-${n}"><div><strong>Un altro articolo, numero ${n}, con un titolo lungo come quelli veri</strong> Il patrimonio del fondatore ammonta a circa 135 miliardi, ma la cosa più interessante, per tutti, sta in ciò che questo sorpasso significa per l’industria.</div></a>`;
  const prose = '<p>Il nuovo sito permette di trovare il proprio gemello musicale, e in pochi giorni centomila persone si sono iscritte per conoscerlo, raccontando la loro esperienza, i loro ascolti, le loro attese. <a href="https://example.test/fonte">La fonte</a> lo racconta.</p>'.repeat(4);
  const doc = new JSDOM(`<html><head><title>Il gemello musicale</title></head><body><div><h1>Il gemello musicale</h1><div class="brevi">${[1, 2, 3, 4, 5, 6].map(card).join('')}</div>${prose}</div></body></html>`, { url: 'https://example.test/gemello' }).window.document;
  const article = extractArticle(doc);
  assert.match(article.textContent, /gemello musicale/);
  assert.match(article.textContent, /La fonte/, 'links within the prose stay');
  assert.doesNotMatch(article.textContent, /Un altro articolo/);
});

test('a short line that begins with the title and goes on keeps what follows the title (simonwillison.net, issue #398)', () => {
  const row = '<div class="row"><a href="/uscite/">Uscita</a> <span><a href="https://example.test/widgetkit/2.0">widgetkit 2.0</a></span> <span>— Strumenti per piccoli widget sul web</span></div>';
  const note = `<div class="note">${'<p>Una novità di questa versione, descritta in una riga lunga abbastanza, con qualche virgola, da essere letta come testo vero.</p>'.repeat(4)}</div>`;
  const doc = new JSDOM(`<html><head><title>Uscita: widgetkit 2.0</title></head><body><ul class="series"><li><a href="/2026/widgetkit-1">widgetkit 1.0</a> - mercoledì 3 dicembre 2026</li><li><strong>Uscita: widgetkit 2.0</strong> - mercoledì 17 dicembre 2026, 23:52</li></ul><div class="entry">${row}${note}</div></body></html>`, { url: 'https://example.test/2026/widgetkit' }).window.document;
  const article = extractArticle(doc);
  assert.match(article.textContent, /Una novità di questa versione/);
  assert.match(article.textContent, /^\s*Strumenti per piccoli widget sul web/);
  assert.doesNotMatch(article.textContent, /23:52/, 'an item of a list of posts is not the header');
});

test('a title with characters outside the basic plane, and a series that lists the post first, leave the article as it is (issue #398)', () => {
  const note = `<div class="note">${'<p>Una novità di questa versione, descritta in una riga lunga abbastanza, con qualche virgola, da essere letta come testo vero.</p>'.repeat(4)}</div>`;
  const open = (title, before) => extractArticle(new JSDOM(`<html><head><title>${title}</title></head><body>${before}<div class="entry">${note}</div></body></html>`, { url: 'https://example.test/2026/post' }).window.document);
  assert.match(open('𠮷野家', '<p><a href="https://example.test/y">𠮷野家</a></p>').textContent, /Una novità di questa versione/);
  const series = '<ul class="series"><li><strong>Uscita: widgetkit 2.0</strong> - mercoledì 17 dicembre 2026, 23:52</li><li><a href="/2026/widgetkit-3">widgetkit 3.0</a> - giovedì 18 dicembre 2026</li></ul>';
  assert.doesNotMatch(open('Uscita: widgetkit 2.0', series).textContent, /^\s*-?\s*mercoledì/);
});

test('a list of links to the article’s own sections stays (simonwillison.net, issue #396)', () => {
  const sections = ['La scelta tra modelli diversi al posto di quello predefinito', 'Un ambiente per eseguire codice con accesso a Internet', 'Un browser senza interfaccia comandato dal modello', 'Un filesystem persistente condiviso tra le sessioni', 'Sotto-agenti che lavorano in parallelo su parti del compito', 'Automazioni pianificate che partono da sole'];
  const contents = `<p>Dopo molte prove credo di aver capito cosa offre in più:</p><ul>${sections.map((name, n) => `<li><a href="#parte-${n}">${name}</a></li>`).join('')}</ul>`;
  const prose = sections.map((name, n) => `<h4 id="parte-${n}">${name}</h4><p>Questa funzione cambia il modo di lavorare con lo strumento, e merita qualche riga di spiegazione su come si usa e su cosa non fa ancora.</p>`).join('');
  const doc = new JSDOM(`<html><head><title>Capire il nuovo strumento</title></head><body><div><h1>Capire il nuovo strumento</h1>${contents}${prose}</div></body></html>`, { url: 'https://example.test/strumento' }).window.document;
  const article = extractArticle(doc);
  assert.equal(article.content.match(/href="#parte-/g)?.length, sections.length);
});

test('collapsed sections are part of the article (Wikipedia on phones, issue #77)', () => {
  const section = (name) => `<section><div class="mw-heading"><h2>${name}</h2></div><div class="mw-collapsible-content" hidden="until-found">${'<p>The lamp of the lighthouse turned all night, and the keeper wrote down every ship that passed the rocks, with the hour and the weather. </p>'.repeat(4)}<p>${name} ends here.</p></div></section>`;
  const page = new JSDOM(`<html><head><title>Lighthouse</title></head><body><main><h1>Lighthouse</h1><section><p>A lighthouse is a tower that sends out light to guide ships at sea, built where the coast is dangerous.</p></section>${['History', 'Technology', 'Keepers'].map(section).join('')}<div hidden><p>A note the page never shows.</p></div></main></body></html>`, { url: 'https://example.test/wiki/Lighthouse' }).window.document;
  const article = extractArticle(page);
  assert.match(article.textContent, /History ends here/);
  assert.match(article.textContent, /Keepers ends here/);
  assert.doesNotMatch(article.textContent, /never shows/, 'plain hidden stays out');
  assert.equal(page.querySelector('[hidden="until-found"]') !== null, true, 'the live page is not touched');
});

test('text the page hides is left out of the article (ansa.it, issue #75)', () => {
  const prose = '<p>The parish priest said the village would not take the money, and the families agreed with him at the meeting held on Sunday evening. </p>'.repeat(4);
  const offer = '<p>If you chose not to accept profiling cookies, you can take out the Consentless subscription at a very low price, or choose another plan to keep reading. </p>'.repeat(6);
  const page = new JSDOM(`<html><head><title>The priest</title><style>.prompt-to-accept { display: none }</style></head><body><div class="prompt-to-accept">${offer}</div><article><h1>The priest</h1>${prose}<div style="visibility: hidden"><p>A caption nobody sees.</p></div><div class="mw-collapsible-content" hidden="until-found"><p>A collapsed section, still part of the text.</p></div></article></body></html>`, { url: 'https://example.test/priest' }).window.document;
  const article = extractArticle(page);
  assert.match(article.textContent, /parish priest/);
  assert.doesNotMatch(article.textContent, /Consentless/);
  assert.doesNotMatch(article.textContent, /nobody sees/);
  assert.match(article.textContent, /collapsed section/);
});

test('a section collapsed under its heading by the page style is kept (Wikipedia on phones while loading, issue #97)', () => {
  const prose = (topic) => `<p>The ${topic} of lighthouses changed over the centuries, as lamps, lenses and towers were improved by engineers and keepers.</p>`.repeat(3);
  const page = new JSDOM(`<html><head><title>Lighthouse</title><style>.client-js .mw-collapsible-content { display: none }</style></head><body class="client-js"><main><section><p>A lighthouse is a tower that emits light to guide ships at sea.</p></section><section><div class="mw-heading"><h2>History</h2></div><div class="mw-collapsible-content">${prose('history')}</div></section><section><div class="mw-heading"><h2>Construction</h2></div><div class="mw-collapsible-content">${prose('construction')}</div></section></main></body></html>`, { url: 'https://example.test/lighthouse' }).window.document;
  const article = extractArticle(page);
  assert.match(article.textContent, /history of lighthouses/);
  assert.match(article.textContent, /construction of lighthouses/);
});

test('a heading the page hides right after the title stays out, also when it follows a heading (ilsole24ore.com, issue #146)', () => {
  const prose = '<p>Nuovo attacco hacker perpetrato da un agente autonomo, che ha provato a entrare nei sistemi di un’altra azienda di intelligenza artificiale.</p>'.repeat(4);
  const summary = 'Un agente IA autonomo ha sferrato 48mila attacchi in 13 minuti';
  const page = new JSDOM(`<html><head><title>Un agente IA attacca</title><style>.d-none { display: none } .d-lg-none { display: block }</style></head><body><article>
    <div class="ahead"><h1>Un agente IA attacca</h1><h2 class="asummary d-none">${summary}</h2></div>
    <div class="ahead d-lg-none"><h2 class="asummary">${summary}</h2></div>${prose}</article></body></html>`, { url: 'https://example.test/agente' }).window.document;
  const article = extractArticle(page);
  assert.equal(article.textContent.split(summary).length - 1, 1);
});

test('a short menu marked as navigation and the skip link are left out of the article (ansa.it, issue #80)', () => {
  // Paragraphs this short leave Readability without a best block, so it keeps the whole page, as on ansa.it.
  const lines = ['The priest said no.', 'The village agreed.', 'The church burnt.', 'They will rebuild.'];
  const page = new JSDOM(`<html><head><title>The priest</title></head><body><a href="#main-content">Salta al contenuto principale</a><div id="page"><header><nav aria-label="Sezioni principali"><ul><li><a href="/ultima-ora">Ultima ora</a></li><li><a href="/photo">Photoansa 2026</a></li></ul></nav><div role="navigation"><a href="/russia">Russia</a></div></header><main id="main-content"><h1>The priest</h1>${lines.map((line) => `<p>${line}</p>`).join('')}<p>So says <a href="#note-1">the parish</a>.</p><ol><li id="note-1">A note.</li></ol></main></div></body></html>`, { url: 'https://example.test/priest' }).window.document;
  const article = extractArticle(page);
  assert.match(article.textContent, /They will rebuild/);
  assert.doesNotMatch(article.textContent, /Photoansa|Russia/);
  assert.doesNotMatch(article.textContent, /Salta al contenuto/);
  assert.ok(article.content.includes('#note-1'), 'a link to a note stays');
});

test('a paragraph an ad script has marked stays in the article (collider.com, issue #81)', () => {
  const prose = (n) => `<p>Paragraph ${n} of the story goes on about the series, its cast and why it is worth a weekend, with enough words to read as text.</p>`;
  const page = new JSDOM(`<html><head><title>Series</title></head><body><article><h1>Series</h1><p class="adsninja-injected-repeatable-ad-afterend">It is the first full weekend of December, and once again the streaming service holds the key to starting your month with a bang, with three series worth a long weekend on the sofa.</p>${[1, 2, 3, 4].map(prose).join('')}</article></body></html>`, { url: 'https://example.test/series' }).window.document;
  assert.match(extractArticle(page).textContent, /first full weekend of December/);
});

test('a box whose class says "hidden" stays when the page shows it, and goes when the page hides it (claude.com)', () => {
  // As with Tailwind: overflow-hidden only clips the rounded corners of a note; a class "hidden" hides for real.
  // The article is long enough for Readability's first pass, the one that weighs class names.
  const prose = (n) => `<p>Paragraph ${n} of the guide explains how an administrator adds the connector for the whole organization, step by step.</p>`;
  const page = new JSDOM(`<html><head><title>Set up</title><style>.hidden { display: none; }</style></head><body><article><h1>Set up</h1>${prose(1)}<div role="note" class="callout my-4 overflow-hidden rounded-2xl"><div class="w-4"><svg aria-hidden="true" width="18" height="18"></svg></div><div class="text-sm prose"><span>Approval applies to your tenant, not only to your organization.</span></div></div>${[2, 3, 4, 5].map(prose).join('')}<div class="hidden">Text for large screens only.</div>${[6, 7, 8].map(prose).join('')}</article></body></html>`, { url: 'https://example.test/setup' }).window.document;
  const article = extractArticle(page);
  assert.match(article.textContent, /Approval applies to your tenant/);
  assert.doesNotMatch(article.textContent, /large screens only/);
});

test('a long paragraph with "hidden" in its class is read, not an error', () => {
  const prose = (n) => `<p>Paragraph ${n} of the guide explains how an administrator adds the connector for the whole organization, step by step.</p>`;
  const page = new JSDOM(`<html><head><title>Set up</title></head><body><article><h1>Set up</h1><p class="overflow-hidden">The connector reaches mail, files and chats, and an administrator decides which of them Claude can change before anyone in the organization connects.</p>${[1, 2, 3, 4].map(prose).join('')}</article></body></html>`, { url: 'https://example.test/setup' }).window.document;
  assert.match(extractArticle(page).textContent, /an administrator decides/);
});

test('a heading only for screen readers, clipped by a "visually-hidden" class, stays out of the text', () => {
  const prose = (n) => `<p>Paragraph ${n} of the story tells what the council decided on Monday, and why the families of the district were not asked first.</p>`;
  const style = '.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }';
  const page = new JSDOM(`<html><head><title>Council</title><style>${style}</style></head><body><article><h1>Council</h1>${[1, 2, 3, 4].map(prose).join('')}<h2 class="visually-hidden">More on this story</h2>${[5, 6, 7, 8].map(prose).join('')}</article></body></html>`, { url: 'https://example.test/council' }).window.document;
  assert.doesNotMatch(extractArticle(page).textContent, /More on this story/);
});

test('a message kept off the screen until it is needed stays out of the text; fixed text on the screen is read (collider.com, issue #456)', () => {
  const prose = (n) => `<p>Paragraph ${n} of the story tells what the council decided on Monday, and why the families of the district were not asked first.</p>`;
  const read = (top, view = {}) => {
    const page = new JSDOM(`<html><head><title>Council</title></head><body><article><h1>Council</h1><div style="position: fixed"><span>Link copied to clipboard</span></div>${[1, 2, 3, 4, 5].map(prose).join('')}</article></body></html>`, { url: 'https://example.test/council' }).window.document;
    // jsdom has no layout: the box is given here.
    page.querySelector('div').getBoundingClientRect = () => ({ left: 16, right: 428, top, bottom: top + 30, width: 412, height: 30 });
    Object.assign(page.defaultView, { innerWidth: 412, innerHeight: 915 }, view);
    return extractArticle(page).textContent;
  };
  assert.doesNotMatch(read(933), /copied to clipboard/, 'below the screen');
  assert.doesNotMatch(read(-48), /copied to clipboard/, 'above the screen');
  assert.match(read(933), /Paragraph 1 of the story/);
  assert.match(read(400), /copied to clipboard/, 'on the screen');
  assert.match(read(933, { innerWidth: 0, innerHeight: 0 }), /copied to clipboard/, 'a view without a size says nothing');
});

// The header of cbr.com and howtogeek.com, whose lines Readability keeps with the text (issue #458).
const withHeaderLines = (lines, { published = '<meta property="article:published_time" content="2026-12-26T14:00:12Z">', after = '' } = {}) => {
  const prose = (n) => `<p>Paragraph ${n} of the story tells what the council decided on Monday, and why the families of the district were not asked first, as many of them had expected.</p>`;
  const page = new JSDOM(`<html><head><title>Council</title>${published}</head><body><article><h1>Council</h1>${lines}${prose(1)}${after}${[2, 3, 4, 5].map(prose).join('')}</article></body></html>`, { url: 'https://example.test/council' }).window.document;
  const article = extractArticle(page);
  assert.match(article.textContent, /Paragraph 1 of the story/);
  assert.equal(article.textContent, new JSDOM(article.content).window.document.body.textContent, 'the text is that of the content');
  return article.textContent;
};

test('a line before the text that is only the publication date, already under the title, is left out (cbr.com, issue #458)', () => {
  const line = (datetime) => `<div><div><time datetime="${datetime}">Dec 26, 9:00 AM EST</time></div></div>`;
  assert.doesNotMatch(withHeaderLines(line('2026-12-26T14:00:12Z')), /9:00 AM/);
  assert.doesNotMatch(withHeaderLines(line('2026-12-26T09:00:12-05:00')), /9:00 AM/, 'the same instant, written otherwise');
  assert.match(withHeaderLines(line('2026-12-26T18:30:00Z')), /9:00 AM/, 'another date, as an update');
  assert.match(withHeaderLines(line('2026-12-26T14:00:12Z'), { published: '' }), /9:00 AM/, 'no date under the title');
  assert.match(withHeaderLines('<p>The council met on <time datetime="2026-12-26T14:00:12Z">26 December</time> in the old town hall.</p>'), /met on 26 December in/, 'in a sentence');
  assert.match(withHeaderLines('', { after: line('2026-12-26T14:00:12Z') }), /9:00 AM/, 'after the text has started');
});

test('the label of a control that is not a button, whose title repeats it, is left out before the text (cbr.com, issue #458)', () => {
  const follow = '<div title="Follow"><div></div><div>\n Follow \n</div></div>';
  assert.doesNotMatch(withHeaderLines(follow), /Follow/);
  assert.match(withHeaderLines('<div title="Follow the story">Follow</div>'), /Follow/, 'a title that says something else');
  assert.match(withHeaderLines('<p>By the <a title="Follow" href="/desk">Follow</a> desk</p>'), /Follow/, 'a link in a line');
  assert.match(withHeaderLines('', { after: follow }), /Follow/, 'after the text has started');
});

test('a heading that repeats the title is left out of the text (ansa.it, issue #85)', () => {
  const prose = '<p>The parish priest said the village would not take the money, and the families agreed with him at the meeting held on Sunday evening.</p>'.repeat(4);
  const page = new JSDOM(`<html><head><title>The priest refuses the money - Latest news - Ansa.it</title><meta property="og:title" content="The priest refuses the money - Latest news - Ansa.it"></head><body><header><h1>ANSA.it</h1></header><article><h1>The priest refuses the money</h1><h2>The church was burnt in the summer</h2>${prose}</article></body></html>`, { url: 'https://example.test/priest' }).window.document;
  const article = extractArticle(page);
  assert.doesNotMatch(article.content, />\s*The priest refuses the money\s*</);
  assert.match(article.textContent, /The church was burnt in the summer/, 'other headings stay');
  assert.match(article.textContent, /parish priest/);
});

test('a heading that repeats the tab title is left out, also when og:title is a shorter title (eurosport.it, issue #92)', () => {
  const prose = '<p>The sprinter will start training again in Miami in a few days, and will stay there until May, far from the cold weather.</p>'.repeat(4);
  const page = new JSDOM(`<html><head><title>Jacobs will skip the indoor season to be at his best in September - Eurosport</title><meta property="og:title" content="Jacobs: no indoor season"></head><body><article><h1>Jacobs will skip the indoor season to be at his best in September</h1>${prose}</article></body></html>`, { url: 'https://example.test/jacobs' }).window.document;
  const article = extractArticle(page);
  assert.doesNotMatch(article.content, />\s*Jacobs will skip the indoor season to be at his best in September\s*</);
  assert.match(article.textContent, /training again in Miami/);
});

test('a page that declares itself an article is tried even without paragraphs (eurosport.it, issue #89)', () => {
  const body = `<h1>Jacobs will skip the indoor season</h1><h2>Interviewed on television, the sprinter explains his plans for the coming months and the summer.</h2><div>${'He will start training again in Miami in a few days, and will stay there until May, far from the cold. <i>The first period will be here, also for the weather.</i> '.repeat(5)}</div>`;
  const doc = (head) => new JSDOM(`<html><head><title>Jacobs</title>${head}</head><body><main>${body}</main></body></html>`, { url: 'https://example.test/jacobs' }).window.document;
  assert.equal(mayBeArticle(doc('')), false, 'no paragraphs and no declaration: not tried');
  assert.equal(mayBeArticle(doc('<meta property="og:type" content="article">')), true);
  assert.equal(mayBeArticle(doc('<script type="application/ld+json">{"@context":"https://schema.org","@type":"NewsArticle","headline":"Jacobs"}</script>')), true);
  assert.equal(mayBeArticle(doc('<meta property="og:type" content="website">')), false);
  assert.match(extractArticle(doc('<meta property="og:type" content="article">')).textContent, /training again in Miami/);
});

test('Readability works on a copy of the page', () => {
  const paragraph = 'Questo è il testo principale dell’articolo, scritto per verificare la modalità lettura. '.repeat(20);
  const { window } = new JSDOM(`<html><head><title>Una notizia</title></head><body><article><p>${paragraph}</p><a href="../notizie">Altre notizie</a></article></body></html>`, { url: 'https://example.test/oggi/articolo' });
  const before = window.document.documentElement.outerHTML;
  const article = extractArticle(window.document);
  assert.match(article.textContent, /testo principale dell’articolo/);
  assert.match(article.content, /href="https:\/\/example\.test\/notizie"/);
  assert.equal(window.document.documentElement.outerHTML, before);
});

test('rendering resolves relative URLs and strips active or remote elements', () => {
  const { window } = new JSDOM('<article></article>');
  const target = window.document.querySelector('article');
  renderArticle(`<p onclick="alert(1)"><a href="../next">next</a> <a href="javascript:alert(1)">bad</a>
    <a href="mailto:test@example.test">mail</a><script>alert(1)</script><iframe src="https://example.test"></iframe>
    <img src="https://example.test/pixel"><form action="https://example.test"><input></form></p>`,
  'https://example.test/news/item', target);
  assert.equal(target.querySelector('a').href, 'https://example.test/next');
  assert.deepEqual([...target.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')), ['https://example.test/next', 'mailto:test@example.test']);
  assert.equal(target.querySelector('[onclick], script, iframe, img, form, input'), null);
});

test('links to apps keep their address in the reading view; page code, files and inline data lose it (issue #154)', () => {
  const { window } = new JSDOM('<article></article>');
  const target = window.document.querySelector('article');
  renderArticle(`<p><a href="tel:+390236020068">02 3602 0068</a> <a href="geo:45.46,9.19">mappa</a>
    <a href="intent://scan/#Intent;scheme=zxing;package=com.example;end">app</a> <a href="whatsapp://send?text=ciao">chat</a>
    <a href="file:///etc/hosts">file</a> <a href="data:text/html,x">data</a> <a href="vbscript:x">vb</a> <a href="about:blank">vuoto</a></p>`,
  'https://example.test/news/item', target);
  assert.deepEqual([...target.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')),
    ['tel:+390236020068', 'geo:45.46,9.19', 'intent://scan/#Intent;scheme=zxing;package=com.example;end', 'whatsapp://send?text=ciao']);
  assert.equal(target.querySelectorAll('a').length, 8);
});

// Links to another registrable domain get an arrow; the same site, its subdomains and in-page anchors do not.
const arrows = (html, pageUrl) => {
  const { window } = new JSDOM('<article></article>');
  const target = window.document.querySelector('article');
  renderArticle(html, pageUrl, target);
  return [...target.querySelectorAll('a')].map((a) => Boolean(a.querySelector('svg.ext')));
};

test('links within the same registrable domain get no arrow, across subdomains', () => {
  assert.deepEqual(arrows('<p><a href="https://abonnes.lemonde.fr/x">abonnés</a> <a href="/y">guida</a></p>', 'https://www.lemonde.fr/a'), [false, false]);
  assert.deepEqual(arrows('<p><a href="https://news.bbc.co.uk/x">news</a></p>', 'https://www.bbc.co.uk/a'), [false]);
});

test('a link to another site gets an arrow glued to its last letter and a label for screen readers', () => {
  const { window } = new JSDOM('<article></article>');
  const target = window.document.querySelector('article');
  renderArticle('<p><a href="https://github.com/mozilla/readability">Readability di Mozilla</a></p>', 'https://www.lemonde.fr/a', target);
  const link = target.querySelector('a');
  const nowrap = link.querySelector('span.nowrap');
  assert.equal(nowrap?.firstChild?.textContent, 'a');
  assert.equal(nowrap.querySelector('svg.ext')?.getAttribute('aria-hidden'), 'true');
  assert.equal(link.querySelector('.sr-only')?.textContent, ' (altro sito)');
  assert.equal(link.textContent, 'Readability di Mozilla (altro sito)');
});

test('different names under github.io are different sites', () => {
  assert.deepEqual(arrows('<p><a href="https://bar.github.io/x">bar</a> <a href="https://foo.github.io/y">foo</a></p>', 'https://foo.github.io/a'), [true, false]);
});

test('IP addresses and localhost compare the exact host name', () => {
  assert.deepEqual(arrows('<p><a href="http://192.168.1.2/x">a</a> <a href="http://192.168.1.3/x">b</a></p>', 'http://192.168.1.2/a'), [false, true]);
  assert.deepEqual(arrows('<p><a href="http://localhost:8080/x">a</a></p>', 'http://localhost/a'), [false]);
});

test('in-page anchors and links without a usable href get no arrow', () => {
  assert.deepEqual(arrows('<p><a href="#note-1">1</a> <a href="javascript:alert(1)">x</a> <a>y</a></p>', 'https://example.test/a'), [false, false, false]);
});

test('a page that declares itself for subscribers is recognised', () => {
  const ld = (json) => page(`<script type="application/ld+json">${json}</script>`);
  // As on theinformation.com: the value is a string.
  assert.equal(isPaywalled(ld('{"@type":"NewsArticle","isAccessibleForFree":"False","hasPart":{"isAccessibleForFree":"False"}}')), true);
  assert.equal(isPaywalled(ld('[{"@type":"NewsArticle","isAccessibleForFree":false}]')), true);
  assert.equal(isPaywalled(ld('{"@type":"NewsArticle","isAccessibleForFree":true}')), false);
  assert.equal(isPaywalled(ld('not json')), false);
  assert.equal(isPaywalled(page('')), false);
});

test('a page whose document is still loading is not judged yet (kdnuggets.com, issue #51)', async () => {
  const doc = page('');
  assert.equal(doc.readyState, 'loading');
  assert.equal(isStillLoading(doc), true);
  await new Promise((done) => doc.defaultView.addEventListener('load', done));
  assert.equal(isStillLoading(doc), false);
  doc.body.remove();
  assert.equal(isStillLoading(doc), true);
});

test('a short description next to the page title is left out of the article (it.wikipedia.org, issue #56)', () => {
  const body = '<p>Un faro è una struttura, in genere una torre, dotata alla sommità di una lampada e di un sistema di lenti, capace di emettere potenti segnali luminosi.</p>'.repeat(4);
  const heading = (extra) => `<div class="page-heading"><h1>Faro</h1>${extra}</div>`;
  const doc = (extra) => new JSDOM(`<html><head><title>Faro - Wikipedia</title></head><body><div id="bodyContent">${heading(extra)}${body}</div></body></html>`,
    { url: 'https://it.wikipedia.org/wiki/Faro' }).window.document;
  const tagline = extractArticle(doc('<div class="tagline">strumento di segnalazione ottica per la navigazione notturna</div>'));
  assert.doesNotMatch(tagline.textContent, /strumento di segnalazione/);
  assert.match(tagline.textContent, /Un faro è una struttura/);
  // A standfirst written as a sentence is part of the article and stays.
  const standfirst = extractArticle(doc('<div class="summary">I fari italiani sono quasi tutti automatici e molti si possono visitare.</div>'));
  assert.match(standfirst.textContent, /quasi tutti automatici/);
  // So does the author's name next to the title (repubblica.it).
  const byline = extractArticle(doc('<em>di Mario Lucente</em>'));
  assert.match(byline.textContent, /di Mario Lucente/);
});

test('a text-to-speech player in the article body is left out (foxnews.com, BeyondWords, issue #55)', () => {
  const body = '<p>Have you ever been walking toward someone on a sidewalk and found yourself doing that awkward little dance where you both move in the same direction?</p>'.repeat(4);
  const player = '<div id="beyondwords-wrapper" class="beyondwords-wrapper"><div class="info"><span class="label-bg">NEW</span>You can now listen to Fox News articles!</div><div class="beyondwords-player bwp"><p>Listen to this article</p><div><p>8 min</p></div></div></div>';
  const doc = new JSDOM(`<html><head><title>Delivery robots</title></head><body><article>${player}${body}</article></body></html>`,
    { url: 'https://www.foxnews.com/tech/delivery-robots' }).window.document;
  const article = extractArticle(doc);
  assert.doesNotMatch(article.textContent, /listen to Fox News|Listen to this article|8 min/);
  assert.match(article.textContent, /^\s*Have you ever been walking/);
  assert.ok(doc.getElementById('beyondwords-wrapper'), 'the live page keeps its player');
});

test('a page of headings that link to other pages is a list of articles, not one (home pages, issue #210)', () => {
  const teaser = (n) => `<article><h2><a href="/story-${n}">Story ${n} of the day</a></h2><p>${'A short summary of the story, long enough to look like a paragraph of an article to a quick check. '.repeat(2)}</p></article>`;
  const doc = (n) => new JSDOM(`<html><head><title>Front page</title></head><body><main>${Array.from({ length: n }, (_, i) => teaser(i)).join('')}</main></body></html>`, { url: 'https://example.test/news' }).window.document;
  assert.equal(mayBeArticle(doc(40)), false, 'a home page: 40 headings that are links');
  assert.equal(mayBeArticle(doc(9)), true, 'an article with a few related stories');
});

test("a site's root address is its home page, whatever it declares (rivista.nessundogma.it, issue #261)", () => {
  const body = '<p>Una rivista di cultura laica: ogni mese saggi, interviste e recensioni, scritti da chi studia e da chi insegna.</p>'.repeat(6);
  const doc = (url) => new JSDOM(`<html><head><title>Home</title><meta property="og:type" content="article"></head><body><main>${body}</main></body></html>`, { url }).window.document;
  assert.equal(mayBeArticle(doc('https://rivista.example.test/')), false, 'the root address');
  assert.equal(mayBeArticle(doc('https://rivista.example.test/?p=123')), true, 'an article at the root, with a query');
  assert.equal(mayBeArticle(doc('https://rivista.example.test/2026/12/laicita')), true, 'an article under a path');
});

test('a page that declares itself an article is not a list, however many linked headings it has (neowin.net, issue #235)', () => {
  const teaser = (n) => `<h3><a href="/news/story-${n}">Related story ${n}</a></h3>`;
  const body = '<p>OpenAI brings to ChatGPT and Codex a feature that Claude Code users have had for months, and explains how it works.</p>'.repeat(6);
  const doc = (head) => new JSDOM(`<html><head><title>OpenAI</title>${head}</head><body><article>${body}</article><aside>${Array.from({ length: 43 }, (_, i) => teaser(i)).join('')}</aside></body></html>`,
    { url: 'https://example.test/news/openai' }).window.document;
  assert.equal(mayBeArticle(doc('<meta property="og:type" content="article">')), true, 'og:type article');
  assert.equal(mayBeArticle(doc('<script type="application/ld+json">{"@type":"NewsArticle"}</script>')), true, 'a JSON-LD article');
  assert.equal(mayBeArticle(doc('<meta property="og:type" content="website">')), false, 'a website with 43 linked headings is still a list');
});

test('text in a closed dialog does not make a page an article (macchinazero.com, issue #412)', () => {
  const p = (chars) => `<p>${'a'.repeat(chars)}</p>`;
  const tried = (body) => mayBeArticle(new JSDOM(`<html><head><title>Submit</title></head><body><main>${body}</main></body></html>`, { url: 'https://example.test/submit' }).window.document);
  const help = p(199) + p(155);
  assert.equal(tried(`${p(251)}<form><textarea></textarea></form><dialog>${help}</dialog>`), false, 'a form, with its help in a closed dialog');
  // Readability also counts the text of an article as a whole, with what is inside it.
  assert.equal(tried(`<article>${p(200)}</article>`), false, 'a short text in an article');
  assert.equal(tried(`<article>${p(200)}<dialog>${help}</dialog></article>`), false, 'the same, with a closed dialog in the article');
  assert.equal(tried(`${p(251)}<dialog open>${help}</dialog>`), true, 'an open dialog shows its text');
  assert.equal(tried(p(251) + help), true, 'the same text on the page');
  assert.equal(tried(`${p(600)}${p(400)}<dialog>${help}</dialog>`), true, 'an article with a closed dialog');
  // What Readability's own check leaves out stays out.
  for (const attribute of ['hidden', 'aria-hidden="true"', 'style="display: none"']) {
    assert.equal(tried(p(251) + help.replaceAll('<p>', `<p ${attribute}>`)), false, attribute);
  }
});

test('text in a closed <details> does not make a page an article (dovevannoinostrisoldi.com, issue #428)', () => {
  const p = (chars) => `<p>${'a'.repeat(chars)}</p>`;
  const tried = (body) => mayBeArticle(new JSDOM(`<html><head><title>Map</title></head><body><main>${body}</main></body></html>`, { url: 'https://example.test/map' }).window.document);
  const sources = `<summary>Sources and limits</summary>${p(225)}${p(212)}${p(308)}`;
  assert.equal(tried(`<canvas></canvas><details>${sources}</details>`), false, 'a map, with its sources in a closed panel');
  assert.equal(tried(`<canvas></canvas><details open>${sources}</details>`), true, 'an open panel shows its text');
  assert.equal(tried(`${p(600)}${p(400)}<details>${sources}</details>`), true, 'an article with a closed panel');
});

test('the results of a search are not an article: a field holds what the address asks (issue #452)', () => {
  const tried = (field, query, { shown = true } = {}) => {
    const { window } = new JSDOM(`<html><head><meta property="og:type" content="article"></head><body><form>${field}</form>${ARTICLE}</body></html>`, { url: 'https://example.test/search' + query });
    window.Element.prototype.getClientRects = () => (shown ? [{}] : []);
    return mayBeArticle(window.document);
  };
  assert.equal(tried('<input type="search" name="q" value="reader  mode">', '?client=x&q=reader+mode'), false, 'a search field');
  assert.equal(tried('<input name="q" value="caffè &amp; città">', '?q=caff%C3%A8%20%26%20citt%C3%A0'), false, 'a field without a type');
  assert.equal(tried('<textarea name="q">reader mode</textarea>', '?q=reader+mode'), false, 'a text area');
  assert.equal(tried('<input type="search" name="q">', '?q=reader+mode'), true, 'an empty field, as on an article');
  assert.equal(tried('<input type="search" name="q" value="reader mode">', ''), true, 'nothing asked in the address');
  assert.equal(tried('<input type="search" name="q" value="reader">', '?q=reader+mode'), true, 'another text');
  assert.equal(tried('<input type="text" name="page" value="2">', '?page=2'), true, 'the number of a page');
  assert.equal(tried('<input type="hidden" name="lang" value="it">', '?lang=it'), true, 'a hidden field');
  assert.equal(tried('<input type="search" name="q" value="reader mode">', '?q=reader+mode', { shown: false }), true, 'a field that does not show');
});

test('a list of news, or an app, is not an article though one item can be extracted (geodati.gov.it, issue #404)', () => {
  const text = 'La Regione ha lanciato la nuova infrastruttura per i dati geografici, che consente di condividerli e di usarli in tutto il territorio. ';
  const item = (n) => `<div class="item"><h2><a href="/notizie/${n}">Notizia ${n}</a></h2><p>${text.repeat(2)}</p><a href="/notizie/${n}">Leggi tutto</a></div>`;
  const doc = (body, head = '', shown = 0) => {
    const { document } = new JSDOM(`<html><head><title>Notizie</title>${head}</head><body><main>${body}</main></body></html>`, { url: 'https://example.test/notizie' }).window;
    document.body.innerText = 'a'.repeat(shown); // jsdom does not lay the page out
    return document;
  };
  const collection = (page, content, words = 'a'.repeat(1500)) => isCollection(page, content, words);
  const ld = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
  const story = `<p>${text.repeat(2)}</p>`.repeat(6);

  assert.equal(collection(doc(''), item(1)), true, 'one item, whose heading leads to its page');
  assert.equal(collection(doc(''), item(1) + '<h3>Filtri</h3><h3>Argomenti</h3>'), true, 'one heading in three');
  assert.equal(collection(doc(''), item(1) + '<h3>Filtri</h3><h3>Argomenti</h3><h3>Date</h3>'), false, 'one heading in four');
  assert.equal(collection(doc(''), `<h2><a href="#uno">Uno</a></h2>${story}`), false, 'a heading that links to itself');
  assert.equal(collection(doc(''), `<h2><a href="https://[">Uno</a></h2>${story}`), false, 'a broken address');
  assert.equal(collection(doc(''), `${story}<h3><a href="/autori/rossi">Rossi</a></h3>`, 'a'.repeat(6800)), false, 'one linked heading, as the author, in a long text');
  // A box's heading and the title in it can both lead to the story (tg24.sky.it, issue #421): one excerpt, not two.
  const box = (n) => `<h2><a href="/notizie/${n}">Vedi anche</a></h2><h3><a href="/notizie/${n}">Notizia ${n}</a></h3>`;
  const boxed = `<h2>Uno</h2>${story}${box(1)}<h2>Due</h2>${story}<h2>Tre</h2>${box(2)}<h2>Quattro</h2>`;
  assert.equal(collection(doc(''), boxed, 'a'.repeat(5900)), false, 'two boxes in an article, each with two headings that lead to its story');
  // A short article whose only heading is a "read also" card (palermotoday.it, issue #418): it says it is an article.
  const card = `<p>${text.repeat(4)}</p><h3><a href="/cronaca/altra">Lagalla firma la candidatura</a></h3><p>${text.repeat(4)}</p>`;
  assert.equal(collection(doc(''), card, 'a'.repeat(1700)), true, 'one heading, linked, in a short text');
  assert.equal(collection(doc('', ld({ '@type': 'NewsArticle' })), card, 'a'.repeat(1700)), false, 'the same, on a page that says it is an article');

  const type = (...types) => ld({ '@graph': types.map((name) => ({ '@type': name })) });
  assert.equal(collection(doc('', type('CollectionPage')), story), true, 'it says it is a collection');
  assert.equal(collection(doc('', ld([{ '@type': ['WebPage', 'CollectionPage'] }])), story), true, 'among other types');
  assert.equal(collection(doc('', type('CollectionPage', 'NewsArticle')), story), false, 'and an article too');
  assert.equal(collection(doc('', ld({ '@type': 'WebPage', isPartOf: { '@type': 'CollectionPage' } })), story), false, 'a part of a collection');
  const section = (url) => ld({ '@graph': [{ '@type': 'WebPage', url: 'https://example.test/notizie' }, { '@type': 'CollectionPage', ...url }] });
  assert.equal(collection(doc('', section({ url: 'https://example.test/archivio/' })), story), false, 'the section the page is in');
  assert.equal(collection(doc('', section({ '@id': '/archivio#webpage' })), story), false, 'the section, by its @id');
  assert.equal(collection(doc('', section({ url: 'https://example.test/notizie/#lista' })), story), true, 'the page itself');
  assert.equal(collection(doc('', '<script type="application/ld+json">{broken</script>'), story), false, 'JSON-LD that cannot be read');

  assert.equal(collection(doc('', '', 5000), '<p>Cookie</p>', 'a'.repeat(300)), true, 'a notice, out of a whole page');
  assert.equal(collection(doc('', '', 1100), '<p>Avviso</p>', 'a'.repeat(300)), false, 'a short page');
  assert.equal(collection(doc('', type('NewsArticle'), 5000), '<p>Avviso</p>', 'a'.repeat(300)), false, 'a short article that says so');
  assert.equal(collection(doc('', '', 9000), story, 'a'.repeat(1200)), false, 'enough text');
});

test('blocks that each lead to a page of their own are search results, not an article', () => {
  const words = (n) => `Carta numero ${n} dell'uso del suolo, derivata da immagini aeree e pubblicata dalla Regione per i Comuni.`;
  const results = (block, count = 8) => Array.from({ length: count }, (_, n) => block(n)).join('');
  const found = (html) => {
    const { document } = new JSDOM(`<html><body><main>${html}</main></body></html>`, { url: 'https://dati.example.test/ricerca?q=suolo' }).window;
    document.body.innerText = document.body.textContent;
    return isCollection(document, '<p>testo</p>', document.querySelector('main').textContent);
  };
  const card = (n, link = `/scheda?id=${n}`, head = '') => `<div>${head}<span>Carta ${n}</span><p>${words(n)}</p><ul><li><a href="/aiuto">Aiuto</a></li><li><a href="${link}">Scheda</a></li></ul></div>`;
  assert.equal(found(results((n) => card(n))), true);
  assert.equal(found(results((n) => card(n), 4)), false, 'four blocks');
  assert.equal(found(results((n) => card(n, '/aiuto'))), false, 'all to the same page');
  assert.equal(found(results((n) => card(n, `#scheda-${n}`))), false, 'to places in this page');
  assert.equal(found(results((n) => card(n, `https://altro${n}.example/`))), false, 'to other sites, as in a review of products');
  assert.equal(found(results((n) => card(n, `/modifica?sezione=${n}`, `<h2>Sezione ${n}</h2>`))), false, 'sections with their own title');
  assert.equal(found(results((n) => card(n, undefined, `<h2><a href="#sezione-${n}">Sezione ${n}</a></h2>`))), false, 'sections whose title links to itself');
  assert.equal(found(results((n) => card(n, undefined, `<h2><a href="/scheda?id=${n}">Carta ${n}</a></h2>`))), true, 'titles that lead there');
  const { document } = new JSDOM(`<html><body><main>${`<p>${words(0)}</p>`.repeat(9)}</main><aside>${results((n) => card(n))}</aside></body></html>`, { url: 'https://dati.example.test/articolo' }).window;
  document.body.innerText = document.body.textContent;
  const article = document.querySelector('main').innerHTML.replaceAll('numero 0', 'zero');
  assert.equal(isCollection(document, article, document.querySelector('main').textContent.replaceAll('numero 0', 'zero')), false, 'cards beside an article');
});

test('a customizable select, whose chosen option is not in a copy of the page, does not shift what is hidden (nd.edu, issue #413)', () => {
  const text = (words) => `${words} ${'The essay is where the people who read an application first hear the voice of the student. '.repeat(3)}`;
  const read = (end) => {
    const page = new JSDOM(`<html><head><title>Five tips</title></head><body><div id="menu"></div><article><h1>Five tips</h1>
      <p>${text('First tip.')}</p><p style="display: none">${text('Withdrawn offer.')}</p><p>${text('Second tip.')}</p><p>${text('Third tip.')}</p>${end}</article></body></html>`, { url: 'https://example.test/tips' }).window.document;
    // Built by hand: jsdom's parser drops what a <select> could not hold before.
    const chosen = page.createElement('selectedcontent');
    chosen.innerHTML = '<span>Select a language</span>';
    page.getElementById('menu').append(chosen);
    // As Chrome: the browser fills <selectedcontent>, and a copy of the page has it empty.
    const clone = page.cloneNode.bind(page);
    page.cloneNode = (deep) => {
      const copy = clone(deep);
      copy.querySelector('selectedcontent').replaceChildren();
      return copy;
    };
    return extractArticle(page).textContent;
  };
  const shown = read('');
  for (const tip of ['First', 'Second', 'Third']) assert.match(shown, new RegExp(`${tip} tip`));
  assert.doesNotMatch(shown, /Withdrawn offer/);
  // Hidden text at the end of the page: its place is past the end of the copy.
  assert.doesNotMatch(read(`<p style="display: none">${text('Last offer.')}</p>`), /Last offer/);
});

test('a webmail stays as it is: the page does not scroll and has a toolbar', () => {
  const app = (html, { height = 700, shown = true } = {}) => {
    const { window } = new JSDOM(`<html><body>${html}</body></html>`, { url: 'https://mail.example.test/posta/1' });
    Object.defineProperty(window.document.documentElement, 'scrollHeight', { value: height });
    window.Element.prototype.getClientRects = () => (shown ? [{}] : []);
    return isApplication(window.document);
  };
  assert.equal(app('<div role="toolbar"></div><p>Messaggio</p>'), true);
  assert.equal(app('<div role="tree"></div><p>Messaggio</p>'), true);
  assert.equal(app('<div role="toolbar"></div><p>Articolo</p>', { height: 5000 }), false, 'a page that scrolls');
  assert.equal(app('<div role="toolbar"></div><p>Articolo</p>', { shown: false }), false, 'a hidden toolbar');
  assert.equal(app('<div role="application"></div><p>Articolo</p>'), false, 'an audio player');
});

test('the extraction leaves a list of news as it is (issue #404)', async () => {
  const run = async (body, around = '') => {
    const { window } = new JSDOM(`<html><head><title>Notizie</title></head><body>${around}<main>${body}</main></body></html>`, { url: 'https://example.test/notizie' });
    // jsdom has no innerText. As in a browser: without the hidden parts, but a hidden element gives all its own text.
    Object.defineProperty(window.HTMLElement.prototype, 'innerText', { get() {
      const copy = this.cloneNode(true);
      if (!this.closest('[style="display: none"]')) copy.querySelectorAll('[style="display: none"]').forEach((part) => part.remove());
      return copy.textContent;
    } });
    await new Promise((resolve) => window.addEventListener('load', resolve));
    const before = { document: globalThis.document, location: globalThis.location, DOMParser: globalThis.DOMParser };
    Object.assign(globalThis, { document: window.document, location: window.location, DOMParser: window.DOMParser });
    try {
      return extract();
    } finally {
      Object.assign(globalThis, before);
    }
  };
  const text = '<p>La Regione ha lanciato la nuova infrastruttura per i dati geografici, che consente di condividerli, di aggiornarli e di usarli in tutto il territorio, con regole comuni.</p>';
  assert.equal(await run(`<div><h2><a href="/notizie/1">Il nuovo portale</a></h2>${text.repeat(5)}</div>`), null);
  assert.match((await run(`<div><h2>Il nuovo portale</h2>${text.repeat(5)}</div>`)).content, /infrastruttura/);
  // A short article, whole, on a page with a consent banner and a menu.
  const menu = `<nav>${'<a href="/sezione">Una sezione del sito</a> '.repeat(40)}</nav>`;
  const short = `<div><h2>Il nuovo portale</h2>${text.repeat(4)}</div>`;
  assert.match((await run(short, `<div id="iubenda-cs-banner">${CONSENT_TEXT}${menu}</div>${menu}`)).content, /infrastruttura/);
  const rest = `<div class="sidebar">${'<span>Una voce della pagina che resta fuori</span> '.repeat(120)}</div>`;
  assert.match((await run(short)).content, /infrastruttura/, 'on its own it is read');
  assert.equal(await run(short, rest), null);
  assert.equal(await run(short, `${rest}<div style="display: none">${menu.repeat(5)}</div>`), null, 'a closed menu takes nothing from what shows');
});

test('an AMP page names its regular page, to be read instead (issue #283)', () => {
  const doc = (html, url) => new JSDOM(html, { url }).window.document;
  const amp = 'https://news.test/city/story-1.13206065/amp';
  const regular = 'https://news.test/city/story-1.13206065';
  assert.equal(ampCanonical(doc(`<html AMP><head><link rel="canonical" href="${regular}"></head><body></body></html>`, amp)), regular);
  assert.equal(ampCanonical(doc('<html ⚡><head><link rel="canonical" href="/city/story-1.13206065"></head></html>', amp)), regular);
  assert.equal(ampCanonical(doc(`<html><head><link rel="canonical" href="${regular}"></head></html>`, amp)), null, 'not AMP');
  assert.equal(ampCanonical(doc(`<html amp><head><link rel="canonical" href="${amp}#top"></head></html>`, amp)), null, 'the AMP page is the only one');
  assert.equal(ampCanonical(doc('<html amp><head><link rel="canonical" href="javascript:alert(1)"></head></html>', amp)), null);
  // A relative canonical is resolved against the page's <base>, as the browser would.
  assert.equal(ampCanonical(doc('<html amp><head><base href="https://news.test/articles/"><link rel="canonical" href="story"></head></html>', 'https://news.test/amp/story')), 'https://news.test/articles/story');
});

test('a page that only frames its article at the same site names the framed page, to be read instead (OJS, issue #422)', () => {
  const view = 'https://journal.test/index.php/j/article/view/2154/2646';
  const galley = 'https://journal.test/index.php/j/article/download/2154/2646?inline=1';
  const prose = '<p>Greetings, and welcome to the third and final issue of the year. Much of the annual meeting was about how the journal will handle new tools.</p>'.repeat(5);
  const page = (frames, own = '', article = `<head><meta property="og:type" content="article"></head><body><h1>Letter</h1>${prose}</body>`) => {
    const { document } = new JSDOM(`<html><head><title>View of Letter</title></head><body><header><a href="/back">Return to Article Details</a> ${own}</header>${frames}</body></html>`, { url: view }).window;
    const frame = document.querySelector('iframe');
    // jsdom does not load frames: the framed document is given, as the browser would load it.
    if (frame) Object.defineProperty(frame, 'contentDocument', { value: new JSDOM(`<html>${article}</html>`, { url: galley }).window.document });
    return document;
  };
  assert.equal(framedArticle(page(`<iframe src="${galley}"></iframe>`)), galley);
  assert.equal(framedArticle(page('<iframe src="../../download/2154/2646?inline=1"></iframe>')), galley, 'a relative address');
  assert.equal(framedArticle(page('<iframe src="https://video.test/embed/1"></iframe>')), null, 'another site');
  assert.equal(framedArticle(page(`<iframe src="${galley}"></iframe>`, '', '<body><form><input name="q"></form></body>')), null, 'a frame that is not an article');
  assert.equal(framedArticle(page(`<iframe src="${galley}"></iframe><iframe src="${galley}&n=2"></iframe>`)), null, 'two frames');
  assert.equal(framedArticle(page(`<iframe src="${galley}"></iframe>`, prose)), null, 'text of its own beside the frame');
  assert.equal(framedArticle(page('')), null, 'no frame');
});

test('an AMP page already left once is read itself, not sent to its regular page again', async () => {
  // marktechpost.com, December 2026: on a phone the regular page sends back to the AMP one.
  const prose = '<p>The new model decodes several tokens at once and checks them itself, which makes it about twice as fast as before on the same hardware.</p>'.repeat(5);
  const { window } = new JSDOM(`<html amp><head><title>The model</title><link rel="canonical" href="https://news.test/model/"><meta property="og:type" content="article"></head><body><article><h1>The model</h1>${prose}</article></body></html>`,
    { url: 'https://news.test/model/?amp=1' });
  await new Promise((resolve) => window.addEventListener('load', resolve));
  const saved = { document: globalThis.document, location: globalThis.location, DOMParser: globalThis.DOMParser };
  Object.assign(globalThis, { document: window.document, location: window.location, DOMParser: window.DOMParser });
  try {
    assert.deepEqual(extract(), { canonical: 'https://news.test/model/' });
    const article = extract(true);
    assert.match(article.content, /decodes several tokens/);
    assert.equal(article.url, 'https://news.test/model/?amp=1');
  } finally {
    Object.assign(globalThis, saved);
  }
});

test('a table whose cells Readability scores stays a whole table (issue #288)', () => {
  // A cell of 25 characters or more is scored like a paragraph; Readability took its row, or the table's body, for the
  // article, without the <table> around it (mozilla/readability#1048). Patched in patches/: the whole table.
  const scores = (cell) => new JSDOM(`<html><head><title>Scores</title></head><body><h1>Scores</h1><table>
    <thead><tr><th>Device</th><th>A</th><th>B</th></tr></thead><tbody>${Array.from({ length: 3 }, (_, i) =>
    `<tr><td>${cell(i)}</td><td>${9000 - i}</td><td>${8000 - i}</td></tr>`).join('')}</tbody></table></body></html>`,
    { url: 'https://example.test/scores' }).window.document;
  const table = new JSDOM(extractArticle(scores((i) => `Device ${i}, a name long enough`)).content).window.document.querySelector('table');
  assert.ok(table, 'the table is there');
  assert.equal(table.rows.length, 4, 'the header and the three rows');
  assert.match(table.rows[1].cells[0].textContent, /Device 0, a name long enough/);
  // Cells with several blocks (benchmark rankings): the name with its link and the details under it stay.
  const ranked = new JSDOM(extractArticle(scores((i) => `<div><a href="/d/${i}">Device ${i}</a><div>Chip ${i}</div><div>Framework</div></div>`)).content).window.document;
  assert.equal(ranked.querySelectorAll('table tr').length, 4);
  assert.equal(ranked.querySelectorAll('td a').length, 3, 'the names and their links');
});

test('code laid out as a table, line numbers apart, is kept as the code alone (issue #290)', () => {
  const lines = 'pip install dataprof, then python -m dataprof.check orders.csv with a baseline, as in the examples above.';
  const page = (code) => new JSDOM(`<html><head><title>Try it</title></head><body><article><h1>Try it</h1>
    <p>${'Dataprof is a Rust library with a prebuilt Python package, for Linux, macOS and Windows, with no dependencies. '.repeat(4)}</p>
    ${code}<p>${'On the first run there is no accepted file, so only the absolute rules decide, and each pass saves the profile. '.repeat(3)}</p>
    </article></body></html>`, { url: 'https://example.test/try' }).window.document;
  // Hugo (Chroma), then Pygments.
  for (const code of [
    `<div class="highlight"><table class="lntable"><tr><td class="lntd"><pre><code><span class="lnt">1\n</span><span class="lnt">2\n</span></code></pre></td><td class="lntd"><pre><code>${lines}\nexit 0</code></pre></td></tr></table></div>`,
    `<table class="highlighttable"><tr><td class="linenos"><div class="linenodiv"><pre>1\n2</pre></div></td><td class="code"><div class="highlight"><pre>${lines}\nexit 0</pre></div></td></tr></table>`,
  ]) {
    const content = new JSDOM(extractArticle(page(code)).content).window.document;
    assert.equal(content.querySelector('table'), null, 'no table');
    const pres = [...content.querySelectorAll('pre')];
    assert.equal(pres.length, 1, 'one block of code');
    assert.match(pres[0].textContent, /^pip install dataprof/, 'the code, without the line numbers');
  }
  // A table that is not line numbers next to their code stays as it is: a number that is an ID, numbers that are not
  // one per line of code, or a cell with more than the code.
  for (const table of [
    `<table><tr><td>42</td><td><pre>${lines}</pre></td></tr></table>`,
    `<table><tr><td>1\n2\n3</td><td><pre>${lines}\nexit 0</pre></td></tr></table>`,
    `<table><tr><td>1\n2</td><td><p>Run it from the folder of the project, with Python 3.11 or later:</p><pre>${lines}\nexit 0</pre></td></tr></table>`,
  ]) {
    const content = new JSDOM(extractArticle(page(table)).content).window.document;
    assert.ok(content.querySelector('table'), `kept: ${table.slice(0, 40)}`);
  }
});

test('a formula stays as its MathML, out of the hidden box of MathJax, KaTeX or Wikipedia (issue #320)', () => {
  const math = '<math xmlns="http://www.w3.org/1998/Math/MathML" class="x" data-mw="{}"><semantics><msup><mi>x</mi><mn>2</mn></msup><annotation encoding="application/x-tex">x^2</annotation></semantics></math>';
  const boxes = {
    mathjax: `<mjx-container class="MathJax"><mjx-math aria-hidden="true"></mjx-math><mjx-assistive-mml style="display: none">${math}</mjx-assistive-mml></mjx-container>`,
    katex: `<span class="katex"><span class="katex-mathml">${math}</span><span class="katex-html" aria-hidden="true">drawnx2</span></span>`,
    wikipedia: `<span class="mwe-math-element"><span class="mwe-math-mathml-inline mwe-math-mathml-a11y" style="display: none">${math}</span><img alt="x^2" src="https://example.test/x.svg"></span>`,
    invisible: `<span class="katex"><span class="katex-mathml" style="visibility: hidden">${math}</span><span class="katex-html">drawnx2</span></span>`,
    plain: math,
  };
  for (const [name, box] of Object.entries(boxes)) {
    const article = extractArticle(pageWithFormulas(`<p>${'La velocità della luce al quadrato compare in una formula molto nota della fisica. '.repeat(3)}Vale ${box} per tutti.</p>`));
    const target = new JSDOM('').window.document.createElement('article');
    renderArticle(article.content, 'https://example.test/a', target);
    const formulas = target.querySelectorAll('math');
    assert.equal(formulas.length, 1, name);
    assert.equal(formulas[0].textContent, 'x2', `${name}: no TeX source in the text`);
    assert.match(toMarkdown(article.content), /Vale\s+\$x\^2\$\s+per tutti/, name);
    assert.equal(formulas[0].hasAttribute('class'), false, name);
    assert.doesNotMatch(target.textContent, /drawn/, name);
    assert.match(target.textContent, /Vale\s+x2\s+per tutti/, name);
  }
});

test('a box with more than one formula keeps them all (issue #320)', () => {
  const article = extractArticle(pageWithFormulas(`<p class="MathJax">${'Due grandezze legate fra loro compaiono spesso nella stessa frase di un articolo. '.repeat(3)}<math><mi>x</mi></math> e <math><mi>y</mi></math>.</p>`));
  assert.match(article.textContent, /Due grandezze[^]*x\s+e\s+y/);
});

test('a formula in a hidden part of the page stays out (issue #320)', () => {
  const article = extractArticle(pageWithFormulas('<div style="display: none"><p>Passo due del quiz: <math><mi>segreto</mi></math></p></div>'));
  assert.doesNotMatch(article.textContent, /segreto/);
  const invisible = extractArticle(pageWithFormulas('<div style="visibility: hidden"><p>Passo due del quiz: <span class="katex"><math><mi>segreto</mi></math></span></p></div>'));
  assert.doesNotMatch(invisible.textContent, /segreto/);
});

test('a formula keeps its spaces: empty, around a part, or as wide as an invisible part (issue #320)', () => {
  const article = extractArticle(pageWithFormulas(`<p>${'La spaziatura di una formula dice quali segni vanno letti insieme, come in una frase. '.repeat(3)}<math><mi>a</mi><mspace width="1em" height="2em" depth="1em"></mspace><mpadded height="0" depth="0" voffset="2px"><mi>b</mi></mpadded><mphantom><mi>c</mi></mphantom></math></p>`));
  for (const images of [[], undefined]) {
    const target = new JSDOM('').window.document.createElement('article');
    renderArticle(article.content + '<table width="900" height="900"><tbody><tr><td height="300">uno</td><td>due</td></tr></tbody></table>', 'https://example.test/a', target, undefined, images);
    const attributes = (name) => Object.fromEntries([...target.querySelector(name).attributes].map((a) => [a.name, a.value]));
    assert.deepEqual(attributes('mspace'), { width: '1em', height: '2em', depth: '1em' });
    assert.deepEqual(attributes('mpadded'), { height: '0', depth: '0', voffset: '2px' });
    assert.equal(target.querySelector('mphantom').textContent, 'c');
    assert.equal(target.querySelector('table[width], table[height], td[height]'), null);
  }
});

test('a formula carries no code, links or styles into the reading view (issue #320)', () => {
  const target = new JSDOM('').window.document.createElement('article');
  renderArticle('<p><math href="javascript:alert(1)" style="position:fixed" onclick="alert(1)"><mtext><img src="x" onerror="alert(1)"><script>alert(1)</scr' + 'ipt></mtext><maction actiontype="toggle"><mi>x</mi></maction><mi>y</mi></math></p>', 'https://example.test/a', target);
  assert.doesNotMatch(target.innerHTML, /script|alert|style|onerror|maction|<img/);
  assert.match(target.querySelector('math').textContent, /y/);
});

test('equations on several lines keep the alignment of their columns (issue #320)', () => {
  const article = extractArticle(pageWithFormulas(`<p>${'Il calcolo procede per passi, uno sotto l’altro, allineati al segno di uguale. '.repeat(3)}</p><math display="block"><mtable columnalign="right left"><mtr><mtd><mi>a</mi></mtd><mtd><mi>b</mi></mtd><mtd><mi>c</mi></mtd></mtr></mtable></math>`));
  const target = new JSDOM('').window.document.createElement('article');
  renderArticle(article.content, 'https://example.test/a', target);
  assert.deepEqual([...target.querySelectorAll('mtd')].map((cell) => cell.getAttribute('columnalign')), ['right', 'left', 'left']);

  // A cell's own alignment comes first, then its row's, then the table's.
  const own = extractArticle(pageWithFormulas(`<p>${'Il calcolo procede per passi, uno sotto l’altro, allineati al segno di uguale. '.repeat(3)}</p><math display="block"><mtable columnalign="right left"><mtr><mtd columnalign="center"><mi>a</mi></mtd><mtd><mi>b</mi></mtd></mtr><mtr columnalign="left right"><mtd><mi>c</mi></mtd><mtd><mi>d</mi></mtd></mtr></mtable></math>`));
  renderArticle(own.content, 'https://example.test/a', target);
  assert.deepEqual([...target.querySelectorAll('mtd')].map((cell) => cell.getAttribute('columnalign')), ['center', 'left', 'left', 'right']);
});

test('a table that only sets out equations is not laid out as data (arxiv.org, issue #320)', () => {
  const target = new JSDOM('').window.document.createElement('article');
  const row = (a, b) => `<tr><td></td><td>${a}</td><td>${b}</td></tr>`;
  const kind = (html) => { renderArticle(html, 'https://example.test/a', target); return target.querySelector('table').classList.contains('equations'); };
  assert.equal(kind(`<table>${row('<math><mi>x</mi></math>', '(1)')}</table>`), true);
  assert.equal(kind(`<table>${row('<math><mi>x</mi></math>', 'la velocità')}</table>`), false, 'a legend of symbols');
  assert.equal(kind(`<table>${row('<math><mi>x</mi></math>', '12')}</table>`), false, 'a symbol and its value');
  assert.equal(kind(`<table>${row('1', '2')}</table>`), false, 'no formula');
});

// Notes a page keeps hidden next to their marker, opened with a tap (issue #322).
const notesPage = (body, style = '') => new JSDOM(`<html><head><title>The pole</title><style>${style}</style></head><body><article><h1>The pole</h1>${body}</article></body></html>`, { url: 'https://example.test/pole' }).window.document;
const sentence = (n) => `Paragraph ${n} goes on about the pole between the Earth and the Moon, with enough words to read as text.`;

test('a note hidden next to its number comes back at the end of the article, after its number (what-if.xkcd.com, issue #322)', () => {
  const page = notesPage(`<p>${sentence(1)} We cannot build it.<span class="ref"><span class="refnum">[1]</span><span class="refbody">Someone at NASA would yell at us.</span></span> It would break.</p>
    <p>${sentence(2)} One more problem.<span class="ref"><span class="refnum">[2]</span><span class="refbody">That is a lie: there are hundreds.</span></span></p><p>${sentence(3)}</p>`, '.refbody { display: none }');
  const article = extractArticle(page);
  assert.match(article.textContent, /\[1\] Someone at NASA would yell at us\.\s*\[2\] That is a lie: there are hundreds\./);
  assert.match(article.textContent, /build it\.\[1\] It would break/);
  assert.ok(article.textContent.indexOf('Someone at NASA') > article.textContent.indexOf('Paragraph 3'), 'the notes come after the text');
});

test('a side note behind a toggle comes back, numbered where it was (Tufte CSS, issue #322)', () => {
  const page = notesPage(`<p>${sentence(1)} See the book.<label for="sn-1" class="margin-toggle sidenote-number"></label><input type="checkbox" id="sn-1" class="margin-toggle"><span class="sidenote">Beautiful Evidence, page 46.</span> And more.</p><p>${sentence(2)}</p><p>${sentence(3)}</p>`,
    'input.margin-toggle { display: none } .sidenote { display: none }');
  const article = extractArticle(page);
  assert.match(article.textContent, /See the book\.\[1\] And more/);
  assert.match(article.textContent, /\[1\] Beautiful Evidence, page 46\./);
});

test('a hidden copy of a note the page also lists is not added twice (issue #322)', () => {
  const page = notesPage(`<p>${sentence(1)} A claim.<a href="#fn1">1</a><span class="footnote-text">Under UK law, this is fair dealing.</span></p><p>${sentence(2)}</p><p>${sentence(3)}</p>
    <ol class="footnotes"><li id="fn1">Under UK law, this is fair dealing. <a href="#ref1">↩</a></li></ol>`, '.footnote-text { display: none }');
  assert.equal(extractArticle(page).textContent.split('Under UK law').length - 1, 1);
});

test('hidden text that is not next to a marker stays out (issue #322)', () => {
  const page = notesPage(`<p>${sentence(1)} Subscribe today.<span class="offer">Two months free, offer withdrawn.</span></p><p>${sentence(2)}</p><p>${sentence(3)}</p>`, '.offer { display: none }');
  assert.doesNotMatch(extractArticle(page).textContent, /Two months free/);
});

test('a note keeps its own marker, also when another note is already shown (issue #322)', () => {
  const page = notesPage(`<p>${sentence(1)} First.<a href="#fn1">1</a><span class="pop">Shown below as well.</span> Second.<span><span>†</span><span class="pop">Only here, behind a dagger.</span></span></p><p>${sentence(2)}</p><p>${sentence(3)}</p>
    <ol><li id="fn1">Shown below as well.</li></ol>`, '.pop { display: none }');
  const text = extractArticle(page).textContent;
  assert.match(text, /† Only here, behind a dagger\./);
  assert.equal(text.split('Shown below as well').length - 1, 1);
});

test('a note whose text is also in a script or a menu still comes back (issue #322)', () => {
  const page = notesPage(`<p>${sentence(1)} A claim.<span><span>[1]</span><span class="pop">The source of the claim.</span></span></p><p>${sentence(2)}</p><p>${sentence(3)}</p>
    <script type="application/ld+json">{"description": "The source of the claim."}</script><nav>The source of the claim.</nav>`, '.pop { display: none }');
  assert.match(extractArticle(page).textContent, /\[1\] The source of the claim\./);
});

test('a note in a part of the page hidden as a whole stays out (issue #322, #75)', () => {
  const page = notesPage(`<p>${sentence(1)} A claim.<span><span>[1]</span><span class="pop">A real note.</span></span></p><p>${sentence(2)}</p><p>${sentence(3)}</p>
    <div class="step" style="display: none"><p>Step two of the quiz.<span><span>[2]</span><span class="pop">The secret answer.</span></span></p></div>
    <div style="visibility: hidden"><p>Step three.<span><span>[3]</span><span class="pop">Another secret.</span></span></p></div>`, '.pop { display: none }');
  const text = extractArticle(page).textContent;
  assert.match(text, /A real note/);
  assert.doesNotMatch(text, /secret/i);
});

test('a formula in a hidden note is kept once, with its TeX (issue #322)', () => {
  const doc = notesPage(`<p>${sentence(1)} A formula.<span><span>[1]</span><span class="pop">Where <span class="katex"><math><semantics><mi>x</mi><annotation encoding="application/x-tex">x</annotation></semantics></math><span class="katex-html" aria-hidden="true">x</span></span> is the distance.</span></span></p><p>${sentence(2)}</p><p>${sentence(3)}</p>`, '.pop { display: none }');
  const view = doc.defaultView;
  const { getComputedStyle } = view;
  view.getComputedStyle = (element) => element.closest('math') ? { display: 'inline', visibility: 'visible' } : getComputedStyle.call(view, element);
  const article = extractArticle(doc);
  assert.match(article.textContent, /\[1\] Where\s*x\s*is the distance/);
  assert.match(article.content, /data-tex="x"/);
});

test('the hidden TeX of a formula is not taken for a note, and does not stop the extraction (issue #322)', () => {
  const doc = notesPage(`<p>${sentence(1)} The value of <math><semantics><mi>x</mi><annotation encoding="application/x-tex">x</annotation></semantics></math> grows.</p><p>${sentence(2)}</p><p>${sentence(3)}</p>`);
  const view = doc.defaultView;
  const { getComputedStyle } = view;
  view.getComputedStyle = (element) => element.closest('math') ? { display: element.matches('annotation') ? 'none' : 'inline', visibility: 'visible' } : getComputedStyle.call(view, element);
  const article = extractArticle(doc);
  assert.match(article.textContent, /The value of\s*x\s*grows/);
  assert.doesNotMatch(article.textContent, /\[?x\]? x\s*$/);
});

test('hidden text inside a hidden note stays out with the note (issue #322)', () => {
  const page = notesPage(`<p>${sentence(1)} A claim.<span><span>[1]</span><span class="pop">The current source. <span class="old">An obsolete sentence.</span></span></span></p><p>${sentence(2)}</p><p>${sentence(3)}</p>`, '.pop, .old { display: none }');
  const text = extractArticle(page).textContent;
  assert.match(text, /\[1\] The current source\./);
  assert.doesNotMatch(text, /obsolete/);
});

test('hidden text with words between it and a number is not a note (issue #322)', () => {
  const page = notesPage(`<p>${sentence(1)} Plan <span>1</span> costs ten euros a month. <span class="withdrawn">Old offer: two months free.</span></p><p>${sentence(2)}</p><p>${sentence(3)}</p>`, '.withdrawn { display: none }');
  assert.doesNotMatch(extractArticle(page).textContent, /Old offer/);
});

test('a comment before hidden text does not stop the extraction, nor hide a note (issue #322)', () => {
  const page = notesPage(`<p>${sentence(1)} Text<!-- a comment --><span class="old">Old text.</span> A claim.<span>[1]</span><!-- note --><span class="pop">The source.</span></p><p>${sentence(2)}</p><p>${sentence(3)}</p>`, '.old, .pop { display: none }');
  const text = extractArticle(page).textContent;
  assert.doesNotMatch(text, /Old text/);
  assert.match(text, /\[1\] The source\./);
});

test('a note hidden by its visibility keeps the words of its links and emphasis (issue #322)', () => {
  const page = notesPage(`<p>${sentence(1)} A claim.<span><span>[1]</span><span class="pop">See <em>this source</em> and <a href="https://example.test/s">that one</a>.<span class="gone" style="display: none"> Hidden too.</span></span></span></p><p>${sentence(2)}</p><p>${sentence(3)}</p>`, '.pop { visibility: hidden; position: absolute }');
  const text = extractArticle(page).textContent;
  assert.match(text, /\[1\] See this source and that one\./);
  assert.doesNotMatch(text, /Hidden too/);
});

const rendered = (html, pageUrl = 'https://example.test/prose') => {
  const { window } = new JSDOM('<article></article>');
  const target = window.document.querySelector('article');
  renderArticle(html, pageUrl, target);
  return target;
};

test('a link to a note in the article points to it, and only the ids that links point to stay, prefixed (issue #336)', () => {
  const body = rendered(`<p id="lead">Prose is <a href="#cite_note-3">[3]</a> and <a href="https://example.test/prose#cite_note-4">[4]</a> and <a href="#main">the start</a>.</p>
    <ol><li id="cite_note-3"><a href="#cite_ref-3">^</a> Note three.</li><li id="cite_note-4">Note four.</li></ol><div id="main">Start.</div><span id="other">x</span>`);
  const links = [...body.querySelectorAll('a')].map((a) => a.getAttribute('href'));
  assert.deepEqual(links.slice(0, 3), ['https://example.test/prose#cite_note-3', 'https://example.test/prose#cite_note-4', 'https://example.test/prose#main'], 'the article\'s address stays, for a long press');
  assert.ok(body.querySelector('#user-content-cite_note-3'), 'the note keeps its id, with the prefix');
  assert.equal(body.querySelector('#user-content-main').textContent, 'Start.');
  assert.equal(body.querySelector('[id="main"], [id="lead"], [id="user-content-lead"], [id="user-content-other"]'), null, 'no id is kept bare, nor one that no link points to');
  assert.equal(body.querySelector('li a').hasAttribute('href'), false, 'the way back from a note whose place is gone leads nowhere');
});

test('an in-page link finds an id written with encoded characters, survives a stray %, and leaves other pages alone (issue #336)', () => {
  const body = rendered(`<p><a href="#Citt%C3%A0">city</a> <a href="#50%">half</a> <a href="https://example.test/other#x">other page</a> <a href="#gone">gone</a></p><h2 id="Città">Città</h2><h2 id="50%">Half</h2><p id="x">x</p>`);
  const [city, half, other, gone] = body.querySelectorAll('a');
  assert.equal(placeIn(city.getAttribute('href'), 'https://example.test/prose'), 'user-content-Città');
  assert.ok(body.querySelector('[id="user-content-Città"]'));
  assert.equal(placeIn(half.getAttribute('href'), 'https://example.test/prose'), 'user-content-50%');
  assert.ok(body.querySelector('[id="user-content-50%"]'));
  assert.equal(placeIn(other.getAttribute('href'), 'https://example.test/prose'), null);
  assert.equal(other.getAttribute('href'), 'https://example.test/other#x');
  assert.equal(gone.hasAttribute('href'), false, 'a link to a place not in the reading view does nothing');
});

test('a hidden note brought back is linked from its number, and back (issue #336)', () => {
  const page = notesPage(`<p>${sentence(1)} We cannot build it.<span class="ref"><span class="refnum">[1]</span><span class="refbody">Someone at NASA would yell at us.</span></span> It would break.</p>
    <p>${sentence(2)} See the book.<label for="sn-1" class="margin-toggle sidenote-number"></label><input type="checkbox" id="sn-1" class="margin-toggle"><span class="sidenote">Beautiful Evidence.</span></p><p>${sentence(3)}</p>`,
    '.refbody { display: none } input.margin-toggle { display: none } .sidenote { display: none }');
  const body = rendered(extractArticle(page).content, 'https://example.test/pole');
  const ref = body.querySelector('a[href="https://example.test/pole#prosa-note-1"]');
  assert.equal(ref?.textContent, '[1]');
  assert.equal(ref.id, 'user-content-prosa-ref-1');
  const note = body.querySelector('#user-content-prosa-note-1');
  assert.match(note.textContent, /^\[1\] Someone at NASA/);
  assert.equal(note.querySelector('a').getAttribute('href'), 'https://example.test/pole#prosa-ref-1');
  const label = body.querySelector('a[href="https://example.test/pole#prosa-note-2"]');
  assert.equal(label?.textContent, '[1]', 'a label without text is numbered among the labels');
  assert.match(body.querySelector('#user-content-prosa-note-2').textContent, /^\[1\] Beautiful Evidence/);
});

test('of two elements with the same id, the link leads to the first and the other loses its id (issue #336)', () => {
  const body = rendered('<p><a href="#n1">[1]</a></p><p id="n1">First.</p><p id="n1">Second.</p>');
  assert.deepEqual([...body.querySelectorAll('[id]')].map((element) => element.textContent), ['First.']);
});

// Text whose meaning is in its tags (issue #440).
const asShown = (html) => {
  const target = new JSDOM('<main></main>', { url: 'https://example.test/' }).window.document.querySelector('main');
  renderArticle(html, 'https://example.test/a', target);
  return target;
};

test('deleted text stays struck, with a label for screen readers; inserted text is kept (issue #440)', () => {
  const target = asShown('<p>Il termine è di <del>trenta</del> <ins>sessanta</ins> giorni.</p><p><s>30</s> <strike>20</strike> 10 euro <del> </del></p><del><p>Tutto <s>via</s>.</p></del>');
  assert.equal(target.querySelector('del').textContent, 'trenta (testo cancellato)');
  assert.equal(target.querySelector('del .sr-only').textContent, ' (testo cancellato)');
  assert.equal(target.querySelector('ins').textContent, 'sessanta');
  assert.equal(target.querySelector('strike').firstChild.data, '20');
  assert.equal(target.querySelectorAll('.sr-only').length, 4, 'once each: not for empty text, nor again inside struck text');
});

test('a <q> keeps its quotation marks, unless the page writes its own (issue #440)', () => {
  assert.equal(asShown('<p>Disse <q>vengo domani</q>.</p>').querySelectorAll('q').length, 1);
  assert.equal(asShown('<p>La forza dell’<q>amico</q> e “poi” <q>basta</q>.</p>').querySelectorAll('q').length, 2, 'an apostrophe or a quotation before is not its mark');
  for (const own of ['the "<q>exploitation paradox</q>"', '« <q>oui</q> »', '<q>“vengo domani”</q>']) {
    const target = asShown(`<p>${own}</p>`);
    assert.equal(target.querySelector('q'), null, own);
    assert.match(target.textContent, /paradox|oui|vengo/);
  }
});

test('lists keep their numbers and letters (issue #440)', () => {
  const target = asShown('<ol start="5"><li>quinto</li><li value="9">nono</li></ol><ol type="a"><li>uno</li></ol><ol reversed><li>due</li></ol><ul type="square"><li type="a">x</li></ul>');
  const [numbers, letters, reversed] = target.querySelectorAll('ol');
  assert.equal(numbers.getAttribute('start'), '5');
  assert.equal(numbers.lastElementChild.getAttribute('value'), '9');
  assert.equal(letters.getAttribute('type'), 'a');
  assert.ok(reversed.hasAttribute('reversed'));
  assert.equal(target.querySelectorAll('ul[type], li[type]').length, 0);
});
