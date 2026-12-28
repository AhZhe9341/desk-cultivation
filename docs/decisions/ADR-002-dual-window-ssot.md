# ADR-002: Dual-Window Single Source of Truth (SSOT) & Debounced Persistence

## Status

Accepted

## Date

2026-12-28

## Context

DeskCultivation presents two desktop windows with different lifecycles:

1. `float-hud` (`280 × 56 px`): always-on floating capsule receiving `input-pulse://batch` every `150 ms`.
2. `cave-panel` (`360 × 260 px`): on-demand companion panel for artifacts, merit share, and settings.

If both WebView windows instantiated `cultivation-core` or wrote to `save.json` directly, concurrent mutations would race and overwrite progress. Additionally, `@tauri-apps/plugin-store`'s default `100 ms` `autoSave` would cause unnecessary disk writes during continuous typing.

## Decision

Designate `float-hud` (`HudRuntime`) as the **sole owner** of `GameState`, `HudPreferences`, and `save.json` writes:

- `cave-panel` never imports `src/core/engine.ts` mutators or `@tauri-apps/plugin-store`. It subscribes to read-only `hud://snapshot` events and sends validated `panel://command` envelopes (`ENGINE_ACTION`, `UPDATE_PREFERENCES`, `REQUEST_SNAPSHOT`, `RESET_SAVE_DATA`), receiving `panel://ack` confirmations.
- `float-hud` gates `hud://snapshot` emission to `0 Hz` whenever `cave-panel` is hidden (synced via `overlay://panel-visibility` and `overlay://visibility`).
- Persistence uses `load("save.json", { autoSave: false })` with `>= 15 s` throttling for routine pulse updates, `<= 800 ms` debouncing for important events (tribulations, equipping, reincarnation, settings), and immediate `flushSave()` on reset or unload.
- On `SAVE_CORRUPTED`, `ManagedSaveRepository` copies the raw payload to `save_corrupted_backup` before booting cleanly with a fresh state and surfacing a one-time notice.

## Alternatives Considered

### Rust-hosted engine state

- Pros: Single native state owner even without any WebView open.
- Cons: Duplicates domain math or requires porting `cultivation-core` (and its 21-day simulation suite) from TypeScript to Rust, slowing iteration and losing direct browser preview parity.
- Rejected: Keeping `cultivation-core` in pure TypeScript lets Vitest run 21-day simulations in seconds and keeps `npm run dev` fully testable.

### Shared `localStorage` / direct store writes from both windows

- Pros: Less IPC plumbing.
- Cons: Last-writer-wins races between `float-hud` ticks and `cave-panel` artifact actions can silently drop breakthroughs or stones.
- Rejected: Unacceptable data-loss risk.

## Consequences

- Zero cross-window save races and minimal disk I/O during heavy typing.
- `cave-panel` depends on `float-hud` being alive to answer `REQUEST_SNAPSHOT` (already guaranteed because `float-hud` is the primary resident window).
