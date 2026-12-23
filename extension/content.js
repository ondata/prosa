import { extract, wall } from '../src/extract.ts';
import { framedArticle, mayBeArticle } from '../src/reader.ts';

// Top frame only. Keep the site and its scroll position intact under a native modal dialog.
// The closed shadow root protects the controls from the site's CSS. The article itself lives
// in a separate extension document with its own CSP and the same sanitiser as Android.
const readerUrl = chrome.runtime.getURL('reader.html');
const popupUrl = chrome.runtime.getURL('popup.html');
const events = new AbortController();
const { signal } = events;
const site = location.hostname.replace(/^www\./, '');
// Keep existing preferences. true pins the original, false pins reading, no key follows the default.
const siteKey = 'manual:' + site;
const page = () => location.href.split('#')[0];
let current = page();
// Back or Forward to this page: the reader returns to where the person stopped reading.
let returned = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
let dismissed = false;
let active;
let revision = 0;
let retry;
let checkWall;
const locked = 'html { overflow: hidden !important; }';

// Firefox runs a new version in tabs already open and drops the old script without letting it
// clean up. Remove the reader and scroll lock an earlier version left before reading again.
for (const old of document.querySelectorAll('prosa-reader')) old.remove();
document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet.cssRules[0]?.cssText !== locked);

// Updating an unpacked extension revokes the old script's APIs, but leaves its DOM
// listeners and timers alive. Release the original page on the next event.
function retire() {
  if (signal.aborted) return;
  events.abort();
  close();
}

function connected() {
  if (signal.aborted) return false;
  try {
    if (chrome.runtime?.id) return true;
  } catch (error) {
    if (!invalidated(error)) throw error;
  }
  retire();
  return false;
}

function invalidated(error) {
  return error?.message?.includes('Extension context invalidated');
}

// An API call can also fail during reload, either before or after it returns a promise.
async function withExtension(call) {
  if (!connected()) return;
  try {
    return await call();
  } catch (error) {
    if (invalidated(error)) retire();
    else if (connected()) console.error(error);
  }
}

// Report the visible dialog, not the automatic-reading preference or a pending extraction.
function updateToolbar() {
  if (!signal.aborted) void withExtension(() => chrome.runtime.sendMessage({ reading: active?.dialog.open === true }));
}
window.addEventListener('pageshow', (event) => {
  if (event.persisted) updateToolbar();
}, { signal });
document.addEventListener('visibilitychange', connected, { signal });

function close() {
  clearTimeout(retry);
  clearTimeout(checkWall);
  revision++;
  if (!active) return;
  const { dialog, host, port, timeout, observer, lock } = active;
  observer.disconnect();
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== lock);
  active = undefined;
  clearTimeout(timeout);
  port.close();
  dialog.close();
  host.remove();
  updateToolbar();
}

function original() {
  dismissed = true;
  close();
}

function show(article, settings) {
  const host = document.createElement('prosa-reader');
  const root = host.attachShadow({ mode: 'closed' });
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'Prosa');
  dialog.style.cssText = 'position:fixed;inset:0;margin:0;padding:0;border:0;width:100%;height:100%;max-width:none;max-height:none;overflow:hidden';
  dialog.addEventListener('cancel', original);
  const frame = document.createElement('iframe');
  frame.title = 'Prosa';
  frame.allow = 'web-share';
  frame.style.cssText = 'border:0;width:100%;height:100%;display:block';
  frame.src = readerUrl;
  const { port1: port, port2 } = new MessageChannel();
  const timeout = setTimeout(close, 5000);
  const observer = new MutationObserver(() => {
    if (!host.isConnected) close();
  });
  const lock = new CSSStyleSheet();
  // Printing from the browser's menu prints the tab: show the original alone, not one screen of the reader.
  lock.replaceSync(locked + ' @media print { prosa-reader { display: none !important; } }');
  active = { dialog, host, port, timeout, observer, lock };
  // Only this frame receives the private port. No window messages from the site can change preferences.
  frame.addEventListener('load', () => {
    frame.contentWindow.postMessage({ article, prefs: settings.appearance, auto: !settings[siteKey], back: returned },
      new URL(readerUrl).origin, [port2]);
  }, { once: true });
  port.onmessage = ({ data }) => {
    if (active?.port !== port || !connected()) return;
    if (data === 'ready') {
      clearTimeout(timeout);
      if (page() !== current || wall() || !host.isConnected) return close();
      dialog.showModal();
      document.adoptedStyleSheets.push(lock);
      frame.focus();
      port.postMessage({ shown: true });
      updateToolbar();
    } else if (data === 'close') original();
    else if (data === 'manual') {
      void withExtension(() => chrome.storage.local.set({ [siteKey]: true }));
      original();
    } else if (data === 'auto') void withExtension(() => chrome.storage.local.set({ [siteKey]: false }));
    else if (data?.appearance) void withExtension(() => chrome.storage.local.set({ appearance: data.appearance }));
  };
  dialog.append(frame);
  root.append(dialog);
  document.documentElement.append(host);
  observer.observe(document.documentElement, { childList: true });
  // Some sites ask for a decision only after displaying the text.
  let checks = 16;
  const check = () => {
    if (!connected()) return;
    if (wall()) return close();
    if (--checks) checkWall = setTimeout(check, 500);
  };
  checkWall = setTimeout(check, 500);
}

