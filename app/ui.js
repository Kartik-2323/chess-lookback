// Chess Lookback: the page. Copyright (C) 2026 Chess Lookback authors. Licence: GPL-3.0-or-later, see LICENSE.
// Core (core.js) holds the rating rules; Chess (lib/chess.js) knows the rules of the game.
const TITLE = 'Chess Lookback';
let BOOK = { names: [], pos: {} }, SAMPLE = null;   // opening names and the example game, loaded by main.js
const PIECE = img => `app/pieces/${img}.svg`;
const SOUNDS = { knock: ['knock0', 'knock1', 'knock2', 'knock3', 'knock4'], clack: ['clack0', 'clack1', 'clack2'], tok: ['tok0'], topple: ['topple0'] };

/* ================= small helpers ================= */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = x => Math.round(x * 100) + '%';
const one = x => (Math.round(x * 10) / 10).toFixed(1);
class Note extends Error { }                       // an error whose text is written for the person using the page
const told = (e, other) => (e instanceof Note ? e.message : other);
const PASTE = /Mac/.test(navigator.platform) ? 'Cmd+V' : 'Ctrl+V';
const store = {
  get(k, d) { try { const v = localStorage.getItem('cgr:' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) {
    const s = JSON.stringify(v);
    for (let t = 0; t < 40; t++) {
      try { localStorage.setItem('cgr:' + k, s); return true; } catch (e) { if (!dropOldest()) return false; }
    }
    return false;
  },
  del(k) { try { localStorage.removeItem('cgr:' + k); } catch (e) { } }
};
// when the browser's space runs out, drop the oldest stored move data; its progress numbers stay
function dropOldest() {
  for (const g of index().sort((a, b) => a.end - b.end)) { try { if (localStorage.getItem('cgr:g:' + g.id) !== null) { localStorage.removeItem('cgr:g:' + g.id); return true; } } catch (e) { return false; } }
  return false;
}
// a small note in the corner; it goes away by itself when ms is given, and never covers a question
function say(t, ms) {
  if (say.hold) return; clearTimeout(say.t); $('msgt').textContent = t; $('msg').hidden = !t;
  if (t && ms) say.t = setTimeout(() => say(''), ms);
}

/* ================= data from outside =================
   Games from Chess.com, pasted text and backup files are not trusted. Everything is turned into exactly the kind of
   value the page expects before it is used or stored; what does not fit is left out. Text is also escaped with esc()
   wherever it is shown. */
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v, lo, hi) => (typeof v === 'number' && v >= lo && v <= hi ? v : null);
const obj = v => (v && typeof v === 'object' ? v : {});
const pick = (o, keys) => Object.fromEntries(keys.map(k => [k, num(obj(o)[k], 1, 9999)]).filter(x => x[1]));
const LONGEST = 300000;                             // characters in the text of one game
const tooLong = t => t.length > LONGEST || (t.replace(/\{[^}]*\}/g, '').match(/\d+\./g) || []).length > 1500;
const RESULTS = ['1-0', '0-1', '1/2-1/2'], KINDS_OF_TIME = ['bullet', 'blitz', 'rapid', 'daily'], PARTS = ['opening', 'middlegame', 'endgame'];
// what is known about a game, or null
function cleanMeta(m) {
  m = obj(m); const id = str(m.id, 120), white = str(m.white, 60), black = str(m.black, 60), pgn = str(m.pgn, LONGEST + 1), end = num(m.end, -1e11, 1e11);
  if (!id || !white || !black || !pgn || tooLong(pgn) || end === null || !RESULTS.includes(m.result)) return null;
  return {
    id, url: /^https:\/\/www\.chess\.com\/[\w\/.-]+$/.test(str(m.url, 300)) ? m.url : null, white, black, wr: num(m.wr, 1, 9999), br: num(m.br, 1, 9999), result: m.result,
    how: str(m.how, 120), cls: KINDS_OF_TIME.includes(m.cls) ? m.cls : '', tc: str(m.tc, 40), end,
    cc: Array.isArray(m.cc) && m.cc.length === 2 && m.cc.every(x => num(x, 0, 100) !== null) ? m.cc : null, pgn
  };
}
// the numbers kept for the Progress screen, or null
function cleanSum(x) {
  x = obj(x); const id = str(x.id, 120), end = num(x.end, -1e11, 1e11), acc = num(x.acc, 0, 100), ph = {};
  if (!id || end === null || acc === null || !['win', 'draw', 'loss'].includes(x.res)) return null;
  for (const k of PARTS) { const a = obj(x.ph)[k]; if (Array.isArray(a) && num(a[0], 0, 100) !== null && num(a[1], 1, 9999) !== null) ph[k] = [a[0], a[1]]; }
  return {
    id, end, cls: KINDS_OF_TIME.includes(x.cls) ? x.cls : '', color: x.color === 'b' ? 'b' : 'w', opp: str(x.opp, 60), or: num(x.or, 1, 9999), r: num(x.r, 1, 9999), res: x.res, n: num(x.n, 0, 9999) || 0,
    counts: pick(x.counts, Core.KINDS), ph, acc, op: str(x.op, 160) || null, level: isLevel(x.level) ? x.level : null, v: num(x.v, 0, 99) || 0,
    tm: Array.isArray(x.tm) && x.tm.length === 3 && x.tm.every(t => num(t, 0, 1e7) !== null) ? x.tm : null, ...(x.cz && typeof x.cz === 'object' ? { cz: pick(x.cz, Object.keys(CAUSE)) } : {})
  };
}
// a stored review, or null: the game, the engine's scores and its lines
const cleanScore = v => (typeof v === 'string' ? (/^#-?\d{1,3}$/.test(v) ? v : null) : num(v, -1e6, 1e6));
const cleanLine = v => str(v, 400).split(' ').filter(m => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)).join(' ');
function cleanSaved(r) {
  r = obj(r); const meta = cleanMeta(r.meta); if (!meta || !Array.isArray(r.e) || r.e.length > 3000) return null;
  // one position is stored as [score, line, second score, and then the score and line of each other good move]
  const e = r.e.map(a => (Array.isArray(a) && cleanScore(a[0]) !== null ? a.slice(0, 13).map((v, i) => (i === 1 || (i > 3 && i % 2 === 0) ? cleanLine(v) : cleanScore(v))) : null));
  return e.includes(null) ? null : { meta, e, level: isLevel(r.level) ? r.level : null };
}
const index = () => { const a = store.get('index', []); return Array.isArray(a) ? a.map(cleanSum).filter(Boolean) : []; };
const user = () => str(store.get('user', ''), 60);

/* ================= move labels ================= */
const K = {   // [name, sign, in a sentence, meaning]
  brilliant: ['Brilliant', '!!', 'is brilliant', 'A sacrifice that works'],
  great: ['Strong', '!', 'is a strong find', 'The only good move in the position'],
  best: ['Best', 'tick', 'is the best move', "The engine's first choice"],
  excellent: ['Very good', 'plus', 'is very good', 'Almost as strong as the best move'],
  good: ['Good', 'dot', 'is good', 'Fine, but another move was a little stronger'],
  book: ['Theory', 'mark', 'is opening theory', 'A known opening move'],
  inaccuracy: ['Inaccuracy', '?!', 'is an inaccuracy', 'A small slip'],
  mistake: ['Mistake', '?', 'is a mistake', 'Clearly hurts the position'],
  miss: ['Missed chance', 'ring', 'misses a chance', 'Lets a big chance go'],
  blunder: ['Blunder', '??', 'is a blunder', 'Throws away a large part of the winning chances'],
  forced: ['Only move', 'box', 'was the only move', 'Nothing else was allowed']
};
// The signs !! ! ?! ? ?? are the ones chess books have always used. Good moves get a square tile, errors a tile
// with a cut corner, and a brilliant move a seal, so the kinds can be told apart without colour.
const SIGN = {
  tick: '<path d="M6.300 12.600l3.900 3.800 7.500-8.200" fill="none" stroke="#fff" stroke-width="2.700" stroke-linecap="round" stroke-linejoin="round"/>',
  plus: '<path d="M12 6.800v10.400M6.800 12h10.400" stroke="#fff" stroke-width="2.700" stroke-linecap="round"/>',
  dot: '<circle cx="12" cy="12" r="3.300" fill="#fff"/>',
  mark: '<path d="M8 6h8v12.500l-4-3.200-4 3.200z" fill="#fff"/>',
  ring: '<circle cx="11.700" cy="12.400" r="4.600" fill="none" stroke="#fff" stroke-width="2.500"/>',
  box: '<rect x="7.300" y="7.300" width="9.400" height="9.400" rx="1.200" fill="none" stroke="#fff" stroke-width="2.300"/>'
};
const ERRS = ['inaccuracy', 'mistake', 'miss', 'blunder'];
const SEAL = 'M12 .600l2.700 2.500 3.600-.700 1.100 3.500 3.500 1.100-.700 3.600L24 12l-1.800 2.400.700 3.600-3.500 1.100-1.100 3.500-3.600-.700L12 24l-2.700-2.100-3.600.700-1.100-3.500-3.500-1.100.700-3.600L0 12l1.800-1.400L1.100 7l3.500-1.100 1.100-3.500 3.600.700z';
const TILE = 'M6.500 1h11A5.500 5.500 0 0 1 23 6.500v11a5.500 5.500 0 0 1-5.500 5.500h-11A5.500 5.500 0 0 1 1 17.500v-11A5.500 5.500 0 0 1 6.500 1z';
const CUT = 'M6.500 1h8.300c.700 0 1.300.300 1.800.700l5.700 5.700c.400.500.700 1.100.700 1.800v8.300a5.500 5.500 0 0 1-5.500 5.500h-11A5.500 5.500 0 0 1 1 17.500v-11A5.500 5.500 0 0 1 6.500 1z';
function icon(k, size) {
  const g = K[k][1], dark = k === 'inaccuracy', cut = ERRS.includes(k), x = cut ? 11.6 : 12;
  const inner = SIGN[g] || `<text x="${x}" y="${cut ? 17.2 : 17}" text-anchor="middle" font-size="${g.length > 1 ? 13 : 15.5}" font-weight="800" font-family="Hanken Grotesk,system-ui,sans-serif" fill="${dark ? '#2b2000' : '#fff'}">${g}</text>`;
  return `<svg class="ic" width="${size || 20}" height="${size || 20}" viewBox="0 0 24 24" aria-hidden="true"><path d="${k === 'brilliant' ? SEAL : cut ? CUT : TILE}" fill="var(--${k})"/>${inner}</svg>`;
}
const KEYK = ['brilliant', 'great', 'mistake', 'miss', 'blunder'];

/* ================= engine: a few Stockfish workers ================= */
const LEVELS = {
  quick: { d: 14, pv: 2, deep: 0, help: 'Quick: one fast check of every move.' },
  standard: { d: 16, pv: 3, deep: 0, help: 'Standard: one careful check of every move.' },
  deep: { d: 16, pv: 3, deep: 21, help: 'Deep: checks every move, then looks much deeper at the important ones. The best choice for most games.' },
  max: { d: 19, pv: 3, deep: 25, help: 'Maximum: the same two steps, deeper still. One game can take many minutes.' }
};
const isLevel = k => typeof k === 'string' && Object.hasOwn(LEVELS, k);
const levelNote = k => { const l = isLevel(k) && LEVELS[k]; return l ? `Stockfish 18, depth ${l.d}` + (l.deep ? `, important moves at depth ${l.deep}` : '') : 'an earlier version'; };
const ENGINE = 'engine/stockfish-18-lite-single', cores = navigator.hardwareConcurrency || 4;
const pool = { ready: null, list: [], idle: 0 };
function closeEngines() { pool.list.forEach(e => e.w.terminate()); pool.list = []; pool.ready = null; }
function engines() {
  clearTimeout(pool.idle); if (pool.ready) return pool.ready;
  const n = Math.max(1, Math.min((navigator.deviceMemory || 8) <= 4 ? 2 : 4, Math.floor(cores / 2)));   // half the processor, and fewer engines when memory is short
  const url = `${ENGINE}.js#` + encodeURIComponent(new URL(`${ENGINE}.wasm`, location.href));
  return pool.ready = Promise.all(Array.from({ length: n }, () => new Promise((ok, no) => {
    const w = new Worker(url), e = { w, cb: null, st: {}, pv: 0 }; pool.list.push(e);
    const t = setTimeout(() => no(new Note('The chess engine did not start. Reload the page and try again.')), 60000);
    w.onerror = x => { clearTimeout(t); no(new Note('The chess engine could not start. Reload the page and try again.')); };
    w.onmessage = m => {
      const l = String(m.data);
      if (l === 'readyok') { clearTimeout(t); ok(e); return; }
      const r = l.match(/^info depth (\d+) .*?multipv (\d) score (cp|mate) (-?\d+) (?!upperbound|lowerbound).*? pv (.*)/);
      if (r && e.cb) e.st[r[2]] = { [r[3]]: +r[4], pv: r[5].trim().split(' ').slice(0, 7) };
      else if (l.startsWith('bestmove') && e.cb) {
        const cb = e.cb, a = e.st[1]; e.cb = null;
        const rest = [e.st[2], e.st[3]].filter(Boolean).map(b => ({ ...(b.mate != null ? { mate: b.mate } : { cp: b.cp }), pv: b.pv.slice(0, 6) }));
        cb(a ? { ...a, second: rest[0] || null, alts: rest } : null);
      }
    };
    ['uci', 'setoption name Hash value 64', 'isready'].forEach(c => w.postMessage(c));
  }))).catch(e => { closeEngines(); throw e; });
}
const ask = (e, fen, depth, pv, ms) => new Promise(ok => {
  e.st = {}; e.cb = ok;
  if (e.pv !== pv) { e.pv = pv; e.w.postMessage('setoption name MultiPV value ' + pv); }
  e.w.postMessage('position fen ' + fen); e.w.postMessage(`go depth ${depth} movetime ${ms}`);
});

/* ================= game records ================= */
const packS = s => (s ? (s.mate != null ? '#' + s.mate : s.cp) : null);
const openS = v => (v === null || v === undefined ? null : typeof v === 'string' ? { mate: +v.slice(1) } : { cp: v });
const packE = ev => ev.map(e => [packS(e), e.pv.join(' '), packS(e.second), ...(e.alts || []).flatMap(x => [packS(x), x.pv.join(' ')])]);
const openE = a => a.map(([s, pv, z, ...r]) => {
  const alts = []; for (let i = 0; i < r.length; i += 2) if (openS(r[i]) && r[i + 1]) alts.push({ ...openS(r[i]), pv: r[i + 1].split(' ') });
  return { ...openS(s), pv: pv ? pv.split(' ') : [], second: openS(z), alts };
});
const me = () => user().toLowerCase();
const mySide = m => { const u = me(); return !u ? null : m.white.toLowerCase() === u ? 'w' : m.black.toLowerCase() === u ? 'b' : null; };

// a game has the same id whether it came from the list or was pasted
const idOf = url => { const m = str(url, 300).match(/\/game\/(live|daily)\/(\d{1,15})(?![\w-])/); return m ? m[1] + '-' + m[2] : null; };
function metaFromApi(g) {
  const r = g.white.result === 'win' ? '1-0' : g.black.result === 'win' ? '0-1' : '1/2-1/2';
  return {
    id: idOf(g.url) || g.uuid || g.url, url: g.url, white: g.white.username, black: g.black.username, wr: g.white.rating, br: g.black.rating, result: r,
    how: (g.white.result === 'win' ? g.black.result : g.white.result), cls: g.time_class, tc: g.time_control, end: g.end_time,
    cc: g.accuracies ? [g.accuracies.white, g.accuracies.black] : null, pgn: g.pgn
  };
}
function metaFromPgn(pgn) {
  if (tooLong(pgn)) throw new Note('That text is too long to be one chess game.');
  const parsed = Core.parseGame(pgn, Chess), h = parsed.headers;
  if (parsed.moves.length < 2) throw new Note('That text has no moves in it.');
  const last = new Chess(parsed.fens[parsed.fens.length - 1]);
  let res = RESULTS.includes(h.Result) ? h.Result : (pgn.slice(-200).match(/(1-0|0-1|1\/2-1\/2)\s*$/) || [])[1];
  if (!res && last.isCheckmate()) res = last.turn() === 'w' ? '0-1' : '1-0';
  if (!res && last.isDraw()) res = '1/2-1/2';
  if (!res) throw new Note('This game has no result yet. Reviews only run on finished games, so finish it first and then paste it.');
  const d = (h.EndDate || h.UTCDate || h.Date || '').replace(/\./g, '-'), hm = (h.EndTime || h.UTCTime || '12:00:00').match(/^(\d+):(\d\d):(\d\d)/), t = Date.parse(`${d}T${hm ? hm[1].padStart(2, '0') + ':' + hm[2] + ':' + hm[3] : '12:00:00'}Z`);
  const base = parseInt(h.TimeControl) || 0, inc = +((h.TimeControl || '').split('+')[1] || 0), est = base + 40 * inc;
  const m = cleanMeta({
    id: idOf(h.Link) || 'p' + Core.hash(parsed.moves.map(m => m.uci).join('') + ' ' + (h.White || '') + (h.Black || '') + d), url: str(h.Link, 300).replace(/[?#].*$/, '') || null,
    white: h.White && h.White !== '?' ? h.White : 'White', black: h.Black && h.Black !== '?' ? h.Black : 'Black', wr: +h.WhiteElo || null, br: +h.BlackElo || null, result: res, how: h.Termination || '',
    cls: !h.TimeControl || !base ? '' : /\//.test(h.TimeControl) ? 'daily' : est < 180 ? 'bullet' : est < 600 ? 'blitz' : 'rapid',
    tc: h.TimeControl || '', end: isNaN(t) ? Math.floor(Date.now() / 1000) : t / 1000, cc: null, pgn
  });
  if (!m) throw new Note('That game could not be read.');
  return m;
}
// winning chances before and after a move, and what it gave away: from the same rounded numbers, so that they add up on screen
const beforeAfter = r => { const b = Math.round(r.epBefore * 100); return [b, Math.min(b, Math.round(r.epAfter * 100))]; };
const lostPct = r => { const [b, a] = beforeAfter(r); return b - a; };
function makeGame(meta) {
  const p = Core.parseGame(meta.pgn, Chess); let at = 0;
  const ph = p.moves.map((m, i) => PARTS[at = Math.max(at, PARTS.indexOf(Core.phaseOf(p.fens[i], i)))]);   // a game never goes back to an earlier part
  return { meta, ...p, ph, evals: [], labels: [], opening: null, frames: null, done: false };
}
function relabel(g) { const r = Core.label(g, g.evals, BOOK, Chess); g.labels = r.labels; g.opening = r.opening; }

const VERSION = 2;   // reviews saved by the first version are offered again with the stronger engine
function summarise(g, level) {
  const m = g.meta, c = mySide(m); if (!c) return null;
  const counts = {}, ph = {}; let n = 0;
  g.labels.forEach((r, i) => { if (r && g.moves[i].color === c) { n++; counts[r.k] = (counts[r.k] || 0) + 1; } });
  for (const p of PARTS) {
    const f = i => g.ph[i] === p, a = Core.accuracy(g.labels, g.moves, c, f);
    if (a !== null) ph[p] = [+a.toFixed(1), g.moves.filter((x, i) => x.color === c && f(i)).length];
  }
  const won = m.result === '1/2-1/2' ? 'draw' : (m.result === '1-0') === (c === 'w') ? 'win' : 'loss', acc = Core.accuracy(g.labels, g.moves, c);
  if (acc === null) return null;   // you never moved, so there is nothing to count
  return {
    id: m.id, end: m.end, cls: m.cls, color: c, opp: c === 'w' ? m.black : m.white, or: c === 'w' ? m.br : m.wr, r: c === 'w' ? m.wr : m.br, res: won, n, counts, ph,
    acc: +acc.toFixed(1), op: g.opening, level, v: VERSION, tm: timeStats(g, c),
    cz: Object.fromEntries(Object.entries(causes(g, c)).map(([k, l]) => [k, l.length]))
  };
}
function saveGame(g, level) {
  const s = summarise(g, level);
  if (s) { const idx = index().filter(x => x.id !== s.id); idx.push(s); store.set('index', idx.sort((a, b) => a.end - b.end)); }
  if (!store.set('g:' + g.meta.id, { meta: g.meta, e: packE(g.evals), level })) say('The browser is out of storage, so this review was not saved. Use Back up on the Progress screen, then remove old reviews.');
}
function loadSaved(id) {
  const s = cleanSaved(store.get('g:' + id, null)); if (!s) return null;
  try { const g = makeGame(s.meta); g.evals = openE(s.e); if (g.evals.length !== g.fens.length) return null; g.level = s.level; g.done = true; relabel(g); return g; } catch (e) { return null; }
}

/* time used on each move, from the clocks */
const secs = t => t.split(':').reduce((a, x) => a * 60 + +x, 0);
function spent(g, i) {
  const m = g.moves[i], tc = String(g.meta.tc || ''); if (!m.clk || g.meta.cls === 'daily' || !/^\d+(\+\d+)?$/.test(tc)) return null;
  const before = i > 1 ? g.moves[i - 2].clk && secs(g.moves[i - 2].clk) : parseInt(tc); if (before == null) return null;
  return Math.max(0, before - secs(m.clk) + +(tc.split('+')[1] || 0));
}
function timeStats(g, c) {
  const bad = [], ok = []; g.labels.forEach((r, i) => { if (!r || g.moves[i].color !== c || r.k === 'book' || r.k === 'forced') return; const t = spent(g, i); if (t !== null) (r.loss > .1 ? bad : ok).push(t); });
  return bad.length && ok.length ? [+avg(bad).toFixed(1), +avg(ok).toFixed(1), bad.length] : null;
}
const dur = t => (t < 60 ? (n => `${n} second${n === '1' ? '' : 's'}`)((t < 10 ? one(t) : String(Math.round(t))).replace('.0', '')) : `${Math.floor(t / 60)} min ${Math.round(t % 60)} s`);

const brief = t => (t < 60 ? `${t < 10 ? one(t).replace('.0', '') : Math.round(t)} s` : dur(t));

/* ================= review queue ================= */
// runs f now, or, in a background tab, as soon as the tab is looked at
function whenSeen(f) {
  if (!document.hidden) return f();
  document.addEventListener('visibilitychange', function on() { if (document.hidden) return; document.removeEventListener('visibilitychange', on); f(); });
}
const Q = { jobs: [], cur: null, stop: false };
function enqueue(meta, opt) {
  opt = opt || {};
  if (!opt.fresh && Q.jobs.concat(Q.cur || []).some(j => j.meta.id === meta.id)) return;
  Q.jobs.push({ meta, opt }); pump();
}
async function pump() {
  if (Q.cur) return;
  const j = Q.jobs.shift();
  if (!j) { $('job').hidden = true; return; }
  Q.cur = j; Q.stop = false;
  let g;
  try {
    const level = j.opt.level || $('level').value, L = LEVELS[level];
    g = j.opt.game || makeGame(j.meta); j.game = g; g.evals = []; g.done = false; g.level = level;
    if (j.opt.open) openGame(g, 0);
    job(g, 'Starting the engine for', 0);
    const es = await engines();
    // runs the engine over a list of positions, sharing them between the workers
    const sweep = async (list, depth, pv, ms, put, tick) => {
      let next = 0, n = 0;
      await Promise.all(es.map(async e => {
        while (!Q.stop && next < list.length) {
          const i = list[next++], r = await ask(e, g.fens[i], depth, pv, ms);
          if (Q.stop) return;
          put(i, r || { cp: 0, pv: [], second: null, alts: [] }); tick(++n / list.length);
        }
      }));
    };
    // step 1: every position
    const all = []; let drawn = 0;
    g.fens.forEach((f, i) => { const t = Core.terminal(f, Chess); if (t) g.evals[i] = t; else all.push(i); });
    await sweep(all, L.d, L.pv, 10000, (i, r) => { g.evals[i] = r; }, p => {
      job(g, 'Rating', p);
      if (S.g === g && performance.now() - drawn > 700) { drawn = performance.now(); relabel(g); drawAll(); }
    });
    if (!Q.stop) {
      relabel(g); saveGame(g, level);
      if (S.g === g) { drawAll(); if (j.opt.autoplay) whenSeen(() => { if (S.g === g && !S.ply) { go(0); play(true); } }); }
      if (j.opt.autoplay) document.title = document.hidden ? 'Review ready' : TITLE;
      // step 2: the moves that matter, much deeper. New ratings are swapped in together at the end.
      const sure = new Set(); let changed = 0;
      for (let round = 0; L.deep && round < 2 && !Q.stop; round++) {
        const need = new Set(), old = g.labels.map(r => r && r.k), fresh = {};
        g.labels.forEach((r, i) => { if (Core.needsDeep(r)) [i, i + 1].forEach(p => { if (!sure.has(p) && all.includes(p)) need.add(p); }); });
        if (!need.size) break;
        const order = [...need].sort((a, b) => Math.max(g.labels[b]?.loss || 0, g.labels[b - 1]?.loss || 0) - Math.max(g.labels[a]?.loss || 0, g.labels[a - 1]?.loss || 0));
        await sweep(order, L.deep, 2, 30000, (i, r) => { fresh[i] = r; }, p => job(g, 'Checking key moves deeper in', p));
        if (Q.stop) break;
        for (const i in fresh) { const third = g.evals[i].alts && g.evals[i].alts[1]; g.evals[i] = fresh[i]; if (third && fresh[i].alts.length < 2 && third.pv[0] !== fresh[i].pv[0] && third.pv[0] !== fresh[i].alts[0]?.pv[0]) g.evals[i].alts.push(third); sure.add(+i); }
        relabel(g); changed += g.labels.filter((r, i) => r && r.k !== old[i]).length;
      }
      g.done = true; saveGame(g, level);
      if (S.g === g) { drawAll(); if (L.deep && !Q.stop) { say(`Deep check finished. ${changed ? `${changed} ${changed === 1 ? 'rating was' : 'ratings were'} updated.` : 'All ratings held up.'}`, 6000); } }
    }
  } catch (e) { say(told(e, 'That game could not be read, so it was not reviewed.')); if (/engine/.test(told(e, ''))) Q.jobs = []; }
  Q.cur = null;
  if (!$('v-games').hidden) drawGames();
  if (!$('v-progress').hidden) drawProgress();
  if (!Q.jobs.length) { clearTimeout(pool.idle); pool.idle = setTimeout(() => { if (!Q.cur) closeEngines(); }, 90000); }   // give the memory back
  pump();
}
function job(g, what, p) {
  $('job').hidden = false; const m = g.meta, more = Q.jobs.length;
  $('jobt').textContent = `${what} ${m.white} vs ${m.black}, ${Math.round(100 * p)}%` + (more ? `, ${more} more to go` : '');
  $('jobt').title = $('jobt').textContent; $('jobb').style.width = (100 * p) + '%';
}
$('jobx').onclick = () => { Q.stop = true; Q.jobs = []; pool.list.forEach(e => e.w.postMessage('stop')); if (!$('v-games').hidden) setTimeout(drawGames, 50); };

/* ================= whose side the story is told from ================= */
const flipc = c => (c === 'w' ? 'b' : 'w');
const pov = g => mySide(g.meta) || 'w';
const nameOf = (g, c) => (c === 'w' ? g.meta.white : g.meta.black);
const You = (g, c) => (mySide(g.meta) === c ? 'You' : nameOf(g, c));
const Your = (g, c) => (mySide(g.meta) === c ? 'Your' : nameOf(g, c) + "'s");
const cap = s => s[0].toUpperCase() + s.slice(1);
const times = n => (n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times');
const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const mvNo = i => Math.floor(i / 2) + 1;
const when = t => new Date(t * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
// winning chances of side c in position i, or null if the engine has not been there yet
function chance(g, i, c) { const e = g.evals[i]; if (!e) return null; const p = Core.ep(e); return g.fens[i].split(' ')[1] === c ? p : 1 - p; }

/* ================= board ================= */
const S = { g: null, ply: 0, flip: false, line: null, playing: false, timer: 0, speed: 1, tab: 'summary', who: 'me' };
function firstFrame(fen) {
  return Core.fenBoard(fen).map((p, i) => p && { sq: Core.sqn(i), img: p.c + p.t, on: true }).filter(Boolean);
}
function nextFrame(fr, m) {
  const f = fr.map(p => ({ ...p, mv: false })), at = sq => f.find(p => p.on && p.sq === sq);
  const mover = at(m.from), hit = at(m.ep ? m.to[0] + m.from[1] : m.to);
  if (hit) hit.on = false;
  mover.sq = m.to; mover.mv = true; if (m.promotion) mover.img = m.color + m.promotion;
  if (m.piece === 'k' && Math.abs(m.from.charCodeAt(0) - m.to.charCodeAt(0)) === 2) {
    const r = m.from[1], k = m.to[0] === 'g', rook = at((k ? 'h' : 'a') + r); if (rook) rook.sq = (k ? 'f' : 'd') + r;
  }
  return f;
}
const frames = (fen, moves) => { const o = [firstFrame(fen)]; moves.forEach(m => o.push(nextFrame(o[o.length - 1], m))); return o; };
const xy = sq => { const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1; return S.flip ? [7 - f, r] : [f, 7 - r]; };
const put = sq => { const [x, y] = xy(sq); return `translate(${x * 100}%,${y * 100}%)`; };

function buildBoard() {
  const b = $('bd'); b.style.containerType = 'inline-size';
  b.innerHTML = '<div class="sq" id="s1"></div><div class="sq" id="s2"></div><div id="cos"></div><div id="pcs"></div><svg class="ar" id="ar" viewBox="0 0 8 8"></svg><div class="bdg" id="bg"></div>';
  $('pcs').style.cssText = $('cos').style.cssText = 'inset:0';
  coords();
}
function coords() {
  let h = '';
  for (let i = 0; i < 8; i++) {
    const r = S.flip ? i + 1 : 8 - i, f = 'abcdefgh'[S.flip ? 7 - i : i], c1 = i % 2 ? 'var(--lt)' : '#6b5a8c', c2 = i % 2 ? '#6b5a8c' : 'var(--lt)';
    h += `<span class="co" style="position:absolute;left:.6%;top:${i * 12.5 + .8}%;color:${c1}">${r}</span><span class="co" style="position:absolute;right:${(7 - i) * 12.5 + .8}%;bottom:.8%;color:${c2}">${f}</span>`;
  }
  $('cos').innerHTML = h;
}
function drawPieces(fr) {
  const box = $('pcs');
  if (box.children.length !== fr.length || box.dataset.key !== S.key) {
    box.dataset.key = S.key; box.innerHTML = fr.map(() => '<div class="pc"></div>').join('');
  }
  fr.forEach((p, i) => { const e = box.children[i]; e.className = 'pc' + (p.on ? '' : ' off') + (p.mv ? ' lift' : ''); e.style.backgroundImage = `url("${PIECE(p.img)}")`; e.style.transform = put(p.sq); });
}
function arrow(uci, col) {
  if (!uci) return '';
  const [a, b] = xy(uci.slice(0, 2)), [c, d] = xy(uci.slice(2, 4)), L = Math.hypot(c - a, d - b), ux = (c - a) / L, uy = (d - b) / L;
  const x1 = a + .5 + ux * .3, y1 = b + .5 + uy * .3, x2 = c + .5 - ux * .38, y2 = d + .5 - uy * .38, hx = c + .5, hy = d + .5;
  return `<g opacity=".88" fill="${col}" stroke="${col}"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width=".17" stroke-linecap="round"/><path stroke="none" d="M${hx} ${hy}L${hx - ux * .46 - uy * .26} ${hy - uy * .46 + ux * .26}L${hx - ux * .46 + uy * .26} ${hy - uy * .46 - ux * .26}z"/></g>`;
}

/* ================= sounds: real wooden knocks, timed to the moment a piece lands ================= */
const Snd = { on: store.get('sound', true) !== false, ctx: null, out: null, buf: {}, used: {}, now: null, last: -1, idle: 0, told: false, load: null, ok: false };
const WEIGHT = { p: 1.12, n: 1.04, b: 1.05, r: .97, q: .93, k: .89 };   // a pawn knocks a little higher than a king
const LAND = .28;                                                      // seconds one slide takes at normal speed
const slide = () => matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : LAND / Math.max(1, S.speed * .8);

// what one move sounds like: [recording, seconds after landing, volume, pitch]. how: 'back' when a move is taken back
function hitsOf(m, how, end) {
  const w = WEIGHT[m.piece], took = m.captured || m.ep;
  if (how === 'back') return [['knock', 0, .4, w * .97]];
  const o = [], add = (k, t, v, r) => o.push([k, t, v, r]); let t = 0;
  if (took) { add('clack', -.025, .75, WEIGHT[m.captured || 'p']); t = .035; }                                          // wood on wood, then the piece is put down
  add('knock', t, 1, w);
  if (/^O-O/.test(m.san)) add('knock', t = .15, .9, WEIGHT.r);                                                        // king, then rook
  if (m.promotion) add('knock', t += .17, .95, WEIGHT[m.promotion]);                                                   // the new piece is put down
  if (/\+$/.test(m.san)) add('tok', t + .1, .6, 1);
  if (/#$/.test(m.san) || end === 'won') add('topple', t + .5, .95, 1);                                                 // the losing king tips over
  else if (end === 'draw') { add('knock', t + .5, .4, .95); add('knock', t + .64, .4, .95); }
  return o;
}
// one hit. Never the same recording twice in a row, and never quite the same pitch or volume
function hit(c, out, [kind, , vol, rate], at, pan) {
  const l = Snd.buf[kind]; let i = Math.floor(Math.random() * l.length);
  if (l.length > 1 && i === Snd.used[kind]) i = (i + 1) % l.length; Snd.used[kind] = i;
  const s = c.createBufferSource(), v = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain();   // left files sound a little to the left
  s.buffer = l[i]; s.playbackRate.value = rate * (1 + (Math.random() - .5) * .05); v.gain.value = vol * (1 + (Math.random() - .5) * .16); if (p.pan) p.pan.value = pan;
  s.connect(v).connect(p).connect(out); s.start(at); return [at, s];
}
function soundOn() {   // the audio output, made when it is first needed
  const C = window.AudioContext || window.webkitAudioContext; if (Snd.ctx || !C) return Snd.ctx;
  const c = Snd.ctx = new C({ latencyHint: 'interactive' }); Snd.out = c.createGain(); Snd.out.gain.value = 1.1; Snd.out.connect(c.destination);
  const load = async n => c.decodeAudioData(await (await fetch(`app/sounds/${n}.wav`)).arrayBuffer());
  Snd.load = Promise.all(Object.entries(SOUNDS).map(async ([k, l]) => { Snd.buf[k] = await Promise.all(l.map(load)); })).then(() => { Snd.ok = true; }).catch(() => { });
  return c;
}
// gets the audio output ready ahead of the first move, and lets it rest again after a quiet while
function wake() {
  try { if (!Snd.on || !soundOn()) return Promise.resolve(); } catch (e) { return Promise.resolve(); }   // no audio here: everything else still works
  clearTimeout(Snd.idle); Snd.idle = setTimeout(() => Snd.ctx.suspend(), 30000);
  return Promise.all([Snd.load, Snd.ctx.state === 'running' ? null : Snd.ctx.resume().catch(() => { })]);
}
// silences whatever has not sounded yet, or everything; true when nothing of the move had sounded
function hush(all) {
  const l = Snd.now; if (!l) return false; Snd.now = null; if (all) l.forEach(([, s]) => s.stop());
  const todo = l.filter(([t]) => t > Snd.ctx.currentTime + .004); todo.forEach(([, s]) => s.stop());
  if (todo.length < l.length) { Snd.last = l[0][0]; return false; } return true;
}
// the sound for going from position old to position i in a list of moves
function sound(list, i, old, result) {
  if (!Snd.on || document.hidden) return;
  const back = i === old - 1, m = back ? list[i] : list[i - 1]; if (!m) return;
  const sq = back ? m.from : m.to, [x, y] = xy(sq), [x0, y0] = xy(back ? m.to : m.from), far = Math.max(1, Math.hypot(x - x0, y - y0));
  const hits = hitsOf(m, back ? 'back' : '', !back && i > old && i === list.length ? result : '');
  const due = performance.now() + 30 + slide() * (.54 + .09 * Math.log2(far)) * 1000;   // a slide shows about 30 ms after it is asked for; a long one takes longer to arrive
  const fire = () => {
    const c = Snd.ctx, now = c.currentTime, at = now + Math.max(.026, (due - performance.now()) / 1000 - Math.min(.15, c.outputLatency || 0));
    // a newer move replaces one that has not landed yet; when moves fly by, one still knocks every so often
    if (hush() && now - Snd.last > .09) { hit(c, Snd.out, ['knock', 0, .4, 1], now, 0); Snd.last = now; }
    Snd.now = hits.map(h => hit(c, Snd.out, h, at + h[1], (x - 3.5) / 3.5 * .22));
  };
  const ready = wake();
  if (Snd.ok && Snd.ctx.state === 'running') return fire();
  ready.then(() => { if (Snd.ok && performance.now() < due + 150) fire(); }).catch(() => { });
  if (!Snd.told && navigator.userActivation && !navigator.userActivation.hasBeenActive) setTimeout(() => {   // the browser wants a click before it plays anything
    if (Snd.on && !Snd.told && Snd.ctx && Snd.ctx.state !== 'running') { Snd.told = true; say('Click anywhere to hear the moves.', 8000); }
  }, 700);
}
function soundBtn() {
  const b = $('snd'), t = `Turn sounds ${Snd.on ? 'off' : 'on'} (M)`; b.title = t; b.setAttribute('aria-label', 'Sounds'); b.setAttribute('aria-pressed', Snd.on);
  b.innerHTML = `<svg viewBox="0 0 20 20"><path d="M3 7.500h3L10.500 4v12L6 12.500H3z"/>${Snd.on ? '<path d="M13 7.200a4 4 0 0 1 0 5.600M15.200 5a7.100 7.100 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round"/>' : '<path d="M13 7.400l5 5.200M18 7.400l-5 5.200" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/>'}</svg>`;
}

/* ================= opening a game, moving through it ================= */
let keyN = 0;
function openGame(g, ply) {
  pause(); S.g = g; S.line = null; S.who = 'me'; S.tab = 'summary'; S.key = 'k' + (++keyN); g.frames = frames(g.fens[0], g.moves);
  S.flip = mySide(g.meta) === 'b'; coords(); S.ply = ply || 0;
  show('board'); showTabs(); $('panes').scrollTop = 0; drawAll();
}
function drawAll() { drawMoves(); drawScrub(); drawPane(); draw(); }
function go(p) {
  if (!S.g) return;
  const L = S.line, list = L ? L.moves : S.g.moves, old = L ? L.i : S.ply, i = Math.max(0, Math.min(list.length, p)), r = S.g.meta.result;
  if (L) L.i = i; else S.ply = i;
  draw(); if (i === old) return;
  try { sound(list, i, old, L ? '' : r === '1-0' || r === '0-1' ? 'won' : r === '1/2-1/2' ? 'draw' : ''); } catch (e) { console.warn('No sound:', e); }   // the replay goes on without it
}
const step = d => go((S.line ? S.line.i : S.ply) + d);
const jumpTo = p => { pause(); S.line = null; go(p); };
const atEnd = () => (S.line ? S.line.i >= S.line.moves.length : S.ply >= S.g.moves.length);

function play(on) {
  if (!S.g) return;
  if (!on) return pause();
  if (atEnd()) go(0);
  wake(); S.playing = true; playBtn(); tick(450);
}
function pause() { S.playing = false; clearTimeout(S.timer); playBtn(); }
function tick(wait) {
  clearTimeout(S.timer);
  S.timer = setTimeout(() => {
    if (!S.playing) return;
    step(1);
    if (atEnd()) return pause();
    const r = S.line ? null : S.g.labels[S.ply - 1], key = r && KEYK.includes(r.k);
    tick((key ? 2800 : S.line ? 1000 : 950) / S.speed);
  }, wait);
}
function playBtn() {
  $('play').innerHTML = S.playing ? '<svg viewBox="0 0 20 20"><path d="M5 4h3.500v12H5zM11.500 4H15v12h-3.500z"/></svg>Pause' : '<svg viewBox="0 0 20 20"><path d="M5.500 3.500v13L16 10z"/></svg>Play';
}
function startLine(from, uci, kind) {
  pause();
  const g = S.g, moves = Core.sanLine(g.fens[from], uci, Chess, 6).map(m => ({ san: m.san, from: m.from, to: m.to, color: m.color, piece: m.piece, captured: m.captured || null, promotion: m.promotion || null, ep: m.isEnPassant(), after: m.after }));
  if (!moves.length) return;
  const base = g.frames[from].map(p => ({ ...p, mv: false })), fr = [base]; moves.forEach(m => fr.push(nextFrame(fr[fr.length - 1], m)));
  S.line = { from, moves, frames: fr, i: 0, kind, back: S.ply }; draw(); S.playing = true; playBtn(); tick(700);
}
function endLine() { if (!S.line) return; pause(); S.ply = S.line.back; S.line = null; draw(); }

/* ================= drawing one position ================= */
function strip(el, c, fen) {
  const g = S.g, m = g.meta, b = Core.fenBoard(fen), diff = Core.material(b) * (c === 'w' ? 1 : -1);
  let clk = ''; const lim = S.line ? S.line.from : S.ply;
  for (let i = lim - 1; i >= 0; i--) if (g.moves[i].color === c) { clk = g.moves[i].clk || ''; break; }
  clk = clk.replace(/^0:0?/, '');
  const rt = c === 'w' ? m.wr : m.br;
  el.innerHTML = `<span class="turn ${c}" title="${c === 'w' ? 'White' : 'Black'}"></span><span class="n">${esc(nameOf(g, c))}</span>${rt ? `<span class="r num">${esc(rt)}</span>` : ''}${mySide(m) === c ? '<span class="you">you</span>' : ''}${diff > 0 ? `<span class="cap num" title="Points of pieces ahead">+${diff}</span>` : ''}<span class="clk" title="Time left">${m.cls === 'daily' ? '' : esc(clk)}</span>`;
}
function draw() {
  const g = S.g; if (!g) return;
  document.documentElement.style.setProperty('--t', LAND / Math.max(1, S.speed * .8) + 's');
  const L = S.line, fr = L ? L.frames[L.i] : g.frames[S.ply], mv = L ? L.moves[L.i - 1] : g.moves[S.ply - 1];
  const fen = L ? (L.i ? L.moves[L.i - 1].after : g.fens[L.from]) : g.fens[S.ply];
  const r = L ? null : g.labels[S.ply - 1];
  drawPieces(fr);
  const col = L ? 'var(--accent)' : r ? `var(--${r.k})` : '#c9b8df';
  for (const [id, sq] of [['s1', mv && mv.from], ['s2', mv && mv.to]]) { const e = $(id); e.style.display = sq ? '' : 'none'; if (sq) { e.style.transform = put(sq); e.style.setProperty('--c', L ? '#a678e2' : col); } }
  const bg = $('bg'), stamp = r ? S.key + S.ply + r.k + S.flip : '';
  if (bg.dataset.s !== stamp) {
    bg.dataset.s = stamp; bg.innerHTML = '';
    if (r) { const [x, y] = xy(mv.to); bg.className = ''; void bg.offsetWidth; bg.className = `bdg ${r.k}${x === 7 ? ' r' : ''}${y === 0 ? ' t' : ''}`; bg.style.setProperty('--c', col); bg.style.transform = put(mv.to); bg.innerHTML = icon(r.k); } else bg.className = 'bdg';
  }
  $('ar').innerHTML = r && BAD.includes(r.k) ? arrow(r.best, ARROW) : '';
  // the bar: light part White, dark part Black, number for whoever is ahead
  const src = L ? L.from : S.ply, w = chance(g, src, 'w'), at = L ? null : g.evals[S.ply], ev = $('ev'), lab = ev.lastElementChild;
  ev.className = 'ev' + (S.flip ? ' f' : ''); ev.firstElementChild.style.height = pct(w === null ? .5 : Math.max(.02, Math.min(.98, w)));
  ev.title = w === null ? '' : `Winning chances: White ${pct(w)}, Black ${pct(1 - w)}`;
  lab.textContent = !at || at.mate === 0 ? '' : at.mate != null ? 'M' + Math.abs(at.mate) : pct(Math.max(w, 1 - w));
  const wUp = w !== null && w >= .5, low = wUp !== S.flip; lab.style.color = wUp ? '#2b1f36' : '#fff'; lab.style.top = low ? 'auto' : '4px'; lab.style.bottom = low ? '4px' : 'auto';
  strip($('st'), S.flip ? 'w' : 'b', fen); strip($('sb'), S.flip ? 'b' : 'w', fen);
  // the timeline
  const n = g.moves.length; $('rng').value = src; $('fill').style.width = (n ? 100 * src / n : 0) + '%'; $('rng').setAttribute('aria-valuetext', src ? `After move ${mvNo(src - 1)}` : 'Start');
  $('prev').disabled = L ? L.i === 0 : S.ply === 0; $('next').disabled = atEnd();
  drawCoach(); markKey(); drawCursor();
  const box = $('mv'); box.querySelectorAll('.on').forEach(e => e.classList.remove('on'));
  const b = box.querySelector(`[data-g="${S.ply}"]`);
  if (b) { b.classList.add('on'); const t = b.offsetTop, h = box.clientHeight; if (t < box.scrollTop + 40 || t > box.scrollTop + h - 60) box.scrollTop = t - h / 2; } else box.scrollTop = 0;
}
function drawScrub() {
  const n = S.g.moves.length; $('rng').max = n;
  $('dots').innerHTML = keyList(S.who).map(i => `<b style="left:${(100 * (i + 1) / n).toFixed(2)}%;background:var(--${S.g.labels[i].k})"></b>`).join('');
}

/* ================= reasons: why a move got its rating ================= */
const BAD = ['inaccuracy', 'mistake', 'miss', 'blunder'], ERR = ['mistake', 'miss', 'blunder'], ARROW = '#46923a';
function sanAt(g, i, uci) { const l = uci ? Core.sanLine(g.fens[i], [uci], Chess, 1) : []; return l.length ? l[0].san : null; }
// a plain sentence for the move itself
function sentence(i) {
  const g = S.g, m = g.moves[i], me = mySide(g.meta), mine = me === m.color, who = You(g, m.color), its = mine ? 'your' : 'the', n = Core.NAME[m.piece];
  let t;
  if (/^O-O-O/.test(m.san)) t = `${who} castled on the queen's side`;
  else if (/^O-O/.test(m.san)) t = `${who} castled on the king's side`;
  else if (m.captured) t = `${who} took ${me && !mine ? 'your' : 'a'} ${Core.NAME[m.captured]} on ${m.to} with ${its} ${n}`;
  else t = `${who} moved ${its} ${n} from ${m.from} to ${m.to}`;
  if (m.promotion) t += ` and made a ${Core.NAME[m.promotion]}`;
  return `Move ${mvNo(i)}. ${t}${/#$/.test(m.san) ? ', checkmate' : /\+$/.test(m.san) ? ', giving check' : ''}.`;
}
// fills in why (the reason), note (what the better move does) and cause (the kind of error); kept until ratings change
function reason(g, i) {
  const r = g.labels[i]; if (r.why) return r;
  const m = g.moves[i], a = g.evals[i], z = g.evals[i + 1], opp = flipc(m.color), best = sanAt(g, i, r.best);
  const reply = Core.idea(g.fens[i + 1], z, Chess, m), plan = Core.idea(g.fens[i], a, Chess, g.moves[i - 1]), them = mySide(g.meta) === opp ? 'you' : nameOf(g, opp);
  const gain = x => x && ['win', 'fork', 'line'].includes(x.kind), swap = m.captured && reply && reply.kind === 'back';
  const hurts = swap ? `This trade helps ${them}: ${reply.san} takes back.` : reply && reply.kind !== 'back' ? `The reply ${reply.san} ${reply.text}.` : '';
  r.note = !r.isBest && plan && best ? `${best} ${plan.text}.` : '';
  if (r.k === 'book') r.why = r.name ? `Opening theory: ${r.name}.` : 'A known opening move.';
  else if (r.k === 'forced') r.why = 'It was the only legal move.';
  else if (r.k === 'brilliant') { const p = Core.fenBoard(g.fens[i + 1])[Core.sqi(r.sac)]; r.why = `A sacrifice that works. The ${Core.NAME[p.t]} on ${r.sac} can be taken, ` + (z.mate < 0 ? `but then it is checkmate in ${-z.mate}.` : 'and the position still holds up.'); }
  else if (r.k === 'great') r.why = `The only strong move here. The next best move leaves ${pct(r.alt)} winning chances.` + (r.isBest && plan ? ` It ${plan.text}.` : '');
  else if (r.k === 'best') r.why = z.mate === 0 ? 'Checkmate. The game is over.' : z.mate < 0 ? `It keeps a forced checkmate in ${-z.mate}.` : r.isBest ? "The engine's first choice." + (plan ? ` It ${plan.text}.` : '') : "Just as strong as the engine's first choice.";
  else if (r.k === 'excellent') r.why = 'Almost as strong as the best move.';
  else if (r.k === 'good') r.why = 'A solid move. One other move was a little stronger.';
  else if (a.mate > 0 && r.k !== 'inaccuracy') r.why = [hurts, `There was a checkmate in ${a.mate} here.`].filter(Boolean).join(' ');
  else if (r.k === 'miss') r.why = `${Your(g, opp)} last move was an error, and this move does not punish it.`;
  else if (hurts && !(gain(plan) && !gain(reply) && !swap)) r.why = hurts;
  else if (gain(plan)) r.why = 'It misses a chance to win material.' + (hurts ? ' ' + hurts : '');
  else if (r.k === 'inaccuracy' || !z.pv.length) r.why = 'A small slip. A stronger move was there.';
  else r.why = `It lets ${them} play ${sanAt(g, i + 1, z.pv[0])}, which is strong.`;
  if (ERR.includes(r.k)) r.cause = z.mate > 0 ? 'mated' : a.mate > 0 ? 'nomate' : gain(reply) ? 'gave' : gain(plan) ? 'won'
    : swap ? 'trade' : { queen: 'queen', pawn: 'pawn', threat: 'threat', checks: 'king' }[reply && reply.kind] || (plan && plan.kind === 'pawn' ? 'won' : 'plan');
  return r;
}
const CAUSE = {   // [name, as a sentence after "You", what to practise]
  mated: ['Allowed checkmate', 'allowed checkmate', 'Before every move, look for checks against your king.'],
  nomate: ['Missed a checkmate', 'missed a checkmate', 'When the other king is open, look at every check first.'],
  gave: ['Gave away material', 'gave away material', 'Before you move, check what the other player can take next.'],
  won: ['Missed winning material', 'missed a chance to win material', 'Look for captures, checks and forks before you play a quiet move.'],
  pawn: ['Lost a pawn', 'lost a pawn', 'Before you move, count how often each of your pawns is attacked and defended.'],
  trade: ['Made a bad trade', 'made a bad trade', 'Before you trade, ask who stands better after it.'],
  threat: ['Let a piece be attacked', 'let a piece be attacked', 'After you pick a move, ask which of your pieces can be attacked next.'],
  king: ['Left the king open', 'left the king open to checks', 'Keep pawns in front of your king, and watch every check.'],
  queen: ['Let a pawn through', 'let a pawn through', 'Stop passed pawns early, before they get close to the last row.'],
  plan: ['Missed a better plan', 'missed a better plan', 'Compare two or three moves before you decide.']
};
function causes(g, c) { const o = {}; g.labels.forEach((r, i) => { if (r && g.moves[i].color === c && ERR.includes(r.k)) { const k = reason(g, i).cause; (o[k] ??= []).push(i); } }); return o; }

/* ================= the card for the current move ================= */
const leaf = `<svg viewBox="0 0 18 12" aria-hidden="true"><path d="M1 4.500h9V1l7 5-7 5V7.500H1z" fill="${ARROW}"/></svg>`;
function bestMoves(i) {
  const g = S.g, e = g.evals[i], r = g.labels[i]; if (!e || !e.pv.length) return '';
  const l = [e, ...(e.alts || [])].filter(x => x.pv.length);
  return `<div class="alt">${l.map((x, k) => { const s = sanAt(g, i, x.pv[0]), me = x.pv[0] === g.moves[i].uci; return s ? `<button data-a="${k}" class="num${me ? ' pl' : ''}" title="${me ? 'The move that was played. ' : ''}Show this line on the board">${k === 0 && BAD.includes(r.k) ? leaf : ''}${esc(s)} <i>${pct(Core.ep(x))}</i></button>` : ''; }).join('')}</div>`;
}
function drawCoach() {
  const g = S.g, el = $('vd'), L = S.line, m = g.moves[S.ply - 1], i = S.ply - 1, r = g.labels[i];
  if (L) {
    const at = mvNo(L.from), real = g.moves[L.from];
    el.innerHTML = `<div class="hd"><div><h2>${L.kind === 'better' ? 'The better line' : L.kind === 'alt' ? 'If ' + esc(L.moves[0].san) + ' is played' : 'What can follow'}</h2><p class="mut">${L.kind === 'next' || !real ? '' : `Instead of ${esc(real.san)} at move ${at}. `}These are the engine's moves, not the ones from your game.</p></div></div>
      <div class="ln">${L.moves.map((x, k) => `<button data-l="${k + 1}" class="${k + 1 === L.i ? 'on' : ''}">${x.color === 'w' || k === 0 ? no(L.from + k) + ' ' : ''}${esc(x.san)}</button>`).join('')}</div>
      <div class="act"><button class="btn s" id="lb">Back to the game</button><button class="btn q s" id="lr">Play again</button></div>`;
    $('lb').onclick = endLine; $('lr').onclick = () => { go(0); play(true); }; return;
  }
  if (i < 0) {
    el.innerHTML = `<div class="hd"><div><h2>Start of the game</h2><p class="mut">${g.sample ? 'This is an example game from Paris, 1858. Open Games to look back at your own.' : 'Watch it from here, or go straight to the moves that mattered.'}</p></div></div>
      <dl class="rows"><dt>White</dt><dd>${esc(g.meta.white)}${g.meta.wr ? ` (${esc(g.meta.wr)})` : ''}</dd><dt>Black</dt><dd>${esc(g.meta.black)}${g.meta.br ? ` (${esc(g.meta.br)})` : ''}</dd>${g.opening ? `<dt>Opening</dt><dd>${esc(g.opening)}</dd>` : ''}</dl>
      <div class="act"><button class="btn s" id="vp">Play the game</button><button class="btn q s" data-t="keys">Go to the turning points</button></div>`;
    $('vp').onclick = () => play(true); return;
  }
  if (!r) { el.innerHTML = `<div class="hd"><div><h2>${esc(m.san)}</h2><p>${esc(sentence(i))}</p></div></div><p class="mut">${g.done ? '' : 'The engine has not rated this move yet.'}</p>`; return; }
  reason(g, i);
  const tm = spent(g, i), bad = !r.isBest && !['book', 'forced', 'best'].includes(r.k), cont = g.evals[i + 1] && g.evals[i + 1].pv.length, [b, a] = beforeAfter(r);
  el.innerHTML = `<div class="hd">${icon(r.k, 46)}<div><h2>${esc(m.san)} ${K[r.k][2]}</h2><p>${esc(sentence(i))}${tm !== null ? ` <span class="mut">Thinking time: ${brief(tm)}.</span>` : ''}</p></div></div>
    <dl class="rows"><dt>Why</dt><dd>${esc(r.why)}</dd>
    ${r.k === 'forced' ? '' : `<dt>Best move</dt><dd>${bestMoves(i)}${r.note ? `<p>${esc(r.note)}</p>` : ''}</dd>`}
    <dt>Winning chances</dt><dd class="num"><span class="mt" style="--c:var(--${r.k})" aria-hidden="true"><i style="width:${a}%"></i>${b > a ? `<u style="width:${b - a}%"></u>` : ''}</span>${esc(You(g, m.color))}: ${b > a ? `<span class="nb">from <b>${b}%</b> to <b>${a}%</b></span>` : `<b>${a}%</b>`}</dd></dl>
    <div class="act">${bad ? '<button class="btn s" id="vb">Show better line</button>' : ''}${cont ? `<button class="btn ${bad ? 'q ' : ''}s" id="vn">What follows</button>` : ''}</div>`;
  if ($('vb')) $('vb').onclick = () => startLine(i, g.evals[i].pv, 'better');
  if ($('vn')) $('vn').onclick = () => startLine(i + 1, g.evals[i + 1].pv, 'next');
}

/* ================= the steps for the whole game ================= */
const TABS = ['summary', 'keys', 'improve'];
function showTabs() {
  const wide = $('side').classList.contains('wide'); if (wide && S.tab === 'moves') S.tab = 'summary';
  $('tabs').querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === S.tab));
  TABS.forEach(x => { $('p-' + x).hidden = S.tab !== x; });
  $('panes').hidden = S.tab === 'moves'; $('p-moves').hidden = !wide && S.tab !== 'moves';
}
function tab(t) {
  if (!S.g) return;
  S.tab = t; showTabs(); $('panes').scrollTop = 0; drawPane();
  if (t === 'keys') { const l = keyList(S.who); if (l.length && (S.line || !l.includes(S.ply - 1))) jumpTo(l[0] + 1); else markKey(); }
  if (t === 'moves') draw();
}
function drawPane() { ({ summary: drawSummary, keys: drawKeys, improve: drawImprove }[S.tab] || (() => { }))(); }
new ResizeObserver(() => { const s = $('side'), w = s.clientWidth >= 780; if (w !== s.classList.contains('wide')) { s.classList.toggle('wide', w); showTabs(); if (S.g) drawPane(); } else if (S.g) drawGraph(); }).observe($('side'));

/* ---- 1. summary ---- */
function ending(g) {
  const t = String(g.meta.how || ''), last = g.moves[g.moves.length - 1];
  if (last && /#$/.test(last.san)) return 'by checkmate';
  return { checkmated: 'by checkmate', timeout: 'on time', resigned: 'by resignation', abandoned: 'by abandonment', agreed: 'by agreement', repetition: 'by repetition', stalemate: 'by stalemate', insufficient: 'because neither side had enough pieces', '50move': 'by the 50-move rule', timevsinsufficient: 'because time ran out without enough pieces to win' }[t] || ((t.match(/\b(on time|by [a-z0-9 -]+)$/i) || [])[1] || '').toLowerCase();
}
const resultFor = (g, c) => (g.meta.result === '1/2-1/2' ? 'draw' : (g.meta.result === '1-0') === (c === 'w') ? 'win' : 'loss');
function headline(g) {
  const c = pov(g), r = resultFor(g, c), how = ending(g), you = mySide(g.meta);
  return (r === 'draw' ? 'Draw' : you ? (r === 'win' ? 'You won' : 'You lost') : `${nameOf(g, r === 'win' ? c : flipc(c))} won`) + (how ? ' ' + how : '');
}
function story(g) {
  const c = pov(g), you = mySide(g.meta) === c, who = You(g, c), were = you ? 'were' : 'was', n = g.moves.length, P = i => chance(g, i, c), rows = [];
  const k = Math.min(20, n), p = P(k);
  if (p !== null) rows.push(['Opening', `${g.opening || 'An unusual opening'}. After ${many(Math.ceil(k / 2), 'move')} ${you ? 'you' : who} ${were} ${p >= .75 ? 'clearly ahead' : p >= .58 ? 'a little ahead' : p > .42 ? 'about level' : p > .25 ? 'a little behind' : 'clearly behind'}.`]);
  const big = g.labels.map((r, i) => ({ r, i })).filter(x => x.r).sort((x, y) => y.r.loss - x.r.loss)[0];
  if (big && big.r.loss > .1) {
    const m = g.moves[big.i], mine = m.color === c, b = mine ? big.r.epBefore : 1 - big.r.epBefore, a = mine ? big.r.epAfter : 1 - big.r.epAfter;
    rows.push(['Biggest moment', `Move ${mvNo(big.i)}. ${You(g, m.color)} played ${m.san}, ${K[big.r.k][2].replace('is ', '')}. ${Your(g, c)} winning chances went from ${pct(b)} to ${pct(a)}.`, big.i + 1]);
  } else if (g.done) rows.push(['Biggest moment', 'There was none. Neither player made a serious error.']);
  if (P(n) === null) return rows;
  let hi = 0, hp = 0, lo = 1, lp = 0; for (let i = 0; i <= n; i++) { const x = P(i); if (x === null) continue; if (x > hi) { hi = x; hp = i; } if (x < lo) { lo = x; lp = i; } }
  const res = resultFor(g, c), end = P(n), at = i => (i ? mvNo(i - 1) : 1);
  if (res !== 'win' && end >= .75) rows.push(['At the end', `${who} still had ${pct(end)} winning chances when the game ended ${ending(g)}.`]);
  else if (res !== 'win' && hi >= .75) rows.push(['Missed chance', `${who} had ${pct(hi)} winning chances at move ${at(hp)}, but the lead slipped away.`, hp]);
  else if (res === 'win' && lo <= .25) rows.push(['Comeback', `${who} ${were} down to ${pct(lo)} winning chances at move ${at(lp)}, then turned the game around.`, lp]);
  else if (res === 'win') rows.push(['Overall', `${Your(g, c)} winning chances never fell below ${pct(lo)}.`]);
  else if (res === 'loss') rows.push(['Overall', `${Your(g, c)} winning chances never rose above ${pct(hi)}.`]);
  else rows.push(['Overall', `${Your(g, c)} winning chances stayed between ${pct(lo)} and ${pct(hi)}.`]);
  return rows;
}
function drawSummary() {
  const g = S.g, m = g.meta, el = $('p-summary'), c = pov(g), o = flipc(c), nm = s => esc(You(g, s));
  if (!g.labels.some(Boolean)) { el.innerHTML = `<h2>${esc(headline(g))}</h2><p class="mut">The engine is reading the game. The first ratings appear here in a few seconds.</p>`; return; }
  const cnt = s => { const q = {}; g.labels.forEach((r, i) => { if (r && g.moves[i].color === s) q[r.k] = (q[r.k] || 0) + 1; }); return q; }, a = cnt(c), b = cnt(o);
  const acc = s => Core.accuracy(g.labels, g.moves, s), A = acc(c), B = acc(o);
  const cell = (q, k, s) => (q[k] ? `<button data-j="${k}" data-s="${s}" title="Go to the next one">${q[k]}</button>` : '<span class="z">0</span>');
  const group = (t, ks) => `<tbody><tr class="gp"><td>${t}</td><td>${ks.reduce((n, k) => n + (a[k] || 0), 0)}</td><td>${ks.reduce((n, k) => n + (b[k] || 0), 0)}</td></tr>${ks.map(k => `<tr><td><span>${icon(k, 24)}${K[k][0]}<small>${K[k][3]}</small></span></td><td>${cell(a, k, c)}</td><td>${cell(b, k, o)}</td></tr>`).join('')}</tbody>`;
  const n = keyList('me').length, link = m.url && /^https:\/\/www\.chess\.com\//.test(m.url), scroll = $('panes').scrollTop;
  el.innerHTML = `<h2 class="hdl">${esc(headline(g))}</h2><p class="mut">${g.sample ? 'An example game, played in Paris in 1858.' : esc(`Against ${nameOf(g, o)}${(o === 'w' ? m.wr : m.br) ? ` (${o === 'w' ? m.wr : m.br})` : ''}, ${m.cls ? m.cls + ', ' : ''}${when(m.end)}.`)}</p>
    <dl class="rows">${story(g).map(([t, x, p]) => `<dt>${t}</dt><dd>${esc(x)}${p ? ` <button class="lnk" data-g="${p}">Show it</button>` : ''}</dd>`).join('')}</dl>
    <h3>Who was winning</h3>
    <div class="gr" id="gr"><div class="gy"><span title="${nm(c)}">${nm(c)}</span><span>Level</span><span title="${nm(o)}">${nm(o)}</span></div><svg id="gs" role="img" aria-label="${esc(Your(g, c))} winning chances through the game"></svg></div>
    <h3>Accuracy</h3>
    <div class="bars"><span>${nm(c)}</span><i style="width:${A || 0}%"></i><b>${A === null ? '-' : one(A)}</b><span>${nm(o)}</span><i class="o" style="width:${B || 0}%"></i><b>${B === null ? '-' : one(B)}</b></div>
    ${m.cc ? `<p class="mut">Chess.com's own number: ${one(m.cc[c === 'w' ? 0 : 1])} for ${mySide(m) ? 'you' : nm(c)} and ${one(m.cc[c === 'w' ? 1 : 0])} for ${nm(o)}.</p>` : ''}
    <h3>How good the moves were</h3>
    <table class="ct"><thead><tr><th></th><th title="${nm(c)}">${nm(c)}</th><th title="${nm(o)}">${nm(o)}</th></tr></thead>${group('Good moves', ['brilliant', 'great', 'best', 'excellent', 'good', 'book'])}${group('Weak moves', BAD)}</table>
    <div class="nx"><button class="btn" data-t="keys">${n ? `Next: ${many(n, 'turning point')}` : 'Next: turning points'}</button>${g.done && !g.sample && g.level !== 'max' ? '<button class="btn q" id="deeper">Check again at maximum depth</button>' : ''}</div>
    ${g.done && !g.sample ? `<p class="foot">Reviewed with ${levelNote(g.level)}. ${link ? `<a href="${esc(m.url)}" target="_blank" rel="noopener">Open this game on Chess.com</a>` : ''}</p>` : ''}`;
  if ($('deeper')) $('deeper').onclick = () => enqueue(m, { open: true, fresh: true, level: 'max' });
  $('panes').scrollTop = scroll; wireGraph(); drawGraph();
}
let GX = () => 0;
function drawGraph() {
  const g = S.g, s = $('gs'); if (!g || !s || !s.clientWidth) return;
  const c = pov(g), W = s.clientWidth, H = 140, n = g.moves.length, X = i => (n ? i / n : 0) * W, Y = p => 4 + (1 - p) * (H - 8), mid = Y(.5); GX = X;
  const pts = []; for (let i = 0; i <= n; i++) { const p = chance(g, i, c); if (p === null) break; pts.push([X(i), Y(p)]); }
  s.setAttribute('viewBox', `0 0 ${W} 164`); let h = '';
  if (pts.length > 1) {
    const d = `M0 ${mid}${pts.map(p => `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('')}L${pts[pts.length - 1][0].toFixed(1)} ${mid}z`;
    h += `<clipPath id="cu"><rect x="0" y="0" width="${W}" height="${mid}"/></clipPath><clipPath id="cd"><rect x="0" y="${mid}" width="${W}" height="${H}"/></clipPath><path d="${d}" fill="var(--accent)" clip-path="url(#cu)"/><path d="${d}" fill="var(--behind)" clip-path="url(#cd)"/>`;
  }
  h += `<line x1="0" x2="${W}" y1="${mid}" y2="${mid}" stroke="var(--mut)"/>`;
  const st = n > 120 ? 20 : n > 50 ? 10 : 5; for (let k = st; k * 2 - 1 <= n; k += st) h += `<text x="${X(k * 2 - 1).toFixed(1)}" y="160" text-anchor="middle" font-size="14" fill="var(--mut)">${k === st ? 'Move ' : ''}${k}</text>`;
  keyList(S.who).forEach(i => { if (pts[i + 1]) h += `<circle cx="${Math.max(7, Math.min(W - 7, pts[i + 1][0])).toFixed(1)}" cy="${pts[i + 1][1].toFixed(1)}" r="6" fill="var(--${g.labels[i].k})" stroke="var(--bg)" stroke-width="2"/>`; });
  s.innerHTML = h + `<line id="gc" y1="0" y2="${H}" stroke="var(--ink)" stroke-width="2"/>`; drawCursor();
}
function drawCursor() { const c = $('gc'), s = $('gs'); if (c && s) { const x = Math.max(1, Math.min(s.clientWidth - 1, GX(S.line ? S.line.from : S.ply))); c.setAttribute('x1', x); c.setAttribute('x2', x); } }
function wireGraph() {
  const s = $('gs'), box = $('gr'); let tip; const off = () => { if (tip) { tip.remove(); tip = null; } };
  const at = e => { const b = s.getBoundingClientRect(); return Math.max(0, Math.min(S.g.moves.length, Math.round((e.clientX - b.left) / b.width * S.g.moves.length))); };
  s.onpointermove = e => {
    const g = S.g, p = at(e), v = chance(g, p, pov(g)), r = g.labels[p - 1]; if (e.buttons) jumpTo(p);
    if (v === null) return off(); if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; box.append(tip); }
    tip.innerHTML = `${p ? `Move ${mvNo(p - 1)}: <b>${esc(g.moves[p - 1].san)}</b>${r ? ', ' + K[r.k][0].toLowerCase() : ''}` : 'Start'}<br>${esc(Your(g, pov(g)))} winning chances: <b>${pct(v)}</b>`;
    const x = s.offsetLeft + GX(p); tip.style.left = Math.max(0, Math.min(box.clientWidth - tip.offsetWidth, x - tip.offsetWidth / 2)) + 'px'; tip.style.top = (-tip.offsetHeight - 4) + 'px';
  };
  s.onpointerdown = e => jumpTo(at(e)); s.onpointerleave = off;
}

/* ---- 2. turning points ---- */
function keyList(who) { const g = S.g, c = who === 'opp' ? flipc(pov(g)) : pov(g), o = []; g.labels.forEach((r, i) => { if (r && KEYK.includes(r.k) && g.moves[i].color === c) o.push(i); }); return o; }
function drawKeys() {
  const g = S.g, el = $('p-keys'), c = pov(g), mine = keyList('me'), theirs = keyList('opp'), l = S.who === 'opp' ? theirs : mine, who = S.who === 'opp' ? flipc(c) : c;
  el.innerHTML = `<div class="kh"><div class="seg" role="group" aria-label="Whose moves"><button data-w="me" aria-pressed="${S.who !== 'opp'}"><span>${esc(Your(g, c))} moves</span>${mine.length}</button><button data-w="opp" aria-pressed="${S.who === 'opp'}"><span>${esc(Your(g, flipc(c)))} moves</span>${theirs.length}</button></div>
    ${l.length ? '<div class="stp"><span class="num" id="kn"></span><button class="btn q s" data-k="-1">Back</button><button class="btn s" data-k="1">Next</button></div>' : ''}</div>
    ${l.length ? `<ol class="kl">${l.map((i, n) => { const r = reason(g, i); return `<li><button data-g="${i + 1}"><span class="n">${n + 1}</span>${icon(r.k, 28)}<span><b>Move ${mvNo(i)}: ${esc(g.moves[i].san)}</b>, ${K[r.k][0].toLowerCase()}<small>${esc(r.why)}</small></span><em title="Winning chances lost">${ERR.includes(r.k) ? `-${lostPct(r)}%` : ''}</em></button></li>`; }).join('')}</ol>` : `<p>${g.done ? 'None in this game.' : 'None found yet.'}</p>`}
    <p class="mut">This list has ${esc(Your(g, who)).replace(/^Your$/, 'your')} brilliant and strong moves, and ${mySide(g.meta) === who ? 'your' : 'their'} mistakes, missed chances and blunders.</p>
    <div class="nx"><button class="btn${l.length ? ' q' : ''}" data-t="improve">Next: what to improve</button></div>`;
  markKey();
}
function markKey() {
  if (S.tab !== 'keys') return;
  const l = keyList(S.who), k = S.line ? l.indexOf(S.line.back - 1) : l.indexOf(S.ply - 1), kn = $('kn');
  $('p-keys').querySelectorAll('.kl button').forEach((b, n) => { const on = n === k; if (on && !b.classList.contains('on')) b.scrollIntoView({ block: 'nearest' }); b.classList.toggle('on', on); });
  if (kn) kn.textContent = k < 0 ? many(l.length, 'move') : `${k + 1} of ${l.length}`;
}
function stepKey(d) {
  const l = keyList(S.who); if (!l.length) return;
  const at = S.line ? S.line.back : S.ply, next = d > 0 ? l.find(i => i + 1 > at) : [...l].reverse().find(i => i + 1 < at);
  if (next !== undefined) jumpTo(next + 1); else if (d > 0 && S.tab === 'keys') tab('improve'); else jumpTo((d > 0 ? l[0] : l[l.length - 1]) + 1);
}
function jump(f) {
  const g = S.g, n = g.moves.length;
  for (let k = 0; k < n; k++) { const i = (S.ply + k) % n, r = g.labels[i]; if (r && f(r, i)) return jumpTo(i + 1); }
}

/* ---- 3. what to improve ---- */
function drawImprove() {
  const g = S.g, el = $('p-improve'), c = pov(g), you = mySide(g.meta) === c, who = You(g, c), cost = l => l.reduce((t, i) => t + g.labels[i].loss, 0);
  const cz = Object.entries(causes(g, c)).sort((a, b) => (a[0] === 'plan') - (b[0] === 'plan') || cost(b[1]) - cost(a[1]));   // what cost most comes first, the catch-all last
  const errs = g.labels.map((r, i) => ({ r, i })).filter(x => x.r && g.moves[x.i].color === c && BAD.includes(x.r.k)).sort((a, b) => b.r.loss - a.r.loss), big = errs.filter(x => ERR.includes(x.r.k));
  const top = cz[0], tm = timeStats(g, c);
  const phs = ['opening', 'middlegame', 'endgame'].map(p => { const f = i => g.ph[i] === p; return [p, Core.accuracy(g.labels, g.moves, c, f), big.filter(x => f(x.i)).length]; }).filter(x => x[1] !== null), low = phs.slice().sort((a, b) => a[1] - b[1])[0];
  let h = top ? `<h2 class="hdl">${esc(who)} ${CAUSE[top[0]][1]} ${times(top[1].length)}</h2><p>${CAUSE[top[0]][2]}</p>` : `<h2 class="hdl">${g.done ? 'Nothing big to fix in this game' : 'No serious errors so far'}</h2><p class="mut">${esc(who)} made no mistakes, missed chances or blunders.</p>`;
  if (errs.length) h += `<h3>${top ? 'Fix these first' : 'Small slips to look at'}</h3><ol class="kl">${errs.slice(0, 3).map(({ r, i }, n) => { const b = sanAt(g, i, r.best); return `<li><button data-g="${i + 1}"><span class="n">${n + 1}</span>${icon(r.k, 28)}<span><b>Move ${mvNo(i)}: ${esc(g.moves[i].san)}</b>, ${K[r.k][0].toLowerCase()}<small>${b ? `Play ${esc(b)} instead.` : ''}</small></span><em>-${lostPct(r)}%</em></button></li>`; }).join('')}</ol>`;
  if (cz.length) h += `<h3>Why ${you ? 'your' : 'the'} errors happened</h3><div class="cz">${cz.map(([k, l]) => `<div><strong>${l.length}</strong><div><b>${CAUSE[k][0]}</b> <span class="mut">at ${l.length === 1 ? 'move' : 'moves'}</span> ${l.map(i => `<button class="lnk" data-g="${i + 1}">${mvNo(i)}</button>`).join(', ')}</div>${k === (top && top[0]) ? '' : `<p class="mut">${CAUSE[k][2]}</p>`}</div>`).join('')}</div>`;
  h += `<h3>${phs.length > 1 && big.length ? `The ${low[0]} was the weakest part` : 'Accuracy in each part of the game'}</h3><div class="ph">${phs.map(([p, v, e]) => `<span>${cap(p)}</span><i class="${phs.length > 1 && p !== low[0] ? 'o' : ''}" style="width:${v}%"></i><b>${Math.round(v)}</b><em>${many(e, 'error')}</em>`).join('')}</div>`;
  if (tm) h += `<h3>Thinking time</h3><p>${dur(tm[0])} on average for errors, ${dur(tm[1])} for other moves. ${tm[0] < tm[1] * .75 ? 'The errors were played faster, so slow down when the position gets sharp.' : tm[0] > tm[1] * 1.25 ? 'The errors came after longer thinking, so speed was not the problem.' : 'Speed did not make the difference.'}</p>`;
  el.innerHTML = h + '<div class="nx"><button class="btn" id="ig">Review another game</button><button class="btn q" id="ip">See your progress</button></div>';
  $('ig').onclick = () => show('games'); $('ip').onclick = () => show('progress');
}

/* ---- all moves ---- */
const no = i => mvNo(i) + (i % 2 ? '...' : '.');
function drawMoves() {
  const g = S.g, sc = $('mv').scrollTop; let h = '', last = '';
  g.moves.forEach((m, i) => {
    if (i % 2 === 0) { if (g.ph[i] !== last) { last = g.ph[i]; h += `<h4>${cap(last)}</h4>`; } h += `<span>${mvNo(i)}</span>`; }
    const r = g.labels[i];
    h += `<button data-g="${i + 1}" ${r ? `title="${K[r.k][0]}"` : ''}>${r ? icon(r.k, 18) : '<i style="width:18px"></i>'}${esc(m.san)}</button>`;
  });
  $('mv').innerHTML = h + `<div class="end mut">${esc(headline(g))}</div>`; $('mv').scrollTop = sc;
}

/* every click inside the right-hand side */
$('side').onclick = e => {
  const b = e.target.closest('button'); if (!b || !S.g) return; const d = b.dataset, g = S.g;
  if (d.t) tab(d.t);
  else if (d.g) jumpTo(+d.g);
  else if (d.l) { pause(); go(+d.l); }
  else if (d.a) { const i = S.ply - 1, x = [g.evals[i], ...(g.evals[i].alts || [])].filter(y => y.pv.length)[+d.a]; startLine(i, x.pv, 'alt'); }
  else if (d.j) jump((r, i) => r.k === d.j && g.moves[i].color === d.s);
  else if (d.k) stepKey(+d.k);
  else if (d.w) { S.who = d.w; drawScrub(); drawKeys(); const l = keyList(S.who); if (l.length) jumpTo(l[0] + 1); }
};
$('rng').oninput = e => jumpTo(+e.target.value);


/* ================= finished games, from Chess.com's public data service ================= */
const G = { made: 0, asked: 0, asked2: 0, arch: [], at: 0, list: [], seen: new Set(), skipped: 0, bad: 0, busy: false, err: '', run: 0, ctl: null };
const API = 'https://api.chess.com/pub/player/', gamesOf = u => `${API}${encodeURIComponent(u)}/games/`;
// asks one address of Chess.com's public data service
async function askChess(url, signal = G.ctl && G.ctl.signal) {
  let r;
  try { r = await fetch(url, { cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.any([AbortSignal.timeout(40000), ...(signal ? [signal] : [])]) }); }
  catch (e) { throw new Note(e.name === 'TimeoutError' ? 'Chess.com did not answer in time. Try again in a minute, or paste a game below.' : 'Could not reach Chess.com. Check your connection and try again, or paste a game below.'); }
  if (r.status === 404) throw new Note('Chess.com has no player with that username. Check the spelling.');
  if (r.status === 429) throw new Note('Chess.com is asking for a short pause. Try again in a minute.');
  if (!r.ok) throw new Note(`Chess.com answered with an error (${r.status}). Try again in a minute.`);
  return r;
}
const madeAt = r => { const t = Date.parse(r.headers.get('last-modified')); return isNaN(t) ? Date.now() : Math.min(t, Date.now()); };   // when Chess.com wrote this copy of a list
// asks for a list. Anything that is not such a list is refused.
async function api(url, list, signal) {
  const r = await askChess(url, signal); let d = null;
  try { d = await r.json(); } catch (e) { /* not data, or it broke off */ }
  if (!Array.isArray(obj(d)[list])) throw new Note('Chess.com sent an answer that this page could not read. Try again later, or paste a game below.');
  d.made = madeAt(r); return d;
}
function take(games) {
  let add = 0;
  for (const x of games) {
    if (!x || typeof x !== 'object') { G.bad++; continue; }
    if (x.rules !== 'chess' || !x.pgn) { G.skipped++; continue; }
    let m = null; try { m = cleanMeta(metaFromApi(x)); } catch (e) { /* counted below */ }
    if (!m) { G.bad++; continue; }                       // a damaged entry is left out, the others still load
    add += addGame(m);
  }
  G.list.sort((a, b) => b.end - a.end); return add;
}
function addGame(m) { if (G.seen.has(m.id)) return 0; G.seen.add(m.id); G.list.push(m); return 1; }
// the months in which a player finished games, newest first. The answer lists addresses. Only the month is taken from them, so they cannot lead anywhere else.
async function monthsOf(u, signal) {
  return (await api(gamesOf(u) + 'archives', 'archives', signal)).archives.map(a => (str(a, 200).match(/\/games\/(\d{4}\/\d\d)$/) || [])[1]).filter(Boolean).reverse();
}
async function fetchGames() {
  const u = me(), run = ++G.run; if (!u) return;
  if (G.ctl) G.ctl.abort(); G.ctl = new AbortController();   // a new name replaces whatever was still loading
  G.busy = true; G.arch = []; G.list = []; G.seen = new Set(); G.skipped = G.bad = 0; G.err = ''; drawGames();
  try {
    const l = await monthsOf(u); if (run !== G.run) return;
    G.arch = l; G.at = 0;
    await more(20);
  } catch (e) { if (run === G.run) G.err = told(e, 'The list of games could not be read. Try again in a minute.'); }
  if (run === G.run) { G.busy = false; drawGames(); }
}
async function more(min) { let n = 0; const run = G.run, u = me(); while (G.at < G.arch.length && n < min) { const d = await api(gamesOf(u) + G.arch[G.at], 'games'); if (run !== G.run) return; if (!G.at++) { G.made = d.made; G.asked = Date.now(); } n += take(d.games); } }
// Chess.com files games by month, in US Pacific time
function monthOf(time) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' }).formatToParts(time).map(x => [x.type, x.value]));
  return `${p.year}/${p.month}`;
}
// Looks for games that finished after the list was loaded. Chess.com can keep handing out the same copy of a list for
// a few minutes, or for up to 12 hours. So when this month's list is an old copy, the list for the time control you played last is asked as
// well: it is written separately and may be newer. (For a game that has just ended, pasting it always works.)
const FRESH = 2 * 60000;
async function refresh() {
  while (G.busy) await new Promise(r => setTimeout(r, 100));
  const u = me(), run = G.run; if (!u) return;
  // asks for one list and adds what is new. True unless you changed the name in the meantime.
  const look = async (what, silent) => {
    G.busy = true; drawGames();
    try { const d = await api(gamesOf(u) + what, 'games'); if (run === G.run) { take(d.games); G.made = Math.max(G.made, d.made); } }
    catch (e) { if (!silent && run === G.run && !/no player/.test(told(e, ''))) say(told(e, 'New games could not be loaded. Try again in a minute.'), 8000); }
    if (run === G.run) G.busy = false; return run === G.run;
  };
  const waited = t => Date.now() - G.made > FRESH && Date.now() - t > 10000;   // never more than one question every 10 seconds
  if (!G.arch.length) { await fetchGames(); return; }
  if (waited(G.asked)) { G.asked = Date.now(); if (!await look(monthOf(Date.now() - 150000))) return; }
  const live = G.list.find(m => mySide(m) && m.cls !== 'daily' && /^\d+(\+\d+)?$/.test(m.tc));
  if (!G.err && live && waited(G.asked2)) { G.asked2 = Date.now(); const [base, inc] = live.tc.split('+'); if (!await look(`live/${base}/${inc || 0}`, true)) return; }
  drawGames();
}
$('again2').onclick = refresh;

function drawGames() {
  const u = user(), done = index(), idx = Object.fromEntries(done.map(x => [x.id, x])), el = $('gl');
  $('gh').textContent = u ? `Finished games for ${u}` : 'Welcome to Chess Lookback';
  const stale = done.filter(x => x.v !== VERSION).length;
  const old = Date.now() - G.made > FRESH, at = new Date(G.made), today = at.toDateString() === new Date().toDateString();
  $('gsub').hidden = !u || !G.list.length; $('again2').hidden = G.busy || !old; $('now').hidden = !u;
  $('gsw').textContent = G.busy ? 'Looking for new games...' : old ? `Chess.com last updated this list ${today ? 'at' : 'on ' + when(G.made / 1000) + ' at'} ${at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. Newer games can take from a few minutes to 12 hours to appear.` : 'This list is up to date.';
  $('redo').hidden = !stale; $('redo').textContent = `Redo ${stale} older ${stale === 1 ? 'review' : 'reviews'}`;
  $('ld').textContent = LEVELS[$('level').value].help;
  $('gt').hidden = !u; $('older').hidden = G.busy || G.at >= G.arch.length || !G.list.length;
  if (!u) {
    if ($('hf')) return;
    el.innerHTML = `<div class="hello"><p>See what decided every game you play, which moves cost you, and what to practise next. Enter your Chess.com username to load your finished games.</p>
      <form id="hf"><label for="hu">Chess.com username</label><div><input class="fld" id="hu" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="60" required value="${esc(Hello.name)}"><button class="btn">Agree and load my games</button></div></form>
      <div class="deal"><h3>What happens with your username</h3><p>It is sent to Chess.com, and to nobody else, to ask for the public list of your finished games. Your username, your games and your reviews are saved in this browser only. The makers of Chess Lookback receive nothing. No password is needed.</p></div>
      <p><button class="lnk" id="ex">Show me an example review first</button></p></div>`;
    $('hf').onsubmit = e => { e.preventDefault(); setUser($('hu').value); };
    $('ex').onclick = () => openGame(SAMPLE, 31); return;
  }
  if (G.busy && !G.list.length) { el.innerHTML = '<p class="mut">Loading games from Chess.com...</p>'; return; }
  if (G.err) { el.innerHTML = `<div class="empty"><h3>${esc(G.err)}</h3><button class="btn" id="again">Try again</button></div>`; $('again').onclick = fetchGames; return; }
  const f = $('fs').value, l = shown().filter(m => !f || (f === 'yes') === !!idx[m.id]); if (!l.length) { el.innerHTML = '<p class="mut">No finished games match. Change Time control or Show above.</p>'; return; }
  const wait = new Set(Q.jobs.concat(Q.cur || []).map(j => j.meta.id));
  el.innerHTML = `<table class="tb gm"><thead><tr><th>Result</th><th>Opponent</th><th class="x">You played</th><th class="x">Type</th><th class="x">Date</th><th>Accuracy</th><th class="x">Errors</th><th></th></tr></thead><tbody>${l.slice(0, 200).map(m => {
    const c = mySide(m), win = m.result === '1/2-1/2' ? 'draw' : (m.result === '1-0') === (c === 'w') ? 'win' : 'loss', s = idx[m.id], opp = c === 'w' ? m.black : m.white, r = c === 'w' ? m.br : m.wr;
    const er = s && ['blunder', 'mistake', 'miss'].filter(k => s.counts[k]).map(k => `<span title="${K[k][0]}">${icon(k, 20)}${esc(s.counts[k])}<span hidden>${K[k][0]}</span></span>`).join('');
    return `<tr class="g"><td><span class="res ${win}">${cap(win)}</span></td><td><b>${esc(opp)}</b> <span class="mut">${esc(r || '')}</span></td><td class="x">${c === 'w' ? 'White' : 'Black'}</td><td class="x">${esc(cap(m.cls || 'other'))}</td><td class="x">${when(m.end)}</td><td>${s ? `<b>${one(s.acc)}</b>` : '<span class="mut">Not reviewed</span>'}</td><td class="x">${s ? (er ? `<div class="er">${er}</div>` : 'None') : ''}</td><td><button class="btn s q${s ? '' : ' go'}" data-id="${esc(m.id)}">${wait.has(m.id) ? 'In progress' : s ? 'Open' : 'Review'}</button></td></tr>`;
  }).join('')}</tbody></table>${G.skipped ? `<p class="mut" style="padding-top:12px">${G.skipped} variant games (such as Chess960) are not shown.</p>` : ''}${G.bad ? `<p class="mut" style="padding-top:12px">${many(G.bad, 'game')} could not be read and ${G.bad === 1 ? 'is' : 'are'} not shown.</p>` : ''}`;
}
const shown = () => { const t = $('tc').value; return G.list.filter(m => mySide(m) && (!t || m.cls === t)); };
$('gl').onclick = e => {
  const b = e.target.closest('[data-id]'); if (!b) return; const m = G.list.find(x => x.id === b.dataset.id), cur = Q.cur && Q.cur.meta.id === m.id ? Q.cur.game : null;
  if (cur) return openGame(cur, 0);
  const g = loadSaved(m.id); if (g) return openGame(g, 0);
  Q.jobs = Q.jobs.filter(j => j.meta.id !== m.id); Q.jobs.unshift({ meta: m, opt: { open: true } }); pump(); if (Q.cur && Q.cur.meta.id !== m.id) { say('That game is next in line.', 3000); drawGames(); }
};
$('rev10').onclick = () => {
  const have = new Set(index().map(x => x.id)), l = shown().slice(0, 10).filter(m => !have.has(m.id));
  if (!l.length) return say('The latest 10 games here are already reviewed.', 4000); l.forEach(m => enqueue(m)); drawGames();
};
$('redo').onclick = () => { index().filter(x => x.v !== VERSION).reverse().forEach(x => { const r = cleanSaved(store.get('g:' + x.id, null)); if (r) enqueue(r.meta); }); drawGames(); };
$('older').onclick = async () => { const run = G.run; $('older').disabled = true; try { await more(30); } catch (e) { if (run === G.run) say(told(e, 'Older games could not be loaded. Try again in a minute.'), 8000); } $('older').disabled = false; drawGames(); };
$('tc').onchange = $('fs').onchange = drawGames; $('level').onchange = () => { store.set('level', $('level').value); drawGames(); };
const Hello = { name: '' };   // a name to suggest on the welcome screen
function setUser(t) {
  const u = str(t, 300).trim().replace(/^.*\/member\//, '').replace(/[/?#].*$/, '').replace(/^@/, ''); if (!u) return;
  if (!/^[\w-]{1,50}$/.test(u)) return say('A Chess.com username has only letters, numbers, _ and -. Check the spelling.', 8000);
  say('');
  store.set('user', u); G.made = 0; $('gl').innerHTML = ''; drawMe(); fetchGames(); show('games');
  if (Find.wait) findGame(Find.wait);
}
$('uf').onsubmit = e => { e.preventDefault(); setUser($('user').value); };
function paste(text) {
  try {
    const m = metaFromPgn(text.trim()), old = loadSaved(m.id); say(''); $('pgn').value = '';
    if (old) return openGame(old, 0);
    Q.jobs = Q.jobs.filter(j => j.meta.id !== m.id); Q.jobs.unshift({ meta: m, opt: { open: true } }); pump();
    if (Q.cur && Q.cur.meta.id !== m.id) say('That game is next in line.', 4000);
  } catch (e) { say(told(e, 'That does not read as a PGN. Copy the whole PGN text and try again.'), 9000); }
}
$('pgo').onclick = () => paste($('pgn').value);
$('pbtn').onclick = async () => {
  let t = ''; try { t = await navigator.clipboard.readText(); } catch (e) { return say(`Press ${PASTE} to paste the game.`, 9000); }   // the browser asks once whether this page may paste
  if (t.trim()) paste(t); else say('Nothing is copied yet. Copy the PGN of the game first.', 7000);
};
// Ctrl+V works anywhere on the page, not only in the box
addEventListener('paste', e => { if (/INPUT|TEXTAREA/.test(e.target.tagName) || $('guide').open) return; const t = e.clipboardData.getData('text/plain'); if (t.trim()) { e.preventDefault(); paste(t); } });

/* the toolbar button: after a game it starts the review of that game */
async function arrive() {
  if (!me()) return;
  await refresh();
  const top = G.list.filter(mySide)[0]; if (!top || Date.now() / 1000 - top.end > 1800 || (Q.cur && Q.cur.meta.id === top.id) || index().some(x => x.id === top.id)) return;
  Q.jobs = Q.jobs.filter(j => j.meta.id !== top.id); Q.jobs.unshift({ meta: top, opt: { open: true, autoplay: true } }); pump();
  if (Q.cur && Q.cur.meta.id !== top.id) say('Your new game is next in line.', 4000);
}
// only the extension's own background part may ask for something. The popup on Chess.com has a tab, so it is not listened to here.
chrome.runtime.onMessage.addListener((m, from, answer) => {
  if (from.id !== chrome.runtime.id || from.tab) return;
  const g = obj(m).type === 'game' ? cleanRef(m.ref) : null; if (g) findGame(g); else if (obj(m).type === 'arrive') arrive();
  answer(true);
});

/* ================= the review popup on Chess.com ================= */
const ACCESS = { origins: ['https://www.chess.com/*'] };   // card.js runs there, and nowhere else
let cardOn = true, allowed = true;
async function drawCard() {
  if (!chrome.storage) {                                         // the files are new, but the browser still runs the version from before
    $('cdt').textContent = 'This is new. To use it, open the extensions page of your browser and click Update.'; $('cdb').hidden = true; return;
  }
  const s = await chrome.storage.local.get({ card: true, auto: false }); allowed = await chrome.permissions.contains(ACCESS); cardOn = allowed && s.card !== false;
  $('cdt').textContent = cardOn ? 'It is on. When a game is over, it appears in the lower right corner of the Chess.com page.'
    : allowed ? 'It is off. When you turn it on, it offers the review on the Chess.com page after a game. It does nothing while you play.'
      : 'Your browser does not let it appear on www.chess.com. Click Turn it on, and choose Allow when the browser asks.';
  $('cdb').textContent = cardOn ? 'Turn it off' : 'Turn it on'; $('cdb').className = cardOn ? 'btn q' : 'btn'; $('cda').hidden = !cardOn; $('cdx').checked = s.auto === true;
}
$('cdb').onclick = () => (allowed ? Promise.resolve(true) : chrome.permissions.request(ACCESS)).then(async ok => {
  if (!ok) return say('It stays off, because the browser was not allowed to show it on www.chess.com.', 7000);
  const on = !cardOn; await chrome.storage.local.set({ card: on });
  say(on ? 'Turned on. When a game is over, look in the lower right corner of the Chess.com page.' : 'Turned off. It does not appear on Chess.com any more.', on ? 9000 : 6000);
}).catch(() => say('The browser could not change this. Try again.', 6000)).then(drawCard);
$('cdx').onchange = () => chrome.storage.local.set({ auto: $('cdx').checked });
chrome.permissions.onAdded.addListener(drawCard); chrome.permissions.onRemoved.addListener(drawCard); if (chrome.storage) chrome.storage.onChanged.addListener(drawCard);

/* ================= one game, asked for by that button ================= */
// ref: the kind and number of the game, the names of the players, and when it ended (0 if that was before the page was opened)
const Find = { run: 0, ctl: null, last: null, wait: null };
const LOOKING = "Looking in Chess.com's public list...", VARIANT = 'That was a variant, such as Chess960. Only games of normal chess can be reviewed.';
const sleep = ms => new Promise(r => setTimeout(r, ms));
function cleanRef(r) {
  r = obj(r); const names = (Array.isArray(r.names) ? r.names : []).filter(n => /^[\w-]{1,50}$/.test(str(n, 60))).slice(0, 2);
  return /^\d{1,15}$/.test(str(r.id, 20)) ? { kind: r.kind === 'daily' ? 'daily' : 'live', id: r.id, names, over: num(r.over, 1, 1e11) || 0 } : null;
}
// the box at the top of the Games screen. part: how much of the wait is over. again: the search is finished and found nothing
function finding(title, text, part, again) {
  $('find').hidden = !title; if (!title) return;
  if ($('fit').textContent !== title) $('fit').textContent = title;
  $('fip').textContent = text; $('fib').hidden = part === undefined; $('fib').firstChild.style.width = 100 * Math.min(1, part || 0) + '%'; $('fia').hidden = !again; $('fix').textContent = again ? 'Close' : 'Stop';
}
async function findGame(ref) {
  const run = ++Find.run, key = `${ref.kind}-${ref.id}`, mine = () => run === Find.run, ctl = Find.ctl = new AbortController();
  Find.last = ref; Find.wait = null; finding();
  if (!me()) { Find.wait = ref; show('games'); return say('Enter your Chess.com username first. The review of your game starts right after that.', 9000); }   // setUser() comes back here
  const saved = loadSaved(key), title = ref.names.length > 1 ? `Getting ${ref.names.join(' vs ')}` : 'Getting your game'; if (saved) return openGame(saved, 0);
  if (Q.cur && Q.cur.meta.id === key && Q.cur.game) return openGame(Q.cur.game, 0);
  show('games'); finding(title, LOOKING);
  let m = null, head = 'The game was not found', why = ref.over ? "Chess.com's public list does not have this game yet. That can take from a few minutes to 12 hours. To review it now, copy the game on Chess.com and paste it here."
    : "This game is not in Chess.com's public lists. A new game can take from a few minutes to 12 hours to appear there. Aborted games and games against the computer never do. You can also copy the game on Chess.com and paste it here.";
  const note = (text, part) => { if (mine()) finding(title, text, part); };
  try {
    while (G.busy && !ctl.signal.aborted) await sleep(100);
    m = G.list.find(x => x.id === key) || await search(ref, key, ctl.signal, note);
    if (!m && ref.names.length && !ref.names.some(n => n.toLowerCase() === me())) m = await search({ ...ref, names: [] }, key, ctl.signal, note);   // in case the page showed other names, your own lists too
  }
  catch (e) { head = 'The review could not start'; why = told(e, "Chess.com's public list could not be read. Try again in a minute."); }
  if (ctl.signal.aborted) return;                                // you pressed Stop
  if (!mine()) { if (m) enqueue(m); return; }                    // you asked for another game in the meantime, so this one is rated in the background
  if (!m) return finding(head, why, undefined, true);
  finding(); reviewNow(m);
}
/* Chess.com keeps one list of finished games per player and month, once as data and once as a PGN file, and one per player and
   time control. It writes a list when somebody asks for it, and then gives everybody that same copy for hours. So after a game
   your own list is often too old, but your opponent's is usually new. A new copy holds every game that ended 12 seconds ago or
   earlier. After a few rematches in a row all copies can be too old. Then the game has to be pasted. */
async function search(ref, key, signal, note) {
  const names = ref.names.map(n => n.toLowerCase()), u = !names.length || names.includes(me()) ? me() : names[0], other = names.find(n => n !== u), id = +ref.id;
  const list = async (who, what) => { const d = await api(gamesOf(who) + what, 'games', signal); return { made: d.made, games: d.games, hit: d.games.find(x => idOf(obj(x).url) === key) }; };
  const gone = e => { if (/no player/.test(told(e, ''))) return []; throw e; };   // a closed account. The other player's lists may still have the game
  const give = x => {
    if (typeof x.rules === 'string' && x.rules !== 'chess') throw new Note(VARIANT);
    let m = null; try { m = cleanMeta(metaFromApi(x)); } catch (e) { /* below */ } if (!m) throw new Note('That game could not be read.');
    return m;
  };
  if (!ref.over) {                                               // an older game: a few monthly lists are enough, because the numbers of the games grow with time
    const months = u === me() && G.arch.length ? [...G.arch] : await monthsOf(u, signal).catch(gone); let lo = 0, hi = months.length - 1, i = 0, newer = !months.length;
    for (let n = 0; n < 16 && lo <= hi; n++) {
      const l = await list(u, months[i]); if (l.hit) return give(l.hit);
      const ids = l.games.map(x => idOf(obj(x).url)).filter(k => k && k.startsWith(ref.kind)).map(k => +k.split('-')[1]);
      if (ref.kind === 'daily') lo++;                            // daily games last for weeks, so their numbers say little. These lists are read one after the other
      else if (!ids.length) { months.splice(i, 1); hi--; }
      else if (id > Math.max(...ids)) { if (!i) { newer = true; break; } hi = i - 1; }
      else if (id < Math.min(...ids)) lo = i + 1; else break;
      i = ref.kind === 'daily' ? lo : (lo + hi) >> 1;
    }
    if (!newer) return null;
  }
  const month = monthOf(ref.over ? ref.over * 1000 : Date.now()), tc = ref.kind === 'live' && (G.list.find(m => mySide(m) && m.cls !== 'daily' && /^\d+(\+\d+)?$/.test(m.tc)) || {}).tc;
  const ways = [other && (() => list(other, month)), ref.over && other && (() => inFile(other)), ref.over && other && (() => inFile(u)), u === me() && tc && (() => list(u, `live/${tc.split('+')[0]}/${tc.split('+')[1] || 0}`)), () => list(u, month)];
  // the PGN file has no game numbers. There the game is known by its two players and the second it ended. A file from before the
  // game ended is of no use, and a game that is already known under another number is the one before, not this one.
  const inFile = async who => {
    const f = await askChess(`${gamesOf(who)}${month}/pgn`, signal), made = madeAt(f), pair = [...names].sort().join(' '), known = new Set(G.list.filter(m => m.id !== key).map(m => m.end)); let hit = null;
    if (made > ref.over * 1000) for (const t of (await f.text()).split(/\n\n(?=\[Event )/)) {
      const h = k => (t.match(new RegExp(`^\\[${k} "([^"\\n]{0,200})"\\]`, 'm')) || [])[1] || '', end = Date.parse(`${h('EndDate').replace(/\./g, '-')}T${h('EndTime')}Z`) / 1000;
      if (Math.abs(end - ref.over) < 9 && !known.has(end) && h('Link').includes(`/game/${ref.kind}/`) && [h('White'), h('Black')].map(n => n.toLowerCase()).sort().join(' ') === pair) hit = t;
    }
    if (hit && /^\[Variant "(?!Standard)/m.test(hit)) throw new Note(VARIANT);
    return { made, hit, file: true };
  };
  let from = Date.now(), until = ref.over ? ref.over * 1000 + 16000 : 0;
  for (const way of ways) {
    if (!way) continue;
    while (Date.now() < until && !signal.aborted) { note("A game that has just ended needs about 15 seconds until it is in Chess.com's public list.", (Date.now() - from) / (until - from)); await sleep(200); }
    if (signal.aborted) return null;
    note(LOOKING); let l;
    l = await way().catch(gone);
    if (l.hit) { const m = l.file ? { ...metaFromPgn(l.hit), id: key, url: `https://www.chess.com/game/${ref.kind}/${ref.id}` } : give(l.hit); addGame(m); G.list.sort((a, b) => b.end - a.end); return m; }
    from = Date.now();                                           // a copy from before the game ended says nothing. If a newer one does not have the game either, Chess.com needs a little longer this time
    until = (ref.over ? l.made > ref.over * 1000 + 12000 : from - l.made < 60000) ? from + 15000 : 0;
  }
  return null;
}
// ahead of everything else that waits, with the board on the screen at once
function reviewNow(m) {
  let g; try { g = makeGame(m); } catch (e) { return say('That game could not be read, so it was not reviewed.', 8000); }
  openGame(g, 0); Q.jobs = Q.jobs.filter(j => j.meta.id !== m.id); Q.jobs.unshift({ meta: m, opt: { open: true, autoplay: true, game: g } }); pump();
  if (Q.cur && Q.cur.meta.id !== m.id) say('That game is next in line.', 4000);
}
$('fix').onclick = () => { Find.run++; if (Find.ctl) Find.ctl.abort(); finding(); };
$('fia').onclick = () => { if (Find.last) findGame({ ...Find.last, over: 0 }); };

/* ================= progress ================= */
const P = { cls: '', n: 25 };
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
function drawProgress() {
  const all = index(), el = $('pp'), list = all.filter(x => !P.cls || x.cls === P.cls).slice(-P.n);
  const opt = (a, v) => a.map(([x, t]) => `<option value="${x}" ${x === v ? 'selected' : ''}>${t}</option>`).join('');
  const tools = '<button class="btn q" id="bk">Back up</button><button class="btn q" id="rs">Restore</button><button class="btn q" id="da">Delete all</button><input type="file" id="rf" accept=".json" hidden>';
  const filt = `<div class="fil"><label>Games<select class="fld" id="pn">${opt([[10, 'Last 10'], [25, 'Last 25'], [50, 'Last 50'], [9999, 'All']], P.n)}</select></label><label>Time control<select class="fld" id="pc">${opt([['', 'All'], ['bullet', 'Bullet'], ['blitz', 'Blitz'], ['rapid', 'Rapid'], ['daily', 'Daily']], P.cls)}</select></label><span class="sp"></span>${tools}</div>`;
  if (list.length < 2) {
    el.innerHTML = `<h2>${all.length < 2 ? 'Review two or more games to see your progress' : 'Not enough games match'}</h2>${all.length ? filt : ''}<div class="empty"><p>Every game you review is added here: accuracy over time, blunders per game, why your errors happen, and which part of the game costs you most.</p><button class="btn" id="pg0">Go to games</button></div>${all.length ? '' : `<div class="fil">${tools}</div>`}`;
    $('pg0').onclick = () => show('games'); wireP(); return;
  }
  const half = Math.max(1, Math.floor(list.length / 2)), old = list.slice(0, half), now = list.slice(half);
  const per = (l, ks) => avg(l.map(x => ks.reduce((s, k) => s + (x.counts[k] || 0), 0)));
  const phase = p => { const l = list.filter(x => x.ph[p]); const n = l.reduce((s, x) => s + x.ph[p][1], 0); return n ? l.reduce((s, x) => s + x.ph[p][0] * x.ph[p][1], 0) / n : null; };
  const phs = ['opening', 'middlegame', 'endgame'].map(p => [p, phase(p)]).filter(x => x[1] !== null), worst = phs.slice().sort((a, b) => a[1] - b[1])[0];
  const dA = avg(now.map(x => x.acc)) - avg(old.map(x => x.acc)), title = Math.abs(dA) < 1 ? 'Your accuracy is holding steady' : dA > 0 ? `Your accuracy is up ${one(dA)} points` : `Your accuracy is down ${one(-dA)} points`;
  const w = list.filter(x => x.res === 'win').length, d = list.filter(x => x.res === 'draw').length, delta = (v, good) => (Math.abs(v) < .15 ? 'About the same' : `${v > 0 ? '+' : '-'}${one(Math.abs(v))}, ${(v > 0) === good ? 'better' : 'worse'}`);
  const tl = list.filter(x => x.tm), tn = tl.reduce((q, x) => q + x.tm[2], 0), tB = tl.reduce((q, x) => q + x.tm[0] * x.tm[2], 0) / tn, tO = avg(tl.map(x => x.tm[1]));
  const ops = {}; list.forEach(x => { const k = (x.op || 'Unknown opening').split(':')[0]; (ops[k] ??= []).push(x); });
  const opr = Object.entries(ops).sort((a, b) => b[1].length - a[1].length).slice(0, 8);
  const cz = {}; list.forEach(x => { for (const k in x.cz || {}) cz[k] = (cz[k] || 0) + x.cz[k]; });
  const czl = Object.entries(cz).sort((a, b) => (a[0] === 'plan') - (b[0] === 'plan') || b[1] - a[1]), czm = Math.max(1, ...czl.map(x => x[1]));
  el.innerHTML = `<div><h2>${title}</h2><p class="mut" style="margin-top:6px">Your newer ${many(now.length, 'game')} compared with the ${old.length} before.</p></div>${filt}
  <div class="kp"><div><span>Accuracy</span><strong>${one(avg(list.map(x => x.acc)))}</strong><em>${delta(dA, true)}</em></div><div><span>Blunders a game</span><strong>${one(per(list, ['blunder']))}</strong><em>${delta(per(now, ['blunder']) - per(old, ['blunder']), false)}</em></div><div><span title="Mistakes and missed chances">Other errors a game</span><strong>${one(per(list, ['mistake', 'miss']))}</strong><em>${delta(per(now, ['mistake', 'miss']) - per(old, ['mistake', 'miss']), false)}</em></div><div><span>Games won</span><strong>${pct(w / list.length)}</strong><em>${w} won, ${d} drawn, ${list.length - w - d} lost</em></div></div>
  <div class="ch2">
  <div class="ch" id="c1"><h3>Are you getting more accurate?</h3><p class="mut">Each dot is a game. The line is the average of the last five.</p><svg role="img" aria-label="Accuracy by game"></svg></div>
  <div class="ch" id="c2"><h3>Are you making fewer errors?</h3><div class="lg"><span><i style="background:var(--blunder)"></i>Blunders</span><span><i style="background:var(--mistake)"></i>Mistakes</span><span><i style="background:var(--miss)"></i>Missed chances</span></div><svg role="img" aria-label="Errors by game"></svg></div>
  <div><h3>Why do your errors happen?</h3>${czl.length ? `<p>Practise this: ${CAUSE[czl[0][0]][2].replace(/^./, x => x.toLowerCase())}</p><div class="ph" style="grid-template-columns:minmax(0,190px) minmax(0,1fr) 34px">${czl.map(([k, n], i) => `<span>${CAUSE[k][0]}</span><i class="${i ? 'o' : ''}" style="width:${100 * n / czm}%"></i><b>${esc(n)}</b>`).join('')}</div>` : '<p class="mut">No mistakes, missed chances or blunders to explain in these games.</p>'}</div>
  <div><h3>Which part of the game is weakest?</h3>${phs.length > 1 ? `<p>The ${worst[0]}, with ${one(worst[1])} accuracy.</p>` : ''}<div class="ph" style="grid-template-columns:104px minmax(0,1fr) 44px">${phs.map(([p, v]) => `<span>${cap(p)}</span><i class="${phs.length > 1 && p !== worst[0] ? 'o' : ''}" style="width:${v}%"></i><b>${one(v)}</b>`).join('')}</div>
  ${tl.length ? `<h3 style="margin-top:26px">Do you rush your errors?</h3><p>${tB < tO * .75 ? 'Yes.' : 'No.'} Errors took ${dur(tB)} on average, and other moves ${dur(tO)}.</p>` : ''}</div>
  <div><h3>Which openings work for you?</h3><table class="tb"><thead><tr><th>Opening</th><th>Games</th><th>Won</th><th>Accuracy</th></tr></thead><tbody>${opr.map(([k, l]) => `<tr><td>${esc(k)}</td><td>${l.length}</td><td>${pct(l.filter(x => x.res === 'win').length / l.length)}</td><td>${one(avg(l.map(x => x.acc)))}</td></tr>`).join('')}</tbody></table></div>
  <div><h3>How is your play changing?</h3><table class="tb"><thead><tr><th>Moves per game</th><th>Before</th><th>Now</th><th>Change</th></tr></thead><tbody>${Core.KINDS.filter(k => k !== 'forced').map(k => { const a = +one(per(old, [k])), b = +one(per(now, [k])), v = b - a;   /* from the rounded numbers, so the row adds up */ return `<tr><td><span>${icon(k)}${K[k][0]}</span></td><td>${one(a)}</td><td>${one(b)}</td><td>${Math.abs(v) < .05 ? '0.0' : (v > 0 ? '+' : '-') + one(Math.abs(v))}</td></tr>`; }).join('')}</tbody></table></div></div>
  <p class="foot">Accuracy is Chess Lookback's own estimate, from 0 to 100. Other sites use other formulas, so their numbers differ a little.</p>`;
  wireP(); chartAcc(list); chartErr(list);
}
// reviews saved before error reasons existed: work them out from the stored moves, one game at a time
async function addCauses() {
  let n = 0;
  for (const x of index().filter(x => x.v === VERSION && !x.cz)) {
    const g = loadSaved(x.id), s = g && summarise(g, g.level); if (!s) continue;
    store.set('index', index().map(y => (y.id === x.id ? { ...y, cz: s.cz, ph: s.ph } : y))); n++;
    await new Promise(r => setTimeout(r, 40));
  }
  if (n && !$('v-progress').hidden) drawProgress();
}
function wireP() {
  if ($('pn')) $('pn').onchange = e => { P.n = +e.target.value; drawProgress(); }; if ($('pc')) $('pc').onchange = e => { P.cls = e.target.value; drawProgress(); };
  $('bk').onclick = () => {
    const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('cgr:')) o[k] = localStorage.getItem(k); }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(o)], { type: 'application/json' })); a.download = 'chess-lookback-backup.json'; a.click();
  };
  $('rs').onclick = () => $('rf').click();
  $('da').onclick = () => {
    if (!confirm('Delete your username, all reviews and all settings from this browser? This cannot be undone.')) return;
    Q.stop = true; Q.jobs = []; localStorage.clear();
    const again = () => location.replace('app.html');
    if (chrome.storage) chrome.storage.local.remove('auto').then(again, again); else again();   // a popup on Chess.com that is off stays off
  };
  $('rf').onchange = async e => {
    const f = e.target.files[0], no = 'That file is not a backup from this page.'; if (!f) return;
    if (f.size > 30e6) return say('That file is too large to be a backup from this page.', 8000);
    let o; try { o = obj(JSON.parse(await f.text())); } catch (x) { return say(no, 8000); }
    const read = k => { try { return JSON.parse(o[k]); } catch (x) { return null; } };
    // the whole file is checked first and stored afterwards. Damaged games are left out, and settings are never taken over.
    const ids = new Map(), games = []; let bad = 0;
    for (const k of Object.keys(o).filter(k => k.startsWith('cgr:g:'))) {
      const r = cleanSaved(read(k)); if (!r) { bad++; continue; }
      const was = r.meta.id; r.meta.id = idOf(r.meta.url) || was; ids.set(was, r.meta.id); games.push(r);   // older backups named games differently
    }
    const rows = read('cgr:index'), all = Array.isArray(rows) ? rows : [], add = all.map(cleanSum).filter(Boolean).map(x => ({ ...x, id: ids.get(x.id) || x.id }));
    if (!add.length) return say(no, 8000);
    const cur = index(), have = new Set(cur.map(x => x.id)); bad = Math.max(bad, all.length - add.length); let room = true;
    for (const r of games) if (!cleanSaved(store.get('g:' + r.meta.id, null))) room = store.set('g:' + r.meta.id, r) && room;
    room = store.set('index', cur.concat(add.filter(x => !have.has(x.id))).sort((a, b) => a.end - b.end)) && room;
    if (!user()) { Hello.name = str(read('cgr:user'), 60); if ($('hu')) $('hu').value = Hello.name; }   // suggested on the welcome screen, not used until you agree
    drawProgress(); say(`Backup restored: ${many(add.length, 'game')}.${bad ? ` ${many(bad, 'damaged game')} left out.` : ''}${room ? '' : ' The browser is out of storage, so not everything fits.'}`, bad || !room ? 0 : 5000);
  };
}
function hover(box, svg, n, X, text, list) {
  let tip; const off = () => { if (tip) { tip.remove(); tip = null; } svg.querySelector('.hl')?.setAttribute('opacity', 0); };
  const at = e => { const b = svg.getBoundingClientRect(); let k = 0, best = 1e9; for (let i = 0; i < n; i++) { const d = Math.abs(X(i) - (e.clientX - b.left)); if (d < best) { best = d; k = i; } } return k; };
  svg.onpointermove = e => {
    const i = at(e), h = svg.querySelector('.hl'); h.setAttribute('x1', X(i)); h.setAttribute('x2', X(i)); h.setAttribute('opacity', 1);
    if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; box.append(tip); } tip.innerHTML = text(i);
    tip.style.left = Math.max(0, Math.min(box.clientWidth - tip.offsetWidth, X(i) - tip.offsetWidth / 2)) + 'px'; tip.style.top = (svg.offsetTop - tip.offsetHeight + 6) + 'px';
  };
  svg.onpointerleave = off; svg.style.cursor = 'pointer';
  svg.onclick = e => { const g = loadSaved(list[at(e)].id); if (g) openGame(g, 0); else say('The moves for that game are no longer stored. Review it again from Games.'); };
}
function chartAcc(l) {
  const box = $('c1'), s = box.querySelector('svg'), W = s.clientWidth, H = 230, lo = Math.max(0, Math.floor((Math.min(...l.map(x => x.acc)) - 4) / 10) * 10), X = i => 34 + (l.length > 1 ? i / (l.length - 1) : .5) * (W - 48), Y = v => 10 + (100 - v) / (100 - lo) * (H - 24);
  s.setAttribute('viewBox', `0 0 ${W} ${H}`); let h = '';
  for (let v = lo; v <= 100; v += (100 - lo > 50 ? 20 : 10)) h += `<line x1="34" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="26" y="${Y(v) + 4}" text-anchor="end" font-size="13" fill="var(--mut)">${v}</text>`;
  const roll = l.map((x, i) => avg(l.slice(Math.max(0, i - 4), i + 1).map(y => y.acc)));
  h += '<line class="hl" y1="6" y2="' + (H - 12) + '" stroke="var(--mut)" opacity="0"/>' + l.map((x, i) => `<circle cx="${X(i)}" cy="${Y(x.acc)}" r="4" fill="var(--accent)" opacity=".38"/>`).join('');
  h += `<path d="M${roll.map((v, i) => X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('L')}" fill="none" stroke="var(--accent)" stroke-width="2.500" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(l.length - 1)}" cy="${Y(roll[roll.length - 1])}" r="5" fill="var(--accent)" stroke="var(--bg)" stroke-width="2"/>`;
  s.innerHTML = h; hover(box, s, l.length, X, i => `<b>${one(l[i].acc)}</b> this game, <b>${one(roll[i])}</b> average<br>${esc(l[i].res)} vs ${esc(l[i].opp)}, ${when(l[i].end)}`, l);
}
function chartErr(l) {
  const box = $('c2'), s = box.querySelector('svg'), W = s.clientWidth, H = 230, ks = ['blunder', 'mistake', 'miss'], tot = l.map(x => ks.reduce((a, k) => a + (x.counts[k] || 0), 0)), st = Math.max(...tot) > 12 ? 5 : Math.max(...tot) > 6 ? 3 : Math.max(...tot) > 3 ? 2 : 1, mx = Math.max(st, Math.ceil(Math.max(...tot) / st) * st);
  const bw = (W - 34) / l.length, w = Math.min(24, Math.max(3, bw - 2)), X = i => 34 + bw * (i + .5), Y = v => H - 14 - v / mx * (H - 28);
  s.setAttribute('viewBox', `0 0 ${W} ${H}`); let h = '';
  for (let v = 0; v <= mx; v += st) h += `<line x1="34" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="26" y="${Y(v) + 4}" text-anchor="end" font-size="13" fill="var(--mut)">${v}</text>`;
  h += '<line class="hl" y1="6" y2="' + (H - 14) + '" stroke="var(--mut)" opacity="0"/>';
  l.forEach((x, i) => { let b = 0; ks.forEach(k => { const c = x.counts[k] || 0; if (!c) return; const y1 = Y(b), y2 = Y(b + c); b += c; h += `<rect x="${(X(i) - w / 2).toFixed(1)}" y="${y2.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, y1 - y2 - 2).toFixed(1)}" rx="${Math.min(3, w / 3)}" fill="var(--${k})"/>`; }); });
  s.innerHTML = h; hover(box, s, l.length, X, i => `${ks.map(k => `<b>${esc(l[i].counts[k] || 0)}</b> ${{ blunder: 'blunders', mistake: 'mistakes', miss: 'missed chances' }[k]}`).join(', ')}<br>${esc(l[i].res)} vs ${esc(l[i].opp)}, ${when(l[i].end)}`, l);
}

/* ================= screens, keys, start ================= */
function show(t) {
  for (const x of ['board', 'games', 'progress']) { $('v-' + x).hidden = x !== t; $('t-' + x).setAttribute('aria-selected', x === t); }
  if (t !== 'board') { pause(); scrollTo(0, 0); } document.title = TITLE;
  if (t === 'games') { drawGames(); if (me() && !G.arch.length && !G.busy && !G.err) fetchGames(); }
  if (t === 'progress') drawProgress(); if (t === 'board' && S.g) drawGraph();
}
function drawMe(edit) {
  const u = user(); $('me').hidden = !u || !!edit; $('uf').hidden = !edit; $('men').textContent = u; $('user').value = u;
  if (edit) { $('user').focus(); $('user').select(); }
}
for (const x of ['board', 'games', 'progress']) $('t-' + x).onclick = () => show(x);
$('mee').onclick = () => drawMe(true);
$('msgx').onclick = () => { say.hold = false; say(''); };
$('gd').onclick = () => $('guide').showModal(); $('gdx').onclick = () => $('guide').close(); $('guide').onclick = e => { if (e.target === $('guide')) $('guide').close(); };
$('gdk').innerHTML = Core.KINDS.map(k => `<div>${icon(k, 24)}<b>${K[k][0]}</b><span>${K[k][3]}</span></div>`).join('');
$('prev').onclick = () => { pause(); step(-1); }; $('next').onclick = () => { pause(); step(1); };
$('play').onclick = () => play(!S.playing);
$('key').onclick = () => stepKey(1);
$('flip').onclick = () => { S.flip = !S.flip; coords(); draw(); };
$('snd').onclick = () => { Snd.on = !Snd.on; store.set('sound', Snd.on); soundBtn(); if (!Snd.on) { hush(true); if (Snd.ctx) Snd.ctx.suspend(); } else wake().then(() => { if (Snd.ok) hit(Snd.ctx, Snd.out, ['knock', 0, .85, 1], Snd.ctx.currentTime + .01, 0); }); };
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { wake(); if (Snd.told === true) { Snd.told = 1; say(''); } }, true);
$('speed').onchange = e => { S.speed = +e.target.value; store.set('speed', e.target.value); e.target.blur(); };
addEventListener('keydown', e => {
  if ($('v-board').hidden || $('guide').open || e.ctrlKey || e.metaKey || e.altKey || /TEXTAREA|SELECT/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && e.target.id !== 'rng')) return;
  if (e.key === ' ' && e.target.tagName === 'BUTTON' && e.target.id !== 'play') return;   // space presses the focused button
  const f = { ArrowLeft: () => { pause(); step(-1); }, ArrowRight: () => { pause(); step(1); }, Home: () => jumpTo(0), End: () => jumpTo(1e6), ' ': () => play(!S.playing), f: () => $('flip').click(), m: () => $('snd').click(), k: () => $('key').click(), Escape: endLine }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (f) { e.preventDefault(); f(); }
});
addEventListener('resize', () => { if (!$('v-progress').hidden) drawProgress(); });

function start() {
  buildBoard(); playBtn(); soundBtn(); drawMe(); wake();
  $('pbtn').title = `Or press ${PASTE} anywhere on this page`; $('gpv').textContent = PASTE;
  const lv = store.get('level', 'deep'), sp = store.get('speed', '1'); $('level').value = isLevel(lv) ? lv : 'deep'; $('speed').value = ['0.5', '1', '1.75', '3'].includes(sp) ? sp : '1'; S.speed = +$('speed').value;
  const g = makeGame(SAMPLE.meta); g.evals = openE(SAMPLE.e); g.done = true; g.sample = true; relabel(g); SAMPLE = g; openGame(g, 31);
  show('games'); setTimeout(addCauses, 1500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = TITLE; });
  const q = new URLSearchParams(location.search), [kind, id] = (q.get('game') || '').split('-'), ref = cleanRef({ kind, id, names: q.getAll('name'), over: +q.get('over') });
  history.replaceState(null, '', 'app.html'); drawCard();        // so that a reload does not start a review again
  if (ref) findGame(ref); else if (q.has('icon')) arrive();
}
