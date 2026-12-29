# Changelog

All notable changes to **工位飞升录 (DeskCultivation)** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.3.0] - 2026-12-29

### Added

- **Spirit Stone Market (`src/core/shop.ts`, `src/panel/tabs/NatalTab.tsx`)**: Closed the Spirit Stone economy loop with 3 consumables — **重铸石** (80 stones), **护劫灵符** (120 stones, up to 3 held, auto-consumed on next tribulation for +25% starting barrier), and **凝神聚气香** (150 stones, +25% global Qi for 10m, stackable up to 30m).
- **Substat Locking, Artifact Codex & Resonance Recipes (`src/core/artifacts.ts`, `src/panel/tabs/NatalTab.tsx`)**: Added single-substat locking (+60 Spirit Stones) when rerolling 2-substat epic/legendary artifacts, plus a collapsible 15-artifact Codex and 4-resonance recipe guide inside the Natal tab.
- **Achievements & Custom Cinnabar Seals (`src/core/achievements.ts`, `src/share/layout.ts`, `src/panel/tabs/MeritTab.tsx`)**: Added 8 monotonic achievements unlocking selectable 4-character cinnabar seals rendered directly on the `480 × 640` merit card PNG.
- **Multi-Monitor HUD Position Memory & Graceful Tray Quit (`src-tauri/src/overlay`)**: Persisted settled HUD coordinates in `save.json` with safe multi-monitor restoration (`resolve_restored_hud_position` clamping back onto the primary display if a monitor is unplugged), and updated tray quit to request `flushSave()` before exiting (with a 1.5s watchdog fallback).
- **Allowlisted Browser Release Opener (`src-tauri/src/overlay/mod.rs`, `src/panel/tabs/SettingsTab.tsx`)**: Added `open_release_url` restricted strictly to this repository's GitHub Releases URLs so update prompts open directly in the system default browser.
- **Temporary Buff Visual Cues (`src/hud/SpriteCanvas.tsx`, `src/hud/FloatBar.tsx`)**: Added subtle pixel visual cues and micro-badges (`剑意` / `归心` / `聚香`) for active temporary buffs.

### Changed

- **Engineering & CI Hardening (`.github/workflows/ci.yml`, `package.json`, `vite.config.ts`)**: Added `cargo audit` to Windows CI, removed unused `@tauri-apps/plugin-window-state`, enabled Vitest `isolate: false` for faster test startup, and raised `src/core/validation.ts` coverage above 91%.
- **Backward-Compatible Save Migration (`src/core/validation.ts`)**: Verified `v0.1.x` and `v0.2.0` saves automatically backfill new `v0.3.0` fields without losing progress.

## [0.2.0] - 2026-12-29

### Added

- **Expanded Artifacts, Resonances & Reforge Pity (`src/core`)**: Expanded the catalog from 12 to 15 artifacts (`断劫青锋`, `归心静玉`, `灵枢玉佩`), added 4 set/rarity resonances (`三才仙鸣`, `玄仙同辉`, `雷霆镇岳`, `静极生丹`), and introduced deterministic substat reforge pity (guaranteed top-tier substat every 3 rerolls, accelerated by `灵枢玉佩` or `炼器大师`).
- **Low-Distraction Encounters & Dao Fruit Talents (`src/core/encounters.ts`, `src/core/talents.ts`)**: Added 3 calm workplace encounters (`灵脉波动`, `心魔试炼`, `古修遗泽`) that auto-expire silently and stay suppressed offline/during tribulations, plus 4 allocatable Dao Fruit talent branches (`吐纳心法`, `大梦心经`, `雷劫金身`, `炼器大师`) earned on reincarnation with free resets.
- **Multi-Disguise Skins & Tray Cycling (`src/hud/DisguiseSkin.tsx`, `src-tauri/src/overlay/tray.rs`)**: Added **IDE Status Bar** and **Minimal Terminal** disguise skins alongside the CPU/RAM monitor, selectable in Settings or cycled directly from the system tray menu (`切换伪装皮肤`).
- **Key-Events-Only SFX Mode (`src/hud/sfx.ts`, `src/panel/tabs/SettingsTab.tsx`)**: Added an opt-in filter that silences routine typing woodfish ticks while keeping breakthrough, tribulation, orb, and encounter cues.
- **Long-Term Merit Analytics & Upgraded Share Card (`src/share`, `src/panel/tabs/MeritTab.tsx`)**: Added 30-day rolling merit history and lifetime stats, rendering a 7-day Qi bar trend, weekly/monthly totals, cumulative tribulation win rate, artifact collection progress (`X/15`), and fastest ascension time on both the Merit tab and the `480 × 640` PNG card.
- **Manual Save Export / Import & Opt-In Update Check (`src/core/validation.ts`, `src/shared/update-checker.ts`, `src/panel/tabs/SettingsTab.tsx`)**: Added verified JSON save export/import with 256 KB size guard, checksum verification, two-step confirmation, and automatic `save_pre_import_backup` rollback backup; added a manual on-demand GitHub Releases version check (strictly read-only, zero background polling).
- **Artifact Comparison & Natal UI (`src/panel/tabs/NatalTab.tsx`)**: Added inline candidate artifact comparison with rarity delta tags and one-click equip, active resonance pills, reforge pity progress indicators, encounter resolution banner, and collapsible Dao Fruit talent allocation.

### Changed

- **Floating HUD Long-Value Clarity (`src/hud/FloatBar.tsx`, `src/hud/format.ts`)**: Added compact Qi formatting (`12.5k`, `320k`, `1.25m`), hover-compact sublines, and dynamic right padding so mid/late-game numbers never clash with the 4 hover SVG buttons.
- **WCAG 2.2 AA Accessibility (`src/panel/theme.ts`, `src/panel/CavePanel.tsx`, `src/panel/tabs/MeritTab.tsx`)**: Improved light/dark contrast tokens (including legendary badges and dark solid accent/danger button labels), linked ARIA `tablist`/`tabpanel` attributes with roving `tabIndex`, and added modal Tab focus trapping with focus restoration on close.
- **Dependency Maintenance (`.github/dependabot.yml`, `README.md`)**: Grouped weekly Dependabot updates by ecosystem to reduce concurrent CI cancellations, updated `windows-sys` to `0.101.0` with `Win32_Graphics_Gdi`, and added Windows download, SmartScreen, and `SHA256SUMS.txt` verification docs.

### Fixed

- Preserved seamless backward compatibility for `v0.1.x` saves in `parseSaveEnvelope` by validating legacy checksums first and backfilling new `v0.2.0` fields deterministically.
- Resolved Biome CSS descending specificity warning in `index.html`.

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