// A page that only frames its article, at the same site: read the framed document where it is, already loaded.
function framed() {
  if (mayBeArticle(document) || wall() || !framedArticle(document)) return null;
  return extract(true, document.querySelector('iframe').contentDocument);
}

async function read(manual = false, attempt = 0) {
  const token = ++revision;
  const settings = await withExtension(() => chrome.storage.local.get([siteKey, 'appearance']));
  if (!settings || !connected()) return;
  if (token !== revision || active || current !== page()) return;
  if (!manual && (dismissed || settings[siteKey] || document.querySelector('dialog:modal, :focus:is(input, textarea, select, [contenteditable])'))) return;
  // Read the current document, including on AMP. Never follow a canonical URL supplied by a site.
  const article = extract(true) ?? framed();
  if (article && article !== 'loading' && article.content) {
    show(article, settings);
    return true;
  }
  // Give late articles a second chance, but never interrupt someone already using the page.
  if (!manual && attempt < 2 && !wall() && !navigator.userActivation.hasBeenActive) {
    retry = setTimeout(() => {
      if (!navigator.userActivation.hasBeenActive) void read(false, attempt + 1);
    }, attempt ? 2500 : 800);
  }
}

// A preference applies on the next visit. Keep Aa in sync across tabs without changing their view.
chrome.storage.local.onChanged.addListener((changes) => {
  if (changes[siteKey]) active?.port.postMessage({ auto: !changes[siteKey].newValue });
});

async function menu(message) {
  const reading = active?.dialog.open === true;
  // A late article or navigation may have changed what the person saw when opening the menu.
  if (message.site === site && message.reading === reading) {
    if (message.action === 'toggle') {
      if (reading) original();
      else if (!active) {
        clearTimeout(retry);
        if (!await read(true)) return { noArticle: true };
      }
      return { changed: true };
    }
    if (message.action === 'pin') {
      if (!reading) original(); // cancel any pending automatic attempt on this page
      await chrome.storage.local.set({ [siteKey]: !reading });
    }
    if (message.action === 'clear') await chrome.storage.local.remove(siteKey);
  }
  const value = (await chrome.storage.local.get(siteKey))[siteKey];
  return { site, reading: active?.dialog.open === true, pinned: value == null ? null : !value };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.url !== popupUrl || !connected()) return;
  // The popup or extension may disappear while a preference is being saved.
  void withExtension(async () => {
    const result = await withExtension(() => menu(message));
    if (connected()) respond(result ?? null);
  });
  return true;
});

// Same-document navigation can replace the article without reloading the tab. Ignore note fragments.
function navigate(event) {
  if (!connected() || page() === current) return;
  close();
  current = page();
  returned = event.navigationType === 'traverse' || event.type === 'popstate';
  dismissed = false;
  retry = setTimeout(() => read(), 400);
}
window.navigation?.addEventListener('currententrychange', navigate, { signal });
window.addEventListener('popstate', navigate, { signal });
if (document.contentType === 'text/html') void read();
