# Changelog

All notable changes to SafhaSaz are documented in this file.
Format follows [Keep a Changelog](https://www.google.com/search?q=https%3A%2F%2Fkeepachangelog.com%2Fen%2F1.1.0%2F) and [Semantic Versioning](https://www.google.com/search?q=https%3A%2F%2Fsemver.org%2F).

## [0.3.0] - 2027-01-01

### Added
- Bundled `SafhaSaz Nastaliq` (`OFL-1.1`, experimental Kashida support) as the default Urdu font. Font source will be published soon.
- `Pitch Black` dark theme alongside `Monochrome (B&W)`, `Emerald Ink`, and `Midnight Slate`.
- Theme switcher in the `View` menu.
- Word-by-word Vector PDF Kashida export.
- Custom user font deletion from the toolbar.

### Changed
- Upgraded `kashida-bezier` to `v3.2.0`.
- Simplified Kashida modes and `Ctrl+K` cycle to `Off`, `Tatweel`, and `High`.

### Fixed
- Dark-theme control contrast, caret visibility, and selection rendering.
- Persian (`فارسی`) workspace card shaping.

## [0.2.3]
- Initial standalone SafhaSaz fork of HarfSaz with Urdu/Arabic/Persian workspace, AI assistant panel, local font import, and early Kashida integration.