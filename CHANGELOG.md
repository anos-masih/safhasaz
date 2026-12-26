# Changelog

All notable changes to **SafhaSaz (صفحہ ساز)** are documented in this file.

## [v0.2.3] — 2026-12-26

### Added
- **InPage `0x021C` per-paragraph auto-Kashida** (`inpage.rs`, `sanitize.ts`, `CanvasRichEditor.tsx`): Detects InPage's native `0x021C = 2` Kashida tag during `.inp` import and applies `data-kashida="0.45"` only to marked paragraphs/headings while keeping body text clean (`data-kashida="0"`).
- **48px tab-stop grid** (`CanvasRichEditor.tsx`): Groups consecutive imported tab-NBSP glyphs (`4 x U+00A0`) and snaps them cleanly to a standard 48px (0.5 in) tab-stop grid without shifting caret/selection indices.
- **Ligature-heavy font guard** (`shaper.rs`): Added `is_ligature_heavy` detection so dense ligature fonts (such as *Jameel Noori Nastaleeq Regular*) skip contour stretching instead of dropping whole-word ligatures.

### Changed
- **Upgraded `kashida-bezier` to `v1.0.2`** (`Cargo.toml`, `Cargo.lock`): Excludes final/isolated Choti Yeh (`ی`), Bari Yeh (`ے`/`ۓ`), Noon Ghunna (`ں`), 2-letter words, and `ص`/`ض` + `م` pairs for clean multi-font joins across *Noto Nastaliq Urdu* and *Gulzar*.
- **Double-justification guard** (`CanvasRichEditor.tsx`): Uses per-paragraph `getParaKashida(para)` so space-justification fallback does not fight active Kashida lines.

### Fixed
- **InPage `cur_kashida` carryover & overwrite bug** (`inpage.rs`): Fixed continuation runs resetting `cur_kashida` to `false` inside the same paragraph and added `cur_kashida = false` resets on paragraph flushes (`is_big_pad` and `\r`).

---

## [v0.2.3] — 2026-12-27

### Added
- **Upgraded to `kashida-bezier v2.0.0`** (`Cargo.toml`, `shaper.rs`): Full 3-tier hybrid Kashida engine — OpenType `jalt`/`swsh` alternates (*Gulzar*), native `U+0640` tatweel via `raqim-kashida` (*Amiri*, *Mirza*, *Noto Naskh Arabic*), and calligraphic Bezier fallback (*Beaconhouse Nastaliq*, *Noto Nastaliq Urdu*, *Mehr Nastaliq Web*, *Jameel Noori Nastaleeq Regular*) with built-in BiDi safety.
- **InPage `0x021C` per-paragraph auto-Kashida** (`inpage.rs`, `sanitize.ts`, `CanvasRichEditor.tsx`): Applies `data-kashida="0.45"` strictly to marked `.inp` paragraphs/headings while keeping body text clean.
- **48px tab-stop grid** (`CanvasRichEditor.tsx`): Snaps imported `4 x U+00A0` tab groups to a standard 0.5-inch grid without shifting caret/selection indices.

### Fixed
- **Performance & stability** (`shaper.rs`, `CanvasRichEditor.tsx`): Added `CAP_CACHE` (`OnceLock<Mutex<HashMap>>`) for one-time font capability probing and `inFlightShapes` deduplication to prevent duplicate backend shaping calls.
- **`Kashida: Off` stale attribute override** (`CanvasRichEditor.tsx`): Clears `inFlightShapes` and stale `data-kashida` attributes when toggling Kashida from the toolbar.
- **`Ctrl+A` + `Backspace` full clear** (`CanvasRichEditor.tsx`): Added `!allPagesSelectedGlobal` guard to the tab-NBSP Backspace block and immediate DOM reset inside `clearAllDocumentPages()`.
- **InPage `cur_kashida` carryover & overwrite** (`inpage.rs`): Preserves heading `0x021C` across continuation runs and resets cleanly at paragraph breaks.

---

## [v0.2.2] — 2026-12-24

### Fixed
- **Disappearing first line on `Enter`** (`CanvasRichEditor.tsx`): `parseEditorDom` now wraps direct bare text/inline siblings into `<div>` elements when block siblings exist, preserving the live DOM `Selection` range so line 1 never vanishes after pressing `Enter`.
- **Cross-page `Enter` race condition**: Pressing `Enter` at the bottom of a page now cancels any pending `overflowTimerRef` (120ms) before creating or focusing the next page.
- **`Ctrl+A` + `Backspace` / `Delete`**: Properly clears all pages and resets the editor host to `<div><br></div>` when all pages are selected.
- **`Ctrl+A` paste replacement**: Synchronously clears `host.innerHTML` when all pages are selected and deletes non-collapsed selections before inserting pasted content.
- **Keyboard shortcuts restored**: Fixed missing braces in the `useEffect` cleanup return in `CanvasRichEditor.tsx` that had prematurely detached `onGlobalKeyDown` (`Ctrl+Z`, `Ctrl+Y`, `Ctrl+B`, `Ctrl+I`, `Ctrl+U`, `Ctrl+K`).
- **Line-1 focus loss on toolbar buttons**: Added `onMouseDown={(e) => e.preventDefault()}` on Font Size `−`/`+`, `1. Numbering`, and `• Bullets` controls, with immediate metric updates for Font Size, Line Height, and Word Spacing.

### Changed
- **Kashida control in `ParagraphBar`**: Replaced the legacy `− | Kashida | +` buttons with a compact **`Kashida: Off / Medium / High`** dropdown (always enabled in edit mode), synced with clean toast labels and immediate `shapeCache` / `path2DCache` invalidation.
- **Numbering & Bullets (`ParagraphBar.tsx`)**: Replaced `execCommand("insertOrderedList")` with index-based DOM child grouping, bare text node wrapping, and safe caret restoration inside `listEl.firstElementChild`.
- **RTL list marker rendering**: Clamped `markerX` within visible frame bounds with explicit `ctx.direction = line.dir` for crisp numbering at larger font sizes.
- **Editor scroll hygiene**: Reset `el.scrollTop = 0` inside `emit()`, set `defaultParagraphSeparator` to `"div"`, and added `overflow: hidden` to `.text-frame-edit` in `global.css`.
- **MenuBar & LocalWorkspace**: Removed duplicate `Untitled` filename and dirty dot next to `← Workspace`, and streamlined left-aligned quick actions (`Documents`, `Write a document`, `Open file`, `Import PDF`, `Import InPage (.inp)`, `Scan a document`).
- **Importer download link**: Updated fallback download URL in `src/lib/importers.ts` to `github.com/anos-masih/safhasaz/releases`.

---

## [v0.2.1] — Previous Release

### Added
- **Integrated `kashida-bezier v0.5.2`**: Removed the overly-broad geometric right-overhang word guard while keeping the exact final Bari Yeh (`ے` / `ۓ`) protection — enabling smooth diagonal `Noto Nastaliq Urdu` Kashida-e-Seen stretches on words like *شکر* and *شفقت* while keeping *ہے*, *کے*, *لیے*, *پیسے*, and *کرتے* intact.
- **Standalone Linux release bundles**: Published `.deb`, `.rpm`, `.AppImage`, and `SHA256SUMS` on GitHub Releases.
- **Account-free Linux workspace** (`LocalWorkspace.tsx`): Direct local document, import, and scan entry points with no sign-in required.