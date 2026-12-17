// Run after npm run extension. Use a disposable Chrome profile and only local test pages.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const story = '<h1>Leggere il paesaggio</h1>' +
  '<p>La prima cosa che si nota, osservando una carta, è il nome dei luoghi. Seguendo il corso del fiume si possono riconoscere antichi sentieri e le tracce di una strada che attraversava la pianura.</p>'.repeat(12);
const server = createServer(({ url }, res) => {
  const consent = url === '/consent' ? '<div id="didomi-host"><button>Abbonati</button></div>' : '';
  const meta = url === '/paywall' ? '<script type="application/ld+json">{"@type":"NewsArticle","isAccessibleForFree":false}</script>' : '';
  const body = url === '/paywall' ? story.split('</p>').slice(0, 3).join('</p>') + '</p>' : url === '/late' ? '<script>setTimeout(() => document.querySelector("article").innerHTML = ' + JSON.stringify(story) + ', 400)</script>' : story;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end('<!doctype html><html lang="it"><title>Leggere il paesaggio</title><meta property="og:type" content="article">' +
    meta + '<body>' + consent + '<article>' + body + '</article></body></html>');
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = 'http://127.0.0.1:' + server.address().port;
const profile = mkdtempSync(join(tmpdir(), 'prosa-extension-'));
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
  '--no-first-run', '--disable-background-networking', '--user-data-dir=' + profile, 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true });
