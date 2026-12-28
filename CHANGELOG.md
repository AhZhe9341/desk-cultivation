# Changelog

All notable changes to **工位飞升录 (DeskCultivation)** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.1] - 2026-12-28

### Added

- **Cave Panel Polish (`src/panel`)**: Added clickable fullscreen preview modal for the daily merit card PNG (with `Esc` capture and quick copy/download buttons), direct key-combination recording for the Boss Key input, and explicit rarity pill badges on artifact slots.
- **CI/CD & Release Automation (`.github/workflows`)**: Added parallel GitHub Actions quality gates (`web-quality` + `rust-windows` with privacy symbol guardrail), tag-triggered Draft Release packaging for Windows NSIS & portable executables with `SHA256SUMS.txt`, Dependabot config, and `.gitattributes` LF normalization.

### Changed

- **Floating HUD (`src/hud`)**: Replaced text hover buttons with compact `12×12` single-color SVG icons and a soft left gradient fade mask across both `FloatBar` and `DisguiseSkin`, preventing text overlap while keeping numeric counters steady with `tabular-nums`.
- **Pixel Cultivator (`src/hud/SpriteCanvas.tsx`)**: Upgraded the `40×40` ink-wash cultivator with a woven cushion, flowing sleeves, sword-qi trail, dual-ring shield dome, ascension halo, and `prefers-reduced-motion` support.
- **Panel Styling (`panel.html`)**: Added light/dark theme CSS tokens, thin `5px` scrollbars, tactile button hover/active transitions, and visible keyboard focus rings.

## [0.1.0] - 2026-12-28

### Added

- **Pure Cultivation Core (`src/core`)**: 17 realm stages (练气 1–9 -> 筑基 -> 金丹圆满), 30-second lightning tribulations, 12 artifacts across 3 slots with substat rerolling, reincarnation loop (+15% Qi per cycle), and 21-workday simulation tests across 3 worker archetypes.
- **Read-Only Native Input & Overlay Shell (`src-tauri`)**: Windows Raw Input message-only listener (`RIDEV_INPUTSINK`) with lock-free 150ms atomic batching, dynamic DPI-aware hitbox click-through, multi-monitor work-area docking/edge snapping, system tray menu, global Boss Key (`CommandOrControl+Alt+H`), single-instance reveal, autostart toggle, and fullscreen auto-hide (`SHQueryUserNotificationState`).
- **Floating HUD (`src/hud`)**: `280 × 56 px` transparent capsule with 40×40 pixel ink-wash cultivator (`30 / 10 / 0 fps` adaptive), fixed-capacity particle pool, system-adaptive `CPU / RAM` disguise monitor skin, muted-by-default synthesized Web Audio SFX, and debounced `save.json` persistence with automatic `save_corrupted_backup` recovery.
- **Cave Panel (`src/panel`)**: On-demand `360 × 260 px` companion panel with 3 tabs (**本命 / 功德簿 / 设置**), keyboard navigation (`ArrowLeft` / `ArrowRight` / `Esc`), two-step confirmation for reincarnation and save reset, and conditional macOS Input Monitoring permission banner.
- **Offline Merit Share (`src/share`)**: `480 × 640` (up to `2×` DPR) rice-paper ink-wash merit card PNG renderer with clipboard export and automatic download fallback.

### Changed

- Tightened offline catch-up cap to `4h` with a `0.5×` multiplier (`OFFLINE_QI_MULTIPLIER`) and disabled offline orb spawning so overnight catch-up stays balanced with active workdays.

### Fixed

- Clamped pre-ascension idle Qi at `1.1 × qiRequired` both during injury and while awaiting tribulation retry so retrying never drops visible Qi.
- Restored custom persisted Boss Key shortcuts on cold start instead of leaving the default hotkey active after restart.
- Suspended Web Audio SFX automatically during fullscreen auto-hide in addition to manual Boss Key hiding.
- Synced `cave-panel` hide events back to `float-hud` via `overlay://panel-visibility` so snapshot pushes drop to `0 Hz` immediately when the panel closes via `Esc` or the close button.

### Security

- Enforced zero key/mouse injection dependencies (`Win32_UI_Input_KeyboardAndMouse` omitted; no `SendInput`, `SetWindowsHookEx`, `enigo`, or `rdev`) and strict 5-field allowlist parsing (`batchId`, `timestampMs`, `keys`, `clicks`, `scrolls`) at the IPC boundary.
