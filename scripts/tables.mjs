// Reads test/tables.html with the app's extraction script, shows the article in the app's reading view (dist/), at the
// size of a phone in headless Chrome, and checks how its tables look (issue #290). Layout needs a real browser, not
// jsdom: run it by hand (npm run tables, after npm run build), as npm run sites. See docs/tables.md.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const root = new URL('..', import.meta.url);
const bundle = readFileSync(new URL('src-tauri/gen/android/app/src/main/assets/extract.js', root), 'utf8');

// The reading view as built (dist/), and the sample page.
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = createServer((request, response) => {
  const path = request.url === '/tables.html' ? 'test/tables.html' : join('dist', normalize(new URL(request.url, 'http://x').pathname));
  let body;
  try {
    body = readFileSync(new URL(path.replaceAll('\\', '/'), root));
  } catch {
    return response.writeHead(404).end();
  }
  response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const site = `http://127.0.0.1:${server.address().port}`;

// Each rule, checked on the article as the reading view shows it: [name, failure or ''].
const rules = `(async () => {
  const html = document.documentElement;
  const after = (heading) => {
    const h = [...document.querySelectorAll('main h2')].find((h) => h.textContent.startsWith(heading));
    let e = h?.nextElementSibling;
    while (e && !e.matches('table, h2') && !e.querySelector('table, pre')) e = e.nextElementSibling;
    return e?.matches('h2') ? null : e;
  };
  const lines = (cell) => { const r = document.createRange(); r.selectNodeContents(cell); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; };
  const checks = [];
  const rule = (name, fail) => checks.push([name, fail || '']);

  const link = after('A link to another site');
  rule('the table with a link to another site is there', !link?.querySelector('.sr-only') && 'not found');
  rule('the page does not scroll sideways', html.scrollWidth > html.clientWidth && 'page ' + html.scrollWidth + 'px wide in ' + html.clientWidth);

  const spaced = after('Numbers with spaces');
  const numbers = spaced ? [...spaced.querySelectorAll('td.num')] : [];
  rule('numbers with spaces are a number column', !numbers.some((c) => c.textContent.includes(' ')) && 'no spaced number marked as num');
  const wrapped = numbers.filter((c) => lines(c) > 1);
  rule('a number never wraps', wrapped.length && wrapped.map((c) => c.textContent).join(', ') + ' on more than one line');

  const nested = after('A table inside a header cell');
  const inner = nested ? [...nested.querySelectorAll('table table td')] : [];
  rule('the table inside a cell is there', !inner.length && 'not found');
  const styled = inner.filter((c) => { const s = getComputedStyle(c); return s.paddingTop !== '0px' || s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.borderBottomWidth !== '0px' || parseFloat(s.minWidth) > 0; });
  rule('a table inside a cell has no padding, stripes, rules or minimum width', styled.length && styled.map((c) => c.textContent).join(', '));

  const paragraphs = after('Paragraphs inside cells');
  const last = paragraphs ? [...paragraphs.querySelectorAll('td > p:last-child, th > p:last-child')] : [];
  rule('the cells with paragraphs are there', !last.length && 'not found');
  const spaced2 = last.filter((p) => getComputedStyle(p).marginBottom !== '0px');
  rule('the last paragraph in a cell has no margin under it', spaced2.length && spaced2.map((p) => p.textContent).join(', '));

  const code = after('Code with line numbers');
  rule('code with line numbers is code, not a table', (!code || code.matches('table') || code.querySelector('table')) && 'a table');
  const pres = code ? [...(code.matches('pre') ? [code] : code.querySelectorAll('pre'))] : [];
  rule('the code is kept', !pres.some((p) => p.textContent.includes('pip install dataprof')) && 'no code');
  rule('the line numbers are left out', pres.some((p) => /^[\\d\\s]+$/.test(p.textContent)) && 'a block of numbers');

  const edge = after('A table just wider than the screen');
  const widths = new Set();
  for (let i = 0; edge && i < 10; i++) {
    await new Promise((r) => requestAnimationFrame(r));
    widths.add(Math.round(edge.querySelector('td').getBoundingClientRect().width));
  }
  rule('the table just wider than the screen is there', !edge && 'not found');
  // Without scroll-state queries no column is ever frozen or narrowed, and the next rule would hold whatever the CSS.
  rule('this Chrome knows scroll-state container queries', !CSS.supports('container-type', 'scroll-state') && 'it does not: the flicker is not tested');
  rule('a table settles, its first column one width from frame to frame', widths.size > 1 && 'widths ' + [...widths].join(', ') + 'px in turn');

  const plain = after('A table that needs nothing');
  rule('a plain table stays a table, numbers on the right', !(plain?.matches('table') && plain.querySelectorAll('td.num').length === 3) && 'changed');
  return checks;
})()`;

const profile = mkdtempSync(join(tmpdir(), 'prosa-tables-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank']);
// Chrome may fail to start, or stop before it is ready: then the check says so instead of waiting for ever.
const port = new Promise((resolve, reject) => {
  chrome.stderr.on('data', (d) => {
    const m = /ws:\/\/[^:]+:(\d+)\//.exec(d.toString());
    if (m) resolve(m[1]);
  });
  chrome.on('error', reject);
  chrome.on('exit', (code) => reject(new Error(`Chrome stopped (${code}) before it was ready`)));
  setTimeout(() => reject(new Error('Chrome not ready after 20 seconds')), 20_000).unref();
});
let ws;

let next = 0;
const pending = new Map();
const listeners = new Set();
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++next;
  pending.set(id, (msg) => (msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result)));
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});
const open = async (sessionId, url) => {
  const load = new Promise((resolve) => {
    const listen = (msg) => {
      if (msg.sessionId === sessionId && msg.method === 'Page.loadEventFired') { listeners.delete(listen); resolve(); }
    };
    listeners.add(listen);
  });
  await send('Page.navigate', { url }, sessionId);
  await Promise.race([load, sleep(10_000)]);
};
const evaluate = async (sessionId, expression) => {
  const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};

let failures = 1;
try {
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${await port}/json/version`)).json();
  ws = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve) => ws.addEventListener('open', resolve));
  ws.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id) pending.get(msg.id)?.(msg);
    else listeners.forEach((listen) => listen(msg));
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 2.6, mobile: true }, sessionId);
  await open(sessionId, `${site}/tables.html`);
  const article = await evaluate(sessionId, `(function(){${bundle}\nreturn LetturaExtract.extract();})()`);
  if (!article?.content) throw new Error(`the sample page is not read as an article: ${JSON.stringify(article)}`);
  await open(sessionId, `${site}/index.html`);
  await evaluate(sessionId, `lettura.show(${JSON.stringify(article)}, { size: 18, font: 'literata', theme: 'light', images: false }); document.fonts.ready.then(() => true)`);
  const checks = await evaluate(sessionId, rules);
  failures = checks.filter(([, fail]) => fail).length;
  for (const [name, fail] of checks) console.log(`${fail ? 'FAIL' : 'ok  '} ${name}${fail ? `: ${fail}` : ''}`);
  console.log(`\n${checks.length - failures}/${checks.length} rules hold`);
} catch (e) {
  console.log(`error: ${e.message}`);
} finally {
  ws?.close();
  chrome.kill();
  server.close();
}
await sleep(500);
rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
process.exit(failures ? 1 : 0);
