# 10-Wordle Daily

Ten five-letter word puzzles a day, as a web app you install on your iPhone. It works offline, has no accounts and no tracking, and everyone gets the same ten words each day.

## Install on iPhone

1. Open **https://vanmetertd.github.io/ten-wordle-pwa/** in **Safari**.
2. Tap **Share** (on iOS 26 it may be under the **•••** button).
3. Tap **Add to Home Screen**, leave **Open as Web App** on, and tap **Add**.

Open it once while online and it will work offline after that. Install before you start playing: the Home Screen app keeps its own progress, separate from Safari.

## How it plays

- **Daily**: the same 10 words for everyone on the same calendar date. New set at local midnight.
- **Random**: unlimited practice sets.
- **💡** reveals the next letter you haven't placed. Hints show up in shared results.
- **📊** shows your summary and the share button.

## Publishing changes

1. Edit the files.
2. Change `VERSION` at the top of `sw.js`. Installed phones only update when this changes.
3. Commit to `main`. GitHub Pages republishes, and phones update the next time the app is opened online.

## Word lists

`words.js` holds the answers and the extra words accepted as guesses. To use your own lists (one word per line):

```bash
python3 scripts/build_words.py answers.txt guesses.txt
```

This also updates `VERSION`. Changing the answers changes the daily words, so phones match again only once they have all updated.

Extra guesses come from the SCOWL / en_US Hunspell dictionary; see `NOTICE.txt`.

This is a fan project, not affiliated with or endorsed by The New York Times.
