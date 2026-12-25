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

Chess Lookback runs on a computer, in Chrome, Edge, Brave, Opera or Opera GX.

1. Click the green **Code** button at the top of this page, then **Download ZIP**.
2. Unzip the file and put the folder where it can stay, for example in Documents. The browser runs the extension from this folder, so it stops working if you move or delete the folder.
3. Open `chrome://extensions` (in Opera `opera://extensions`, in Edge `edge://extensions`) and turn on **Developer mode**. Leave it on. If you turn it off, the browser can turn off this extension too.
4. Click **Load unpacked** and pick the folder that has `manifest.json` directly inside it. After unzipping, that folder is often inside another one with the same name.

If you use Git, you can run `git clone https://github.com/Kartik-2323/chess-lookback.git` instead of steps 1 and 2.

There is no build step. The files here are the extension.

### Update

An extension installed this way does not update by itself. To get a newer version:

1. Download the ZIP again and unzip it.
2. Copy the new files over the old ones, in the same folder as before. With Git, run `git pull` in the folder instead.
3. On the extensions page, click the reload arrow on the Chess Lookback card.

Your reviews stay, as long as the folder keeps its name and place. To keep a copy of them, use **Back up** on the Progress screen.

## Use it

1. Click the Chess Lookback button in the toolbar.
2. Enter your Chess.com username and pick a finished game.
3. For a game you finished a moment ago, choose **Share** under it on Chess.com, open **PGN**, copy it, and click **Paste the game**. In Chess.com's public list, a new game can take from a few minutes to 12 hours to appear.

You can paste a finished game from any chess site.

## Privacy

The extension asks for no browser permissions. It contacts one address, `api.chess.com`, to ask for your public finished games, and its security policy blocks every other address. Everything else stays on your computer. See [PRIVACY.md](PRIVACY.md).

## Security

[SECURITY.md](SECURITY.md) says what the extension can reach, how to check its files and how to report a problem.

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
