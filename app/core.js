/* Analysis core: turns engine scores into move labels, accuracy and plain-English notes.
   Everything here is pure (no page access), so it can be tested on its own. */
const Core = (() => {
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
  const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  /* ---- expected points: 0 = lost, 0.5 = level, 1 = won ---- */
  const cpToEp = cp => 1 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp))));
  // score: {cp} or {mate}, from the side to move. mate 0 means already checkmated.
  const ep = s => (s.mate != null ? (s.mate > 0 ? 1 : 0) : cpToEp(s.cp));

  /* ---- small board helpers on a 64-array, a8 = 0 ---- */
  const sqi = s => (8 - +s[1]) * 8 + (s.charCodeAt(0) - 97);
  const sqn = i => 'abcdefgh'[i & 7] + (8 - (i >> 3));
  function fenBoard(fen) {
    const b = new Array(64).fill(null);
    let i = 0;
    for (const ch of fen.split(' ')[0]) {
      if (ch === '/') continue;
      if (ch >= '1' && ch <= '8') { i += +ch; continue; }
      const t = ch.toLowerCase();
      b[i++] = { t, c: ch === t ? 'b' : 'w' };
    }
    return b;
  }
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  // cheapest piece of `side` that attacks `to`, or -1
  function cheapestAttacker(b, to, side) {
    const r = to >> 3, f = to & 7; let best = -1;
    const see = i => { if (best < 0 || VAL[b[i].t] < VAL[b[best].t]) best = i; };
    const at = (rr, ff) => (rr < 0 || ff < 0 || rr > 7 || ff > 7 ? -1 : rr * 8 + ff);
    const pr = side === 'w' ? r + 1 : r - 1;
    for (const df of [-1, 1]) { const i = at(pr, f + df); if (i >= 0 && b[i] && b[i].c === side && b[i].t === 'p') see(i); }
    for (const [dr, df] of KNIGHT) { const i = at(r + dr, f + df); if (i >= 0 && b[i] && b[i].c === side && b[i].t === 'n') see(i); }
    for (const [dirs, kind] of [[DIAG, 'b'], [ORTH, 'r']]) for (const [dr, df] of dirs) {
      for (let k = 1; k < 8; k++) {
        const i = at(r + dr * k, f + df * k);
        if (i < 0) break;
        if (!b[i]) continue;
        if (b[i].c === side && (b[i].t === kind || b[i].t === 'q' || (b[i].t === 'k' && k === 1))) see(i);
        break;
      }
    }
    return best;
  }
  const other = c => (c === 'w' ? 'b' : 'w');
  function exchange(b, to, side) {
    const from = cheapestAttacker(b, to, side);
    if (from < 0) return 0;
    const n = b.slice(); n[to] = b[from]; n[from] = null;
    return Math.max(0, VAL[b[to].t] - exchange(n, to, other(side)));
  }
  // material won by playing from -> to and letting both sides trade on that square
  function captureGain(b, from, to) {
    const taken = b[to] ? VAL[b[to].t] : 0;
    const n = b.slice(); n[to] = b[from]; n[from] = null;
    return taken - exchange(n, to, other(b[from].c));
  }
  const material = b => b.reduce((s, p) => s + (p && p.t !== 'k' ? (p.c === 'w' ? VAL[p.t] : -VAL[p.t]) : 0), 0);

  /* ---- opening book: position hash -> name index ---- */
  function hash(fen) {
    const s = fen.split(' ', 2).join(' ');
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }

  /* ---- game parsing ---- */
  function parseGame(pgn, ChessCls) {
    const ch = new ChessCls();
    ch.loadPgn(pgn);
    const h = ch.getHeaders ? ch.getHeaders() : ch.header();
    const moves = ch.history({ verbose: true }).map(m => ({
      san: m.san, from: m.from, to: m.to, color: m.color, piece: m.piece, captured: m.captured || null,
      promotion: m.promotion || null, uci: m.from + m.to + (m.promotion || ''), before: m.before, after: m.after,
      ep: !!(m.isEnPassant && m.isEnPassant())
    }));
    const clk = [...pgn.matchAll(/\[%clk\s+([\d:.]+)\]/g)].map(m => m[1]);
    if (clk.length === moves.length) moves.forEach((m, i) => { m.clk = clk[i]; });
    const fens = [moves.length ? moves[0].before : ch.fen(), ...moves.map(m => m.after)];
    return { headers: h, moves, fens };
  }

  // positions that need no engine: game over on the board
  function terminal(fen, ChessCls) {
    const c = new ChessCls(fen);
    if (c.isCheckmate()) return { mate: 0, pv: [] };
    if (c.isStalemate() || c.isInsufficientMaterial()) return { cp: 0, pv: [] };
    return null;
  }

  /* ---- the main step: label every move ----
     evals[i] = {cp|mate, pv:[uci], second:{cp|mate}|null} for position i, from the side to move */
  function label(game, evals, book, ChessCls) {
    const { moves, fens } = game;
    const out = []; let inBook = true, opening = null;
    const seen = {}; fens.slice(0, 1).forEach(f => { seen[f.split(' ').slice(0, 4).join(' ')] = 1; });
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i], a = evals[i], z = evals[i + 1];
      const rep = m.after.split(' ').slice(0, 4).join(' ');
      seen[rep] = (seen[rep] || 0) + 1;
      if (inBook) {
        const b = book && book.pos[hash(m.after)];
        if (b === undefined || b === null) inBook = false;
        else if (b >= 0) opening = book.names[b];
      }
      if (!a || !z) { out.push(null); continue; }
      const best = a.pv[0] || null, isBest = best === m.uci;
      const epBest = ep(a);
      let epAfter = 1 - ep(z);
      if (seen[rep] >= 3) epAfter = 0.5;                       // draw by repetition on the board
      if (isBest && seen[rep] < 3) epAfter = Math.max(epAfter, epBest);
      const loss = Math.max(0, epBest - epAfter);
      const r = { i, best, isBest, epBefore: epBest, epAfter: Math.min(epAfter, isBest ? 1 : epBest), loss, k: null };

      const ch = new ChessCls(m.before), legal = ch.moves().length, inCheck = ch.inCheck();
      const prev = i ? moves[i - 1] : null, prevR = i ? out[i - 1] : null;
      const alt = isBest ? (a.second ? ep(a.second) : null) : epBest;   // what was available without this move
      const bb = fenBoard(m.before), ab = fenBoard(m.after), f = sqi(m.from), t = sqi(m.to), them = other(m.color);

      // Sacrifice: a piece the opponent can now legally take at a real cost to the mover.
      // Pieces that were already hanging before the move do not count, and a pawn about to queen counts as a big catch.
      let won = m.captured ? VAL[m.captured] : 0;
      if (m.captured === 'p') { const adv = m.color === 'w' ? +m.to[1] : 9 - +m.to[1]; if (adv === 2) won = 8; else if (adv === 3) won = 3; }
      const recapture = !!(prev && prev.captured && prev.to === m.to && m.captured);
      const hangs = (b, sq) => { const from = cheapestAttacker(b, sq, them); return from < 0 ? 0 : captureGain(b, from, sq); };
      let offered = 0, offeredSq = null;
      if (loss <= 0.02 && legal > 1 && !recapture && !m.promotion) {
        for (const c of new ChessCls(m.after).moves({ verbose: true })) {
          if (!c.captured || c.captured === 'p') continue;
          const sq = sqi(c.to), g = captureGain(ab, sqi(c.from), sq);
          if (sq !== t && (inCheck || hangs(bb, sq) >= g)) continue;
          if (g <= offered) continue;
          // if taking it lets the mover win as much straight back elsewhere, it is a tactic, not a sacrifice
          const nb = fenBoard(c.after);
          const back = new ChessCls(c.after).moves({ verbose: true }).some(x => x.captured && x.to !== c.to && captureGain(nb, sqi(x.from), sqi(x.to)) >= g);
          if (back && !(z.mate < 0)) continue;
          offered = g; offeredSq = c.to;
        }
      }
      const sac = offered - won >= 1;
      const plainTake = m.captured && captureGain(bb, f, t) >= (m.captured === 'p' ? 1 : 0);
      const retreat = !m.captured && m.piece !== 'p' && hangs(bb, f) >= 2;   // simply saving an attacked piece
      const rolling = epBest >= 0.95 && i > 1 && out[i - 2] && (out[i - 2].k === 'great' || out[i - 2].k === 'brilliant');

      if (legal === 1) r.k = 'forced';
      else if (inBook && loss < 0.1) { r.k = 'book'; r.name = opening; }
      else if (sac && loss <= 0.02 && r.epAfter >= 0.45 && (alt === null || alt < 0.95)) { r.k = 'brilliant'; r.sac = offeredSq; }
      else if (isBest && alt !== null && epBest - alt >= 0.1 && !recapture && !plainTake && !retreat && !rolling && !inCheck && epBest >= 0.3) { r.k = 'great'; r.alt = alt; }
      else if (isBest || loss <= 0.0005) r.k = 'best';
      else if (loss <= 0.02) r.k = 'excellent';
      else if (loss <= 0.05) r.k = 'good';
      else if (loss <= 0.1) r.k = 'inaccuracy';
      else if ((prevR && prevR.loss > 0.1 && epAfter >= 0.4) || (a.mate > 0 && epAfter >= 0.6)) r.k = 'miss';
      else r.k = loss <= 0.2 ? 'mistake' : 'blunder';
      out.push(r);
    }
    return { labels: out, opening };
  }

  /* ---- accuracy, 0 to 100. Two parts: the average score per move (100 for no loss, falling off quickly),
     and a penalty for the average winning chance given away. The numbers were fitted on 46 public games so that
     the result is comparable with the accuracy players already know: typically 2 to 3 points apart. ---- */
  function accuracy(labels, moves, color, filter) {
    let score = 0, lost = 0, n = 0;
    labels.forEach((r, i) => {
      if (!r || moves[i].color !== color || (filter && !filter(i))) return;
      const v = r.loss * 100; score += 100 * Math.exp(-0.07 * v); lost += v; n++;
    });
    if (!n) return null;
    return Math.max(0, Math.min(100, 0.85 * score / n + 0.15 * (100 - 21 * lost / n)));
  }

  function phaseOf(fen, ply) {
    const n = fenBoard(fen).filter(p => p && p.t !== 'p' && p.t !== 'k').length;
    if (n <= 6) return 'endgame';
    return ply < 20 && n > 10 ? 'opening' : 'middlegame';
  }

  /* ---- words ---- */
  function sanLine(fen, uci, ChessCls, max) {
    const c = new ChessCls(fen), out = [];
    for (const u of uci.slice(0, max || 6)) {
      try { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); out.push(m); } catch (e) { break; }
    }
    return out;
  }
  // enemy pieces a piece on square i hits
  function hits(b, i) {
    const p = b[i], r = i >> 3, f = i & 7, out = [];
    const at = (rr, ff) => (rr < 0 || ff < 0 || rr > 7 || ff > 7 ? -1 : rr * 8 + ff);
    const add = j => { if (j >= 0 && b[j] && b[j].c !== p.c) out.push(j); };
    if (p.t === 'n') KNIGHT.forEach(([x, y]) => add(at(r + x, f + y)));
    else if (p.t === 'p') [-1, 1].forEach(y => add(at(r + (p.c === 'w' ? -1 : 1), f + y)));
    else for (const [x, y] of p.t === 'b' ? DIAG : p.t === 'r' ? ORTH : DIAG.concat(ORTH)) {
      for (let k = 1; k < (p.t === 'k' ? 2 : 8); k++) { const j = at(r + x * k, f + y * k); if (j < 0) break; if (b[j]) { add(j); break; } }
    }
    return out;
  }
  // a pinned piece cannot really take: check that the taker's own king stays safe
  function canTake(b, i, j) { const n = b.slice(), c = b[i].c; n[j] = n[i]; n[i] = null; const k = n.findIndex(p => p && p.t === 'k' && p.c === c); return k < 0 || cheapestAttacker(n, k, other(c)) < 0; }
  // names of two or more worthwhile targets hit at once, or null
  function fork(b, i) {
    const p = b[i]; if (!p || p.t === 'k') return null;
    const t = hits(b, i).filter(j => b[j].t === 'k' || (canTake(b, i, j) && (VAL[b[j].t] > VAL[p.t] || (VAL[b[j].t] >= 3 && cheapestAttacker(b, j, b[j].c) < 0))));
    if (t.length < 2 || (!t.some(j => b[j].t === 'k') && exchange(b, i, other(p.c)) > 0)) return null;
    const n = t.map(j => NAME[b[j].t]).sort((x, y) => ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'].indexOf(x) - ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'].indexOf(y));
    return n[0] === n[1] && n.length === 2 ? `both ${n[0]}s` : 'the ' + n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
  }
  // best net gain side c could make by taking on square j right now
  const loot = (b, j, c) => { const f = cheapestAttacker(b, j, c); return f < 0 || !canTake(b, f, j) ? 0 : captureGain(b, f, j); };
  // What the engine's line does, in words, only when it can be stated for certain.
  // prev is the move that led to this position: what it captured has to be won back before anything counts as a gain.
  function idea(fen, z, ChessCls, prev) {
    if (!z || !z.pv.length) return null;
    const line = sanLine(fen, z.pv, ChessCls, 7); if (!line.length) return null;
    const r = line[0], b = fenBoard(fen), a = fenBoard(r.after), owed = prev && prev.captured ? VAL[prev.captured] : 0, say = (kind, text) => ({ san: r.san, kind, text });
    if (z.mate === 1) return say('mate', 'is checkmate');
    if (z.mate > 0) return say('mate', `forces checkmate in ${z.mate}`);
    const g = r.captured ? captureGain(b, sqi(r.from), sqi(r.to)) - owed : 0;
    if (r.captured && r.captured !== 'p' && g >= 2) return say('win', g >= VAL[r.captured] - 1 ? `wins the ${NAME[r.captured]} on ${r.to}` : 'wins material');
    const fk = fork(a, sqi(r.to)); if (fk) return say('fork', 'forks ' + fk);
    // count the pieces at the first quiet point of the line
    const sign = r.color === 'w' ? 1 : -1, base = material(b); let net = 0;
    for (let k = 2; k < line.length; k += 2) if (!line[k].captured && !line[k - 1].captured) { net = (material(fenBoard(line[k].before)) - base) * sign - owed; break; }
    if (net >= 2) return say('line', 'starts a line that wins material');
    if (line.some((m, k) => k % 2 === 0 && m.promotion && !(line[k + 1] && line[k + 1].to === m.to))) return say('queen', 'starts a line that makes a new queen');
    if (r.captured === 'p' && g >= 1 && net >= 0) return say('pawn', `wins the pawn on ${r.to}`);
    if (net >= 1) return say('pawn', 'starts a line that wins a pawn');
    // pieces that can be taken next, and could not before
    const hit = a.map((p, j) => (p && p.c !== r.color && p.t !== 'k' && VAL[p.t] >= 3 && loot(a, j, r.color) >= 2 && !(b[j] && b[j].c === p.c && loot(b, j, r.color) >= 2) ? j : -1)).filter(j => j >= 0).sort((x, y) => VAL[a[y].t] - VAL[a[x].t]).slice(0, 2);
    if (hit.length) return say('threat', 'attacks ' + hit.map(j => `the ${NAME[a[j].t]} on ${sqn(j)}`).join(' and '));
    if (line.filter((m, k) => k % 2 === 0 && /\+$/.test(m.san)).length >= 2) return say('checks', 'starts a series of checks');
    if (owed && r.captured && r.to === prev.to) return say('back', `takes back on ${r.to}`);
    return null;
  }

  // moves whose rating deserves a second, deeper look
  const needsDeep = r => !!r && r.k !== 'forced' && r.k !== 'book' && (r.loss > 0.03 || r.k === 'brilliant' || r.k === 'great');

  const KINDS = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder', 'forced'];
  return { VAL, NAME, START, KINDS, ep, cpToEp, sqi, sqn, fenBoard, captureGain, material, hash, parseGame, terminal, label, accuracy, phaseOf, sanLine, idea, fork, needsDeep };
})();
if (typeof module !== 'undefined') module.exports = Core;
