// The local test pages shared by the Chrome and Firefox extension tests.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const story = (count = 12) => '<h1>Leggere il paesaggio</h1>' +
  '<p>La prima cosa che si nota, osservando una carta, è il nome dei luoghi. Seguendo il corso del fiume si possono riconoscere antichi sentieri e le tracce di una strada che attraversava la pianura.</p>'.repeat(count);
// One image to show, and a tracking pixel and a plain http image to leave out. Nothing at example.invalid answers.
const pictures = '<figure><img src="https://example.invalid/carta.jpg" width="600" height="400" alt="Una carta del fiume">' +
  '<figcaption>La carta del fiume</figcaption></figure><img src="https://example.invalid/pixel.gif" width="1" height="1">' +
  '<img src="http://example.invalid/vecchia.jpg" width="600" height="400" alt="Una carta vecchia">' +
  '<p>Continua con <a href="/article">un altro articolo</a>.</p>';
// The browser opens the first three; a page cannot send the reader to another program or an extension's page.
const links = '<p>Continua con <a href="/article">un altro articolo</a>, <a href="mailto:carte@example.invalid">scrivi</a> o ' +
  '<a href="tel:+390236020068">chiama</a>, <a href="whatsapp://send?text=ciao">condividi</a> o <a href="chrome-extension://abc/popup.html">apri</a>.</p>';
export const server = createServer(({ url }, res) => {
  const consent = url === '/consent' ? '<div id="didomi-host"><button>Abbonati</button></div>' : '';
  // The results of a search: the field holds what the address asks.
  const search = url.startsWith('/search?') ? '<input type="search" value="il fiume">' : '';
  const meta = url === '/paywall' ? '<script type="application/ld+json">{"@type":"NewsArticle","isAccessibleForFree":false}</script>' : '';
  const body = url === '/paywall' ? story().split('</p>').slice(0, 3).join('</p>') + '</p>' : url === '/late' ? '<script>setTimeout(() => document.querySelector("article").innerHTML = ' + JSON.stringify(story()) + ', 400)</script>' : story(url === '/article' ? 60 : 12) + (url === '/links' ? links : '') + (url === '/pictures' ? pictures : '');
  // A page that only frames its article, as Open Journal Systems does.
  if (url === '/framed') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<!doctype html><html lang="it"><title>Vista</title><body><a href="/">Indietro</a><iframe src="/galley"></iframe></body></html>');
  }
  // A site that allows no frames must not keep its readers out of the reader.
  const csp = url === '/no-frames' ? { 'Content-Security-Policy': "frame-src 'none'" } : {};
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...csp });
  res.end('<!doctype html><html lang="it"><title>Leggere il paesaggio</title><meta property="og:type" content="article">' +
    meta + '<body>' + consent + search + '<article>' + body + '</article></body></html>');
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
export const origin = 'http://127.0.0.1:' + server.address().port;

// The share window cannot open here: check what it is asked for, and the copy when the browser or the site has none.
export async function share(view, path, { evaluate, click, waitFor }) {
  await evaluate(view, 'addEventListener("copy", (event) => { window.sharedLink = event.clipboardData.getData("text/plain"); }); ' +
    'window.answer = null; Object.defineProperty(navigator, "share", { configurable: true, value: async (data) => { window.asked = data; if (window.answer) throw new DOMException("", window.answer); } }); true');
  const said = () => evaluate(view, 'document.querySelector("#said").textContent');
  await click(view, '#share');
  assert.deepEqual(JSON.parse(await evaluate(view, 'JSON.stringify(window.asked)')), { title: 'Leggere il paesaggio', url: origin + path });
  await evaluate(view, 'window.answer = "AbortError"; true');
  await click(view, '#share');
  await evaluate(view, 'new Promise((done) => setTimeout(() => done(true), 100))');
  assert.equal(await evaluate(view, 'window.sharedLink ?? ""'), '', 'closing the window copies nothing');
  assert.equal(await said(), '');
  for (const none of ['window.answer = "NotAllowedError"', 'Object.defineProperty(navigator, "share", { value: undefined })']) {
    await evaluate(view, 'window.sharedLink = ""; document.querySelector("#said").textContent = ""; ' + none + '; true');
    await click(view, '#share');
    await waitFor(async () => await said() !== '');
    assert.equal(await evaluate(view, 'window.sharedLink'), origin + path, none);
  }
  console.log('OK Share asks for the system window with title and address, or copies the address');
}

// "Copy as Markdown" and "Save as Markdown" on /links. The save window cannot open here: check that it is asked for,
// then let the browser write the file. `background` is the expression that reaches the background's globals.
export async function markdown(view, { evaluate, click, waitFor, background, outside, downloads }) {
  await evaluate(view, 'addEventListener("copy", (event) => { window.copied = event.clipboardData.getData("text/plain"); }); true');
  // A click from a script reaches a button in a closed menu too: check that the menu opens, and closes with the choice.
  const open = () => evaluate(view, 'document.querySelector("#actions").matches(":popover-open")');
  const choose = async (button) => {
    await click(view, '#more');
    assert.equal(await open(), true);
    await click(view, button);
    assert.equal(await open(), false);
  };
  await choose('#copy');
  const copied = await evaluate(view, 'window.copied');
  assert.ok(copied.startsWith('# Leggere il paesaggio\n\n' + origin + '/links\n\nLa prima cosa'), copied.slice(0, 200));
  assert.ok(copied.includes('[un altro articolo](' + origin + '/article)'));
  assert.notEqual(await evaluate(view, 'document.querySelector("#said").textContent'), '');
  await evaluate(outside, '(() => { const { downloads } = ' + background + '.chrome; const real = downloads.download.bind(downloads); ' +
    'downloads.download = (options) => { ' + background + '.asked = { name: options.filename, saveAs: options.saveAs }; return real({ ...options, saveAs: false }); }; ' +
    'const { URL } = ' + background + '; const revoke = URL.revokeObjectURL; if (revoke) URL.revokeObjectURL = (url) => { ' + background + '.released = url; revoke.call(URL, url); }; return true; })()');
  await choose('#save');
  const asked = JSON.parse(await waitFor(() => evaluate(outside, 'JSON.stringify(' + background + '.asked)')));
  assert.equal(asked.saveAs, true);
  assert.match(asked.name, /^\d{4}-\d{2}-\d{2}_leggere_il_paesaggio\.md$/);
  const file = join(downloads, asked.name);
  const saved = await waitFor(() => existsSync(file) && readFileSync(file, 'utf8'));
  assert.ok(saved.startsWith('---\ntitle: "Leggere il paesaggio"\nsource: "' + origin + '/links"\n'), saved.slice(0, 200));
  // The same text in both, with its accents; only the note has the frontmatter.
  assert.equal(saved.split('\n---\n\n')[1].trim(), copied.replace(origin + '/links\n\n', '').trim());
  assert.ok(saved.includes('è il nome dei luoghi'));
  assert.equal(await evaluate(view, 'document.querySelector("#said").textContent'), '');
  // Firefox saves from a blob, to be released once the file is written. Chrome's worker has none.
  await waitFor(() => evaluate(outside, '!' + background + '.URL.revokeObjectURL || ' + background + '.released?.startsWith("blob:") === true'));
  // After a refused copy, the next one is the person's own.
  await evaluate(view, 'document.execCommand = () => false; true');
  await choose('#copy');
  assert.equal(await evaluate(view, 'document.dispatchEvent(new ClipboardEvent("copy", { cancelable: true, clipboardData: new DataTransfer() }))'), true);
  console.log('OK the article is copied as Markdown, and saved with its frontmatter through the save window');
}
