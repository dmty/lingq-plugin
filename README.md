# LingQ Edit-Sentence Shortcut

Tiny Chrome/Brave extension that adds one keyboard shortcut to LingQ's web
reader:

- **E** — switch the lesson into "edit sentence" mode and place the editing
  caret in front of the currently selected word.
- **Shift+D** — dump diagnostic info to the DevTools console (helpful when
  LingQ changes its DOM and the selectors need tweaking).

Both shortcuts are ignored while you're typing in a text field.

## Install (unpacked)

1. Open `brave://extensions` (or `chrome://extensions`).
2. Toggle **Developer mode** on.
3. Click **Load unpacked** and pick this folder
   (`~/Projects/Experiments/lingq-plugin`).
4. Open a LingQ lesson, e.g.
   `https://www.lingq.com/en/learn/ja/web/reader/<lesson-id>`.
5. Hover/click a word so it's highlighted, then press **E**.

## How it works

`content.js` listens for keystrokes on the lesson page. On **E** it:

1. Finds the currently selected word in the reader (tries several class-name
   patterns LingQ has used over time — see `SELECTED_WORD_SELECTORS`).
2. Clicks LingQ's edit-sentence trigger (`EDIT_SENTENCE_SELECTORS`).
3. Waits for the editor to mount (`EDITOR_SELECTORS`), finds where the word
   lives in the editor text, and places the caret immediately before it.
   When the same word appears multiple times in the sentence, it picks the
   occurrence whose surrounding text most closely matches the original
   sentence.

## Iterating on selectors

If **E** does nothing, open the page's DevTools console (F12), make sure a
word is selected, and press **Shift+D**. The script will log which
selectors matched and which didn't. Edit the corresponding `*_SELECTORS`
array at the top of `content.js`, then click the extension's **Reload**
button on `brave://extensions` and reload the LingQ tab.

## Files

- `manifest.json` — MV3 manifest, scoped to LingQ reader URLs.
- `content.js` — single content script; no background, no permissions.
