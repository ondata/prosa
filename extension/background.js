// Chrome owns each tab's badge. A sleeping worker needs no copy of the active tabs.
const reader = chrome.runtime.getURL('reader.html');
// "Save as Markdown": the browser's own Save as window, to choose the folder and the name. Closing it is not a failure.
// Chrome's worker cannot make blob addresses, and Firefox refuses to download data ones.
async function save({ text, name }) {
  const url = URL.createObjectURL ? URL.createObjectURL(new Blob([text], { type: 'text/markdown' }))
    : 'data:text/markdown;charset=utf-8,' + encodeURIComponent(text);
  try {
    const id = await chrome.downloads.download({ url, filename: name, saveAs: true });
    if (url.startsWith('blob:')) void release(id, url);
    return true;
  } catch (error) {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    return /cancel/i.test(error.message);
  }
}

// The browser reads a blob until its file is written: let go of the article only then.
async function release(id, url) {
  const done = (change) => {
    if (change.id !== id || !change.state || change.state.current === 'in_progress') return;
    chrome.downloads.onChanged.removeListener(done);
    URL.revokeObjectURL(url);
  };
  chrome.downloads.onChanged.addListener(done);
  // A short file can be finished before anyone listens.
  const [download] = await chrome.downloads.search({ id });
  done({ id, state: { current: download?.state ?? 'complete' } });
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  // As on Android (readerScroll): how far each article was read, in memory for the browser session. Firefox gives
  // the reader's frame no session storage of its own.
  if (sender.url === reader && typeof message?.place === 'string') {
    const key = 'scroll:' + message.place;
    if (Number.isFinite(message.scroll)) void chrome.storage.session.set({ [key]: message.scroll });
    else {
      void chrome.storage.session.get(key).then((saved) => respond(saved[key] ?? 0));
      return true;
    }
    return;
  }
  if (sender.url === reader && typeof message?.save?.text === 'string' && typeof message.save.name === 'string') {
    void save(message.save).then(respond);
    return true;
  }
  const tabId = sender.tab?.id;
  if (tabId == null || sender.frameId !== 0 || typeof message?.reading !== 'boolean') return;
  const { reading } = message;
  const title = chrome.i18n.getMessage(reading ? 'reading' : 'toggle');
  // The tab can close between the notification and Chrome updating the toolbar.
  void Promise.all([
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#8FD0C5' }),
    chrome.action.setBadgeTextColor({ tabId, color: '#0E2B27' }),
    chrome.action.setBadgeText({ tabId, text: reading ? 'ON' : '' }),
    chrome.action.setTitle({ tabId, title }),
  ]).catch(() => {});
});
