# SafhaSaz (صفحہ ساز)

Cross-platform **Urdu, Arabic, and Persian RTL desktop publishing** application built with **Tauri v2, Rust, React, TypeScript, and HarfBuzz**.

SafhaSaz is a standalone fork of [HarfSaz](https://github.com/HarfSaz/harfsaz) featuring a custom Nastaliq font (`SafhaSaz Nastaliq`), a pure-Rust hybrid Kashida engine (`kashida-bezier`), word-by-word Vector PDF Kashida export, and multi-theme desktop UI.

---

## Features

- **Multi-Script RTL Editor:** Urdu (Nastaliq), Arabic (Naskh), and Persian templates with phonetic input and diacritic (`aerab`) support.
- **Bundled `SafhaSaz Nastaliq` (OFL-1.1):** Default Urdu font with experimental Kashida support *(font source will be published soon)*. `Noto Nastaliq Urdu` remains bundled for backward compatibility.
- **Hybrid Kashida Engine (`kashida-bezier v3.2.0`):** Word-by-word calligraphic stretching (`Off` · `Tatweel` · `High`, `Ctrl+K`) with Vector PDF and Print Preview support.
- **Page & Frame Layout:** Multi-page documents, text/image/shape frames, rulers, alignment, line height, word spacing, and live Print Preview.
- **Font Management:** 50+ bundled open-source fonts with local font import and deletion.
- **4 Editor Themes:** `Monochrome (B&W)`, `Emerald Ink`, `Midnight Slate`, and `Pitch Black` (via the `View` menu).
- **Local-First & Optional AI:** `.safhasaz` document format with optional BYO-key writing assistant (local-only API key storage).

---

## Build

```bash
npm install
npm run tauri dev      # Development
npm run tauri build    # Production bundle
```

---

## Keyboard Shortcuts

| Action | Shortcut |
|---|---|
| New document | `Ctrl+Shift+N` (`⇧⌘N`) |
| Select all | `Ctrl+A` (`⌘A`) |
| Cycle Kashida mode | `Ctrl+K` |
| Zoom in / out / Fit page | `Ctrl++` / `Ctrl+−` / `Ctrl+0` |

---

## Roadmap

- **Android support**
- **Full binary InPage (`.inp`) support**

---

## Licenses

- **Application:** AGPL-3.0 (fork of [HarfSaz](https://github.com/HarfSaz/harfsaz))
- **`kashida-bezier`:** MIT OR Apache-2.0 ([anos-masih/kashida-bezier](https://github.com/anos-masih/kashida-bezier))
- **`SafhaSaz Nastaliq`:** SIL Open Font License 1.1 (`OFL-1.1`) — source will be published soon
- **Bundled fonts:** See `public/fonts/licenses/`
