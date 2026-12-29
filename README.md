# NYT Crossword Accessibility

A small script that makes the New York Times crossword on nytimes.com easier to solve with a screen reader. It was developed with VoiceOver.

This is an unofficial project and is not affiliated with The New York Times.

## What it changes

- **A new word starts with its clue.** When you enter a word, you hear its number and clue, then the square you are on, such as "13 down, (clue), blank, 1 of 7".
- **Moving inside a word is brief.** The page normally reads the whole clue in every square before telling you what is in it. With this script, you hear only the letter, or "blank", and where you are, such as "H, 1 of 4".
- **The letter is read only once.** The page also has the letter as text inside each square, so VoiceOver can read it again after the label. The script hides that repeat.
- **The printed number comes last.** If a square has a number printed in its corner, you hear it at the end, such as "blank, 2 of 4, 14". That means a word with that number starts there.
- **Switching direction tells you where you are.** You hear the new word, its clue, your position and the number of letters, such as "13 down, (clue), 3 of 7".
- **Constructor's notes are not repeated.** On puzzles with a note, the page adds the whole note to every square. The script leaves it out.
- **Focus stays on the grid.** The script tells the screen reader which square is current (using `aria-activedescendant`) instead of moving focus from square to square.

## Keys

The page's own keys work as usual. Some of them are easy to miss:

- **Home and End:** go to the first or last square of the word. On a Mac laptop, these are Fn+Left Arrow and Fn+Right Arrow.
- **Shift+Escape:** pause the puzzle. Leaving the browser also pauses it, but only after 30 seconds, and not at all if the timer is hidden.

The script adds the keys below. They work while you are on the grid, except for Backslash, which works from anywhere on the page. The names are for a US keyboard. With NVDA or JAWS, the keys only reach the page in focus mode or forms mode.

- **Slash:** hear the current clue and the letters you have so far. Press it again to hear them again.
- **Shift+Slash (question mark):** open the current clue in a text field, to read it by word or letter, or to copy it. Press Escape to close it and go back to the grid.
- **Apostrophe:** hear the word crossing the current square: how many squares are blank, its clue, where you are in it and then its letters.
- **Shift+1 (exclamation mark):** turn the crossing sound on or off. It is off until you turn it on, and the browser remembers your choice. With it on, you hear a short sound when you move to a square whose crossing word is completely filled in, or when what you type fills it.
- **Shift+2 (at sign):** hear the time on the puzzle's timer. The timer has to be showing, which it is unless you turn it off in the puzzle settings.
- **Backslash:** go back to the current square from anywhere on the page, for example after moving the VoiceOver cursor to a clue to read it word by word.
- **Escape on the grid:** open Rebus, to enter more than one letter in a square. On a solved puzzle, where Rebus is locked, you hear what is in the square instead.
- **Escape or Enter in the Rebus field:** close Rebus and go back to the grid.

The punctuation keys in this list no longer type into a square. If an answer needs one, such as an apostrophe, press Escape to open Rebus and type it there.

## Install

Use one of these two methods, not both.

### As a userscript

1. Install a userscript manager. This is a browser extension that runs small scripts like this one on the sites you visit. [Tampermonkey](https://www.tampermonkey.net/) works in most browsers.
2. In Chrome, also allow it to run scripts: go to `chrome://extensions`, open the details of Tampermonkey, and turn on "Allow User Scripts".
3. Open [the script](https://raw.githubusercontent.com/devbanana/nyt-crossword-accessibility/main/nyt-crossword-accessibility.user.js). Your userscript manager should offer to install it. If you see only the code, copy all of it, create a new script in your userscript manager, and replace its contents.
4. Reload the crossword page.

To update, open the script's link again.

### As a Chrome extension

1. [Download this project](https://github.com/devbanana/nyt-crossword-accessibility/archive/refs/heads/main.zip) and unzip it into a folder you will keep.
2. In Chrome, go to `chrome://extensions` and turn on Developer mode.
3. Choose "Load unpacked" and select the folder.
4. Reload the crossword page.

To update, download it again and replace the files in that folder. Then reload the extension on the `chrome://extensions` page, and reload the crossword.

## Settings

There are seven settings near the top of `nyt-crossword-accessibility.user.js`:

- `CLUE_KEY`: the key that reads the current clue. The default is slash.
- `CLUE_FIELD_KEY`: the key that opens the current clue in a text field. The default is question mark.
- `CROSSING_KEY`: the key that reads the crossing word. The default is apostrophe.
- `SOUND_KEY`: the key that turns the crossing sound on or off. The default is exclamation mark.
- `TIME_KEY`: the key that reads the time on the timer. The default is the at sign.
- `GRID_KEY`: the key that goes back to the current square. The default is backslash.
- `USE_ACTIVE_DESCENDANT`: set this to `false` to move real focus from square to square, as the page does by default. Try this if your screen reader does not follow you around the grid.

## If it stops working

The script depends on the exact wording of the labels the page gives each square, in English. If The New York Times changes that wording, the script leaves the labels it does not recognize alone, so you hear the page's original ones. Apostrophe and Shift+2 also depend on how the page shows its lists of clues and its timer.

If you [report a problem](https://github.com/devbanana/nyt-crossword-accessibility/issues), please include your browser, your screen reader, and what you heard compared with what you expected. Reports from NVDA and JAWS users are especially welcome.

## Development

The script has no dependencies. The tests need Node.js, and run it against a small imitation of the crossword page:

```
npm install
npm test
```

The tests cannot tell you how a screen reader will sound, so check changes on a real puzzle too.

When you change the version, change it in both `nyt-crossword-accessibility.user.js` and `manifest.json`. A test checks that they match.

## License

MIT. See the `LICENSE` file.
