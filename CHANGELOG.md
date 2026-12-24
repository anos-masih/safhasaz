# Changelog

All notable changes to **SafhaSaz (صفحہ ساز)** are documented in this file.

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