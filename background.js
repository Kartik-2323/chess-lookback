// Chess Lookback, background part. Copyright (C) 2026 Chess Lookback authors. Licence: GPL-3.0-or-later, see LICENSE.
//
// It does one thing: it opens the app when you click the toolbar button, and once after you install it.
// It asks for no permissions. It never runs on any website and cannot see which sites you visit.

async function openApp() {
  const [open] = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
  if (!open) { await chrome.tabs.create({ url: 'app.html?icon' }); return; }
  const tab = await chrome.tabs.update(open.tabId, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
  chrome.runtime.sendMessage({ type: 'arrive' }).catch(() => { });   // the page looks for a game that has just finished
}

chrome.action.onClicked.addListener(openApp);
chrome.runtime.onInstalled.addListener(d => { if (d.reason === 'install') openApp(); });
