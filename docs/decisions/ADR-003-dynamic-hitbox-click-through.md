# ADR-003: Dynamic DPI-Aware Hitbox Polling for Click-Through Overlay

## Status

Accepted

## Date

2026-12-28

## Context

`float-hud` uses a transparent `280 × 56 px` frameless window containing a smaller interactive capsule (`252 × 42 px`). Surrounding transparent pixels must pass mouse clicks and scroll events cleanly to underlying applications (VS Code, browsers, spreadsheets), while the capsule itself must accept hovers, clicks, and dragging without dropping mid-drag.

## Decision

Keep the window transparent at the OS compositor level and run a lightweight Rust polling controller (`src-tauri/src/overlay/hitbox.rs` + `mod.rs`) that toggles `set_ignore_cursor_events`:

- `FloatBar.tsx` measures the capsule bounding box via `ResizeObserver` and reports logical-pixel rectangles via `set_hud_hitboxes`.
- Rust converts the live physical cursor position into window-local logical coordinates using `inner_position()` and `scale_factor()` (supporting 100%–200%+ DPI and negative multi-monitor coordinates).
- A pure `HitboxController` emits `Some(ignore)` only on state transitions (avoiding redundant Win32 style updates), enforces a `260 ms` drag-grace lock on `WindowEvent::Moved` so fast dragging never drops, and honors manual click-through lock (`is_click_through_locked`).
- Poll cadence runs at `50 ms` while visible/unlocked and drops to `250 ms` while hidden or click-through locked; cursor coordinates are never persisted or logged.

## Alternatives Considered

### Static click-through only (toggled from tray)

- Pros: Zero polling thread.
- Cons: Forces users to switch to the system tray before dragging the HUD, clicking Spirit Orbs, or activating shields during tribulation.
- Rejected: Breaks core micro-interactions on the floating bar.

### Win32 `WM_NCHITTEST` subclassing

- Pros: Event-driven with zero polling.
- Cons: Tightly coupled to WebView2's multi-HWND child hierarchy (fragile across WebView2 updates) and non-portable to macOS.
- Rejected: Tauri's `set_ignore_cursor_events` + pure `HitboxController` is cross-platform, unit-testable, and isolated from WebView2 internals.

## Consequences

- Interactive capsule clicks/drags work reliably across multi-monitor DPI setups while transparent margins pass through cleanly.
- Consumes a single lightweight background thread (shared with 1 Hz fullscreen detection) that idles at `250 ms` when hidden.
