// LingQ Edit-Sentence Shortcut
// Press E (when not typing) on a LingQ reader page.
//
// New (beta) reader — selected word is span.sentence-item.selected[data-sentence-index]:
//   Open a sentence-text modal, prefilled from GET /api/v3/{lang}/lessons/{id}/sentences/,
//   caret before the selected word. Save POSTs the same payload LingQ's own
//   "Edit Sentence Text" dialog sends, then reloads the lesson. LingQ only offers
//   that dialog in sentence mode, so we can't reuse theirs from page mode.
//
// Classic reader:
//   1. Note the currently selected word (span.sentence-item.is-selected).
//   2. If not already in Sentence View, click the "Sentence View" toggle.
//   3. Click the "Edit Sentence" item in the lesson kebab dropdown
//      (a.dropdown-item whose text is "Edit Sentence").
//   4. Wait for .sentence-text.is-editing → .sentence-editor → .editor-text-wrapper
//      to appear, focus the rich-text editor inside, and place the caret in
//      the text node immediately in front of the selected word.
//
// Diagnostics:
//   Shift+D : print general diagnostics about words / triggers / editor.
//   Shift+S : print info about whatever editor is currently open.

// Index in `text` (sentence markdown) where the selected `word` starts.
// `before` is the reader text preceding the word in the same sentence; it tells
// us which occurrence of a repeated word was selected. Whitespace and markdown
// markers are ignored on both sides since the reader shows neither the same way.
function caretIndexInMarkdown(text, before, word) {
  const skip = /[\s*_~]/;
  const strip = (s) => s.replace(/[\s*_~]+/g, "");
  const w = strip(word);
  if (!w) return 0;
  const b = strip(before);
  let nth = 0;
  for (let p = b.indexOf(w); p >= 0; p = b.indexOf(w, p + 1)) nth++;

  const pos = [];
  let plain = "";
  for (let i = 0; i < text.length; i++) {
    if (skip.test(text[i])) continue;
    plain += text[i];
    pos.push(i);
  }
  let q = -1;
  for (let k = 0; k <= nth; k++) {
    q = plain.indexOf(w, q + 1);
    if (q < 0) break;
  }
  if (q < 0) q = plain.indexOf(w);
  return q < 0 ? 0 : pos[q];
}

if (typeof module === "object") module.exports = { caretIndexInMarkdown };

