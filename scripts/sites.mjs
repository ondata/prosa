// Opens each page of test/sites.json in headless Chrome, runs the app's extraction script on it,
// and compares what Prosa would do with what is expected. Live sites change and some block robots:
// run it by hand (npm run sites, after npm run build), not in CI.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
// Several pages at once, each in its own tab; printed in the list's order. TABS=1 for one at a time. Memory sets the
// limit, not the processor: with 2 GB free, ten tabs filled it and gave wrong results.
const TABS = Number(process.env.TABS ?? 6);
if (!Number.isInteger(TABS) || TABS < 1) {
  console.error(`TABS must be a whole number, 1 or more: ${process.env.TABS}`);
  process.exit(2);
}
const UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const sites = JSON.parse(readFileSync(new URL('../test/sites.json', import.meta.url), 'utf8'));
const bundle = readFileSync(new URL('../src-tauri/gen/android/app/src/main/assets/extract.js', import.meta.url), 'utf8');

// What the app does with the page: reading, or the original page and the reason why.
const probe = `(function(){${bundle}
const article = LetturaExtract.extract();
if (article?.canonical) return 'canonical';
if (article && !LetturaExtract.wall()) return 'reader:' + article.content.replace(/<[^>]+>/g, '').length;
if (LetturaExtract.wall()) return 'consent-wall';
return LetturaExtract.paywall() ? 'paywall' : 'not-article';
})()`;

const profile = mkdtempSync(join(tmpdir(), 'prosa-sites-'));
// Chrome slows down the tabs that are not in front: here all of them work at once. The rest is network use of its own.
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--disable-background-networking', '--disable-component-update', 'about:blank']);
const exited = new Promise((resolve) => chrome.once('exit', resolve));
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
const loaded = (sessionId) => new Promise((resolve) => {
  const listen = (msg) => {
    if (msg.sessionId === sessionId && msg.method === 'Page.loadEventFired') { listeners.delete(listen); resolve(); }
  };
  listeners.add(listen);
});

// Ready when the text has not changed for two seconds, within eight.
async function settled(sessionId) {
  let before = 0;
  let still = 0;
  for (let i = 0; i < 16 && still < 4; i++) {
    await sleep(500);
    // While the page reloads itself there may be nothing to ask.
    const length = await send('Runtime.evaluate', { expression: 'document.body?.innerText.length', returnByValue: true }, sessionId)
      .then(({ result }) => result.value ?? 0, () => 0);
    still = length && length === before ? still + 1 : 0;
    before = length;
  }
}

async function check({ url, expect }) {
  // Its own cookies and storage, gone with it.
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  try {
    await send('Page.enable', {}, sessionId);
    await send('Emulation.setUserAgentOverride', { userAgent: UA }, sessionId);
    await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 2.6, mobile: true }, sessionId);
    const load = loaded(sessionId);
    await send('Page.navigate', { url }, sessionId);
    await Promise.race([load, sleep(20_000)]);
    const late = Date.now() + 8_000;
    await settled(sessionId);
    // Consent walls added late (Sourcepoint) come after the text has settled: another answer than the expected one is
    // asked again, until eight seconds from the load.
    for (;;) {
      const { result } = await send('Runtime.evaluate', { expression: probe, returnByValue: true }, sessionId);
      const got = result.value ?? `error: ${result.description}`;
      if (got.split(':')[0] === expect || Date.now() >= late) return got;
      await sleep(500);
    }
  } catch (e) {
    return `error: ${e.message}`;
  } finally {
    await send('Target.disposeBrowserContext', { browserContextId });
  }
}

const results = [];
let taken = 0;
await Promise.all(Array.from({ length: TABS }, async () => {
  while (taken < sites.length) {
    const index = taken++;
    results[index] = await check(sites[index]);
  }
}));
let failures = 0;
for (const [index, site] of sites.entries()) {
  const got = results[index];
  const ok = got.split(':')[0] === site.expect;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${site.expect.padEnd(12)} ${got.padEnd(16)} ${site.url}`);
}
console.log(`\n${sites.length - failures}/${sites.length} as expected`);

ws.close();
chrome.kill();
await exited;
rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
process.exit(failures ? 1 : 0);
