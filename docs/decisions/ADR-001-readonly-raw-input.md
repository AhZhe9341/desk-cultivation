# ADR-001: Use Win32 Raw Input for Read-Only Global Pulse Counting

## Status

Accepted

## Date

2026-12-28

## Context

DeskCultivation drives cultivation progress from keyboard presses, mouse clicks, and wheel scrolls while the user works in any foreground application (IDEs, browsers, office suites). In corporate workplace environments, global input monitoring carries two major risks:

1. **User privacy**: capturing key identities, text, clipboard data, or active window titles is unacceptable.
2. **Antivirus / EDR false positives**: low-level global hooks (`SetWindowsHookEx` with `WH_KEYBOARD_LL`) and input synthesis crates (`enigo`, `rdev`) frequently trigger heuristic detections or enterprise EDR alerts.

## Decision

Use the Win32 Raw Input API (`RegisterRawInputDevices` + `GetRawInputData`) attached to a dedicated background thread hosting an invisible message-only window (`HWND_MESSAGE`) with `RIDEV_INPUTSINK`:

- Only `RAWKEYBOARD.Flags` (key-down bit) and `RAWMOUSE.usButtonFlags` (button-down / wheel bits) are inspected.
- Key identity (`VKey` / `MakeCode`), characters, and mouse movement coordinates are discarded unread.
- The lock-free `PulseAggregator` enforces this invariant at the type level (`record_key(&self)`, `record_click(&self)`, `record_scroll(&self)` take zero arguments) and emits 5-field `CounterBatch` payloads every `150 ms` only when non-empty.
- `src-tauri/Cargo.toml` explicitly omits `Win32_UI_Input_KeyboardAndMouse` so `SendInput` and other synthesis APIs cannot enter the dependency graph.

## Alternatives Considered

### `rdev` / `device_query` third-party crates

- Pros: Cross-platform wrapper with minimal boilerplate.
- Cons: Pulls in `SetWindowsHookEx` (`WH_KEYBOARD_LL`) and/or input simulation capabilities, increasing AV false-positive risk and expanding the trusted code base.
- Rejected: Violates our minimal read-only surface and zero-injection invariant.

### `SetWindowsHookEx(WH_KEYBOARD_LL)` directly

- Pros: Standard Win32 API.
- Cons: Runs synchronously on the global input chain (a stalled callback lags system input) and is a primary heuristic signal for keylogger detection.
- Rejected: Raw Input with `RIDEV_INPUTSINK` is asynchronous, non-blocking, and read-only.

## Consequences

- Zero input latency impact on foreground applications and zero input synthesis symbols in the compiled binary.
- macOS requires a separate `#[cfg(target_os = "macos")]` backend (`macos_tap.rs`) using `CGPreflightListenEventAccess` / `CGRequestListenEventAccess` and a passive `CGEventTap` (currently a permission-checking skeleton pending macOS hardware validation).
