// Runs Prosa's extraction on the pages of WCXB, the Web Content Extraction Benchmark (#224), in headless Chrome at
// phone size. Each page's saved HTML is served at its own address, with the page's scripts off and every other request
// refused: the benchmark is static HTML. For each page it records whether Prosa opens the reading view, and the text
// of three extractions: Prosa's reading view, Prosa's extractArticle on every page, plain Readability 0.6.0.
// See docs/wcxb.md for how to get the dataset and score the results.
//
//   node scripts/wcxb.mjs <dev|test> [how many pages]
//
// Needs the dataset in tmp/wcxb and plain Readability in tmp/readability-plain. It builds what it measures from src/.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { build } from 'vite';
import { blockText } from './wcxb-text.mjs';

const [split, limit] = process.argv.slice(2);
if (!['dev', 'test'].includes(split)) {
  console.error('Usage: node scripts/wcxb.mjs <dev|test> [how many pages]');
  process.exit(2);
}
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const TABS = Number(process.env.TABS ?? 6);
const UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const root = new URL('../', import.meta.url);
const data = new URL(`tmp/wcxb/${split}/`, root);
const out = new URL(`tmp/wcxb-out/${split}/`, root);
mkdirSync(out, { recursive: true });

// extractArticle is not in extract.js: build reader.ts on its own, as ProsaReader.
await build({
  configFile: false, logLevel: 'warn',
  build: { outDir: fileURLToPath(new URL('tmp/wcxb-build', root)), emptyOutDir: true, minify: false,
    lib: { entry: fileURLToPath(new URL('src/reader.ts', root)), name: 'ProsaReader', formats: ['iife'], fileName: () => 'reader.js' } },
});
// extract.js from this checkout's src/, not the one last built for the app, which may be another branch's.
await build({
  configFile: fileURLToPath(new URL('vite.extract.config.ts', root)), logLevel: 'warn',
  build: { outDir: fileURLToPath(new URL('tmp/wcxb-build/extract', root)), emptyOutDir: true },
});
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const plain = read('tmp/readability-plain/package/Readability.js');
const probe = `(function(){
${read('tmp/wcxb-build/extract/extract.js')}
${read('tmp/wcxb-build/reader.js')}
var PlainReadability = (function(){ var module = { exports: {} }; ${plain}; return module.exports; })();
var blockText = ${blockText.toString()};
function text(html) { try { return blockText(html); } catch (e) { return ''; } }
// Each extraction on its own: an error in one leaves the others, and says what it was.
var errors = {}, r = null, verdict;
try {
  r = LetturaExtract.extract();
  if (r === 'loading') verdict = 'loading';
  else if (r && r.canonical) verdict = 'canonical';
  else if (r && !LetturaExtract.wall()) verdict = 'reader';
  else verdict = LetturaExtract.wall() ? 'consent-wall' : LetturaExtract.paywall() ? 'paywall' : 'not-article';
} catch (e) { verdict = 'error'; errors.prosa = String(e); }
var a = null, p = null;
try { a = ProsaReader.extractArticle(document); } catch (e) { errors.prosaText = String(e); }
try { p = new PlainReadability(document.cloneNode(true)).parse(); } catch (e) { errors.readability = String(e); }
return { verdict: verdict, errors: errors, prosa: verdict === 'reader' ? text(r.content) : '', prosaText: a && a.content ? text(a.content) : '', readability: p && p.content ? text(p.content) : '' };
})()`;

const ids = readdirSync(new URL('html/', data)).map((f) => f.replace('.html.gz', '')).sort().slice(0, limit ? Number(limit) : undefined);

const profile = mkdtempSync(join(tmpdir(), 'prosa-wcxb-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank']);
const port = await new Promise((resolve) => chrome.stderr.on('data', (d) => {
  const m = /ws:\/\/[^:]+:(\d+)\//.exec(d.toString());
  if (m) resolve(m[1]);
}));
const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const ws = new WebSocket(webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener('open', resolve));

let next = 0;
const pending = new Map();
const listeners = new Set();
ws.addEventListener('message', ({ data }) => {
  const msg = JSON.parse(data);
  if (msg.id) pending.get(msg.id)?.(msg);
  else listeners.forEach((listen) => listen(msg));
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++next;
  pending.set(id, (msg) => (msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result)));
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

async function check(id) {
  const truth = JSON.parse(readFileSync(new URL(`ground-truth/${id}.json`, data), 'utf8'));
  const html = gunzipSync(readFileSync(new URL(`html/${id}.html.gz`, data)));
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  let served = false;
  let done;
  const load = new Promise((resolve) => { done = resolve; });
  // The page's own HTML for its first document request; nothing else reaches the network.
  const listen = (msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Page.loadEventFired') done();
    if (msg.method !== 'Fetch.requestPaused') return;
    const { requestId, resourceType } = msg.params;
    if (!served && resourceType === 'Document') {
      served = true;
      send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html' }], body: html.toString('base64') }, sessionId).catch(() => {});
    } else send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, sessionId).catch(() => {});
  };
  listeners.add(listen);
  try {
    await send('Page.enable', {}, sessionId);
    await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] }, sessionId);
    await send('Emulation.setScriptExecutionDisabled', { value: true }, sessionId);
    await send('Emulation.setUserAgentOverride', { userAgent: UA }, sessionId);
    await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 2.6, mobile: true }, sessionId);
    await send('Page.navigate', { url: truth.url }, sessionId);
    await Promise.race([load, sleep(15_000)]);
    const { result } = await send('Runtime.evaluate', { expression: probe, returnByValue: true }, sessionId);
    return { type: truth._internal.page_type.primary, ...(result.value ?? { verdict: `error: ${result.description}` }) };
  } catch (e) {
    return { type: truth._internal.page_type.primary, verdict: `error: ${e.message}` };
  } finally {
    listeners.delete(listen);
    await send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

const results = {};
let taken = 0;
let finished = 0;
await Promise.all(Array.from({ length: TABS }, async () => {
  while (taken < ids.length) {
    const id = ids[taken++];
    results[id] = await check(id);
    if (++finished % 50 === 0) console.error(`${finished}/${ids.length}`);
  }
}));

// One file per extraction in evaluate.py's format, {file_id: text}, and the decisions with the page type.
for (const key of ['prosa', 'prosaText', 'readability']) {
  writeFileSync(new URL(`results-${key}.json`, out), JSON.stringify(Object.fromEntries(ids.map((id) => [id, results[id][key] ?? '']))));
}
writeFileSync(new URL('decisions.json', out), JSON.stringify(Object.fromEntries(ids.map((id) => [id, { type: results[id].type, verdict: results[id].verdict, errors: results[id].errors }])), null, 1));

// The decision: how often each page type opens in the reading view.
const table = {};
for (const id of ids) {
  const { type, verdict } = results[id];
  const row = (table[type] ??= { pages: 0, reader: 0 });
  row.pages++;
  row[verdict] = (row[verdict] ?? 0) + 1;
}
console.log(`${split}: ${ids.length} pages, results in tmp/wcxb-out/${split}/`);
for (const [type, row] of Object.entries(table).sort()) {
  const { pages, reader, ...rest } = row;
  console.log(`${type.padEnd(14)} ${String(pages).padStart(4)} pages  reading view ${String(reader).padStart(4)} (${(100 * reader / pages).toFixed(0).padStart(3)}%)  ${JSON.stringify(rest)}`);
}

ws.close();
chrome.kill();
await sleep(500);
rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
