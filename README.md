# Five Forever

Unlimited five-letter word puzzles, as a web app you install on your iPhone. Solve one, tap **Next word**, keep going. It works offline, with no accounts and no tracking.

## Install on iPhone

1. Open the app's link in **Safari**.
2. Tap **Share** (on iOS 26 it may be under the **•••** button).
3. Tap **Add to Home Screen**, leave **Open as Web App** on, and tap **Add**.

Open it once while online and it will work offline after that. Install before you start playing: the Home Screen app keeps its own stats, separate from Safari.

## How it plays

- Six guesses per word, as many words as you like. No word repeats until you have played the whole list.
- **💡** reveals the next letter you haven't placed. Hints show up in shared results.
- **📊** shows your streak, solve rate and guess counts.

## Publishing changes

1. Edit the files.
2. Change `VERSION` at the top of `sw.js`. Installed phones only update when this changes.
3. Commit to `main`.

## Word lists

`words.js` holds the answers and the extra words accepted as guesses. To use your own lists (one word per line):

```bash
python3 scripts/build_words.py answers.txt guesses.txt
```

Extra guesses come from the SCOWL / en_US Hunspell dictionary; see `NOTICE.txt`.
