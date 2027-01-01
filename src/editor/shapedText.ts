import { FONTS, ensureFontFace, loadFontBytes } from "../lib/font";
import { isTauri, shapeOverlay, type OverlayRun } from "../lib/tauri";

/**
 * Correctly shaped text for webviews that paint Arabic script wrong.
 *
 * WebKitGTK since 2.46 (the Skia port, WebKit bug 255972) shapes text properly
 * but paints every glyph of a run on one baseline: the vertical offsets that
 * give Nastaliq its cascade and put marks on their letters are dropped. That is
 * every Linux build of the desktop app. Advances, line breaks, the caret and
 * selection are all still right.
 *
 * So the editor stays exactly as it is. On an affected engine its glyphs are
 * made transparent and a canvas above it paints the same text, run by run, at
 * the positions the webview chose, using outlines from the Rust shaper (the one
 * Print preview and PDF export already use). Nothing here runs on engines that
 * paint correctly.
 */

// ── Which engines need it ───────────────────────────────────────────────────

const OVERRIDE_KEY = "harfsaz.shapedText";
let verdict: Promise<boolean> | null = null;

/**
 * True when this webview flattens glyph offsets and the Rust shaper is there to
 * compensate. Measured, not sniffed from the user agent, so it turns itself off
 * the day WebKitGTK ships a fix. `localStorage["harfsaz.shapedText"]` set to
 * "on" or "off" overrides the measurement (support and testing).
 */
export function engineNeedsShapedText(): Promise<boolean> {
  verdict ??= (async () => {
    if (!isTauri()) return false;
    const override = readOverride();
    if (override) return override === "on";
    try {
      await ensureFontFace("safhasaz-nastaliq");
      return paintsFlat();
    } catch {
      return false;
    }
  })();
  return verdict;
}

function readOverride(): string | null {
  try {
    return window.localStorage.getItem(OVERRIDE_KEY);
  } catch {
    return null;
  }
}

/**
 * Six joined behs in Nastaliq step down the line, so their ink is far taller
 * than two (1.6x in Chromium and Safari). Painted flat they are the same height
 * (0.97x in WebKitGTK 2.54).
 */
function paintsFlat(): boolean {
  const two = inkHeight("بب");
  const six = inkHeight("بببببب");
  if (!two || !six) return false;
  return six / two < 1.25;
}

function inkHeight(text: string): number {
  const width = 640;
  const height = 320;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return 0;
  ctx.font = '80px "Noto Nastaliq Urdu"';
  ctx.direction = "rtl";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, width - 20, 170);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const rowEnd = (y + 1) * width * 4;
    for (let i = y * width * 4 + 3; i < rowEnd; i += 4) {
      if (pixels[i] > 40) {
        if (top < 0) top = y;
        bottom = y;
        break;
      }
    }
  }
  return top < 0 ? 0 : bottom - top + 1;
}

// ── Splitting text into runs the shaper can take ────────────────────────────

export type RunKind = "shape" | "native";

export interface TextRun {
  start: number;
  end: number;
  /** "shape": letters or digits in one direction. "native": one punctuation mark or symbol. */
  kind: RunKind;
  rtl: boolean;
}

type CharClass = "space" | "rtl" | "ltr" | "digit" | "joiner" | "other";

const LETTER = /\p{L}/u;
const MARK = /\p{M}/u;

function classify(cp: number, ch: string): CharClass {
  if (cp === 0x200c || cp === 0x200d) return "joiner";
  // Spaces and invisible bidi controls separate runs and are never painted.
  if (/\s/.test(ch) || cp === 0x200b || cp === 0x200e || cp === 0x200f || (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069) || cp === 0xfeff) return "space";
  if ((cp >= 0x30 && cp <= 0x39) || (cp >= 0x660 && cp <= 0x669) || (cp >= 0x6f0 && cp <= 0x6f9)) return "digit";
  if (
    (cp >= 0x590 && cp <= 0x5ff) || (cp >= 0x600 && cp <= 0x6ff) || (cp >= 0x750 && cp <= 0x77f) ||
    (cp >= 0x870 && cp <= 0x8ff) || (cp >= 0xfb1d && cp <= 0xfdff) || (cp >= 0xfe70 && cp <= 0xfefc)
  ) return "rtl";
  if (MARK.test(ch)) return "joiner";
  if (LETTER.test(ch)) return "ltr";
  return "other";
}

