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
- Offers the review right on the Chess.com page when your game is over, if you turn that on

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

You can also paste a finished game from any chess site. On Chess.com, choose **Share** under the game, open **PGN**, copy it, and click **Paste the game**.

### Review button on Chess.com

This button is off until you turn it on. On the Games screen, click **Turn it on** next to "Review button on Chess.com", and choose **Allow** when the browser asks. The browser calls it "Read and change your data on www.chess.com". It uses these words for every extension that shows something on a website.

From then on, a small card in the lower right corner of the Chess.com page offers the review when a game is over. It also appears when you open an older game.

- While you play, it does nothing.
- A game that has just ended needs about 15 seconds until Chess.com's public list has it.
- After several rematches in a row against the same player, Chess.com's public lists can be too old. Then paste the game.
- To see the review without a click, tick **Open by itself after every game**.
- **Turn it off** takes the permission back.

## Privacy

When you install it, the extension asks for no access to any website. The review button on Chess.com is your choice and needs access to `www.chess.com` only. All games come from one address, `api.chess.com`, and the security policy of the extension blocks every other address. Everything else stays on your computer. See [PRIVACY.md](PRIVACY.md).

## Security

[SECURITY.md](SECURITY.md) says what the extension can reach, how to check its files and how to report a problem.

## Fair play

Chess Lookback only reviews finished games. The card on Chess.com appears after Chess.com itself shows the result, and there is no engine in it. The moves come from Chess.com's public lists, which only hold finished games. A pasted game that has no result yet is refused.

## Where things are

| File | What it is |
| --- | --- |
| `background.js` | Opens the app from the toolbar button and from the card |
| `card.js` | The card on Chess.com. It runs only if you turn it on |
| `app/core.js` | The rating rules: move labels, accuracy, explanations |
| `app/ui.js` | The page: board, review, games, progress, sound |
| `app/main.js` | Loads the data and starts the page |
| `app/data/` | Opening names and the example game |
| `lib/`, `engine/` | chess.js and Stockfish, unchanged from their packages |

## Licence

Chess Lookback is free software under the [GNU General Public License](LICENSE), version 3 or later. [THIRD-PARTY.txt](THIRD-PARTY.txt) lists the work of others that it includes.

Chess Lookback is an independent project. It is not affiliated with, endorsed by or sponsored by Chess.com.
