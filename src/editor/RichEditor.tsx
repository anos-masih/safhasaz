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
  kashida,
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
      if ((el.textContent ?? "").length === 0) el.dataset.empty = "1";
      else delete el.dataset.empty;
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
    if ((el.textContent ?? "") === "" && (el.innerHTML === "" || el.innerHTML === "<br>")) {
      el.innerHTML = "<div><br></div>";
      if (document.activeElement === el) {
        const firstBlock = el.firstElementChild ?? el;
        const rr = document.createRange();
        rr.setStart(firstBlock, 0);
        rr.collapse(true);
        const ss = window.getSelection();
        ss?.removeAllRanges();
        ss?.addRange(rr);
      }
    }
    if ((el.textContent ?? "").length === 0) el.dataset.empty = "1";
    else delete el.dataset.empty;
    const html = el.innerHTML;
    if (html === lastEmitted.current) return;
    lastEmitted.current = html;
    onChange(html, el.innerText, event?.type === "harfsaz-format");
    window.setTimeout(checkOverflow, 0);
    if (event?.type !== "harfsaz-format") {
      window.setTimeout(() => {
        const ws = window.getSelection();
        if (!ws || !ws.isCollapsed || ws.rangeCount === 0) return;
        const r = ws.getRangeAt(0);
        const rect = r.getClientRects()[0] ?? r.getBoundingClientRect();
        if (!rect || (rect.width === 0 && rect.height === 0)) return;
        const scroller = document.querySelector<HTMLElement>(".canvas-workspace, .canvas-area, #document-canvas");
        if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 2) return;
        const cRect = scroller.getBoundingClientRect();
        let nextTop: number | null = null;
        if (rect.bottom > cRect.bottom - 40) {
          nextTop = scroller.scrollTop + (rect.bottom - cRect.bottom) + 80;
        } else if (rect.top < cRect.top + 40) {
          nextTop = Math.max(0, scroller.scrollTop - (cRect.top - rect.top) - 80);
        }
        if (nextTop !== null && Math.abs(nextTop - scroller.scrollTop) > 12) {
          scroller.scrollTo({ top: nextTop, behavior: "smooth" });
        }
      }, 20);
    }
  }

  const onOverflowRef = useRef(onOverflow);
  onOverflowRef.current = onOverflow;
  const overflowBusy = useRef(false);

  function checkOverflow() {
    const cb = onOverflowRef.current;
    const el = ref.current;
    if (!cb || !el || overflowBusy.current) return;
    if (el.scrollHeight <= el.clientHeight + 2) return;
    if (el.scrollTop !== 0) el.scrollTop = 0;

    // Collect block children (handle bare text nodes or single giant block)
    const kids = Array.from(el.children) as HTMLElement[];
    if (kids.length === 0) return;

    const elTop = el.getBoundingClientRect().top;
    const limit = el.clientHeight - 2;
    const fontSize = parseFloat(getComputedStyle(el).fontSize) || 16;

    // Find the first block whose bottom crosses the frame limit
    let splitIdx = kids.findIndex((k) => k.getBoundingClientRect().bottom - elTop > limit);
    if (splitIdx === -1) return;

    const keepNodes = kids.slice(0, splitIdx);
    const overNodes = kids.slice(splitIdx);
    const targetNode = kids[splitIdx];
    const targetRect = targetNode.getBoundingClientRect();

    let keepHtml = keepNodes.map((n) => n.outerHTML).join("");
    let overflowHtml = overNodes.map((n) => n.outerHTML).join("");
    let keepText = keepNodes.map((n) => (n.innerText || n.textContent || "").trimEnd()).join("\n");
    let overflowText = overNodes.map((n) => (n.innerText || n.textContent || "").trimEnd()).join("\n");

    // Line-level split inside targetNode (works for 1-block paste AND multi-line paragraphs,
    // preserving inline <b>/<i>/<u>/<span> formatting via Range.cloneContents!)
    const canSplitInside =
      targetRect.top - elTop < limit - fontSize * 0.7 &&
      (targetRect.height > fontSize * 1.4 || splitIdx === 0);

    if (canSplitInside) {
      const tw = document.createTreeWalker(targetNode, NodeFilter.SHOW_TEXT);
      const tnodes: { node: Text; start: number; end: number }[] = [];
      let total = 0;
      let tn: Text | null;
      while ((tn = tw.nextNode() as Text | null)) {
        if (!tn.data.length) continue;
        tnodes.push({ node: tn, start: total, end: total + tn.data.length });
        total += tn.data.length;
      }

      if (total > 1) {
        const resolve = (offset: number): [Text, number] => {
          for (const item of tnodes) {
            if (offset <= item.end) return [item.node, Math.max(0, offset - item.start)];
          }
          const last = tnodes[tnodes.length - 1];
          return [last.node, last.node.data.length];
        };

        const r = document.createRange();
        let lo = 1;
        let hi = total;
        let best = 0;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const [en, eo] = resolve(mid);
          r.setStart(tnodes[0].node, 0);
          r.setEnd(en, eo);
          const rects = r.getClientRects();
          let bottom = elTop;
          for (let i = 0; i < rects.length; i++) {
            if (rects[i].height > 0 && rects[i].bottom > bottom) bottom = rects[i].bottom;
          }
          if (bottom - elTop <= limit) {
            best = mid;
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }

        // Snap back to last whitespace boundary so we never break inside a word
        if (best > 0 && best < total) {
          const flat = tnodes.map((t) => t.node.data).join("");
          const sp = Math.max(flat.lastIndexOf(" ", best), flat.lastIndexOf("\u00a0", best));
          if (sp > 0) best = sp;
        }

        if (best > 0 && best < total) {
          const [sn, so] = resolve(best);
          const leftRange = document.createRange();
          leftRange.setStartBefore(targetNode.firstChild ?? sn);
          leftRange.setEnd(sn, so);

          const rightRange = document.createRange();
          rightRange.setStart(sn, so);
          rightRange.setEndAfter(targetNode.lastChild ?? sn);

          const leftWrap = targetNode.cloneNode(false) as HTMLElement;
          leftWrap.appendChild(leftRange.cloneContents());
          const rightWrap = targetNode.cloneNode(false) as HTMLElement;
          rightWrap.appendChild(rightRange.cloneContents());

          const leftStr = (leftWrap.textContent ?? "").trimEnd();
          const rightStr = (rightWrap.textContent ?? "").trimStart();
          if (leftStr && rightStr) {
            keepHtml = keepNodes.map((n) => n.outerHTML).join("") + leftWrap.outerHTML;
            overflowHtml = rightWrap.outerHTML + overNodes.slice(1).map((n) => n.outerHTML).join("");
            keepText = [...keepNodes.map((n) => (n.innerText || n.textContent || "").trimEnd()), leftStr].join("\n");
            overflowText = [rightStr, ...overNodes.slice(1).map((n) => (n.innerText || n.textContent || "").trimEnd())].join("\n");
          }
        }
      }
    }

    if (!keepText.trim() && !keepHtml) return;
    overflowBusy.current = true;
    cb(keepText, overflowText, keepHtml, overflowHtml);
    window.setTimeout(() => { overflowBusy.current = false; }, 100);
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
      if (el && e.data && e.data.length > 0) delete el.dataset.empty;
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
      try {
        const hl = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
        hl?.delete("safhasaz-all-pages");
      } catch { /* ignore */ }
    };

    const setAllPagesFlag = () => {
      document.body.dataset.allPagesSelected = "1";
      try {
        const g = globalThis as unknown as {
          Highlight?: new (...ranges: Range[]) => unknown;
          CSS?: { highlights?: Map<string, unknown> };
        };
        if (typeof g.Highlight === "function" && g.CSS?.highlights) {
          const ranges: Range[] = [];
          for (const ed of getPageEditors()) {
            if (ed === el) continue;
            const r = document.createRange();
            r.selectNodeContents(ed);
            ranges.push(r);
          }
          if (ranges.length) {
            g.CSS.highlights.set("safhasaz-all-pages", new g.Highlight(...ranges));
          }
        }
      } catch { /* fallback gracefully to active page native selection */ }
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
          restoreEmptyCaret(el);
          requestAnimationFrame(() => {
            if (el) {
              el.focus();
              restoreEmptyCaret(el);
            }
          });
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
              // Non-empty Page 2+: pull the first word up onto previous page's last line when it fits
              const prevEd = idx > 0 ? editors[idx - 1] : null;
              if (prevEd) {
                const firstKid = (el.firstElementChild ?? el) as HTMLElement;
                let rest = (firstKid.textContent ?? "").trimStart();
                const prevLast = (prevEd.lastElementChild ?? prevEd) as HTMLElement;
                let pulled = 0;
                const baseLineH = prevLast.getBoundingClientRect().height;
                while (rest.length > 0) {
                  const m = rest.match(/^(\S+)\s*/);
                  if (!m) break;
                  const word = m[1];
                  const oldPrevText = prevLast.textContent ?? "";
                  const sep = oldPrevText && !/\s$/.test(oldPrevText) ? " " : "";
                  prevLast.textContent = oldPrevText + sep + word;
                  const newLineH = prevLast.getBoundingClientRect().height;
                  if (newLineH <= baseLineH + 4 && prevEd.scrollHeight <= prevEd.clientHeight + 2) {
                    rest = rest.slice(m[0].length);
                    pulled++;
                  } else {
                    prevLast.textContent = oldPrevText;
                    break;
                  }
                }
                if (pulled > 0) {
                  if (rest.length > 0) {
                    firstKid.textContent = rest;
                  } else if (firstKid !== el) {
                    firstKid.remove();
                  } else {
                    el.innerHTML = "<div><br></div>";
                  }
                  prevEd.dispatchEvent(new Event("input", { bubbles: true }));
                  el.dispatchEvent(new Event("input", { bubbles: true }));
                  e.preventDefault();
                  e.stopPropagation();
                  prevEd.focus();
                  const rr = document.createRange();
                  rr.selectNodeContents(prevLast);
                  rr.collapse(false);
                  const ss = window.getSelection();
                  ss?.removeAllRanges();
                  ss?.addRange(rr);
                  return;
                }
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

      // Ctrl+K -> toggle live kashida-bezier v2.3.0 on selection
      if (isMod && !e.altKey && !e.shiftKey && e.code === "KeyK") {
        e.preventDefault();
        e.stopPropagation();
        const toggleSelectionKashida = (host: HTMLElement) => {
          const sel = window.getSelection();
          if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
          const r = sel.getRangeAt(0);
          if (!host.contains(r.commonAncestorContainer)) return;
          const anc = (r.commonAncestorContainer instanceof Element ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement)
            ?.closest<HTMLElement>("[data-kashida='1']");
          if (anc && host.contains(anc)) {
            const parent = anc.parentNode;
            while (anc.firstChild) parent?.insertBefore(anc.firstChild, anc);
            parent?.removeChild(anc);
          } else {
            const span = document.createElement("span");
            span.dataset.kashida = "1";
            span.appendChild(r.extractContents());
            r.insertNode(span);
            const nr = document.createRange();
            nr.selectNodeContents(span);
            sel.removeAllRanges();
            sel.addRange(nr);
          }
          host.dispatchEvent(new Event("harfsaz-format", { bubbles: true }));
        };
        if (document.body.dataset.allPagesSelected === "1") {
          for (const ed of getPageEditors()) {
            ed.focus();
            const rr = document.createRange();
            rr.selectNodeContents(ed);
            const ss = window.getSelection();
            ss?.removeAllRanges();
            ss?.addRange(rr);
            toggleSelectionKashida(ed);
          }
          el.focus();
          setAllPagesFlag();
        } else {
          toggleSelectionKashida(el);
        }
        return;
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
      if (document.body.dataset.allPagesSelected === "1") {
        const allEds = getPageEditors();
        const prevEl = el;
        for (const ed of allEds) {
          ed.focus();
          const rr = document.createRange();
          rr.selectNodeContents(ed);
          const ss = window.getSelection();
          ss?.removeAllRanges();
          ss?.addRange(rr);
          if (cmd === "underline") {
            document.execCommand("underline", false);
          } else {
            applyFormat(cmd);
          }
          ed.dispatchEvent(new Event("harfsaz-format", { bubbles: true }));
        }
        prevEl.focus();
        const rr = document.createRange();
        rr.selectNodeContents(prevEl);
        const ss = window.getSelection();
        ss?.removeAllRanges();
        ss?.addRange(rr);
        setAllPagesFlag();
      } else {
        if (cmd === "underline") {
          document.execCommand("underline", false);
        } else {
          applyFormat(cmd);
        }
        el.dispatchEvent(new Event("harfsaz-format", { bubbles: true }));
      }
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
      (window as unknown as { __safhasazPasteAt?: number }).__safhasazPasteAt = Date.now();
      if (lines.length === 1) {
        document.execCommand("insertText", false, lines[0]);
      } else {
        // One block per line keeps per-paragraph alignment working (the editor
        // relies on block-per-line; a bare "\n" would not create blocks in WebKit).
        const html = lines.map((l) => `<div>${l ? escapeHtml(l) : "<br>"}</div>`).join("");
        document.execCommand("insertHTML", false, html);
      }
      emit();
      const scrollToCaret = () => {
        if (!el) return;
        const ws = window.getSelection();
        let targetEl: HTMLElement | null = null;
        let rect: DOMRect | null = null;
        if (ws && ws.rangeCount > 0) {
          const r = ws.getRangeAt(0);
          const rects = r.getClientRects();
          rect = rects.length ? rects[rects.length - 1] : r.getBoundingClientRect();
          const sc = r.endContainer;
          targetEl = (sc instanceof Element ? sc : sc.parentElement) as HTMLElement | null;
        }
        if (!rect || (rect.width === 0 && rect.height === 0)) {
          const fallback = (targetEl?.closest(".text-frame-edit")?.lastElementChild ?? el.lastElementChild ?? el) as HTMLElement;
          rect = fallback.getBoundingClientRect();
        }
        if (!rect || (rect.width === 0 && rect.height === 0)) return;
        let scroller: HTMLElement | null = null;
        let cur: HTMLElement | null = (targetEl ?? el).parentElement;
        while (cur) {
          if (cur.classList.contains("canvas-workspace") || cur.classList.contains("canvas-area") || cur.id === "document-canvas") {
            scroller = cur;
            break;
          }
          const ov = getComputedStyle(cur).overflowY;
          if ((ov === "auto" || ov === "scroll") && cur.scrollHeight > cur.clientHeight + 4) {
            scroller = cur;
            break;
          }
          cur = cur.parentElement;
        }
        if (!scroller) return;
        const cRect = scroller.getBoundingClientRect();
        const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        // Place the active caret comfortably in the lower-middle of the viewport
        let nextTop: number | null = null;
        if (rect.bottom > cRect.bottom - 60) {
          nextTop = Math.min(maxScroll, scroller.scrollTop + (rect.bottom - cRect.bottom) + cRect.height * 0.3);
        } else if (rect.top < cRect.top + 60) {
          nextTop = Math.max(0, scroller.scrollTop - (cRect.top - rect.top) - cRect.height * 0.25);
        }
        if (nextTop !== null && Math.abs(nextTop - scroller.scrollTop) > 12) {
          scroller.scrollTo({ top: nextTop, behavior: "smooth" });
        }
      };
      window.setTimeout(() => requestAnimationFrame(scrollToCaret), 260);
    }

    const onReselectAll = () => {
      if (document.body.dataset.allPagesSelected === "1") {
        window.setTimeout(setAllPagesFlag, 140);
      }
    };
    window.addEventListener("safhasaz-reselect-all", onReselectAll);
    el.addEventListener("harfsaz-format", emit);
    el.addEventListener("beforeinput", onBeforeInput);
    function restoreEmptyCaret(host: HTMLElement) {
      if ((host.textContent ?? "").length !== 0) {
        delete host.dataset.empty;
        return;
      }
      host.dataset.empty = "1";
      if (!host.firstElementChild || host.innerHTML === "<br>" || host.innerHTML === "") {
        host.innerHTML = "<div><br></div>";
      }
      const firstBlock = host.firstElementChild ?? host;
      const br = firstBlock.querySelector("br");
      const rr = document.createRange();
      if (br) rr.setStartBefore(br);
      else rr.setStart(firstBlock, 0);
      rr.collapse(true);
      const ss = window.getSelection();
      ss?.removeAllRanges();
      ss?.addRange(rr);
    }

    function onKeyUp(e: KeyboardEvent) {
      if (!el || (e.key !== "Backspace" && e.key !== "Delete")) return;
      if ((el.textContent ?? "").length === 0) {
        restoreEmptyCaret(el);
        requestAnimationFrame(() => {
          if (el && document.activeElement === el) restoreEmptyCaret(el);
        });
      }
    }

    el.addEventListener("keydown", onKeyDown);
    el.addEventListener("keyup", onKeyUp);
    el.addEventListener("mousedown", onClick);
    el.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("safhasaz-reselect-all", onReselectAll);
      el.removeEventListener("harfsaz-format", emit);
      el.removeEventListener("beforeinput", onBeforeInput);
      el.removeEventListener("keydown", onKeyDown);
      el.removeEventListener("keyup", onKeyUp);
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
      data-kashida={kashida ? "1" : undefined}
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
