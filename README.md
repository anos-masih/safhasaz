## What's New in v0.2.1

- **Vector Kashida Engine (`kashida-bezier v0.5.1`)**: Real-time Rust Bezier kashida shaping across Noto Nastaliq Urdu, Harmattan, and Amiri with right-overhang protection for Bari Yeh combos.
- **Single `Kashida` Toggle (`Ctrl+K`)**: Replaced legacy `− | Kashida | +` stepper with one unified cycle button (`Off → 0.45 → 0.80`).
- **Font Size Stepper Fix**: Prevented blur on `+`/`−` clicks so selection stays active and repeated clicks step smoothly.
- **Workspace & Header Polish**: Removed duplicate `Untitled` title next to multi-tab bar and added clean left-aligned quick actions (`Write a document`, `Open file`, `Import PDF`, `Import InPage`, `Scan a document`).

# SafhaSaz — صفحہ ساز

> **SafhaSaz** is an independent, account-free **Linux standalone** Urdu & RTL desktop publishing app — **based on [Harfsaz](https://harfsaz.com · Source: https://github.com/HarfSaz/harfsaz)**.
> Not affiliated with or endorsed by HarfSaz.

## Features
- Account-free local workspace (no sign-in or billing gating)
- Nastaliq & RTL OpenType shaping via pure-Rust rustybuzz
- System Urdu font auto-discovery + bundled OFL fonts
- Real-time Kashida stepper with shape-time U+0640 guard
- OnlyOffice-style multi-document tabs
- Rich clipboard paste, word-spacing & line-height steppers, 4-side page margins
- InPage-style page insert (Alt+I) & delete (Alt+Delete)
- Local AI / BYOK (Google Gemini compatible) for proofreading & OCR auto-pagination

## Build (Linux)
Run: pnpm install && pnpm exec tsc --noEmit && pnpm tauri build --bundles deb,rpm,appimage

## License & Attribution
- Licensed under GNU AGPL-3.0-or-later (see LICENSE and COPYRIGHT).
- Based on Harfsaz Copyright (C) 2024-2026 HarfSaz ([https://harfsaz.com · Source: https://github.com/HarfSaz/harfsaz](https://harfsaz.com · Source: https://github.com/HarfSaz/harfsaz)).
- Upstream name, logo, wordmark, and proprietary Harfsaz Kufi font are not used here (see TRADEMARKS.md).