typeof document !== "undefined" && (() => {
  "use strict";

  const LOG_PREFIX = "[lingq-edit-shortcut]";
  const log = (...args) => console.log(LOG_PREFIX, ...args);
  const warn = (...args) => console.warn(LOG_PREFIX, ...args);

  // --- Helpers --------------------------------------------------------------

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const isTypingTarget = (el) => {
    if (!el) return false;
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    if (el.isContentEditable) return true;
    return false;
  };

  const waitFor = (predicate, { timeout = 2000, interval = 30 } = {}) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const tick = () => {
        let result;
        try {
          result = predicate();
        } catch (e) {}
        if (result) return resolve(result);
        if (Date.now() - start > timeout)
          return reject(new Error("waitFor timeout"));
        setTimeout(tick, interval);
      };
      tick();
    });

  const summarize = (el) => {
    if (!el) return "(null)";
    const text = (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80);
    const cls = ((el.className && el.className.baseVal) || el.className || "")
      .toString()
      .slice(0, 160);
    return `<${el.tagName.toLowerCase()}> text="${text}" cls="${cls}"`;
  };

  // --- Locators -------------------------------------------------------------

  const findSelectedWord = () => {
    // Only look inside the reader so toolbar / title / dropdown items can't
    // win the lookup just because they happen to have .is-selected.
    const reader =
      document.querySelector(".reader-component") ||
      document.querySelector(".sentence-text") ||
      document.body;
    return (
      reader.querySelector("span.sentence-item.lingq-word.is-selected") ||
      reader.querySelector("span.sentence-item.is-selected") ||
      reader.querySelector(".sentence-item.is-selected")
    );
  };

  const findSentenceViewButton = () =>
    Array.from(document.querySelectorAll("button")).find((b) =>
      /Sentence\s*View/i.test(b.textContent || "")
    );

  const isInSentenceMode = () =>
    !!document.querySelector(".is-sentence-mode") ||
    !!document.querySelector('[class*="is-sentence-mode"]');

  const findEditSentenceLink = () =>
    Array.from(document.querySelectorAll("a.dropdown-item")).find((a) =>
      /^edit\s*sentence$/i.test((a.textContent || "").trim())
    );

  const isInEditMode = () =>
    !!document.querySelector(".sentence-text.is-editing") ||
    !!document.querySelector(".is-edit-mode");

  const findSentenceEditorRoot = () =>
    document.querySelector(".sentence-text.is-editing .sentence-editor") ||
    document.querySelector(".sentence-editor");

  // The wrapper that contains the sentence text inside the editor — the
  // FIRST .editor-text-wrapper (subsequent ones hold translation / note).
  const findEditorTextWrapper = () => {
    const root = findSentenceEditorRoot();
    if (!root) return null;
    return root.querySelector(".editor-text-wrapper");
  };

  // Top-right "Done" button that commits the sentence edit and exits edit mode.
  const findDoneButton = () => {
    const buttons = document.querySelectorAll(
      "button, a, [role='button']"
    );
    for (const b of buttons) {
      if (/^done$/i.test((b.textContent || "").trim())) return b;
    }
    return null;
  };

  // Is the focused element inside the SENTENCE TEXT editor (not the translation
  // or note fields)? We only want to commit-on-Enter from the sentence itself.
  const isInsideSentenceTextEditor = (el) => {
    if (!el) return false;
    const root = findSentenceEditorRoot();
    if (!root) return false;
    // Draft.js (body sentences) — the contenteditable inside the first wrapper.
    const draft = root.querySelector(
      '.public-DraftEditor-content[contenteditable="true"]'
    );
    if (draft && (draft === el || draft.contains(el))) return true;
    // Plain <input> (title-style sentences).
    const input = root.querySelector("input.editor-text-wrapper");
    if (input && input === el) return true;
    return false;
  };

  // --- Actions --------------------------------------------------------------

  // Some frameworks need a real-looking event sequence rather than .click().
  const realClick = (el) => {
    if (!el) return;
    const fire = (type) =>
      el.dispatchEvent(
        new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          view: window,
          button: 0
        })
      );
    fire("pointerdown");
    fire("mousedown");
    fire("pointerup");
    fire("mouseup");
    el.click();
  };

  // Walk text nodes inside `root`, return the {node, offset} representing the
  // global character index `target` (skipping element boundaries).
  const findTextPositionByCharIndex = (root, target) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let consumed = 0;
    let node = walker.nextNode();
    let lastNode = null;
    while (node) {
      lastNode = node;
      if (consumed + node.length >= target) {
        return { node, offset: target - consumed };
      }
      consumed += node.length;
      node = walker.nextNode();
    }
    if (lastNode) return { node: lastNode, offset: lastNode.length };
    return null;
  };

  // Find the index where `wordText` starts within the editor's text content,
  // preferring the occurrence whose immediate left context best matches the
  // original sentence (so e.g. "の" doesn't land on the wrong occurrence).
  const findCaretCharIndex = (editorText, wordText, sentenceText) => {
    if (!editorText || !wordText) return 0;
    if (!sentenceText) {
      const i = editorText.indexOf(wordText);
      return i < 0 ? 0 : i;
    }
    const sentenceIdx = sentenceText.indexOf(wordText);
    const leftCtx =
      sentenceIdx >= 0
        ? sentenceText.slice(Math.max(0, sentenceIdx - 8), sentenceIdx)
        : "";
    let best = -1;
    let bestScore = -1;
    let from = 0;
    while (true) {
      const idx = editorText.indexOf(wordText, from);
      if (idx < 0) break;
      const candidateLeft = editorText.slice(Math.max(0, idx - 8), idx);
      let score = 0;
      const minLen = Math.min(candidateLeft.length, leftCtx.length);
      for (let k = 1; k <= minLen; k++) {
        if (candidateLeft.slice(-k) === leftCtx.slice(-k)) score = k;
        else break;
      }
      if (score > bestScore) {
        bestScore = score;
        best = idx;
      }
      from = idx + Math.max(1, wordText.length);
    }
    return best < 0 ? 0 : best;
  };

  // LingQ uses two different editors depending on sentence length:
  //   - Short / title sentences: <input class="input ... editor-text-wrapper">
  //     (use setSelectionRange).
  //   - Body sentences: a Draft.js editor — <div class="public-DraftEditor-content"
  //     contenteditable="true"> (use Selection / Range).
  // Both lazy-mount on click — that's why we click the wrapper first.
  const placeCaretInSentenceEditor = async (wrapper, wordText, sentenceText) => {
    // Click the visible wrapper to trigger LingQ to mount its editor (Draft.js
    // for body sentences, <input> for title-style sentences).
    if (wrapper) {
      realClick(wrapper);
      await sleep(60);
    }

    // --- Path A: Draft.js / contenteditable (preferred for body sentences) --
    const findCe = () =>
      document.querySelector(
        '.sentence-text.is-editing .public-DraftEditor-content[contenteditable="true"]'
      ) ||
      document.querySelector(
        '.sentence-editor .public-DraftEditor-content[contenteditable="true"]'
      ) ||
      document.querySelector(
        '.public-DraftEditor-content[contenteditable="true"]'
      ) ||
      (wrapper && wrapper.querySelector('[contenteditable="true"]'));

    let ce = findCe();
    if (!ce) {
      // Draft.js usually mounts within ~200ms of the click.
      try {
        ce = await waitFor(findCe, { timeout: 1500, interval: 30 });
      } catch (e) {
        ce = null;
      }
    }

    if (ce) {
      // Focus directly — clicking the outer wrapper can shift focus elsewhere.
      try {
        ce.scrollIntoView({ block: "center", behavior: "instant" });
      } catch (e) {
        try { ce.scrollIntoView(); } catch (_) {}
      }
      ce.focus();
      // Use textContent (not innerText) for both the search and the walk so
      // their indices line up. innerText injects synthetic whitespace between
      // Draft's word spans which throws off offsets when we then walk text
      // nodes (which contain the raw text only).
      const text = ce.textContent || "";
      const cleanWord = (wordText || "").trim();
      const cleanSentence = (sentenceText || "").replace(/\s+/g, " ").trim();
      let idx = findCaretCharIndex(text, cleanWord, cleanSentence);
      if (idx === 0 && !text.startsWith(cleanWord)) {
        // findCaretCharIndex returns 0 both when the word IS at the start AND
        // when it can't find the word at all. Distinguish & try a fallback.
        // Strip whitespace from both sides and remap.
        const stripped = text.replace(/\s+/g, "");
        const sIdx = stripped.indexOf(cleanWord.replace(/\s+/g, ""));
        if (sIdx >= 0) {
          // Walk text rebuilding char positions, find where stripped index sIdx maps to original.
          let strippedConsumed = 0;
          for (let i = 0; i < text.length; i++) {
            if (!/\s/.test(text[i])) {
              if (strippedConsumed === sIdx) { idx = i; break; }
              strippedConsumed++;
            }
          }
        }
      }
      const pos = findTextPositionByCharIndex(ce, idx);
      if (!pos) {
        warn(
          `Could not find text node for idx=${idx} — leaving editor focused.`
        );
        return true;
      }
      try {
        const sel = window.getSelection();
        const range = document.createRange();
        range.setStart(pos.node, pos.offset);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        document.dispatchEvent(new Event("selectionchange"));
        log(
          `Caret -> Draft editor idx=${idx} (before "${cleanWord}") in "${text.slice(0, 40)}…"`
        );
        return true;
      } catch (e) {
        warn("Draft caret placement failed; editor still focused:", e);
        return true;
      }
    }

    // --- Path B: <input>/<textarea> (used for short / title sentences) ------
    // The wrapper was already clicked above, so the input should be mounted by
    // now. Scope strictly to elements that carry `editor-text-wrapper` so we
    // don't grab the audio Start Time / End Time inputs by accident.
    const input =
      document.querySelector("input.editor-text-wrapper") ||
      document.querySelector("textarea.editor-text-wrapper");
    if (input) {
      const text = input.value || "";
      const idx = findCaretCharIndex(text, wordText, sentenceText);
      try {
        input.scrollIntoView({ block: "center", behavior: "instant" });
      } catch (e) {}
      try {
        input.focus();
        input.setSelectionRange(idx, idx);
        log(
          `Caret -> <input> idx=${idx} (before "${wordText}") value="${text.slice(0, 40)}…"`
        );
        return true;
      } catch (e) {
        warn("setSelectionRange failed:", e);
        return false;
      }
    }

    warn("No sentence editor found (neither contenteditable nor input).");
    return false;
  };

  // --- New (beta) reader: sentence-text modal -------------------------------

  const findNewUiSelectedWord = () =>
    document.querySelector("span.sentence-item.selected[data-sentence-index]");

  const lessonFromUrl = () => {
    const m = location.pathname.match(/\/learn\/([^/]+)\/web\/reader\/(\d+)/);
    return m && { lang: m[1], id: m[2] };
  };

  const csrfToken = () =>
    document.cookie
      .split("; ")
      .find((c) => c.startsWith("csrftoken="))
      ?.split("=")[1] ?? "";

  // Firefox content-script fetch runs as the extension, without the page's
  // Origin/Referer, so LingQ's CSRF check rejects it; content.fetch runs as the page.
  const pageFetch = (url, init = {}) =>
    typeof content !== "undefined" && typeof content.fetch === "function"
      ? content.fetch(url, typeof cloneInto === "function" ? cloneInto(init, content) : init)
      : fetch(url, init);

  // Word text without furigana (<rt>) readings.
  const baseText = (el) => {
    const c = el.cloneNode(true);
    c.querySelectorAll("rt").forEach((r) => r.remove());
    return c.textContent;
  };

  const MODAL_HTML = `
    <style>.lqe-dialog::backdrop{background:rgb(0 0 0 / .5)}</style>
    <form method="dialog" style="display:flex;flex-direction:column;gap:12px;margin:0">
      <h2 style="margin:0;font-size:18px;font-weight:600">Edit Sentence</h2>
      <p style="margin:0;font-size:13px;opacity:.7">Changes are saved for everyone who reads this lesson.</p>
      <textarea dir="auto" rows="4" aria-label="Sentence text"
        style="font:inherit;font-size:18px;padding:8px 12px;border:1px solid #8886;border-radius:6px;resize:vertical;background:transparent;color:inherit"></textarea>
      <p data-err role="alert" hidden style="margin:0;color:#d33;font-size:13px"></p>
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button type="button" data-cancel style="padding:6px 14px;border-radius:6px;border:1px solid #8886;background:transparent;color:inherit;cursor:pointer">Cancel</button>
        <button type="submit" style="padding:6px 14px;border-radius:6px;border:0;background:#2b7bd9;color:#fff;cursor:pointer">Save</button>
      </div>
    </form>`;

  const openSentenceTextModal = async (wordEl) => {
    const lesson = lessonFromUrl();
    if (!lesson) return warn("Could not parse language / lesson id from URL.");
    const url = `/api/v3/${lesson.lang}/lessons/${lesson.id}/sentences/`;
    const index = Number(wordEl.dataset.sentenceIndex);
    const scope = wordEl.closest(".reader-body") || document;
    const tokens = [...scope.querySelectorAll(`[data-sentence-index="${index}"]`)];
    const before = tokens.slice(0, tokens.indexOf(wordEl)).map(baseText).join("");
    const word = baseText(wordEl);

    let sentence;
    try {
      const res = await pageFetch(url, { credentials: "same-origin" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = JSON.parse(await res.text());
      sentence = (Array.isArray(data) ? data : data.results || []).find(
        (s) => s.index === index
      );
    } catch (e) {
      return warn("Loading sentences failed:", e);
    }
    if (!sentence) return warn(`Sentence #${index} not found in lesson.`);

    const dlg = document.createElement("dialog");
    dlg.className = "lqe-dialog";
    // LingQ's CSS reset zeroes dialog margins; margin:auto re-centers it.
    dlg.style.cssText =
      "margin:auto;width:min(560px,calc(100vw - 32px));padding:20px;border:0;border-radius:12px;" +
      "color-scheme:light dark;background:Canvas;color:CanvasText;box-shadow:0 10px 40px #0006";
    dlg.innerHTML = MODAL_HTML;
    const form = dlg.querySelector("form");
    const ta = dlg.querySelector("textarea");
    const err = dlg.querySelector("[data-err]");
    const buttons = dlg.querySelectorAll("button");
    ta.value = sentence.text;
    let busy = false;

    const save = async () => {
      const text = ta.value.trim();
      if (!text.replace(/\*\*|__|~~/g, "").trim()) {
        err.textContent = "Sentence can't be empty.";
        err.hidden = false;
        return;
      }
      if (text === sentence.text) return dlg.close();
      busy = true;
      buttons.forEach((b) => (b.disabled = true));
      ta.readOnly = true;
      try {
        const res = await pageFetch(url, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRFToken": csrfToken() },
          body: JSON.stringify({ action: "update", index, text, lone: true })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } catch (e) {
        // Keep the dialog (and the user's edit) open so nothing is lost.
        busy = false;
        buttons.forEach((b) => (b.disabled = false));
        ta.readOnly = false;
        err.textContent = `Save failed (${e.message}). Try again.`;
        err.hidden = false;
        return;
      }
      log(`Saved sentence #${index}; reloading lesson.`);
      location.reload();
    };

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      save();
    });
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        save();
      }
    });
    dlg.querySelector("[data-cancel]").addEventListener("click", () => {
      if (!busy) dlg.close();
    });
    dlg.addEventListener("cancel", (e) => busy && e.preventDefault());
    dlg.addEventListener("close", () => dlg.remove());

    document.body.appendChild(dlg);
    dlg.showModal();
    const caret = caretIndexInMarkdown(ta.value, before, word);
    ta.focus();
    ta.setSelectionRange(caret, caret);
    log(`Sentence #${index} modal open, caret ${caret} (before "${word}").`);
  };

  // --- Main flow ------------------------------------------------------------

  const enterEditModeForSelectedWord = async () => {
    const newUiWord = findNewUiSelectedWord();
    if (newUiWord) return openSentenceTextModal(newUiWord);

    const wordEl = findSelectedWord();
    if (!wordEl) {
      log(
        "No selected word in the reader. Click a word first. (Shift+D for diagnostics.)"
      );
      return;
    }
    const wordText = wordEl.textContent.trim();
    // Capture sentence text BEFORE we leave the reader DOM (the words get
    // re-rendered when we enter edit mode).
    const sentenceContainer =
      wordEl.closest(".sentence") ||
      wordEl.closest(".sentence-text") ||
      wordEl.closest("[class*='sentence']");
    const sentenceText = sentenceContainer
      ? sentenceContainer.textContent.replace(/\s+/g, " ").trim()
      : null;
    log(
      `Selected word: "${wordText}" (id=${wordEl.id || "?"}). Triggering edit flow…`
    );

    // Step 1: Sentence View if needed.
    if (!isInSentenceMode()) {
      const sv = findSentenceViewButton();
      if (!sv) {
        warn("Could not find Sentence View toggle. (Shift+D to inspect.)");
        return;
      }
      realClick(sv);
      try {
        await waitFor(isInSentenceMode, { timeout: 2000 });
      } catch (e) {
        warn("Sentence View did not engage within 2s.");
        return;
      }
    }

    // Step 2: Click the Edit Sentence dropdown item.
    let editLink;
    try {
      editLink = await waitFor(findEditSentenceLink, { timeout: 1500 });
    } catch (e) {
      warn(
        "'Edit Sentence' menu item not in DOM yet. Try opening it manually once."
      );
      return;
    }
    realClick(editLink);

    // Step 3: Wait for the editor to mount, then place the caret.
    let wrapper;
    try {
      wrapper = await waitFor(findEditorTextWrapper, { timeout: 2000 });
    } catch (e) {
      warn("Sentence editor did not appear within 2s. Shift+S to inspect.");
      return;
    }
    await placeCaretInSentenceEditor(wrapper, wordText, sentenceText);
  };

  // --- Diagnostics ----------------------------------------------------------

  const dumpDiagnostics = () => {
    log("--- diagnostics ---");
    log("URL:", location.href);
    log("isSentenceMode:", isInSentenceMode(), "isEditMode:", isInEditMode());

    const word = findSelectedWord();
    log("Selected word:", word ? summarize(word) : "(none)");

    const sv = findSentenceViewButton();
    log("Sentence View button:", sv ? summarize(sv) : "(none)");

    const edit = findEditSentenceLink();
    log("Edit Sentence link:", edit ? summarize(edit) : "(none)");

    const wrapper = findEditorTextWrapper();
    log("Editor text wrapper:", wrapper ? summarize(wrapper) : "(none)");

    if (wrapper) {
      const ce = wrapper.querySelector('[contenteditable="true"]');
      log("ContentEditable inside wrapper:", ce ? summarize(ce) : "(none)");
      log("Wrapper innerText:", JSON.stringify(wrapper.innerText.slice(0, 120)));
    }

    log(
      "Tip: progress through the manual flow then press Shift+D again at each stage."
    );
  };

  const dumpEditorState = () => {
    log("--- editor dump ---");
    const wrapper = findEditorTextWrapper();
    if (!wrapper) {
      log("No .editor-text-wrapper found — open Edit Sentence first.");
      return;
    }
    log("Wrapper:", summarize(wrapper));
    const ce = wrapper.querySelector('[contenteditable="true"]');
    log("CE inside wrapper:", ce ? summarize(ce) : "(none)");
    const dataText = wrapper.querySelector('[data-text="true"]');
    log("data-text leaf:", dataText ? summarize(dataText) : "(none)");
    log("text:", JSON.stringify(wrapper.innerText.slice(0, 200)));
    const sel = window.getSelection();
    log(
      "current selection:",
      sel && sel.rangeCount
        ? `range start=${sel.getRangeAt(0).startOffset}, collapsed=${sel.isCollapsed}`
        : "(none)"
    );
  };

  // --- Key handling ---------------------------------------------------------

  document.addEventListener(
    "keydown",
    (event) => {
      // Enter inside the sentence editor → click "Done" to commit and exit
      // edit mode. Handled BEFORE the typing-target guard so it works while
      // focus is inside the editor.
      if (
        event.key === "Enter" &&
        !event.shiftKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        isInEditMode() &&
        isInsideSentenceTextEditor(event.target)
      ) {
        const done = findDoneButton();
        if (done) {
          event.preventDefault();
          event.stopPropagation();
          // Blur the editor first so Draft.js / the input commits its current
          // value back to LingQ's React state. Without this step, Done sees
          // the old (pre-edit) text and exits without saving the changes.
          const editorEl = event.target;
          if (editorEl && typeof editorEl.blur === "function") {
            editorEl.blur();
          }
          // Give React/Draft one tick to flush the state, then click Done.
          setTimeout(() => realClick(done), 50);
          log("Enter in sentence editor → blur + click Done.");
          return;
        }
      }

      if (isTypingTarget(event.target)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      if (event.shiftKey && (event.key === "D" || event.key === "d")) {
        event.preventDefault();
        dumpDiagnostics();
        return;
      }
      if (event.shiftKey && (event.key === "S" || event.key === "s")) {
        event.preventDefault();
        dumpEditorState();
        return;
      }
      if (!event.shiftKey && (event.key === "e" || event.key === "E")) {
        event.preventDefault();
        event.stopPropagation();
        enterEditModeForSelectedWord();
        return;
      }

      // N -> toggle Page View / Sentence View
      if (!event.shiftKey && (event.key === "n" || event.key === "N")) {
        const toggle = findViewModeToggle();
        if (!toggle) {
          warn("View-mode toggle not found.");
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        realClick(toggle);
        log("Toggled view mode (n).");
      }
    },
    true
  );

  log(
    "loaded. E = edit sentence at selected word. N = toggle Page/Sentence View. Enter (in sentence editor) = Done. Shift+D / Shift+S = diagnostics."
  );
})();
