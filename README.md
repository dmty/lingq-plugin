# LingQ Edit-Sentence Shortcut

Tiny Chrome/Brave/Firefox (Zen) extension that adds keyboard shortcuts to
LingQ's web reader:

- **E** — edit the sentence containing the selected word, caret in front of it.
  - **New (beta) reader:** opens an "Edit Sentence" modal straight from page or
    sentence mode. **Enter** saves (the lesson reloads), **Esc** cancels.
  - **Classic reader:** switches to Sentence View and opens LingQ's inline
    sentence editor. **Enter** commits it.
- **Shift+D** / **Shift+S** — dump diagnostics to the DevTools console.

Shortcuts are ignored while you're typing in a text field.

The extension also blocks LingQ's lazy Sentry SDK download from
`browser.sentry-cdn.com`. When an ad/DNS blocker answers that request with an
empty 204, LingQ's Sentry loader treats it as loaded and spins in an infinite
loop, freezing the tab. A blocked (failed) request avoids that.

## Install

### Chrome / Brave (unpacked)

1. Open `brave://extensions` (or `chrome://extensions`).
2. Toggle **Developer mode** on.
3. Click **Load unpacked** and pick this folder.

Chrome warns about the unrecognized `browser_specific_settings` key; that's
the Firefox section and is harmless.

### Firefox / Zen

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and pick `manifest.json` in this folder.

Temporary add-ons are removed on browser restart. To keep it permanently,
sign it via `web-ext sign` (AMO unlisted) and install the `.xpi`.

## How it works (new reader)

The selected word is `span.sentence-item.selected[data-sentence-index]`.
`content.js` loads `GET /api/v3/{lang}/lessons/{id}/sentences/`, shows that
sentence's text in a modal, and saves with the same request LingQ's own
"Edit Sentence Text" dialog sends:
`POST /api/v3/{lang}/lessons/{id}/sentences/` with
`{action: "update", index, text, lone: true}` and the `X-CSRFToken` header.
LingQ only offers its own dialog in sentence mode, hence the plugin's copy.

## Test

`node caret.test.js` checks caret placement for repeated words and markdown.

## Files

- `manifest.json` — MV3 manifest for Chrome and Firefox.
- `content.js` — content script.
- `rules.json` — network rule blocking the Sentry CDN script.
- `caret.test.js` — caret-placement check.
