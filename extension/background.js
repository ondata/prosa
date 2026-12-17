// The toolbar is also the way back into reading on a site excluded from automatic reading.
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.tabs.sendMessage(tab.id, 'toggle', { frameId: 0 });
  } catch {
    // Internal pages, tabs opened before installation and sites without access have no content script.
    await chrome.action.setTitle({ tabId: tab.id, title: chrome.i18n.getMessage('unavailable') });
  }
});
