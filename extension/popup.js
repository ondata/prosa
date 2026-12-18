const it = chrome.i18n.getUILanguage().startsWith('it');
document.documentElement.lang = it ? 'it' : 'en';
const text = it ? {
  reading: 'Lettura', original: 'Originale', open: 'Apri in lettura', close: 'Mostra originale',
  pinReading: 'Fissa la lettura per questo sito', pinOriginal: 'Fissa l’originale per questo sito',
  automatic: 'Nessuna preferenza · Lettura automatica', alwaysRead: 'Preferenza salvata · Lettura',
  alwaysOriginal: 'Preferenza salvata · Originale', clear: 'Rimuovi preferenza',
  noArticle: 'Prosa non ha trovato un articolo leggibile in questa pagina.',
} : {
  reading: 'Reading', original: 'Original', open: 'Open in reading mode', close: 'Show original',
  pinReading: 'Always read articles on this site', pinOriginal: 'Always show the original on this site',
  automatic: 'No preference · Automatic reading', alwaysRead: 'Saved preference · Reading',
  alwaysOriginal: 'Saved preference · Original', clear: 'Clear preference',
  noArticle: 'Prosa could not find a readable article on this page.',
};
const byId = (id) => document.getElementById(id);
const home = byId('home');
if (it) {
  home.href = 'https://ondata.github.io/prosa/it/';
  home.querySelector('span').textContent = 'Sito di Prosa';
}
home.title = it ? 'Apri in una nuova scheda' : 'Open in a new tab';
const section = document.querySelector('section');
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
let state;
let busy = false;

async function send(action) {
  if (busy) return;
  busy = true;
  try {
    const result = await chrome.tabs.sendMessage(tab.id,
      { action, site: state?.site, reading: state?.reading }, { frameId: 0 });
    if (result.changed) return window.close();
    if (result.noArticle) {
      byId('notice').textContent = text.noArticle;
      byId('notice').hidden = false;
      return;
    }
    state = result;
    const { site, reading, pinned } = state;
    byId('mode').textContent = reading ? text.reading : text.original;
    byId('toggle').textContent = reading ? text.close : text.open;
    byId('site').textContent = site;
    byId('preference').textContent = pinned === null ? text.automatic : pinned ? text.alwaysRead : text.alwaysOriginal;
    byId('pin').textContent = reading ? text.pinReading : text.pinOriginal;
    byId('pin').hidden = pinned === reading;
    byId('clear').textContent = text.clear;
    byId('clear').hidden = pinned === null;
    byId('notice').hidden = true;
    byId('toggle').hidden = section.hidden = false;
    if (action === 'pin' || action === 'clear') byId(pinned === reading ? 'clear' : 'pin').focus();
  } catch {
    // Internal pages, tabs opened before installation and sites without access have no content script.
    byId('toggle').hidden = section.hidden = true;
    byId('mode').textContent = '';
    byId('notice').textContent = chrome.i18n.getMessage('unavailable');
    byId('notice').hidden = false;
  } finally {
    busy = false;
  }
}
for (const action of ['toggle', 'pin', 'clear']) byId(action).onclick = () => send(action);
void send('state');