const exited = new Promise((done) => chrome.once('exit', done));
let next = 0;
const pending = new Map();
let buffer = '';
chrome.stdio[4].setEncoding('utf8').on('data', (data) => {
  const parts = (buffer + data).split('\0');
  buffer = parts.pop();
  for (const part of parts) {
    const msg = JSON.parse(part);
    pending.get(msg.id)?.(msg);
  }
});
function send(method, params = {}, sessionId) {
  return new Promise((done, fail) => {
    const id = ++next;
    const timeout = setTimeout(() => fail(Error('Timeout: ' + method)), 8000);
    pending.set(id, (msg) => {
      clearTimeout(timeout);
      pending.delete(id);
      if (msg.error) fail(Error(method + ': ' + msg.error.message));
      else done(msg.result);
    });
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
}
async function evaluate(sessionId, expression) {
  const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description);
  return response.result.value;
}
async function waitFor(condition) {
  for (let i = 0; i < 60; i++) {
    const value = await condition();
    if (value) return value;
    await sleep(100);
  }
  throw Error('Timed out waiting for ' + condition);
}
const attach = async (targetId) => (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
const targets = async () => (await send('Target.getTargets', { filter: [{}] })).targetInfos;
try {
  const { id } = await send('Extensions.loadUnpacked', { path: resolve('extension/dist') });
  const reader = async () => (await targets()).find((t) => t.url === 'chrome-extension://' + id + '/reader.html');
  const tab = await attach((await send('Target.createTarget', { url: 'about:blank' })).targetId);
  async function visit(path) {
    await send('Page.navigate', { url: origin + path }, tab);
    await waitFor(() => evaluate(tab, 'location.pathname === ' + JSON.stringify(path) + ' && document.readyState === "complete"'));
  }
  async function reading() {
    const view = await attach((await waitFor(reader)).targetId);
    await waitFor(() => evaluate(view, 'document.querySelector("main h1")?.textContent === "Leggere il paesaggio"'));
    assert.equal(await evaluate(view, 'document.querySelectorAll("main article p").length'), 12);
    return view;
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, tab);
  await visit('/article');
  const first = await reading();
  const worker = await attach((await waitFor(async () => (await targets()).find((t) =>
    t.url === 'chrome-extension://' + id + '/background.js'))).targetId);
  const tabId = await evaluate(worker, 'chrome.tabs.query({active:true, lastFocusedWindow:true}).then(([tab]) => tab.id)');
  async function toolbar(on) {
    const expected = on ? 'ON' : '';
    await waitFor(async () => await evaluate(worker, 'chrome.action.getBadgeText({tabId:' + tabId + '})') === expected);
    const title = await evaluate(worker, 'chrome.action.getTitle({tabId:' + tabId + '})');
    assert.equal(title, await evaluate(worker, 'chrome.i18n.getMessage("' + (on ? 'reading' : 'toggle') + '")'));
  }
  await toolbar(true);
  const other = await evaluate(worker, 'chrome.tabs.create({url:"about:blank",active:true}).then(tab => tab.id)');
  assert.equal(await evaluate(worker, 'chrome.action.getBadgeText({tabId:' + other + '})'), '');
  await toolbar(true);
  await evaluate(worker, 'chrome.tabs.remove(' + other + ')');
  await evaluate(worker, 'chrome.tabs.update(' + tabId + ', {active:true})');
  console.log('OK reading badge and title are scoped to this tab');
  await waitFor(() => evaluate(tab, 'getComputedStyle(document.documentElement).overflow === "hidden"'));
  await evaluate(first, 'document.fonts.ready.then(() => true)');
  await sleep(200);
  if (process.env.PROSA_SCREENSHOT) writeFileSync(process.env.PROSA_SCREENSHOT,
    Buffer.from((await send('Page.captureScreenshot', {}, tab)).data, 'base64'));
  await evaluate(first, 'document.querySelector("#options").click(); document.querySelector("#larger").click()');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, tab);
  await waitFor(async () => !(await reader()));
  await toolbar(false);
  assert.equal(await evaluate(tab, 'document.querySelectorAll("article p").length'), 12);
  assert.notEqual(await evaluate(tab, 'getComputedStyle(document.documentElement).overflow'), 'hidden');
  console.log('OK automatic reading, Escape and intact original');
  await visit('/late');
  const second = await reading();
  await toolbar(true);
  assert.equal(await evaluate(second, 'getComputedStyle(document.querySelector("main")).fontSize'), '20px');
  console.log('OK late article and saved text size');
  for (const path of ['/', '/consent', '/paywall']) {
    await visit(path);
    await sleep(1200);
    assert.ok(!(await reader()), path);
    await toolbar(false);
  }
  console.log('OK home, subscription preview and consent wall stay original');
  await visit('/delayed-consent');
  await reading();
  await evaluate(tab, 'document.body.insertAdjacentHTML("afterbegin", "<div id=didomi-host><button>Abbonati</button></div>")');
  await waitFor(async () => !(await reader()));
  await toolbar(false);
  console.log('OK a late consent wall restores the original');
  await visit('/another');
  const third = await reading();
  await evaluate(third, 'document.querySelector("#auto").click()');
  await waitFor(async () => !(await reader()));
  await toolbar(false);
  await visit('/excluded');
  await sleep(1200);
  assert.ok(!(await reader()));
  async function popup() {
    // Chrome may still be closing the previous popup when the reader becomes visible.
    await waitFor(() => evaluate(worker, 'chrome.action.openPopup().then(() => true, () => false)'));
    const target = await waitFor(async () => (await targets()).find((t) =>
      t.url === 'chrome-extension://' + id + '/popup.html'));
    const session = await attach(target.targetId);
    await waitFor(() => evaluate(session, 'document.querySelector("#site")?.textContent === "127.0.0.1"'));
    if (process.env.PROSA_SCREENSHOT) writeFileSync(process.env.PROSA_SCREENSHOT + '-menu.png',
      Buffer.from((await send('Page.captureScreenshot', {}, session)).data, 'base64'));
    async function dismiss(expression) {
      await evaluate(session, expression);
      await send('Target.detachFromTarget', { sessionId: session }).catch(() => {});
      await waitFor(async () => !(await targets()).some((t) => t.targetId === target.targetId));
    }
    return {
      visible: (key) => evaluate(session, '!document.getElementById("' + key + '").hidden'),
      click: (key) => key === 'toggle' ? dismiss('document.getElementById("toggle").click()')
        : evaluate(session, 'document.getElementById("' + key + '").click()'),
      close: () => dismiss('window.close()'),
    };
  }
  const excluded = await popup();
  assert.equal(await excluded.visible('pin'), false);
  assert.equal(await excluded.visible('clear'), true);
  await excluded.click('toggle');
  const manual = await reading();
  await toolbar(true);
  assert.equal(await evaluate(manual, 'document.querySelector("#auto").checked'), false);
  const pinReading = await popup();
  assert.equal(await pinReading.visible('pin'), true);
  await pinReading.click('pin');
  await waitFor(async () => !(await pinReading.visible('pin')));
  await waitFor(() => evaluate(manual, 'document.querySelector("#auto").checked'));
  await pinReading.close();
  await evaluate(manual, 'document.querySelector("#original").click()');
  await waitFor(async () => !(await reader()));
  await toolbar(false);
  await visit('/again');
  await reading();
  await toolbar(true);
  console.log('OK menu pins reading and a temporary change leaves the preference intact');
  const toggle = await popup();
  assert.equal(await toggle.visible('pin'), false);
  await toggle.click('toggle');
  await waitFor(async () => !(await reader()));
  const pinOriginal = await popup();
  assert.equal(await pinOriginal.visible('pin'), true);
  await pinOriginal.click('pin');
  await waitFor(async () => !(await pinOriginal.visible('pin')));
  await pinOriginal.close();
  await visit('/pinned-original');
  await sleep(1100);
  assert.ok(!(await reader()));
  const clear = await popup();
  await clear.click('clear');
  await waitFor(async () => !(await clear.visible('clear')));
  assert.equal(await clear.visible('pin'), true);
  await clear.close();
  await visit('/restored');
  await reading();
  console.log('OK menu pins original and clearing restores automatic reading');
} finally {
  server.close();
  if (chrome.exitCode === null) await send('Browser.close').catch(() => chrome.kill());
  await exited;
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
