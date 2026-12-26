# SafhaSaz — صفحہ ساز

**Account-free, offline-first Urdu & Nastaliq desktop publishing for Linux.**

SafhaSaz is a standalone Linux fork of [HarfSaz](https://github.com/HarfSaz/harfsaz) built with **Tauri v2**, **Rust**, **React**, **TypeScript**, and **WebKitGTK**. It brings smooth, real-time Nastaliq typography, genuine **Kashida-e-Seen** stretching via [`kashida-bezier`](https://github.com/anos-masih/kashida-bezier), and local file workflows without requiring an account or cloud sync.

[Latest Release](https://www.google.com/search?q=https%3A%2F%2Fgithub.com%2Fanos-masih%2Fsafhasaz%2Freleases)
[Platform](https://www.google.com/search?q=https%3A%2F%2Fgithub.com%2Fanos-masih%2Fsafhasaz%2Freleases)
[](https://github.com/anos-masih/kashida-bezier)

---

## Key Features

### Urdu & Nastaliq Typography
- **3-Tier Hybrid Kashida (`kashida-bezier v2.0.0`)**: Dedicated **Kashida: Off / Medium / High** selector right in the Paragraph Bar with instant canvas re-shaping. Stretches initial and medial `س` / `ش` (e.g., *شکر*, *شفقت*, *پرستار*, *پرستش*, *سچائی*) across **all OTF/TTF fonts** (`jalt`/`swsh`, native `U+0640` tatweel via `raqim-kashida`, and calligraphic Bezier fallback; **choose *Gulzar* for the cleanest InPage-grade Kashida**) while keeping final Bari Yeh (`ے` / `ۓ`) words intact (e.g., *ہے*, *کے*, *لیے*, *پیسے*, *کرتے*).
- **Live Canvas Rich Editor**: High-DPI canvas rendering with aligned **Write** and **Print preview** modes.
- **Full Typography Controls**: Font selector (`Noto Nastaliq Urdu` default), live **Size (`−` / `+`)**, **Bold / Italic / Underline**, **Text Color**, **Alignment**, **RTL / LTR** direction, **Line height**, **Word spacing**, and **Symbols**.
- **Urdu Phonetic & `pk` Keyboard Support**: Shortcuts resolve via physical `e.code` alongside `e.key` so `Ctrl+Z`, `Ctrl+Y`, `Ctrl+B`, `Ctrl+I`, `Ctrl+U`, `Ctrl+K`, `Ctrl+A`, and `Alt+I` work seamlessly on both US and Pakistani Urdu (`pk`) keyboard layouts.

### Lists, Layout & Pagination
- **Stable Numbering & Bullets**: Crisp RTL markers (`1. Numbering`, `• Bullets`) with index-based DOM grouping, numeral format switcher (`۱۲۳`, Arabic-Indic, Persian, decimal), and clean caret placement.
- **Multi-Page Flow**: Automatic overflow pagination (`onOverflow`) across pages, cross-page **`Enter`** navigation at the bottom of a page, and quick page insertion (`Alt+I`).
- **Tables & Frames**: Insert tables, text frames, images, and shapes; inspect layout with rulers and dashed margin guides.

### Standalone Local Workspace
- **No Account Required**: Straight into a local-first workspace with quick actions:
  - **Documents**
  - **Write a document**
  - **Open file**
  - **Import PDF**
  - **Import InPage (`.inp`)**
  - **Scan a document**
- **Export / Print**: Built-in print preview and export workflow.

---

## What's New in `v0.2.3`
- **Engine upgrade (`kashida-bezier v1.0.2`)**: Safer multi-font Kashida with ligature-heavy font guard (`shaper.rs`), protecting `ے`/`ۓ`, `ی`, `ں`, 2-letter words, and `صم`/`ضم`.
- **InPage `.inp` auto-Kashida (`0x021C`)**: Applies `data-kashida` strictly per paragraph from native InPage `0x021C = 2` tags with clean paragraph-boundary resets.
- **48px tab-stop grid**: Snaps imported `	` NBSP groups to a standard 0.5-inch grid while keeping live Tab/Backspace predictable.

## What's New in `v0.2.3`
- **3-tier hybrid Kashida (`kashida-bezier v2.0.0`)**: Works across **all OTF/TTF fonts** (OpenType `jalt`/`swsh`, native `U+0640` tatweel via `raqim-kashida`, and calligraphic Bezier fallback). **For the cleanest, InPage-grade Kashida, choose *Gulzar* (SIL OFL).**
- **InPage `.inp` auto-Kashida (`0x021C`) & 48px tab-stop grid**: Per-paragraph Kashida import with clean paragraph-boundary resets and standard 0.5-inch tab snapping.
- **Speed & shortcut fixes**: Cached font capability probing (`CAP_CACHE`), `inFlightShapes` dedup, clean `Kashida: Off` override, and working `Ctrl+A` + `Backspace`.

## What's New in `v0.2.2`

- **Fixed disappearing Line 1 on `Enter`**: `parseEditorDom` now normalizes bare direct text/inline siblings into `<div>` blocks while preserving live caret selection, eliminating the WebKitGTK bug where line 1 vanished after pressing `Enter`.
- **Cross-page `Enter` reliability**: Cancels pending auto-pagination timers when pressing `Enter` at the bottom of a page so handlers no longer race.
- **Numbering & Bullet stability**: Cleaner grouping and line-wise marker behavior after block normalization.
- **`Ctrl+A` editing fixes**: `Ctrl+A` followed by `Backspace`/`Delete` clears all pages cleanly; `Ctrl+A` paste replaces the full selection synchronously.
- **Keyboard shortcuts restored**: Fixed event listener cleanup in `CanvasRichEditor.tsx` so `Ctrl+Z/Y/B/I/U/K` fire reliably.
- **Kashida selector upgrade**: Replaced legacy stepper buttons with a compact **Kashida: Off / Medium / High** dropdown synced with clean toast labels and immediate shape/path cache invalidation.
- **Workspace & toolbar polish**: Cleaned up `MenuBar` (removed duplicate `Untitled` label) and `LocalWorkspace` quick actions; added `onMouseDown` focus preservation on Font Size `−`/`+`, `1. Numbering`, and `• Bullets`.

See [CHANGELOG.md](CHANGELOG.md) for the full release history.

---

## Installation (Linux)

Download the latest packages from the [Releases page](https://www.google.com/search?q=https%3A%2F%2Fgithub.com%2Fanos-masih%2Fsafhasaz%2Freleases):

- **Debian / Ubuntu (`.deb`)**:
  ```bash
  sudo dpkg -i SafhaSaz_*.deb
  ```
- **Fedora / RHEL / openSUSE (`.rpm`)**:
  ```bash
  sudo rpm -i SafhaSaz-*.rpm
  ```
- **Portable (`.AppImage`)**:
  ```bash
  chmod +x SafhaSaz_*.AppImage
  ./SafhaSaz_*.AppImage
  ```

Verify downloads against the attached `SHA256SUMS` file:
```bash
sha256sum -c SHA256SUMS
```

---

## Building from Source

### Prerequisites
- Rust toolchain (`rustup` + `cargo`)
- Node.js & `pnpm`
- Tauri v2 Linux dependencies (`libwebkit2gtk-4.1-dev`, `build-essential`, `libssl-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`)

### Build & Run
```bash
git clone https://github.com/anos-masih/safhasaz.git
cd safhasaz
pnpm install
pnpm tauri dev     # development mode
pnpm tauri build   # produce .deb, .rpm, and .AppImage bundles
```

Generated bundles are placed in `src-tauri/target/release/bundle/`.

---

## Roadmap

- **Experimental full InPage (`.inp`) import**: Extended parsing for `0x3296` formatting markers (sizes, styles, alignment).
- **Extended Urdu/Nastaliq Font Support**: Curated open-source (OFL) Urdu/Arabic fonts plus automatic discovery of local system OTF/TTF fonts (`~/.local/share/fonts`, `/usr/share/fonts`).
- **Table column drag-resize**: Interactive column border dragging.
- **Undo snapshot refinements**: Finer-grained Undo history across formatting, list, and paste actions.

---

## Credits

- Upstream project: [HarfSaz](https://github.com/HarfSaz/harfsaz)
- Kashida shaping engine: [`kashida-bezier`](https://github.com/anos-masih/kashida-bezier)
- Default Nastaliq font: Noto Nastaliq Urdu
