// Run after npm run extension. Use a disposable Chrome profile and only local test pages.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { markdown, origin, server, share } from './extension-pages.mjs';

const profile = mkdtempSync(join(tmpdir(), 'prosa-extension-'));
// DevTools' own download folder would ignore the name the extension asks for.
mkdirSync(join(profile, 'Default'));
writeFileSync(join(profile, 'Default/Preferences'), JSON.stringify({ download: { default_directory: profile } }));
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
  '--no-first-run', '--disable-background-networking', '--user-data-dir=' + profile, 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true });
const exited = new Promise((done) => chrome.once('exit', done));
let next = 0;
const pending = new Map();
const exceptions = [];
let buffer = '';
chrome.stdio[4].setEncoding('utf8').on('data', (data) => {
  const parts = (buffer + data).split('\0');
  buffer = parts.pop();
  for (const part of parts) {
    const msg = JSON.parse(part);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      exceptions.push(msg.params.args.map((arg) => arg.description ?? arg.value).join(' '));
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const error = msg.params.exceptionDetails;
      exceptions.push(error.exception?.description ?? error.text);
    }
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
async function evaluate(sessionId, expression, userGesture = false) {
  const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture }, sessionId);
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
  const installedVersion = JSON.parse(readFileSync('extension/dist/manifest.json', 'utf8'));
  assert.deepEqual(installedVersion.content_scripts[0].js, ['content-' + installedVersion.version + '.js']);
  const reader = async () => (await targets()).find((t) => t.url === 'chrome-extension://' + id + '/reader.html');
  const tab = await attach((await send('Target.createTarget', { url: 'about:blank' })).targetId);
  async function visit(path) {
    await send('Page.navigate', { url: origin + path }, tab);
    await waitFor(() => evaluate(tab, 'location.pathname + location.search === ' + JSON.stringify(path) + ' && document.readyState === "complete"'));
  }
  async function reading(count = 12) {
    const view = await attach((await waitFor(reader)).targetId);
    await waitFor(() => evaluate(view, 'document.querySelector("main h1")?.textContent === "Leggere il paesaggio"'));
    assert.equal(await evaluate(view, 'document.querySelectorAll("main article p").length'), count);
    return view;
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, tab);
  await visit('/article');
  const first = await reading(60);
  const workerTarget = await waitFor(async () => (await targets()).find((t) =>
    t.url === 'chrome-extension://' + id + '/background.js'));
  const worker = await attach(workerTarget.targetId);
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
  await sleep(180);
  if (process.env.PROSA_SCREENSHOT) writeFileSync(process.env.PROSA_SCREENSHOT + '-progress.png',
    Buffer.from((await send('Page.captureScreenshot', {}, tab)).data, 'base64'));
  await inReader('document.querySelector("#to-top").click()');
  await waitFor(async () => await fraction() === 0);
  assert.equal(await arrow(), false);
  assert.equal(await inReader('document.activeElement.tagName'), 'H1');
  await scroll(2000);
  await scroll(1900);
  assert.equal(await arrow(), true);
  await scroll(300);
  assert.equal(await arrow(), false);
  console.log('OK reading progress, direction thresholds, back to top and title focus');
  const counting = 'window.printed = 0; addEventListener("beforeprint", () => window.printed++); true';
  await inReader(counting);
  await evaluate(tab, counting);
  for (const type of ['rawKeyDown', 'keyUp']) {
    await send('Input.dispatchKeyEvent', { type, key: 'p', code: 'KeyP', windowsVirtualKeyCode: 80, modifiers: 2 }, tab);
  }
  await waitFor(() => inReader('window.printed === 1'));
  assert.equal(await evaluate(tab, 'window.printed'), 0);
  await send('Emulation.setEmulatedMedia', { media: 'print' }, tab);
  assert.equal(await evaluate(tab, 'getComputedStyle(document.querySelector("prosa-reader")).display'), 'none');
  await send('Emulation.setEmulatedMedia', { media: '' }, tab);
  console.log('OK Ctrl+P prints the article, and printing the tab leaves the reader out');
  // Esc closes the open menu alone, not the reader, and the focus goes back to its button.
  await waitFor(() => inReader('document.querySelector("#more").offsetHeight > 0')); // the header is back after the print check
  await evaluate(first, 'document.querySelector("#more").focus(); document.querySelector("#more").click(); true');
  const opened = JSON.parse(await waitFor(() => inReader('(() => { const menu = document.querySelector("#actions"); if (!menu.matches(":popover-open")) return ""; ' +
    'const box = menu.getBoundingClientRect(), button = document.querySelector("#more").getBoundingClientRect(); ' +
    'return JSON.stringify({ gap: box.top - button.bottom, side: box.right - button.right }); })()')));
  assert.ok(Math.abs(opened.gap - 8) < 1 && Math.abs(opened.side) < 1, JSON.stringify(opened));
  if (process.env.PROSA_SCREENSHOT) writeFileSync(process.env.PROSA_SCREENSHOT + '-menu.png',
    Buffer.from((await send('Page.captureScreenshot', {}, tab)).data, 'base64'));
  for (const type of ['rawKeyDown', 'keyUp']) {
    await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, tab);
  }
  await waitFor(() => inReader('!document.querySelector("#actions").matches(":popover-open")'));
  assert.equal(await inReader('document.activeElement.id'), 'more');
  assert.ok(await reader());
  await evaluate(first, 'document.querySelector("#options").click(); document.querySelector("#larger").click()');
  await waitFor(async () => Math.abs(await fraction() - await inReader('scrollY / (document.documentElement.scrollHeight - innerHeight)')) < 0.001);
  // Removing the focused frame can beat Chrome's acknowledgement of the Escape key.
  const closed = waitFor(async () => !(await reader()));
  await Promise.race([closed, send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, tab)]);
  await closed;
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
  const click = (view, button) => evaluate(view, 'document.querySelector("' + button + '").click(); true', true);
  const linked = await reading(13);
  await share(linked, '/links', { evaluate, click, waitFor });
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 600, deviceScaleFactor: 1, mobile: false }, tab);
  await waitFor(() => evaluate(linked, 'innerWidth === 320 && document.documentElement.scrollWidth <= innerWidth && ' +
    'parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) > document.querySelector("header").offsetHeight'));
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, tab);
  console.log('OK in a narrow window the header wraps, and a jump in the article stops below it');
  await markdown(linked, { evaluate, click, waitFor, background: 'globalThis', outside: worker, downloads: profile });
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
  async function popup() {
    // Chrome may still be closing the previous popup when the reader becomes visible.
    await waitFor(() => evaluate(worker, 'chrome.action.openPopup().then(() => true, () => false)'));
    const target = await waitFor(async () => (await targets()).find((t) =>
      t.url === 'chrome-extension://' + id + '/popup.html'));
    const session = await attach(target.targetId);
    await waitFor(() => evaluate(session, 'document.querySelector("#site")?.textContent === "127.0.0.1"'));
    const home = await evaluate(session, 'document.querySelector("#home").href');
    const lang = await evaluate(session, 'document.documentElement.lang');
    assert.equal(home, 'https://ondata.github.io/prosa/' + (lang === 'it' ? 'it/' : ''));
    assert.equal(await evaluate(session, 'document.querySelector("#home").target'), '_blank');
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

  // Open tabs can retain their old content script after an extension reload.
  await toolbar(true);
  await send('Runtime.enable', {}, tab);
  // A second tab stays on the original while an extraction retry and address change are pending.
  const feed = await attach((await send('Target.createTarget', { url: 'about:blank' })).targetId);
  await send('Runtime.enable', {}, feed);
  await send('Page.navigate', { url: origin + '/' }, feed);
  await waitFor(() => evaluate(feed, 'location.pathname === "/" && document.readyState === "complete"'));
  await sleep(150);
  await evaluate(feed, 'history.replaceState(null, "", "/feed/first")');
  await evaluate(worker, 'setTimeout(() => chrome.runtime.reload(), 50); true');
  await waitFor(async () => !(await targets()).some((t) => t.targetId === workerTarget.targetId));
  await evaluate(tab, 'history.pushState(null, "", "/feed/next")');
  await sleep(850);
  for (const item of ['second', 'third', 'fourth']) {
    await evaluate(feed, 'history.pushState(null, "", "/feed/' + item + '")');
    await sleep(500);
  }
  await evaluate(feed, 'history.back()');
  await sleep(550);
  assert.deepEqual(exceptions, []);
  assert.notEqual(await evaluate(tab, 'getComputedStyle(document.documentElement).overflow'), 'hidden');
  assert.equal(await evaluate(feed, 'location.pathname'), '/feed/third');
  assert.equal(await evaluate(feed, 'document.querySelectorAll("article p").length'), 12);
  console.log('OK reload with reader open, pending attempt and repeated feed navigation');
  // Headless Chrome can leave a CDP-loaded extension disabled after runtime.reload().
  // Only in that case, reinstall the test copy in this disposable profile.
  const installed = (await send('Extensions.getExtensions')).extensions.find((e) => e.id === id);
  if (!installed?.enabled) {
    if (installed) await send('Extensions.uninstall', { id });
    const fresh = await send('Extensions.loadUnpacked', { path: resolve('extension/dist') });
    assert.equal(fresh.id, id);
  }
  await visit('/fresh');
  await reading();
  console.log('OK extension reload, same-document navigation and fresh page');

} finally {
  server.close();
  if (chrome.exitCode === null) await send('Browser.close').catch(() => chrome.kill());
  await exited;
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
