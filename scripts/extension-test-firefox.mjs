// Run after npm run extension. Drives Firefox over WebDriver BiDi with a disposable profile and
// only local test pages. The toolbar menu's own page stays in the Chrome test: here an extension
// tab sends the same messages it sends and reads the same badge.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { markdown, origin, server, share } from './extension-pages.mjs';

const profile = mkdtempSync(join(tmpdir(), 'prosa-extension-firefox-'));
// Without a print dialog, which would stop headless Firefox. It writes no file.
writeFileSync(join(profile, 'user.js'), [
  ['print.always_print_silent', true], ['print.show_print_progress', false], ['print_printer', 'Mozilla Save to PDF'],
  ['print.printer_Mozilla_Save_to_PDF.print_to_file', true], ['browser.download.folderList', 2], ['browser.download.dir', profile],
].map(([key, value]) => 'user_pref(' + JSON.stringify(key) + ', ' + JSON.stringify(value) + ');\n').join(''));
// Evaluating in a top-level extension tab needs system access, granted to this profile alone.
const firefox = spawn(process.env.FIREFOX || 'C:/Program Files/Mozilla Firefox/firefox.exe', [
  '--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', '0', '-remote-allow-system-access',
], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
const exited = new Promise((done) => firefox.once('exit', done));
const address = await new Promise((done, fail) => {
  let text = '';
  firefox.stderr.setEncoding('utf8').on('data', (data) => {
    text += data;
    const found = text.match(/WebDriver BiDi listening on (ws:\/\/\S+)/);
    if (found) done(found[1]);
  });
  firefox.once('exit', () => fail(Error('Firefox exited before WebDriver BiDi started')));
});
const socket = new WebSocket(address + '/session');
await new Promise((done) => socket.addEventListener('open', done, { once: true }));
let next = 0;
const pending = new Map();
const errors = [];
socket.addEventListener('message', ({ data }) => {
  const msg = JSON.parse(data);
  if (msg.method === 'log.entryAdded' && msg.params.level === 'error') errors.push(msg.params.text);
  pending.get(msg.id)?.(msg);
});
function send(method, params = {}) {
  return new Promise((done, fail) => {
    const id = ++next;
    const timeout = setTimeout(() => fail(Error('Timeout: ' + method)), 8000);
    pending.set(id, (msg) => {
      clearTimeout(timeout);
      pending.delete(id);
      if (msg.type === 'error') fail(Error(method + ': ' + msg.message));
      else done(msg.result);
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(context, expression, userActivation = false) {
  const response = await send('script.evaluate',
    { expression, target: { context }, awaitPromise: true, resultOwnership: 'none', userActivation });
  if (response.type === 'exception') throw Error(response.exceptionDetails.text);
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
// System access also lists Firefox's own windows.
const tree = async () => (await send('browsingContext.getTree', {})).contexts.filter((c) => c['moz:scope'] !== 'chrome');
try {
  await send('session.new', { capabilities: {} });
  await send('session.subscribe', { events: ['log.entryAdded'] });
  const { extension: id } = await send('webExtension.install', { extensionData: { type: 'path', path: resolve('extension/dist-firefox') } });
  const installed = JSON.parse(readFileSync('extension/dist-firefox/manifest.json', 'utf8'));
  assert.equal(id, installed.browser_specific_settings.gecko.id);
  // The first tab shows a privileged page that WebDriver BiDi cannot resize.
  const { context: tab } = await send('browsingContext.create', { type: 'tab' });
  const readers = async () => (await send('browsingContext.getTree', { root: tab })).contexts[0].children
    .filter((frame) => /^moz-extension:\/\/[^/]+\/reader\.html$/.test(frame.url));
  const reader = async () => (await readers())[0]?.context;
  async function visit(path) {
    await send('browsingContext.navigate', { context: tab, url: origin + path, wait: 'complete' });
  }
  async function reading(count = 12) {
    // Coming back, Firefox can list a reader frame for a moment before discarding it: wait for one that stays.
    const view = await waitFor(async () => {
      const found = await reader();
      return found && await evaluate(found, 'document.querySelector("main h1")?.textContent === "Leggere il paesaggio"')
        .catch(() => false) && found;
    });
    assert.equal(await evaluate(view, 'document.querySelectorAll("main article p").length'), count);
    return view;
  }
  const escape = () => send('input.performActions', { context: tab, actions: [{ type: 'key', id: 'keyboard',
    actions: [{ type: 'keyDown', value: '\uE00C' }, { type: 'keyUp', value: '\uE00C' }] }] });
  await send('browsingContext.setViewport', { context: tab, viewport: { width: 1280, height: 800 } });
  await visit('/article');
  const first = await reading(60);
  // An extension tab stands in for the background page, which WebDriver BiDi cannot reach.
  async function extensionTab(view) {
    const before = (await tree()).length;
    await evaluate(view, 'window.open("popup.html") !== null', true);
    const opened = await waitFor(async () => (await tree()).length > before &&
      (await tree()).find((t) => t.url.endsWith('/popup.html')));
    await send('browsingContext.activate', { context: tab });
    return opened.context;
  }
  let tool = await extensionTab(first);
  const tabId = await evaluate(tool, 'chrome.tabs.query({}).then((tabs) => tabs.find((t) => t.url?.startsWith("' + origin + '")).id)');
  async function toolbar(on) {
    const expected = on ? 'ON' : '';
    await waitFor(async () => await evaluate(tool, 'chrome.action.getBadgeText({tabId:' + tabId + '})') === expected);
    const title = await evaluate(tool, 'chrome.action.getTitle({tabId:' + tabId + '})');
    assert.equal(title, await evaluate(tool, 'chrome.i18n.getMessage("' + (on ? 'reading' : 'toggle') + '")'));
  }
  await toolbar(true);
  const other = await evaluate(tool, 'chrome.tabs.create({url:"about:blank",active:false}).then((t) => t.id)');
  assert.equal(await evaluate(tool, 'chrome.action.getBadgeText({tabId:' + other + '})'), '');
  await evaluate(tool, 'chrome.tabs.remove(' + other + ').then(() => true)');
  console.log('OK reading badge and title are scoped to this tab');
  await waitFor(() => evaluate(tab, 'getComputedStyle(document.documentElement).overflow === "hidden"'));
  await evaluate(first, 'document.fonts.ready.then(() => true)');
  const inReader = (expression) => evaluate(first, expression);
  const scroll = (y) => inReader('new Promise(done => { scrollTo(0, ' + y + '); requestAnimationFrame(() => requestAnimationFrame(() => done(true))) })');
  const arrow = () => inReader('!document.querySelector("#to-top").inert');
  const fraction = () => inReader('document.querySelector("#progress").getBoundingClientRect().width / document.documentElement.clientWidth');
  assert.equal(await fraction(), 0);
  await scroll('document.documentElement.scrollHeight');
  assert.equal(await fraction(), 1);
  assert.equal(await arrow(), false);
  await scroll('scrollY - 12');
  assert.equal(await arrow(), false);
  await scroll('scrollY - 12');
  assert.equal(await arrow(), true);
  await scroll('scrollY + 24');
  assert.equal(await arrow(), false);
  await scroll('(document.documentElement.scrollHeight - innerHeight) / 2');
  assert.ok(Math.abs(await fraction() - 0.5) < 0.001);
  assert.equal(await arrow(), true);
  await inReader('document.querySelector("#to-top").click()');
  await waitFor(async () => await fraction() === 0);
  assert.equal(await arrow(), false);
  assert.equal(await inReader('document.activeElement.tagName'), 'H1');
  console.log('OK reading progress, direction thresholds, back to top and title focus');
  const counting = 'window.printed = 0; addEventListener("beforeprint", () => window.printed++); true';
  await inReader(counting);
  await evaluate(tab, counting);
  await send('input.performActions', { context: tab, actions: [{ type: 'key', id: 'keyboard', actions: [
    { type: 'keyDown', value: '\uE009' }, { type: 'keyDown', value: 'p' }, { type: 'keyUp', value: 'p' }, { type: 'keyUp', value: '\uE009' }] }] });
  await waitFor(() => inReader('window.printed === 1'));
  assert.equal(await evaluate(tab, 'window.printed'), 0);
  console.log('OK Ctrl+P prints the article');
  // Esc closes the open menu alone, not the reader, and the focus goes back to its button.
  await evaluate(first, 'document.querySelector("#more").focus(); document.querySelector("#more").click(); true');
  const opened = JSON.parse(await waitFor(() => inReader('(() => { const menu = document.querySelector("#actions"); if (!menu.matches(":popover-open")) return ""; ' +
    'const box = menu.getBoundingClientRect(), button = document.querySelector("#more").getBoundingClientRect(); ' +
    'return JSON.stringify({ gap: box.top - button.bottom, side: box.right - button.right }); })()')));
  assert.ok(Math.abs(opened.gap - 8) < 1 && Math.abs(opened.side) < 1, JSON.stringify(opened));
  await escape();
  await waitFor(() => inReader('!document.querySelector("#actions").matches(":popover-open")'));
  assert.equal(await inReader('document.activeElement.id'), 'more');
  assert.ok(await reader());
  await inReader('document.querySelector("#options").click(); document.querySelector("#larger").click()');
  await escape();
  await waitFor(async () => !(await reader()));
  await toolbar(false);
  assert.equal(await evaluate(tab, 'document.querySelectorAll("article p").length'), 60);
  assert.notEqual(await evaluate(tab, 'getComputedStyle(document.documentElement).overflow'), 'hidden');
  console.log('OK automatic reading, Escape and intact original');
  await visit('/late');
  const second = await reading();
  await toolbar(true);
  assert.equal(await evaluate(second, 'getComputedStyle(document.querySelector("main")).fontSize'), '20px');
  console.log('OK late article and saved text size');
  await visit('/no-frames');
  await reading();
  console.log('OK a page that allows no frames still opens in reading mode');
  await visit('/links');
  assert.equal(await evaluate(await reading(13), '[...document.querySelectorAll("main a[href]")].map(a => a.target + " " + a.href).join()'),
    '_top ' + origin + '/article,_top mailto:carte@example.invalid,_top tel:+390236020068');
  console.log('OK email and phone links stay, other programs are left out');
  await visit('/article');
  const long = await reading(60);
  await evaluate(long, 'new Promise(done => { scrollTo(0, 3000); requestAnimationFrame(() => done(true)) })');
  const stopped = await evaluate(long, 'scrollY');
  await visit('/late');
  await reading();
  await evaluate(tab, 'history.back(); true');
  await waitFor(() => evaluate(tab, 'location.pathname === "/article" && document.readyState === "complete"'));
  const returned = await reading(60);
  await waitFor(async () => Math.abs(await evaluate(returned, 'scrollY') - stopped) < 2);
  await visit('/article');
  const anew = await reading(60);
  await sleep(300);
  assert.equal(await evaluate(anew, 'scrollY'), 0);
  // The same within one document, where the address changes without loading a page.
  const place = await evaluate(anew, 'new Promise(done => { addEventListener("scrollend", () => done(scrollY), { once: true }); scrollTo(0, 2000) })');
  await evaluate(tab, 'history.pushState(null, "", "/article?next"); true');
  await reading(60);
  await evaluate(tab, 'history.back(); true');
  await waitFor(() => evaluate(tab, 'location.search === ""'));
  const back = await reading(60);
  await waitFor(async () => Math.abs(await evaluate(back, 'scrollY') - place) < 2);
  await evaluate(tab, 'history.pushState(null, "", "/article?next"); true');
  await reading(60);
  await evaluate(tab, 'history.pushState(null, "", "/article"); true');
  const pushed = await reading(60);
  await sleep(300);
  assert.equal(await evaluate(pushed, 'scrollY'), 0);
  console.log('OK Back returns to where reading stopped, a new visit starts at the top');
  await visit('/pictures');
  const pictured = await reading(13);
  const pictures = (expression) => evaluate(pictured, expression);
  assert.equal(await pictures('document.querySelectorAll("main img").length'), 0);
  assert.equal(await pictures('document.querySelector("#images").getAttribute("aria-pressed")'), 'false');
  await pictures('document.querySelector("#images").click(); true');
  await waitFor(() => pictures('document.querySelectorAll("main img").length === 1'));
  assert.equal(await pictures('document.querySelector("main img").src'), 'https://example.invalid/carta.jpg');
  assert.equal(await pictures('document.querySelector("main figcaption").textContent'), 'La carta del fiume');
  assert.equal(await pictures('document.querySelector("#images").getAttribute("aria-pressed")'), 'true');
  assert.equal(await pictures('document.querySelector("#pictures").value'), 'shown');
  assert.equal(await pictures('document.querySelector("main a[href]").target'), '_top');
  await visit('/late');
  const later = await reading();
  assert.equal(await evaluate(later, 'document.querySelector("#images").getAttribute("aria-pressed")'), 'true');
  await evaluate(later, 'const choice = document.querySelector("#pictures"); choice.value = "hidden"; choice.dispatchEvent(new Event("change")); true');
  await waitFor(() => evaluate(later, 'document.querySelector("#images").getAttribute("aria-pressed") === "false"'));
  console.log('OK images on and off, from the header and from Aa, for every page');
  await visit('/links');
  const linked = await reading(13);
  await evaluate(linked, 'document.querySelector("main a[href]").click(); true', true);
  await waitFor(() => evaluate(tab, 'location.pathname === "/article"'));
  await reading(60);
  console.log('OK an article link opens in the tab');
  await visit('/links');
  const click = (view, button) => evaluate(view, 'document.querySelector("' + button + '").click(); true', true);
  await share(await reading(13), '/links', { evaluate, click, waitFor });
  await markdown(await reading(13), { evaluate, click, waitFor, background: 'chrome.extension.getBackgroundPage()', outside: tool, downloads: profile });
  await visit('/framed');
  await share(await reading(), '/framed', { evaluate, click, waitFor });
  console.log('OK an article in a frame of the same site is read, with the address of the page that shows it');
  await visit('/story?q=il+fiume');
  await reading();
  for (const path of ['/', '/consent', '/paywall', '/search?q=il+fiume']) {
    await visit(path);
    await sleep(1200);
    assert.ok(!(await reader()), path);
    await toolbar(false);
  }
  console.log('OK home, subscription preview, consent wall and search results stay original');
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
  // The same messages the toolbar menu sends, from an extension page as the content script requires.
  const menu = async (action) => {
    const state = JSON.parse(await evaluate(tool, 'chrome.tabs.sendMessage(' + tabId + ', {action:"state"}, {frameId:0}).then(JSON.stringify)'));
    return JSON.parse(await evaluate(tool, 'chrome.tabs.sendMessage(' + tabId + ', ' +
      JSON.stringify({ action, site: state.site, reading: state.reading }) + ', {frameId:0}).then(JSON.stringify)'));
  };
  assert.deepEqual(await menu('state'), { site: '127.0.0.1', reading: false, pinned: false });
  assert.deepEqual(await menu('toggle'), { changed: true });
  const manual = await reading();
  await toolbar(true);
  assert.equal(await evaluate(manual, 'document.querySelector("#auto").checked'), false);
  assert.deepEqual(await menu('pin'), { site: '127.0.0.1', reading: true, pinned: true });
  await waitFor(() => evaluate(manual, 'document.querySelector("#auto").checked'));
  await evaluate(manual, 'document.querySelector("#original").click()');
  await waitFor(async () => !(await reader()));
  await toolbar(false);
  await visit('/again');
  await reading();
  console.log('OK menu pins reading and a temporary change leaves the preference intact');
  assert.deepEqual(await menu('toggle'), { changed: true });
  await waitFor(async () => !(await reader()));
  assert.deepEqual(await menu('pin'), { site: '127.0.0.1', reading: false, pinned: false });
  await visit('/pinned-original');
  await sleep(1100);
  assert.ok(!(await reader()));
  assert.deepEqual(await menu('clear'), { site: '127.0.0.1', reading: false, pinned: null });
  await visit('/restored');
  const restored = await reading();
  console.log('OK menu pins original and clearing restores automatic reading');

  // Firefox runs the new version in open tabs at once, over whatever the old one left.
  await toolbar(true);
  await evaluate(tool, 'setTimeout(() => chrome.runtime.reload(), 50); true');
  await waitFor(async () => !(await tree()).some((t) => t.context === tool));
  await waitFor(async () => (await readers()).length === 1 && (await reader()) !== restored);
  const fresh = await reading();
  tool = await extensionTab(fresh);
  await toolbar(true);
  await escape();
  await waitFor(async () => !(await reader()));
  assert.notEqual(await evaluate(tab, 'getComputedStyle(document.documentElement).overflow'), 'hidden');
  await toolbar(false);
  await evaluate(tab, 'history.pushState(null, "", "/feed/next"); true');
  await reading();
  assert.deepEqual(errors, []);
  console.log('OK reload with reader open leaves one reader, then same-document navigation');
} finally {
  server.close();
  if (firefox.exitCode === null) await send('browser.close').catch(() => firefox.kill());
  await exited;
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