/**
 * Split a text node into runs that each sit in one visual direction, which is
 * what the shaper needs and what gives each run a single box in the layout.
 * Punctuation is returned one mark at a time with the direction the bidi
 * algorithm would give it (it follows its neighbours when they agree, the
 * paragraph otherwise), because that decides whether a bracket is mirrored.
 */
export function segmentRuns(text: string, baseRtl: boolean): TextRun[] {
  const chars: { index: number; size: number; cls: CharClass }[] = [];
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i)!;
    const size = cp > 0xffff ? 2 : 1;
    chars.push({ index: i, size, cls: classify(cp, text.slice(i, i + size)) });
    i += size;
  }

  // Nearest strong direction on each side of every character. Digits count as
  // right-to-left here, as they do for neutrals in the bidi algorithm.
  const strong = (cls: CharClass): boolean | null => (cls === "rtl" || cls === "digit" ? true : cls === "ltr" ? false : null);
  const before: (boolean | null)[] = [];
  let seen: boolean | null = null;
  for (const c of chars) {
    before.push(seen);
    seen = strong(c.cls) ?? seen;
  }
  const after: (boolean | null)[] = new Array(chars.length).fill(null);
  seen = null;
  for (let i = chars.length - 1; i >= 0; i--) {
    after[i] = seen;
    seen = strong(chars[i].cls) ?? seen;
  }

  const runs: TextRun[] = [];
  let open: (TextRun & { cls: CharClass }) | null = null;
  const close = () => {
    if (open) runs.push({ start: open.start, end: open.end, kind: open.kind, rtl: open.rtl });
    open = null;
  };
  chars.forEach((c, i) => {
    const end = c.index + c.size;
    if (c.cls === "space") return close();
    if (c.cls === "joiner") {
      // Marks and joiners belong to the letter before them.
      if (open && open.kind === "shape") open.end = end;
      else {
        close();
        runs.push({ start: c.index, end, kind: "native", rtl: baseRtl });
      }
      return;
    }
    if (c.cls === "other") {
      close();
      const rtl = before[i] !== null && before[i] === after[i] ? before[i]! : baseRtl;
      runs.push({ start: c.index, end, kind: "native", rtl });
      return;
    }
    if (open && open.cls === c.cls) {
      open.end = end;
      return;
    }
    close();
    open = { start: c.index, end, kind: "shape", rtl: c.cls === "rtl", cls: c.cls };
  });
  close();
  return runs;
}

// ── Shaped runs and glyph outlines, cached for the session ──────────────────

interface FontData {
  unitsPerEm: number;
  outlines: Map<number, Path2D | null>;
}

const fonts = new Map<string, FontData>();
const fontsSent = new Set<string>();
interface OverlayPath {
  path_d: string;
  x: number;
  y: number;
}
type OverlayRunExt = OverlayRun & { extra_paths?: OverlayPath[] };

const shaped = new Map<string, OverlayRunExt>();
const inflight = new Map<string, Promise<void>>();
const MAX_CACHED_RUNS = 40000;

let overrideKashida: number | null = null;

function readGlobalKashida(): number {
  try {
    const v = Number(window.localStorage.getItem("safhasaz.kashidaStrength") || "0");
    return Number.isFinite(v) && v > 0 ? Math.min(1.5, v) : 0;
  } catch {
    return 0;
  }
}

const runKey = (fontKey: string, lang: string, rtl: boolean, text: string, kashida = 0) =>
  `${fontKey}\u0001${lang}\u0001${rtl ? "r" : "l"}\u0001${kashida > 0 ? `k${kashida.toFixed(2)}` : ""}\u0001${text}`;

interface Want {
  key: string;
  text: string;
  rtl: boolean;
  kashida?: number;
}

