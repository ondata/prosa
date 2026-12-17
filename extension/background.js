// Chrome owns each tab's badge. A sleeping worker needs no copy of the active tabs.
chrome.runtime.onMessage.addListener((message, sender) => {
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

// The toolbar is also the way back into reading on a site excluded from automatic reading.
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.tabs.sendMessage(tab.id, 'toggle', { frameId: 0 });
  } catch {
    // Internal pages, tabs opened before installation and sites without access have no content script.
    await chrome.action.setTitle({ tabId: tab.id, title: chrome.i18n.getMessage('unavailable') });
  }
});
