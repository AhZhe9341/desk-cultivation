# Tasks: 工位飞升录 — Phase B

> Status Legend: `[ ]` Todo | `[x]` Done (after verification passes)
> Phase A Rust Tasks (`2-5`, `11-12`) completed & verified on Windows (`28/28` Rust tests + Release build).

---

## Task B1: 落地 `SPEC-pacing-tuning.md` 离线调优与轻伤灵气钳制

**Description:** 在 `src/core` 增加 `OFFLINE_QI_MULTIPLIER = 0.5`、将 `MAX_OFFLINE_SEC` 收紧为 `4 * 3600`、为 `tick` 增加向后兼容的 `options?: TickOptions`（`{ isOffline?: boolean }`），离线补算跳过灵珠刷新，并将轻伤期与伤愈待重开期（未通终劫）灵气统一钳制于 `1.1 × qiRequired`。

**Acceptance criteria:**

- [x] `tick` 不传 `options` 时向后兼容，单次在线跳表封顶 `4h`（`×1.0`）
- [x] `tick(..., { isOffline: true })` 严格按 `4h` 封顶与 `×0.5` 结算（基础 `5,760`、太虚+功德佩 `13,824`）且不刷灵珠
- [x] 轻伤期脉冲与闲置均不超过 `1.1 × qiRequired`；`isAscensionReady` 仍可自由累计
- [x] `pacing.sim.test.ts` 中含每晚离线补算的均衡族在 `18–26` 工作日达成金丹圆满

**Verification:**

- [x] `npm run check:task`
- [x] `npm run test:coverage`（实测 `96.07%` lines / `92.79%` branches / `100%` funcs）

**Dependencies:** Checkpoint 2

**Files touched:** `src/core/types.ts`, `src/core/constants.ts`, `src/core/artifacts.ts`, `src/core/engine.ts`, `tests/core/engine.test.ts`, `tests/core/pacing.sim.test.ts`

---

## Task B2: 实现 `merit-share` 水墨战报模型与离屏 Canvas 导出

**Description:** 建立纯函数 `src/share/layout.ts`（确定性自嘲文案、千分位、周目与法宝拼接、合法文件名、脱敏校验）及 `src/share/canvas-renderer.ts`（`480×640` 逻辑尺寸 / 最大 `2x` DPR 宣纸水墨绘制、`ClipboardItem` 复制与下载自动回退），并补齐单测。

**Acceptance criteria:**

- [x] `layout.ts` 零 DOM 依赖、零 `Math.random`、零 PII；`tests/share/layout.test.ts` 全绿（8/8）
- [x] 剪贴板失败时无异常崩溃并自动回退下载 PNG；`URL.revokeObjectURL` 正常释放

**Verification:**

- [x] `npm run check:task`
- [x] `npx vitest run tests/share`

**Dependencies:** Task B1

---

## Task B3: 定义共享通信契约与 `float-hud` 纯逻辑层

**Description:** 新增 `src/shared/ipc-contracts.ts` 与 `src/shared/bridge-contracts.ts`，并实现 `src/hud/fxPool.ts`、`src/hud/preferences.ts`、`src/hud/save-adapter.ts`（`autoSave: false` 防抖、损坏备份 `save_corrupted_backup`）与 `src/hud/runtime.ts`（SSOT 宿主控制器，含冷启动 `resetBatchCursor` + `{ isOffline: true }` 补算）。

**Acceptance criteria:**

- [x] 内存假存储 + 假时钟单测覆盖损坏恢复、节流落盘、关闭面板停推快照、指令回执 ack
- [x] `fxPool` 到达容量上限零无限分配

**Verification:**

- [x] `npm run check:task`
- [x] `npx vitest run tests/hud`

**Dependencies:** Task B2

---

## Task B4: 实现 `float-hud` UI、像素水墨小人、伪装监控皮肤与静音合成音效

**Description:** 建立 `index.html`、`src/hud/main.tsx`、`FloatBar.tsx`（`280×56` 透明背景 + 8s 初次微提示）、`SpriteCanvas.tsx`（`30/10/0 fps` 自适应）、`DisguiseSkin.tsx`（自适应灰白监控条）、`sfx.ts`（默认静音单 `AudioContext`），并接入 Tauri `save.json` 与浏览器 Mock 脉冲源。

**Acceptance criteria:**

- [x] `npm run build` 产出的 `dist/index.html` 无报错、无外部网络请求
- [x] 伪装皮肤零修仙字样残留；默认静音零 `AudioContext` 自动播放警告

**Verification:**

- [x] `npm run check:task && npm run build`
- [x] `npx tauri build --no-bundle` 实机验证透明态、雷劫态、伪装态与微提示淡出

**Dependencies:** Task B3

---

## Task B5: 实现 `cave-panel` 视图模型与 3 Tab UI

**Description:** 建立 `panel.html`、`src/panel/main.tsx`、`view-model.ts`、`CavePanel.tsx`、`NatalTab.tsx`、`MeritTab.tsx`、`SettingsTab.tsx` 与 `PermissionBanner.tsx`，通过 `bridge-contracts` 订阅快照并发指令，支持 `Esc`/方向键与系统明暗主题自适应。

**Acceptance criteria:**

- [x] `tests/panel/view-model.test.ts` 全绿（5/5）；`npm run build` 产出的 `dist/panel.html` 无报错
- [x] `cave-panel` 零直接导入 `src/core/engine.ts` 状态变更函数或直写 `save.json`
- [x] 兵解重修与重置存档带二次确认

**Verification:**

- [x] `npm run check:task && npm run build`
- [x] Release 桌面端全链路联调验证 3 Tab 与战报 PNG 导出

**Dependencies:** Task B4

---

## Checkpoint B1 + V1 收尾审查

- [x] `npm run check:task`、`npm run test:coverage`、`npm run check:rust`、`npx tauri build --no-bundle` 全绿
- [x] 收尾五轴代码审查修复 3 项必改问题（自定义老板键冷启动恢复、全屏避让静音、面板关闭 `0 Hz` 快照同步）
- [x] 文档更新（`README.md`、`CHANGELOG.md`、`spec/capability-map.md`、`docs/decisions/ADR-001..003`）
- [ ] 待公开分发前在启用杀毒引擎的机器或 VirusTotal 补做一次 Release 成品多引擎扫描；待 macOS 实机补完 `CGEventTap` 采集循环