async function shapeBatch(fontKey: string, lang: string, wants: Want[]): Promise<void> {
  const runs = wants.map(({ text, rtl, kashida }) => ({ text, rtl, ...(kashida ? { kashida } : {}) })) as unknown as Parameters<typeof shapeOverlay>[3];
  const withBytes = async () => shapeOverlay(fontKey, await loadFontBytes(fontKey), lang, runs);
  let result;
  if (fontsSent.has(fontKey)) {
    try {
      result = await shapeOverlay(fontKey, null, lang, runs);
    } catch (e) {
      // The backend restarted or never saw this font: send the file again.
      if (!String(e).includes("font-not-loaded")) throw e;
      result = await withBytes();
    }
  } else {
    result = await withBytes();
  }
  fontsSent.add(fontKey);

  let font = fonts.get(fontKey);
  if (!font) fonts.set(fontKey, (font = { unitsPerEm: result.units_per_em, outlines: new Map() }));
  for (const [id, path] of Object.entries(result.outlines)) {
    const glyph = Number(id);
    if (!font.outlines.has(glyph)) font.outlines.set(glyph, path ? new Path2D(path) : null);
  }
  if (shaped.size > MAX_CACHED_RUNS) shaped.clear();
  wants.forEach((want, i) => shaped.set(want.key, result.runs[i]));
}

/** Shape whatever is not cached yet; resolves when all of `wants` are. */
function ensureShaped(fontKey: string, lang: string, wants: Want[]): Promise<void> {
  const waiting: Promise<void>[] = [];
  const fresh: Want[] = [];
  for (const want of wants) {
    if (shaped.has(want.key)) continue;
    const pending = inflight.get(want.key);
    if (pending) waiting.push(pending);
    else fresh.push(want);
  }
  if (fresh.length) {
    const request = shapeBatch(fontKey, lang, fresh).finally(() => fresh.forEach((want) => inflight.delete(want.key)));
    fresh.forEach((want) => inflight.set(want.key, request));
    waiting.push(request);
  }
  return Promise.all(waiting).then(() => undefined);
}

// ── Reading the webview's layout ────────────────────────────────────────────

interface RunStyle {
  fontKey: string | null;
  size: number;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  cssFont: string;
  baseCssFont: string;
  rtl: boolean;
  kashida: number;
  visible: boolean;
}

interface Piece {
  text: string;
  kind: RunKind;
  rtl: boolean;
  style: RunStyle;
  /** Box of the run in the canvas's own CSS pixels. */
  x: number;
  y: number;
  width: number;
}

const familyKeys = new Map<string, string | null>();

