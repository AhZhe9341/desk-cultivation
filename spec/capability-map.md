# Capability Map: 工位飞升录 (DeskCultivation) — V1

Status: V1 implemented & verified on Windows (`v0.1.0`, 2026-12-28)

| Module id          | Responsibility                                                                                                                                                    | Depends on                                                         | Status & Spec                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `input-pulse`      | Rust 跨平台只读全局输入计数（Win Raw Input 已实机验证 / macOS CGEvent 权限骨架待真机联调），丢弃键值，150ms 批量 emit `CounterBatch` 与状态                       | —                                                                  | Done (Win) / Skeleton (macOS) · `spec/SPEC-input-pulse.md`                                                 |
| `cultivation-core` | 纯 TS 领域引擎：灵气公式、软上限防连点、17 境界、30s 雷劫、12 件法宝、4h×0.5 离线补算、版本化存档 schema                                                          | —                                                                  | Done (`96.07%` lines / `92.79%` branches) · `spec/SPEC-cultivation-core.md` + `spec/SPEC-pacing-tuning.md` |
| `overlay-window`   | Tauri 壳与 OS 窗口层：紧凑无边框透明置顶、动态 hitbox 穿透、多屏/DPI 停靠吸附、托盘、老板键、单实例、全屏避让                                                     | —                                                                  | Done (Win) · `spec/SPEC-overlay-window.md`                                                                 |
| `merit-share`      | 离屏 Canvas 生成「今日修仙战报」宣纸水墨 PNG（剪贴板优先 + 下载回退），纯只读消费                                                                                 | `cultivation-core`                                                 | Done · `spec/SPEC-merit-share.md`                                                                          |
| `float-hud`        | 主浮窗渲染与 SSOT 运行时宿主：唯一持有 `cultivation-core` 与 `save.json` 写入；30/10/0 fps 像素小人、伪装皮肤、默认静音合成音效、向 `cave-panel` 推快照并处理指令 | `input-pulse`, `cultivation-core`, `overlay-window`                | Done · `spec/SPEC-float-hud.md`                                                                            |
| `cave-panel`       | 按需挂载的「掌中洞府」副窗口（本命 / 功德簿 / 设置），只读订阅状态快照并发指令给 `float-hud`，权限引导与触发战报导出                                              | `input-pulse`, `cultivation-core`, `overlay-window`, `merit-share` | Done · `spec/SPEC-cave-panel.md`                                                                           |

## Build Order

`cultivation-core` -> `overlay-window` + `input-pulse` -> `merit-share` -> `float-hud` -> `cave-panel`（全部 V1 模块已闭环合拢，详见 `docs/decisions/`）。

## Key Architectural Decisions

1. **SSOT 状态权威**：`float-hud` 为唯一 `cultivation-core` 实例与 `save.json` 序列化写入方；`cave-panel` 仅订阅快照并经 `emitTo` 发送动作指令（见 `ADR-002`）。
2. **伪装皮肤解耦战力**：伪装成灰白 CPU/RAM 折线小条为纯隐蔽工具，不绑定数值加成/惩罚；「太虚摸鱼玺」为闭关速率 `+100%`、渡劫基础护体罡气 `+30%`。
3. **零键鼠模拟 / 零键值留存**：禁止引入 `enigo` / `rdev` 等键鼠注入 crate，Windows 端省略 `Win32_UI_Input_KeyboardAndMouse`；底层回调彻底丢弃键身份与字符（见 `ADR-001`）。
4. **平台验证边界**：Windows 10/11 已完成原生全链路构建与实测（本机 Windows Defender 服务由策略禁用，公开分发前建议通过启用的 Defender 或 VirusTotal 补扫）；macOS `CGEventTap` 采集循环留待 macOS 设备联调。

## Change Log

- **2026-12-24**：Phase A & Phase B 规格批准，规划并行推进节奏。
- **2026-12-28**：Phase A（Task 2–5、11–12）与 Phase B（Task B1–B5）全部合拢并通过双端门禁（Vitest 94+ 用例、Rust 28 用例、Release 二进制产出），同步更新模块状态与 ADR 链接。
