// The local test pages shared by the Chrome and Firefox extension tests.
import { createServer } from 'node:http';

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
  const meta = url === '/paywall' ? '<script type="application/ld+json">{"@type":"NewsArticle","isAccessibleForFree":false}</script>' : '';
  const body = url === '/paywall' ? story().split('</p>').slice(0, 3).join('</p>') + '</p>' : url === '/late' ? '<script>setTimeout(() => document.querySelector("article").innerHTML = ' + JSON.stringify(story()) + ', 400)</script>' : story(url === '/article' ? 60 : 12) + (url === '/links' ? links : '') + (url === '/pictures' ? pictures : '');
  // A site that allows no frames must not keep its readers out of the reader.
  const csp = url === '/no-frames' ? { 'Content-Security-Policy': "frame-src 'none'" } : {};
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...csp });
  res.end('<!doctype html><html lang="it"><title>Leggere il paesaggio</title><meta property="og:type" content="article">' +
    meta + '<body>' + consent + '<article>' + body + '</article></body></html>');
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
export const origin = 'http://127.0.0.1:' + server.address().port;
