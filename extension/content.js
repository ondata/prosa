import { extract, wall } from '../src/extract.ts';

// Top frame only. Keep the site and its scroll position intact under a native modal dialog.
// The closed shadow root protects the controls from the site's CSS. The article itself lives
// in a separate extension document with its own CSP and the same sanitiser as Android.
const readerUrl = chrome.runtime.getURL('reader.html');
const siteKey = 'manual:' + location.hostname.replace(/^www\./, '');
const page = () => location.href.split('#')[0];
let current = page();
let dismissed = false;
let active;
let revision = 0;
let retry;
let checkWall;

// Report the visible dialog, not the automatic-reading preference or a pending extraction.
function updateToolbar() {
  void chrome.runtime.sendMessage({ reading: active?.dialog.open === true }).catch(() => {});
}
window.addEventListener('pageshow', (event) => {
  if (event.persisted) updateToolbar();
});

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
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'Prosa');
  dialog.style.cssText = 'position:fixed;inset:0;margin:0;padding:0;border:0;width:100%;height:100%;max-width:none;max-height:none;overflow:hidden';
  dialog.addEventListener('cancel', original);
  const frame = document.createElement('iframe');
  frame.title = 'Prosa';
  frame.style.cssText = 'border:0;width:100%;height:100%;display:block';
  frame.src = readerUrl;
  const { port1: port, port2 } = new MessageChannel();
  const timeout = setTimeout(close, 5000);
  const observer = new MutationObserver(() => {
    if (!host.isConnected) close();
  });
  const lock = new CSSStyleSheet();
  lock.replaceSync('html { overflow: hidden !important; }');
  active = { dialog, host, port, timeout, observer, lock };
  // Only this frame receives the private port. No window messages from the site can change preferences.
  frame.addEventListener('load', () => {
    frame.contentWindow.postMessage({ article, prefs: settings.appearance, auto: !settings[siteKey] },
      new URL(readerUrl).origin, [port2]);
  }, { once: true });
  port.onmessage = ({ data }) => {
    if (active?.port !== port) return;
    if (data === 'ready') {
      clearTimeout(timeout);
      if (page() !== current || wall() || !host.isConnected) return close();
      dialog.showModal();
      document.adoptedStyleSheets.push(lock);
      frame.focus();
      updateToolbar();
    } else if (data === 'close') original();
    else if (data === 'manual') {
      void chrome.storage.local.set({ [siteKey]: true });
      original();
    } else if (data === 'auto') void chrome.storage.local.remove(siteKey);
    else if (data?.appearance) void chrome.storage.local.set({ appearance: data.appearance });
  };
  dialog.append(frame);
  root.append(dialog);
  document.documentElement.append(host);
  observer.observe(document.documentElement, { childList: true });
  // Some sites ask for a decision only after displaying the text.
  let checks = 16;
  const check = () => {
    if (wall()) return close();
    if (--checks) checkWall = setTimeout(check, 500);
  };
  checkWall = setTimeout(check, 500);
}

async function read(manual = false, attempt = 0) {
  const token = ++revision;
  const settings = await chrome.storage.local.get([siteKey, 'appearance']);
  if (token !== revision || active || current !== page()) return;
  if (!manual && (dismissed || settings[siteKey] || document.querySelector('dialog:modal, :focus:is(input, textarea, select, [contenteditable])'))) return;
  // Read the current document, including on AMP. Never follow a canonical URL supplied by a site.
  const article = extract(true);
  if (article && article !== 'loading' && article.content) {
    show(article, settings);
    return;
  }
  // Give late articles a second chance, but never interrupt someone already using the page.
  if (!manual && attempt < 2 && !wall() && !navigator.userActivation.hasBeenActive) {
    retry = setTimeout(() => {
      if (!navigator.userActivation.hasBeenActive) void read(false, attempt + 1);
    }, attempt ? 2500 : 800);
  }
}

chrome.runtime.onMessage.addListener((message) => {
  if (message !== 'toggle') return;
  if (active) return original();
  clearTimeout(retry);
  void read(true);
});

// Same-document navigation can replace the article without reloading the tab. Ignore note fragments.
function navigate() {
  if (page() === current) return;
  close();
  current = page();
  dismissed = false;
  retry = setTimeout(() => read(), 400);
}
window.navigation?.addEventListener('currententrychange', navigate);
window.addEventListener('popstate', navigate);
if (document.contentType === 'text/html') void read();