function fontKeyFor(family: string): string | null {
  const first = family.split(",")[0].trim().replace(/^["']|["']$/g, "");
  let key = familyKeys.get(first);
  if (key === undefined) {
    key = FONTS.find((font) => font.cssFamily === first)?.key ?? null;
    familyKeys.set(first, key);
  }
  return key;
}

function hasUnderline(element: Element): boolean {
  let cur: Element | null = element;
  while (cur) {
    const tdl = getComputedStyle(cur).textDecorationLine;
    if (tdl && tdl.includes("underline")) return true;
    if (cur.classList.contains("text-frame-edit")) break;
    cur = cur.parentElement;
  }
  return false;
}

function styleOf(element: Element): RunStyle {
  const cs = getComputedStyle(element);
  return {
    fontKey: fontKeyFor(cs.fontFamily),
    size: parseFloat(cs.fontSize) || 16,
    color: cs.color,
    bold: (parseInt(cs.fontWeight, 10) || 400) >= 600,
    italic: cs.fontStyle !== "normal",
    underline: hasUnderline(element),
    cssFont: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
    baseCssFont: `normal 400 ${cs.fontSize} ${cs.fontFamily}`,
    rtl: cs.direction === "rtl",
    kashida: (() => {
      const sp = element.closest?.("span[data-kashida='1']");
      return overrideKashida !== null ? overrideKashida : (sp ? 1.0 : readGlobalKashida());
    })(),
    visible: cs.visibility !== "hidden",
  };
}

/** One box per line the range touches (a run can be split by a line wrap). */
function lineBoxes(range: Range): DOMRect[] {
  const lines: DOMRect[] = [];
  for (const rect of Array.from(range.getClientRects())) {
    if (rect.width <= 0.01 || rect.height <= 0) continue;
    const line = lines.findIndex((other) => Math.abs(other.top - rect.top) < Math.max(1, rect.height / 4));
    if (line < 0) {
      lines.push(rect);
      continue;
    }
    const other = lines[line];
    const left = Math.min(other.left, rect.left);
    const right = Math.max(other.right, rect.right);
    lines[line] = new DOMRect(left, Math.min(other.top, rect.top), right - left, Math.max(other.height, rect.height));
  }
  return lines;
}

function collect(editor: HTMLElement, origin: DOMRect, zoom: number): Piece[] {
  const pieces: Piece[] = [];
  const styles = new Map<Element, RunStyle>();
  const range = document.createRange();
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  const add = (node: Text, start: number, end: number, run: TextRun, style: RunStyle, rect: DOMRect) =>
    pieces.push({
      text: node.data.slice(start, end),
      kind: run.kind,
      rtl: run.rtl,
      style,
      x: (rect.left - origin.left) / zoom,
      y: (rect.top - origin.top) / zoom,
      width: rect.width / zoom,
    });

  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement;
    if (!parent || !node.data.trim()) continue;
    let style = styles.get(parent);
    if (!style) styles.set(parent, (style = styleOf(parent)));
    if (!style.visible) continue;

    for (const run of segmentRuns(node.data, style.rtl)) {
      range.setStart(node, run.start);
      range.setEnd(node, run.end);
      const lines = lineBoxes(range);
      if (lines.length === 1) {
        add(node, run.start, run.end, run, style, lines[0]);
        continue;
      }
      if (lines.length < 2) continue;
      // A word longer than the line wraps inside the run: find where, one
      // character at a time, and treat each line's part as its own run.
      let from = run.start;
      let top: number | null = null;
      const flush = (to: number) => {
        if (to <= from) return;
        range.setStart(node, from);
        range.setEnd(node, to);
        const box = lineBoxes(range)[0];
        if (box) add(node, from, to, run, style, box);
        from = to;
      };
      for (let i = run.start; i < run.end; ) {
        const size = node.data.codePointAt(i)! > 0xffff ? 2 : 1;
        range.setStart(node, i);
        range.setEnd(node, i + size);
        const box = lineBoxes(range)[0];
        if (box) {
          if (top !== null && Math.abs(box.top - top) > box.height / 4) flush(i);
          top = box.top;
        }
        i += size;
      }
      flush(run.end);
    }
  }
  return pieces;
}

// ── Painting ────────────────────────────────────────────────────────────────

const ascents = new Map<string, number>();

/** Distance from the top of a run's box to its baseline, as the webview lays it out. */
function ascentOf(ctx: CanvasRenderingContext2D, style: RunStyle): number {
  let ascent = ascents.get(style.baseCssFont);
  if (ascent === undefined) {
    ctx.font = style.baseCssFont;
    const metrics = ctx.measureText("ب");
    ascent = metrics.fontBoundingBoxAscent ?? style.size * 0.8;
    ascents.set(style.baseCssFont, ascent);
  }
  return ascent;
}

/** Stroke that matches the webview's synthesised bold (1/24 em at 9px down to 1/32 em from 36px). */
function boldStroke(size: number): number {
  const t = Math.min(1, Math.max(0, (size - 9) / 27));
  return size * (1 / 24 + t * (1 / 32 - 1 / 24));
}

const ITALIC_SKEW = -0.25;

function drawNative(ctx: CanvasRenderingContext2D, piece: Piece, baseline: number) {
  ctx.font = piece.style.cssFont;
  ctx.direction = piece.rtl ? "rtl" : "ltr";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = piece.style.color;
  ctx.fillText(piece.text, piece.x, baseline);
}

function drawShaped(ctx: CanvasRenderingContext2D, piece: Piece, run: OverlayRunExt, font: FontData, baseline: number) {
  const { style } = piece;
  const scale = style.size / font.unitsPerEm;
  const natural = run.advance * scale;
  // Letter spacing and synthesised bold make the webview's run a little wider
  // than the shaper's; spread the glyphs so the two stay aligned.
  const fit = natural > 0 ? piece.width / natural : 1;
  const isKashida = !!(run.extra_paths && run.extra_paths.length > 0);
  const stretch = isKashida ? 1 : (fit > 0.8 && fit < 2 ? fit : 1);
  ctx.save();
  const dx = isKashida && piece.rtl ? piece.width - natural : 0;
  ctx.translate(piece.x + dx, baseline);
  if (style.italic) ctx.transform(1, 0, ITALIC_SKEW, 1, 0, 0);
  ctx.fillStyle = style.color;
  ctx.strokeStyle = style.color;
  ctx.lineJoin = "round";
  ctx.lineWidth = boldStroke(style.size) / scale;
  if (run.extra_paths && run.extra_paths.length > 0) {
    for (const kp of run.extra_paths) {
      const p2d = new Path2D(kp.path_d);
      ctx.save();
      ctx.translate(kp.x * scale * stretch, -kp.y * scale);
      // kashida-bezier contours_to_svg_d emits font-native y-UP coordinates; canvas is y-DOWN.
      ctx.scale(scale, -scale);
      ctx.fill(p2d);
      if (style.bold) ctx.stroke(p2d);
      ctx.restore();
    }
    ctx.restore();
    return;
  }
  for (const glyph of run.glyphs) {
    const outline = font.outlines.get(glyph.id);
    if (!outline) continue;
    ctx.save();
    ctx.translate(glyph.x * scale * stretch, -glyph.y * scale);
    ctx.scale(scale, scale);
    ctx.fill(outline);
    if (style.bold) ctx.stroke(outline);
    ctx.restore();
  }
  ctx.restore();
}

const MAX_CANVAS_PIXELS = 24_000_000;

/**
 * Keep `canvas` painted with the text of `editor`. Returns a function that
 * stops it. `onFailure` is called once if the shaper cannot be reached, so the
 * caller can go back to the webview's own text instead of showing none.
 */
export function paintShapedText(editor: HTMLElement, canvas: HTMLCanvasElement, lang: string, onFailure: () => void): () => void {
  let disposed = false;
  let frame = 0;
  let generation = 0;
  // A canvas the size of a page is several megabytes; a long document only
  // keeps the ones near the viewport.
  let onScreen = true;

  async function render() {
    frame = 0;
    if (disposed) return;
    const mine = ++generation;
    if (!onScreen) {
      canvas.width = canvas.height = 1;
      return;
    }

    // Sit exactly over the editor, whatever margins and padding it has.
    const width = editor.offsetWidth;
    const height = editor.offsetHeight;
    canvas.style.left = `${editor.offsetLeft}px`;
    canvas.style.top = `${editor.offsetTop}px`;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const origin = canvas.getBoundingClientRect();
    if (!width || !height || !origin.width) return;
    const zoom = origin.width / width;

    const pieces = collect(editor, origin, zoom);
    const wanted = new Map<string, Want[]>();
    for (const piece of pieces) {
      if (piece.kind !== "shape" || !piece.style.fontKey) continue;
      const key = runKey(piece.style.fontKey, lang, piece.rtl, piece.text, piece.style.kashida);
      if (shaped.has(key)) continue;
      const list = wanted.get(piece.style.fontKey) ?? [];
      if (!list.some((want) => want.key === key)) {
        list.push({ key, text: piece.text, rtl: piece.rtl, ...(piece.style.kashida > 0 ? { kashida: piece.style.kashida } : {}) });
      }
      wanted.set(piece.style.fontKey, list);
    }
    if (wanted.size) {
      // The previous painting stays up while new words are shaped, so typing
      // never blanks the line.
      try {
        await Promise.all(Array.from(wanted, ([fontKey, wants]) => ensureShaped(fontKey, lang, wants)));
      } catch (e) {
        console.error("[shaped-text] shaping failed; showing the webview's own text", e);
        // Flat text is readable, invisible text is not: stop for the session.
        verdict = Promise.resolve(false);
        if (!disposed) onFailure();
        return;
      }
      // Layout may have moved on while we waited; a newer render owns the canvas.
      if (disposed || mine !== generation) return;
    }

    const ratio = Math.min(Math.max(2, zoom * (window.devicePixelRatio || 1)), Math.sqrt(MAX_CANVAS_PIXELS / (width * height)));
    const pixelWidth = Math.max(1, Math.round(width * ratio));
    const pixelHeight = Math.max(1, Math.round(height * ratio));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pixelWidth, pixelHeight);
    ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);

    // Pre-compute per-line RTL cumulative Kashida shift + soft wrap so elongated
    // words NEVER overlap neighbors AND NEVER clip past the left frame edge.
    const drawOffsets = new Map<Piece, { dx: number; dy: number }>();
    const lineGroups: Piece[][] = [];
    for (const p of pieces) {
      let g = lineGroups.find((grp) => Math.abs(grp[0].y - p.y) < Math.max(6, p.style.size * 0.45));
      if (!g) {
        g = [];
        lineGroups.push(g);
      }
      g.push(p);
    }
    lineGroups.sort((a, b) => a[0].y - b[0].y); // top-to-bottom order
    const minLeftPad = 6; // small safety buffer for Nastaliq negative left side-bearing
    let cumulativeYOffset = 0;
    for (let gi = 0; gi < lineGroups.length; gi++) {
      const grp = lineGroups[gi];
      grp.sort((a, b) => (b.x + b.width) - (a.x + a.width)); // right-to-left order
      const lineRightEdge = Math.max(...grp.map((p) => p.x + p.width));
      const baseSize = grp[0].style.size;
      const lineStep =
        gi + 1 < lineGroups.length
          ? Math.max(baseSize * 1.45, lineGroups[gi + 1][0].y - grp[0].y)
          : baseSize * 2.0;

      let shiftLeft = 0;
      let wrapRows = 0;
      let isWrappedLineStart = false;
      for (let pi = 0; pi < grp.length; pi++) {
        const p = grp[pi];
        let extra = 0;
        if (p.rtl && p.kind === "shape" && p.style.fontKey) {
          const r = shaped.get(runKey(p.style.fontKey, lang, p.rtl, p.text, p.style.kashida));
          const f = fonts.get(p.style.fontKey);
          if (r && f && r.extra_paths && r.extra_paths.length > 0) {
            const diff = r.advance * (p.style.size / f.unitsPerEm) - p.width;
            if (diff > 0.5) extra = diff;
          }
        }
        const drawnLeft = p.x - shiftLeft - extra;
        const isSpace = p.text.trim().length === 0;
        if (p.rtl && !isSpace && !isWrappedLineStart && drawnLeft < minLeftPad && pi > 0) {
          /* wrap stretched word cleanly */
          wrapRows += 1;
          // Move this word so its right edge aligns with the line's right edge
          shiftLeft = (p.x + p.width) - lineRightEdge;
          isWrappedLineStart = true;
        } else if (!isSpace) {
          isWrappedLineStart = false;
        }
        const safeExtraShift = (p.rtl && !isSpace && pi === 0 && drawnLeft < minLeftPad)
          ? Math.max(0, minLeftPad - drawnLeft)
          : 0;
        drawOffsets.set(p, {
          dx: -shiftLeft + safeExtraShift,
          dy: cumulativeYOffset + wrapRows * lineStep,
        });
        if (extra > 0.5) shiftLeft += extra;
      }
      cumulativeYOffset += wrapRows * lineStep;
    }

    const ulSegments: { x1: number; x2: number; y: number; color: string; size: number }[] = [];
    for (const piece of pieces) {
      const off = drawOffsets.get(piece);
      const shiftedPiece = off && (off.dx !== 0 || off.dy !== 0)
        ? { ...piece, x: piece.x + off.dx, y: piece.y + off.dy }
        : piece;
      const baseline = shiftedPiece.y + ascentOf(ctx, shiftedPiece.style);
      const fontKey = shiftedPiece.style.fontKey;
      const run = shiftedPiece.kind === "shape" && fontKey ? shaped.get(runKey(fontKey, lang, shiftedPiece.rtl, shiftedPiece.text, shiftedPiece.style.kashida)) : undefined;
      const font = fontKey ? fonts.get(fontKey) : undefined;
      if (run && font && !run.missing) drawShaped(ctx, shiftedPiece, run, font, baseline);
      else drawNative(ctx, shiftedPiece, baseline);
      if (shiftedPiece.style.underline && shiftedPiece.width > 0) {
        const uy = baseline + shiftedPiece.style.size * 0.16;
        ulSegments.push({ x1: shiftedPiece.x, x2: shiftedPiece.x + shiftedPiece.width, y: uy, color: shiftedPiece.style.color, size: shiftedPiece.style.size });
      }
    }
    if (ulSegments.length) {
      ulSegments.sort((a, b) => Math.abs(a.y - b.y) < 3 ? a.x1 - b.x1 : a.y - b.y);
      const merged: typeof ulSegments = [];
      for (const seg of ulSegments) {
        const last = merged[merged.length - 1];
        if (last && last.color === seg.color && Math.abs(last.y - seg.y) < Math.max(3, seg.size * 0.25) && seg.x1 - last.x2 <= seg.size * 0.65) {
          last.x2 = Math.max(last.x2, seg.x2);
          last.y = Math.max(last.y, seg.y);
          last.size = Math.max(last.size, seg.size);
        } else {
          merged.push({ ...seg });
        }
      }
      ctx.save();
      for (const m of merged) {
        const thickness = Math.max(1, m.size * 0.055);
        ctx.fillStyle = m.color;
        ctx.fillRect(m.x1, m.y - thickness / 2, m.x2 - m.x1, thickness);
      }
      ctx.restore();
    }
  }

  const schedule = () => {
    if (!disposed && !frame) frame = requestAnimationFrame(() => void render());
  };

  const mutations = new MutationObserver(schedule);
  mutations.observe(editor, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["style", "class", "dir", "lang", "data-kashida"] });
  const sizes = new ResizeObserver(schedule);
  sizes.observe(editor);
  // Zoom is a transform on an ancestor: it changes no size the observers see.
  const page = editor.closest(".canvas-stage");
  if (page) sizes.observe(page);
  const visibility = new IntersectionObserver(
    (entries) => {
      const now = entries[entries.length - 1].isIntersecting;
      if (now === onScreen) return;
      onScreen = now;
      schedule();
    },
    { rootMargin: "600px" }
  );
  visibility.observe(editor);
  // A run measured before its font finished loading has the fallback font's
  // ascent; forget those when a font arrives.
  const fontsChanged = () => {
    ascents.clear();
    schedule();
  };
  const onKashidaSet = (ev: Event) => {
    const d = (ev as CustomEvent<number | string>).detail;
    if (d !== undefined && d !== null) {
      const v = Number(d);
      overrideKashida = Number.isFinite(v) && v > 0 ? Math.min(1.5, v) : 0;
    } else {
      overrideKashida = null;
    }
    schedule();
  };
  window.addEventListener("safhasaz-kashida-set", onKashidaSet);
  window.addEventListener("safhasaz-kashida", onKashidaSet);
  window.addEventListener("resize", schedule);
  document.addEventListener("selectionchange", schedule);
  editor.addEventListener("scroll", schedule, { passive: true });
  document.fonts.addEventListener("loadingdone", fontsChanged);
  schedule();

  return () => {
    disposed = true;
    if (frame) cancelAnimationFrame(frame);
    mutations.disconnect();
    sizes.disconnect();
    visibility.disconnect();
    window.removeEventListener("safhasaz-kashida-set", onKashidaSet);
    window.removeEventListener("safhasaz-kashida", onKashidaSet);
    window.removeEventListener("resize", schedule);
    document.removeEventListener("selectionchange", schedule);
    editor.removeEventListener("scroll", schedule);
    document.fonts.removeEventListener("loadingdone", fontsChanged);
  };
}
