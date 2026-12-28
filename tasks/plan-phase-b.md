# Implementation Plan: 工位飞升录 — Phase B（数值调优 + 战报分享 + 双窗口前端）

Source specs:

- `spec/capability-map.md`
- `spec/SPEC-pacing-tuning.md` (approved)
- `spec/SPEC-merit-share.md` (approved)
- `spec/SPEC-float-hud.md` (approved)
- `spec/SPEC-cave-panel.md` (approved)
- `CONSTRAINTS.md`

Note: Phase A's `tasks/plan.md` & `tasks/todo.md` remain intact — Tasks 2–5 & 11–12 (Rust/Tauri native overlay & input-pulse) are paused awaiting local Rust/MSVC installation and remain mandatory before Checkpoint 3 / final desktop release.

## Overview

趁本机尚未安装 Rust/MSVC，先按单向依赖拓扑推进全部可离线单测与浏览器预览的 Phase B 前端与纯 TS 切片：

1. **Task B1**：落地 `SPEC-pacing-tuning.md` Delta（`4h × 0.5` 离线闭关 + 轻伤期 `1.1×` 灵气钳制）。
2. **Task B2**：落地 `merit-share`（纯布局模型 + 离屏 Canvas 水墨宣纸 PNG 渲染与剪贴板/下载回退）。
3. **Task B3**：落地共享 IPC/Bridge 契约（`src/shared/`）与 `float-hud` 纯逻辑层（`fxPool`、偏好校验、`SaveRepository` 适配器、SSOT `runtime.ts`）。
4. **Task B4**：落地 `float-hud` UI 层（`index.html`、`FloatBar`、`SpriteCanvas`、`DisguiseSkin`、默认静音 `sfx.ts`），支持浏览器 Mock 脉冲独立预览（`npm run dev`）。
5. **Task B5**：落地 `cave-panel` 视图模型与 3 Tab UI（`panel.html`、`NatalTab`、`MeritTab`、`SettingsTab`、`PermissionBanner`），完成浏览器双窗口 Mock 联调。

## Dependency Graph

```text
Task B1 (SPEC-pacing-tuning.md delta + tests)
   └──> Task B2 (merit-share layout + canvas renderer)
           └──> Task B3 (shared contracts + float-hud runtime/fxPool/preferences/save-adapter)
                   └──> Task B4 (float-hud UI + SpriteCanvas + DisguiseSkin + sfx + Vite multi-page)
                           └──> Task B5 (cave-panel view-model + 3 tabs + PermissionBanner)
                                   └──> Checkpoint B1 (Web build & preview ready -> wait for Rust/MSVC Tasks 2-5/11-12)
```

## Parallelization & Risk Notes

- 若本机随时安装完 Rust/MSVC，可在任意 Task B 完成后立即插入 Phase A Task 2–5（Release 真透明置顶 + 动态点击穿透 + Raw Input 隐私与杀软扫描）。
- 风险：`emitTo` 的 Tauri 2.13 capability 精确权限字符串需在 Task 2 对照生成 schema 实测核验（在 `SPEC-float-hud.md` 中已标为 `UNVERIFIED`）。
- 风险：WebView2 / WKWebView 剪贴板写入 `ClipboardItem("image/png")` 权限差异——`merit-share` 已内置自动回退 `<a download>`。
