// Loads the chess rules, the opening names and the example game, then starts the page.
// Copyright (C) 2026 Chess Lookback authors. Licence: GPL-3.0-or-later, see LICENSE.
import { Chess } from '../lib/chess.js';

window.Chess = Chess;
const [openings, example] = await Promise.all(['openings', 'example'].map(async n => (await fetch(`app/data/${n}.json`)).json()));

// openings.json: `named` holds "number of the name:position,position,...", `plain` holds positions that are theory but have no name
BOOK = { names: openings.names, pos: {} };
for (const k of openings.plain.split(' ')) BOOK.pos[k] = -1;
for (const x of openings.named.split(' ')) { const [n, l] = x.split(':'); for (const k of l.split(',')) BOOK.pos[k] = +n; }
SAMPLE = example;

start();
