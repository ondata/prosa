// Chrome owns each tab's badge. A sleeping worker needs no copy of the active tabs.
const reader = chrome.runtime.getURL('reader.html');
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
