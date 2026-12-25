# Chess Lookback

Look back at your finished chess games and see what decided them.

Chess Lookback is a free browser extension. It rates every move with Stockfish 18 on your own computer, replays the game on an animated board, and shows you what to practise next.

![A blunder explained, with the better move shown on the board](docs/screenshot.png)

## What it does

- Rates every move, from brilliant to blunder, and says why in plain words
- Takes you through the turning points of the game, one at a time, with the better move on the board
- Replays the game with wooden move sounds
- Shows each player's winning chances and accuracy
- Finds the reasons behind your errors and suggests what to practise
- Tracks your progress over many games

## Install

To run it from this folder in Chrome, Edge, Brave, Opera or Opera GX:

1. Download this repository and unpack it.
2. Open `chrome://extensions` (in Opera, `opera://extensions`) and turn on Developer mode.
3. Choose **Load unpacked** and pick the folder that holds `manifest.json`.

There is no build step. The files here are the extension.

## Use it

1. Click the Chess Lookback button in the toolbar.
2. Enter your Chess.com username and pick a finished game.
3. For a game you finished a moment ago, choose **Share** under it on Chess.com, open **PGN**, copy it, and click **Paste the game**. In Chess.com's public list, a new game can take from a few minutes to 12 hours to appear.

You can paste a finished game from any chess site.

## Privacy

The extension asks for no browser permissions. It contacts one address, `api.chess.com`, to ask for your public finished games, and its security policy blocks every other address. Everything else stays on your computer. See [PRIVACY.md](PRIVACY.md).

## Fair play

Chess Lookback only reviews finished games. It does not run on Chess.com's pages, and it refuses a game that has no result yet.

## Where things are

| File | What it is |
| --- | --- |
| `background.js` | Opens the app from the toolbar button |
| `app/core.js` | The rating rules: move labels, accuracy, explanations |
| `app/ui.js` | The page: board, review, games, progress, sound |
| `app/main.js` | Loads the data and starts the page |
| `app/data/` | Opening names and the example game |
| `lib/`, `engine/` | chess.js and Stockfish, unchanged from their packages |

## Licence

Chess Lookback is free software under the [GNU General Public License](LICENSE), version 3 or later. [THIRD-PARTY.txt](THIRD-PARTY.txt) lists the work of others that it includes.

Chess Lookback is an independent project. It is not affiliated with, endorsed by or sponsored by Chess.com.
