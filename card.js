// Chess Lookback, the review popup on Chess.com. Copyright (C) 2026 Chess Lookback authors. Licence: GPL-3.0-or-later, see LICENSE.
//
// It runs only on www.chess.com, and it stops when you turn it off in the app.
// During a game it changes nothing. Once a second it looks whether Chess.com itself shows a result,
// and only then it offers the review. It takes two things from the page: the number of the game and the names
// of the two players. There is no engine here. The moves come from Chess.com's public data
// service, which only has finished games, and they are reviewed on the extension's own page.
(() => {
  // Chess.com's own signs that a game is over: the result line below the moves or, if the moves are not on the screen, its window with the result
  const isOver = () => {
    if (document.querySelector('.result-row .game-result')) return true;
    const w = document.querySelector('[class*="game-over-modal-header"]');
    return !!w && !document.querySelector('.main-line-row') && !/abort/i.test(w.textContent);   // an aborted game has no result
  };
  // An opened game has both names in the title of the page. On its board they arrive seconds later, and until then it says "Opponent" and "Player".
  const names = id => {
    const t = document.title.match(/([\w-]{1,50}) \S+ ([\w-]{1,50}) - (\d+) - /);
    const all = t && t[3] === id ? [t[1], t[2]] : [...document.querySelectorAll('.player-tagline .cc-user-username-component, [data-test-element="user-tagline-username"]')].map(e => e.textContent.trim());
    return [...new Set(all)].filter(n => /^[\w-]{1,50}$/.test(n)).slice(0, 2);
  };
  const COLOURS = `:host{all:initial}
    .c{box-sizing:border-box;width:290px;padding:12px 16px 14px;border-radius:14px;display:grid;gap:10px;background:#33253f;color:#fff;box-shadow:0 8px 30px #0009;font:16px/1.4 system-ui,"Segoe UI",sans-serif}
    .h{display:flex;align-items:center;gap:8px;font-size:14px;color:#d9cfe4}.h svg{width:22px;height:22px}
    .t{font-size:17px;font-weight:700}.r{display:flex;gap:8px}
    button{flex:1;min-height:42px;padding:0 14px;border:0;border-radius:10px;background:#fff;color:#2b1f36;font:600 15px system-ui,"Segoe UI",sans-serif;cursor:pointer}
    button:hover{background:#efe6fb}button.q{background:#ffffff24;color:#fff}button.q:hover{background:#ffffff3a}
    label{display:flex;gap:8px;align-items:center;font-size:14px;color:#d9cfe4;cursor:pointer}input{width:18px;height:18px;margin:0;accent-color:#b48bea}
    button:focus-visible,input:focus-visible{outline:3px solid #c0a3f0;outline-offset:2px}`;
  const LOGO = [['#6a3fa6', 'M7 0h10a7 7 0 0 1 7 7v10a7 7 0 0 1-7 7H7a7 7 0 0 1-7-7V7a7 7 0 0 1 7-7z'],
    ['#fbf3e2', 'M5.6 3.2h2.7a.5.5 0 0 1 .5.5v1.7h1.6V3.7a.5.5 0 0 1 .5-.5h2.2a.5.5 0 0 1 .5.5v1.7h1.6V3.7a.5.5 0 0 1 .5-.5h2.7a.5.5 0 0 1 .5.5v4.4a1.3 1.3 0 0 1-1.3 1.3h-.3l.7 7.9h.5a1.1 1.1 0 0 1 1.1 1.1v1.6a.8.8 0 0 1-.8.8H5.2a.8.8 0 0 1-.8-.8v-1.6a1.1 1.1 0 0 1 1.1-1.1H6l.7-7.9h-.3a1.3 1.3 0 0 1-1.3-1.3V3.7a.5.5 0 0 1 .5-.5z'],
    ['#6a3fa6', 'M14.3 10.9v5.2a.55.55 0 0 1-.85.45l-3.9-2.6a.55.55 0 0 1 0-.9l3.9-2.6a.55.55 0 0 1 .85.45z']];

  if (globalThis.lookbackCard) globalThis.lookbackCard.stop();   // an older copy of this script, left from before an update
  let key = null, moved = false, playing = 0, over = 0, done = false, host = null, count = 0;

  const here = () => { const m = location.pathname.match(/^\/(?:[a-z]{2,3}\/)?game\/(?:(live|daily)\/)?(\d{1,15})\/?$/); return m && { kind: m[1] || 'live', id: m[2] }; };
  const hide = () => { clearInterval(count); if (host) host.remove(); host = null; };
  const stop = () => { clearInterval(timer); hide(); };

  function look() {
    if (!chrome.runtime?.id) return stop();                      // the extension was updated or removed
    const g = here(), k = g ? `${g.kind}-${g.id}` : '';
    if (k !== key) { moved = key !== null; key = k; playing = over = 0; done = false; hide(); }
    if (!g || done) return;
    if (!isOver()) { playing++; over = 0; return; }
    if (++over < 2) return;                                      // seen twice in a row, so it is not the closing window of the game before
    done = true; offer(g, playing >= (moved ? 3 : 15));
  }
  // fresh: the game ended a moment ago in front of you. Otherwise it is an older game that you opened.
  async function offer(g, fresh) {
    const k = key, over = fresh ? Math.floor(Date.now() / 1000) - 1 : 0; let s;
    try { s = await chrome.runtime.sendMessage({ type: 'offer' }); } catch (e) { return stop(); }
    if (!s || !s.on) return stop();                              // turned off in the meantime
    if (k === key) show({ ...g, over }, s.auto === true, fresh);
  }
  function review(game) { hide(); try { chrome.runtime.sendMessage({ type: 'review', game: { ...game, names: names(game.id) } }).catch(() => { }); } catch (e) { stop(); } }

  function show(game, auto, fresh) {
    hide();
    const add = (to, tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; to.append(e); return e; };
    host = document.createElement('chess-lookback-card'); host.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483000';
    const root = host.attachShadow({ mode: 'closed' }), look = new CSSStyleSheet(); look.replaceSync(COLOURS); root.adoptedStyleSheets = [look];
    const c = add(root, 'div', '', 'c'), h = add(c, 'div', '', 'h'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    c.setAttribute('role', 'region'); c.setAttribute('aria-label', 'Chess Lookback'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    for (const [fill, d] of LOGO) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('fill', fill); p.setAttribute('d', d); svg.append(p); }
    h.append(svg); add(h, 'span', 'Chess Lookback');
    const t = add(c, 'div', '', 't'), r = add(c, 'div', '', 'r'), go = add(r, 'button', 'Review'), no = add(r, 'button', 'Not now', 'q'), l = add(c, 'label'), box = add(l, 'input');
    const ask = () => { clearInterval(count); t.textContent = fresh ? 'Game over. Review it?' : 'Review this game?'; };
    t.setAttribute('role', 'status'); box.type = 'checkbox'; box.checked = auto; add(l, 'span', 'Open by itself after every game');
    // isTrusted: a real click by you, not one that the page makes up
    go.onclick = e => { if (e.isTrusted) review(game); }; no.onclick = e => { if (e.isTrusted) hide(); };
    box.onchange = e => { if (!e.isTrusted) return; chrome.runtime.sendMessage({ type: 'auto', on: box.checked }).catch(() => { }); ask(); };
    if (auto && fresh) {
      let n = 5; const say = () => { t.textContent = `Game over. Opening your review in ${n}`; }; say();
      count = setInterval(() => { if (--n > 0) say(); else review(game); }, 1000);
    } else ask();
    document.documentElement.append(host);
  }
  const timer = setInterval(look, 1000);
  globalThis.lookbackCard = { stop }; look();
  // you turned it off in the app, now or earlier
  chrome.runtime.onMessage.addListener(m => { if (m && m.type === 'off') stop(); });
  chrome.runtime.sendMessage({ type: 'offer' }).then(s => { if (s && !s.on) stop(); }, () => { });
})();
