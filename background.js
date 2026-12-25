// Chess Lookback, background part. Copyright (C) 2026 Chess Lookback authors. Licence: GPL-3.0-or-later, see LICENSE.
//
// It opens the app when you click the toolbar button or the popup on Chess.com, and once after you install it.
// The popup is card.js. It runs on www.chess.com from the start, and "Turn it off" in the app stops it.
// Chess Lookback has no access to any other website.

const SITE = 'https://www.chess.com', ACCESS = { origins: [SITE + '/*'] };

// ref: the game to review, if the popup asked for one. card: the tab that the popup is in.
async function openApp(ref, card) {
  const query = 'app.html?' + (ref ? new URLSearchParams([['game', `${ref.kind}-${ref.id}`], ['over', ref.over], ...ref.names.map(n => ['name', n])]) : 'icon');
  const open = (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).find(c => (c.documentUrl || '').includes('/app.html'));
  if (!open) { await chrome.tabs.create({ url: query, ...(card ? { windowId: card.windowId, index: card.index + 1, openerTabId: card.id } : {}) }); return; }
  const tab = await chrome.tabs.update(open.tabId, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
  const heard = await chrome.runtime.sendMessage(ref ? { type: 'game', ref } : { type: 'arrive' }).catch(() => null);   // the page looks for the game
  if (!heard && ref) await chrome.tabs.update(open.tabId, { url: query });
}

const isOn = async () => (await chrome.storage.local.get({ card: true })).card !== false && chrome.permissions.contains(ACCESS);
// pages of Chess.com that are already open get the popup without a reload, and lose it when you turn it off
async function openPages() {
  const on = await isOn();
  for (const t of await chrome.tabs.query({ url: ACCESS.origins })) (on ? chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['card.js'] }) : chrome.tabs.sendMessage(t.id, { type: 'off' })).catch(() => { });
}
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => { });   // card.js has no access to the settings
let last = Promise.resolve(); const inTurn = f => { last = last.then(f).catch(() => { }); return last; };   // one after the other

const cleanGame = g => {
  if (!g || typeof g !== 'object' || !/^\d{1,15}$/.test(g.id)) return null;
  return { kind: g.kind === 'daily' ? 'daily' : 'live', id: String(g.id), names: (Array.isArray(g.names) ? g.names : []).filter(n => typeof n === 'string' && /^[\w-]{1,50}$/.test(n)).slice(0, 2), over: Number.isInteger(g.over) && g.over > 0 && g.over < 1e11 ? g.over : 0 };
};
chrome.runtime.onMessage.addListener((m, from, answer) => {
  if (from.id !== chrome.runtime.id || from.origin !== SITE || !from.tab || from.frameId || !m) return;   // only card.js on www.chess.com may ask for something
  if (m.type === 'offer') { Promise.all([isOn(), chrome.storage.local.get({ auto: false })]).then(([on, s]) => answer({ on, auto: s.auto === true }), () => answer(null)); return true; }
  if (m.type === 'auto') chrome.storage.local.set({ auto: m.on === true });
  if (m.type === 'review') { const g = cleanGame(m.game); if (g) inTurn(() => openApp(g, from.tab)); }
});

chrome.action.onClicked.addListener(() => openApp());
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.card) inTurn(openPages); });
chrome.permissions.onAdded.addListener(() => inTurn(openPages));
chrome.runtime.onInstalled.addListener(d => {
  inTurn(openPages);
  if (d.reason === 'install' || (d.reason === 'update' && /^1\.[01]\./.test(d.previousVersion))) openApp();   // after an update from 1.0 or 1.1 too, because the popup was missing or off there
});
