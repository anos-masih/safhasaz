import { useEffect, useRef, useState } from "react";
import { engineNeedsShapedText, paintShapedText } from "./shapedText";
import { transliterate } from "./phonetic";
import { applyFormat } from "./format";
import { clipboardToLines, escapeHtml, sanitizeStoredHtml } from "./sanitize";
import { LangCode, Dir } from "../lib/languages";

/**
 * RTL rich-text editor on a contentEditable div. Supports per-selection
 * formatting (bold/italic/underline/color) applied via the Selection API from
 * the toolbar, plus phonetic Roman→Urdu input. Emits both the HTML (rich) and
 * the plain text (for AI / word count / print shaping).
 *
 * We keep the DOM as the source of truth while focused (uncontrolled) to avoid
 * caret jumps — a controlled contentEditable fights the browser's bidi caret.
 */
export function RichEditor({
  frameId,
  readOnly = false,
  html,
  fallbackText,
  phonetic,
  lang,
  dir,
  phoneticMap,
  style,
  onChange,
  onOverflow,
  revision,
}: {
  frameId: string;
  readOnly?: boolean;
  html: string | undefined;
  fallbackText: string;
  phonetic: boolean;
  lang: LangCode;
  dir: Dir;
  fontKey?: string;
  kashida?: boolean;
  onOverflow?: (keepText: string, overflowText: string, keepHtml?: string, overflowHtml?: string) => void;
  phoneticMap: Record<string, string> | undefined;
  style: React.CSSProperties;
  onChange: (html: string, text: string, checkpoint?: boolean) => void;
  /** Bumped on undo/redo/load — forces a reseed even while the editor is focused. */
  revision: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);
  const lastEmitted = useRef<string | null>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [shapedText, setShapedText] = useState(false);
  useEffect(() => {
    let m = true;
    void engineNeedsShapedText().then((n) => { if (m && n) setShapedText(true); });
    return () => { m = false; };
  }, []);
  useEffect(() => {
    if (!shapedText || !ref.current || !overlay.current) return;
    return paintShapedText(ref.current, overlay.current, lang, () => setShapedText(false));
  }, [shapedText, lang]);

  // Make Enter create block elements (<div>) per line instead of <br>. Each line
  // being its own block is what lets per-paragraph alignment (justifyRight/etc.)
  // affect a single line instead of the whole frame. Set once on mount.
  useEffect(() => {
    try {
      document.execCommand("defaultParagraphSeparator", false, "div");
    } catch {
      /* not supported in some engines — falls back to <div> anyway in Chromium */
    }
  }, []);

  // Seed the editor on mount, when html is reset externally while not focused,
  // OR whenever `revision` bumps (undo/redo/load) — the revision case force-
  // reseeds even while focused, so ⌘Z visibly reverts the text being typed.
  const lastRevision = useRef(revision);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const isFocused = document.activeElement === el;
    const revChanged = revision !== lastRevision.current;
    lastRevision.current = revision;
    if (
      !initialized.current ||
      revChanged || // undo/redo/load: always reseed
      (!isFocused && el.innerHTML !== (html ?? ""))
    ) {
      el.innerHTML = html && html.length > 0 ? (sanitizeStoredHtml(html) ?? "") : seedHtml(fallbackText);
      initialized.current = true;
      lastEmitted.current = el.innerHTML;
      // Restore caret to the end after a forced reseed so typing can continue.
      if (revChanged && isFocused) placeCaretAtEnd(el);
      if (onOverflowRef.current) window.setTimeout(checkOverflow, 30);
    }
  }, [html, fallbackText, revision]);

  // De-dupe emits: a transliterated keystroke fires our beforeinput emit AND the
  // browser's input event; emitting the same HTML twice can create a redundant
  // history step. Skip the input-event emit if the HTML hasn't changed since the
  // last emit.
  function emit(event?: Event | React.FormEvent) {
    const el = ref.current;
    if (!el) return;
    if (el.dataset.formatting === "true") return;
    const html = el.innerHTML;
    if (html === lastEmitted.current) return;
    lastEmitted.current = html;
    onChange(html, el.innerText, event?.type === "harfsaz-format");
    window.setTimeout(checkOverflow, 0);
  }

  const onOverflowRef = useRef(onOverflow);
  onOverflowRef.current = onOverflow;
  const overflowBusy = useRef(false);

  function checkOverflow() {
    const cb = onOverflowRef.current;
    const el = ref.current;
    if (!cb || !el || overflowBusy.current) return;
    if (el.scrollHeight <= el.clientHeight + 4) return;
    // Always scroll back to top so Line 1 never hides behind the top edge
    if (el.scrollTop !== 0) el.scrollTop = 0;
    const kids = Array.from(el.children) as HTMLElement[];
    if (kids.length < 2) return;
    const elTop = el.getBoundingClientRect().top;
    const limit = el.clientHeight + 2;
    let splitIdx = -1;
    for (let i = 1; i < kids.length; i++) {
      if (kids[i].getBoundingClientRect().bottom - elTop > limit) {
        splitIdx = i;
        break;
      }
    }
    if (splitIdx <= 0) splitIdx = kids.length - 1;
    const keepNodes = kids.slice(0, splitIdx);
    const overNodes = kids.slice(splitIdx);
    const keepHtml = keepNodes.map((n) => n.outerHTML).join("");
    const overflowHtml = overNodes.map((n) => n.outerHTML).join("");
    const keepText = keepNodes.map((n) => (n.innerText || n.textContent || "").trimEnd()).join("\n");
    const overflowText = overNodes.map((n) => (n.innerText || n.textContent || "").trimEnd()).join("\n");
    if (!keepText.trim() && !keepHtml) return;
    overflowBusy.current = true;
    cb(keepText, overflowText, keepHtml, overflowHtml);
    window.setTimeout(() => { overflowBusy.current = false; }, 120);
  }


  // Phonetic transliteration must use a NATIVE `beforeinput` listener: React's
  // synthetic onBeforeInput does not reliably honor preventDefault() on a
  // contentEditable, so the browser would insert the raw Latin char anyway. We
  // attach the listener directly and keep phonetic/map in refs so it always
  // reads the current values without re-binding on every render.
  const phoneticRef = useRef(phonetic);
  const mapRef = useRef(phoneticMap);
  phoneticRef.current = phonetic;
  mapRef.current = phoneticMap;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    function onBeforeInput(e: InputEvent) {
      if (!phoneticRef.current || !mapRef.current) return;
      // Only transliterate genuine, single-character typed input. Reject OS smart
      // substitutions (insertReplacementText — e.g. macOS "double-space → period",
      // smart quotes) and composed/IME input, which otherwise sneak punctuation
      // like `.`→`۔` in when the user only pressed space.
      if (e.inputType !== "insertText" || !e.data) return;
      if (e.data.length !== 1) return;
      if ((e as InputEvent & { isComposing?: boolean }).isComposing) return;
      // Letters, digits, and the explicit punctuation we map. Space passes through.
      if (!/[A-Za-z0-9.,?;'~]/.test(e.data)) return;

      e.preventDefault();
      const out = transliterate(e.data, mapRef.current);
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      range.deleteContents();

      // Insert into the EXISTING text node at the caret when possible, so all
      // letters of a word live in one contiguous text node. Arabic/Nastaliq
      // shaping only joins letters within the same text node — inserting a fresh
      // <text> node per keystroke left each letter isolated (un-joined).
      const startNode = range.startContainer;
      if (startNode.nodeType === Node.TEXT_NODE) {
        const textNode = startNode as Text;
        const offset = range.startOffset;
        textNode.insertData(offset, out);
        const pos = offset + out.length;
        range.setStart(textNode, pos);
        range.setEnd(textNode, pos);
      } else {
        // Empty editor / element boundary: create the first text node.
        const node = document.createTextNode(out);
        range.insertNode(node);
        range.setStart(node, out.length);
        range.setEnd(node, out.length);
      }
      sel.removeAllRanges();
      sel.addRange(range);
      emit();
    }

    // Paste adopts the FRAME's typography, like every DTP tool. Left to the
    // browser, a paste from a website/Word/InPage lands as rich HTML wrapped in
    // the source's `<font face=…>` and `font-size` — descendants that override
    // the frame font for every character, so the font/size pickers look dead
    // and the text renders in the system Urdu fallback. See sanitize.ts.
    const getPageEditors = () =>
      Array.from(document.querySelectorAll<HTMLElement>('.text-frame-edit[contenteditable="true"]'));

    const clearAllPagesFlag = () => {
      delete document.body.dataset.allPagesSelected;
      // clean
    };

    const setAllPagesFlag = () => {
      document.body.dataset.allPagesSelected = "1";
      // Clean visual state — no box outline flooding empty space
    };

    function isCaretOnEdgeLine(host: HTMLElement, edge: "first" | "last"): boolean {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
      const range = sel.getRangeAt(0);
      if (!host.contains(range.startContainer)) return false;
      const caretRect = range.getClientRects()[0] ?? range.getBoundingClientRect();
      if (!caretRect || (caretRect.width === 0 && caretRect.height === 0)) {
        return edge === "first" ? range.startOffset === 0 : true;
      }
      const hostRect = host.getBoundingClientRect();
      const lineStep = Math.max(22, parseFloat(getComputedStyle(host).fontSize) * 1.45);
      if (edge === "first") return caretRect.top - hostRect.top < lineStep * 0.9;
      return hostRect.bottom - caretRect.bottom < lineStep * 1.1;
    }

    function focusSiblingPage(host: HTMLElement, dir: 1 | -1) {
      const editors = getPageEditors();
      const idx = editors.indexOf(host);
      if (idx === -1) return false;
      const target = editors[idx + dir];
      if (!target) return false;
      target.focus();
      target.scrollIntoView({ block: dir === 1 ? "start" : "end" });
      const r = document.createRange();
      r.selectNodeContents(target);
      r.collapse(dir === 1); // start of next page, end of previous page
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
      return true;
    }

    function onKeyDown(e: KeyboardEvent) {
      if (!el) return;
      const isMod = e.ctrlKey || e.metaKey;

      // Clear all-pages selection on any navigation/typing unless deleting
      if (document.body.dataset.allPagesSelected === "1") {
        if ((e.key === "Backspace" || e.key === "Delete") && !isMod) {
          e.preventDefault();
          e.stopPropagation();
          clearAllPagesFlag();
          for (const ed of getPageEditors()) {
            ed.innerHTML = "<div><br></div>";
            ed.dispatchEvent(new Event("input", { bubbles: true }));
          }
          el.focus();
          return;
        }
        if (e.key !== "Control" && e.key !== "Meta" && e.key !== "Shift" && !isMod) {
          clearAllPagesFlag();
        }
      }

      // Ctrl+A -> all pages; Ctrl+Shift+A -> current page only
      if (isMod && !e.altKey && e.code === "KeyA") {
        e.preventDefault();
        e.stopPropagation();
        const r = document.createRange();
        r.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(r);
        if (e.shiftKey) {
          clearAllPagesFlag();
        } else {
          setAllPagesFlag();
        }
        return;
      }

      // Tab / Shift+Tab inside editor (4-NBSP tab stop, Shift+Tab reverses cleanly)
      if (e.key === "Tab" || e.code === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) {
          const sel = window.getSelection();
          if (sel && sel.isCollapsed && sel.rangeCount > 0) {
            const r = sel.getRangeAt(0);
            if (r.startContainer.nodeType === Node.TEXT_NODE && r.startOffset >= 4) {
              const t = r.startContainer as Text;
              const prev4 = t.data.slice(r.startOffset - 4, r.startOffset);
              if (prev4 === "\u00A0\u00A0\u00A0\u00A0") {
                const pos = r.startOffset - 4;
                t.deleteData(pos, 4);
                r.setStart(t, pos);
                r.setEnd(t, pos);
                sel.removeAllRanges();
                sel.addRange(r);
                emit();
                return;
              }
            }
          }
          document.execCommand("outdent");
        } else {
          document.execCommand("insertText", false, "\u00A0\u00A0\u00A0\u00A0");
        }
        emit();
        return;
      }

      // Cross-page ArrowDown / ArrowUp / Backspace at start of page
      if (!isMod && !e.altKey && !e.shiftKey) {
        if (e.key === "ArrowDown" && isCaretOnEdgeLine(el, "last")) {
          if (focusSiblingPage(el, 1)) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
        }
        if (e.key === "ArrowUp" && isCaretOnEdgeLine(el, "first")) {
          if (focusSiblingPage(el, -1)) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
        }
        if (e.key === "Backspace") {
          const sel = window.getSelection();
          if (sel && sel.isCollapsed && sel.rangeCount > 0) {
            const r = sel.getRangeAt(0);
            // Smart Tab-Backspace: delete all 4 NBSPs at once if tabbed
            if (r.startContainer.nodeType === Node.TEXT_NODE && r.startOffset >= 4) {
              const t = r.startContainer as Text;
              if (t.data.slice(r.startOffset - 4, r.startOffset) === "\u00A0\u00A0\u00A0\u00A0") {
                e.preventDefault();
                e.stopPropagation();
                const pos = r.startOffset - 4;
                t.deleteData(pos, 4);
                r.setStart(t, pos);
                r.setEnd(t, pos);
                sel.removeAllRanges();
                sel.addRange(r);
                emit();
                return;
              }
            }
            const prefix = document.createRange();
            prefix.selectNodeContents(el);
            prefix.setEnd(r.startContainer, r.startOffset);
            if (prefix.toString().length === 0) {
              const editors = getPageEditors();
              const idx = editors.indexOf(el);
              const isEmpty = (el.textContent ?? "").trim() === "";
              if (isEmpty && editors.length > 1 && idx > 0) {
                e.preventDefault();
                e.stopPropagation();
                const prevEd = editors[idx - 1];
                window.dispatchEvent(new CustomEvent("safhasaz-remove-empty-page", { detail: { frameId } }));
                requestAnimationFrame(() => {
                  if (!prevEd) return;
                  prevEd.focus();
                  const rr = document.createRange();
                  rr.selectNodeContents(prevEd);
                  rr.collapse(false);
                  const ss = window.getSelection();
                  ss?.removeAllRanges();
                  ss?.addRange(rr);
                  prevEd.scrollIntoView({ block: "end", behavior: "instant" as ScrollBehavior });
                });
                return;
              }
              if (focusSiblingPage(el, -1)) {
                e.preventDefault();
                e.stopPropagation();
                return;
              }
            }
          }
        }
      }

      // Bold / Italic / Underline via e.code (works on pk Urdu layout too)
      if (!isMod || e.altKey || e.shiftKey) return;
      const cmd =
        e.code === "KeyB" ? "bold" :
        e.code === "KeyI" ? "italic" :
        e.code === "KeyU" ? "underline" :
        null;
      if (!cmd) return;
      e.preventDefault();
      e.stopPropagation();
      if (cmd === "underline") {
        document.execCommand("underline", false);
      } else {
        applyFormat(cmd);
      }
      el.dispatchEvent(new Event("harfsaz-format", { bubbles: true }));
      document.dispatchEvent(new Event("selectionchange"));
    }

    function onClick(e: MouseEvent) {
      if (e.detail === 1) clearAllPagesFlag();
      // Triple-click selects ONLY the current visual line (not the full paragraph)
      if (e.detail === 3) {
        e.preventDefault();
        window.setTimeout(() => {
          const sel = window.getSelection() as (Selection & { modify?: (a: string, d: string, g: string) => void }) | null;
          if (!sel || typeof sel.modify !== "function" || sel.rangeCount === 0) return;
          sel.collapseToStart();
          sel.modify("move", "backward", "lineboundary");
          sel.modify("extend", "forward", "lineboundary");
        }, 0);
      }
    }

    function onPaste(e: ClipboardEvent) {
      if (!e.clipboardData) return;
      const lines = clipboardToLines(e.clipboardData);
      if (lines.length === 0) return;
      e.preventDefault();
      if (lines.length === 1) {
        document.execCommand("insertText", false, lines[0]);
      } else {
        // One block per line keeps per-paragraph alignment working (the editor
        // relies on block-per-line; a bare "\n" would not create blocks in WebKit).
        const html = lines.map((l) => `<div>${l ? escapeHtml(l) : "<br>"}</div>`).join("");
        document.execCommand("insertHTML", false, html);
      }
      emit();
      window.setTimeout(() => {
        const ws = window.getSelection();
        if (ws && ws.rangeCount > 0) {
          const anchor = ws.getRangeAt(0).endContainer;
          const elem = anchor.nodeType === Node.ELEMENT_NODE ? (anchor as HTMLElement) : anchor.parentElement;
          elem?.scrollIntoView?.({ block: "nearest", behavior: "instant" as ScrollBehavior });
        }
      }, 60);
    }

    el.addEventListener("harfsaz-format", emit);
    el.addEventListener("beforeinput", onBeforeInput);
    el.addEventListener("keydown", onKeyDown);
    el.addEventListener("mousedown", onClick);
    el.addEventListener("paste", onPaste);
    return () => {
      el.removeEventListener("harfsaz-format", emit);
      el.removeEventListener("beforeinput", onBeforeInput);
      el.removeEventListener("keydown", onKeyDown);
      el.removeEventListener("mousedown", onClick);
      el.removeEventListener("paste", onPaste);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
    <div
      ref={ref}
      className={shapedText ? "text-frame-edit shaped-text" : "text-frame-edit"}
      data-frame-id={frameId}
      contentEditable={!readOnly}
      role={readOnly ? undefined : "textbox"}
      aria-label={readOnly ? undefined : "Document text"}
      aria-multiline={readOnly ? undefined : true}
      suppressContentEditableWarning
      dir={dir}
      lang={lang}
      spellCheck={false}
      autoCorrect="off"
      autoCapitalize="off"
      // @ts-expect-error non-standard but respected by Safari/WebKit (Tauri webview)
      autocorrect="off"
      style={style}
      onInput={emit}
    />
    {shapedText && <canvas ref={overlay} className="shaped-text-layer" aria-hidden="true" data-html2canvas-ignore="true" />}
    </>
  );
}

function escape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Move the caret to the end of a contentEditable element. */
function placeCaretAtEnd(el: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

/** Seed text as one <div> block per line, so each line is an alignable paragraph
 *  (per-paragraph alignment needs block elements, not <br> separators). */
function seedHtml(text: string): string {
  const lines = text.split("\n");
  return lines.map((l) => `<div>${l.length ? escape(l) : "<br>"}</div>`).join("");
}
