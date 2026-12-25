// Chess Lookback, background part. Copyright (C) 2026 Chess Lookback authors. Licence: GPL-3.0-or-later, see LICENSE.
//
// It opens the app when you click the toolbar button, and once after you install it.
// If you turn on "Review button on Chess.com" in the app, it also puts card.js on www.chess.com and opens the app when
// you click that card. Without your permission for www.chess.com it cannot see any website.

const SITE = 'https://www.chess.com', ACCESS = { origins: [SITE + '/*'] };
const CARD = { id: 'card', matches: ACCESS.origins, js: ['card.js'], runAt: 'document_idle' };

// ref: the game to review, if the card asked for one. card: the tab that the card is in.
async function openApp(ref, card) {
  const query = 'app.html?' + (ref ? new URLSearchParams([['game', `${ref.kind}-${ref.id}`], ['over', ref.over], ...ref.names.map(n => ['name', n])]) : 'icon');
  const open = (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).find(c => (c.documentUrl || '').includes('/app.html'));
  if (!open) { await chrome.tabs.create({ url: query, ...(card ? { windowId: card.windowId, index: card.index + 1, openerTabId: card.id } : {}) }); return; }
  const tab = await chrome.tabs.update(open.tabId, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
  const heard = await chrome.runtime.sendMessage(ref ? { type: 'game', ref } : { type: 'arrive' }).catch(() => null);   // the page looks for the game
  if (!heard && ref) await chrome.tabs.update(open.tabId, { url: query });
}

// puts the card on Chess.com's pages if you allowed it, and takes it away if you did not
async function setUp(now) {
  const on = await chrome.permissions.contains(ACCESS), [have] = await chrome.scripting.getRegisteredContentScripts({ ids: [CARD.id] });
  if (on && !have) await chrome.scripting.registerContentScripts([CARD]);
  if (!on && have) await chrome.scripting.unregisterContentScripts({ ids: [CARD.id] });
  if (on && now) for (const t of await chrome.tabs.query({ url: ACCESS.origins })) chrome.scripting.executeScript({ target: { tabId: t.id }, files: CARD.js }).catch(() => { });   // pages that are already open
}
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => { });   // the card has no access to the settings
let last = Promise.resolve(); const inTurn = f => { last = last.then(f).catch(() => { }); return last; };   // one after the other

const cleanGame = g => {
  if (!g || typeof g !== 'object' || !/^\d{1,15}$/.test(g.id)) return null;
  return { kind: g.kind === 'daily' ? 'daily' : 'live', id: String(g.id), names: (Array.isArray(g.names) ? g.names : []).filter(n => typeof n === 'string' && /^[\w-]{1,50}$/.test(n)).slice(0, 2), over: Number.isInteger(g.over) && g.over > 0 && g.over < 1e11 ? g.over : 0 };
};
chrome.runtime.onMessage.addListener((m, from, answer) => {
  if (from.id !== chrome.runtime.id || from.origin !== SITE || !from.tab || from.frameId || !m) return;   // only the card on www.chess.com may ask for something
  if (m.type === 'offer') { Promise.all([chrome.permissions.contains(ACCESS), chrome.storage.local.get({ auto: false })]).then(([on, s]) => answer({ on, auto: s.auto === true }), () => answer(null)); return true; }
  if (m.type === 'auto') chrome.storage.local.set({ auto: m.on === true });
  if (m.type === 'review') { const g = cleanGame(m.game); if (g) inTurn(() => openApp(g, from.tab)); }
});

chrome.action.onClicked.addListener(() => openApp());
chrome.permissions.onAdded.addListener(() => inTurn(() => setUp(true)));
chrome.permissions.onRemoved.addListener(() => inTurn(() => setUp()));
chrome.runtime.onStartup.addListener(() => inTurn(() => setUp()));
chrome.runtime.onInstalled.addListener(d => {
  inTurn(() => setUp(true));
  if (d.reason === 'install' || (d.reason === 'update' && /^1\.0\./.test(d.previousVersion))) openApp();   // after an update from 1.0 too, because the button on Chess.com is new
});
