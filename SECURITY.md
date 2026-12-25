# Security

## Report a problem

If you find a security problem in Chess Lookback, please report it in private first.

1. Open the [advisories page](https://github.com/Kartik-2323/chess-lookback/security/advisories) of this repository and choose **Report a vulnerability**.
2. If you do not see that button, [open an issue](https://github.com/Kartik-2323/chess-lookback/issues) that says only that you found a security problem. Leave out the details until we have agreed on a private way to send them.

Tell us which browser you use, what you did and what happened. Fixes go into the newest version only.

## What the extension can reach

- When you install it, it has no access to any website. The review button on Chess.com is off until you turn it on. It then has access to `www.chess.com` only, and you can take that back at any time.
- The script on the Chess.com page, `card.js`, changes nothing during a game. It cannot read your reviews or settings. It can only ask the extension to open the review of one game.
- It can contact one address, `https://api.chess.com`, to read public finished games. The security policy in `manifest.json` blocks every other address for the app.
- It has no account, no password and no server of its own. Your reviews and settings stay in your browser. Your username goes to Chess.com only, to ask for your games.
- All of its code is in this repository. It loads no code from the internet, and websites and other extensions cannot read or control it.
- Everything that comes from outside (an answer from Chess.com, a page on Chess.com, a game you paste, a backup file) is checked before it is used.

## Check the files yourself

`lib/chess.js` and the two files in `engine/` are exact copies of files in published npm packages. [THIRD-PARTY.txt](THIRD-PARTY.txt) lists their SHA-256 fingerprints and says how to compare them.
