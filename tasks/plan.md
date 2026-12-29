# Implementation Plan: 工位飞升录 (DeskCultivation) v0.2.0 全量优化

> 状态：已完成 Phase 0–2（核心升级、浮窗防压字、多伪装皮肤、托盘切换、关键事件音效、本命 UI 与无障碍），进入 Phase 3（功德卡、导入导出、检查更新与发版）。
> 基准分支：`main`（`2a2321f`，已完成 `v0.1.1` 发布产物校验，本地 `check:task` 13 文件 / 95 用例、`check:rust` 28 用例全绿）。

## Overview

本轮 `v0.2.0` 覆盖全部四个优化维度：**工程与 CI 卫生**、**玩法深度与长线留存**、**浮窗与洞府 UI/UX 及无障碍打磨**、**功德簿数据升级与分发体验**。全部改动坚持核心纯逻辑隔离（`src/core` 零 DOM/Tauri 依赖，通过 `check:purity`）、严格 IPC 白名单、存档向后兼容（旧版 `v0.1.x` 存档可无损迁移升级），并按垂直切片分阶段提 PR 合入 `main`，每个 Checkpoint 均以 `npm run check:task` 与 `npm run check:rust` 全绿为门禁。

## Architecture Decisions

- **版本号定位为 `v0.2.0`（MINOR）**：包含法宝扩充、奇遇事件、道果天赋、多皮肤、主动存档导入导出与手动更新检查等向后兼容新功能，按 SemVer 升至 `0.2.0`（暂不改动已发布的 `v0.1.1`）。
- **存档 Schema 演进采用扩展字段 + 默认值迁移**：在读档校验层为新增字段（道果天赋、奇遇记录/冷却、统计历史序列、法宝图鉴、音效细分配置）提供确定性默认值，确保旧版 `save.json` 零损升级；导入存档必须经过严格白名单校验、体积上限与版本检查，避免畸形 JSON 破坏本地状态。
- **零新增隐私风险与零自动联网**：仅在用户主动点击「检查更新」时按需发起单次 GitHub Releases 最新版本查询（HTTPS 只读、超时保护、失败降级，不携带任何用户数据或遥测信息）；Rust 原生层继续禁用键鼠注入与键码识别符号。
- **分批交付、可独立回退**：按依赖关系拆为 4 个 Phase，每个任务保持 S/M 粒度（约 1–5 个文件），避免一次性巨型 diff 难以评审或回归。

## Dependency Graph

```text
Phase 0: 源码盘点 & 工程基座 (schemas / dependabot / vitest / branch rules)
   |
   +--> Phase 1: 纯核心扩展与存档迁移 (src/core)
   |       |-- 法宝池 + 共鸣 + 重铸保底
   |       |-- 轻量奇遇事件引擎
   |       |-- 转生道果天赋树
   |       +-- 统计聚合与存档导入导出校验
   |               |
   |               +--> Phase 2: HUD & 洞府 UI/UX + 无障碍 (src/hud, src/panel)
   |               |       |-- FloatBar 长数值防压字 & 图标悬停/无障碍
   |               |       |-- 新增伪装皮肤 (IDE / 终端 / 番茄钟)
   |               |       |-- 音效音量滑块 + 仅关键事件模式
   |               |       +-- NatalTab 对比与共鸣 / 奇遇提示 / 道果分配
   |               |
   |               +--> Phase 3: 功德簿增强、更新检查与发版 (src/share, docs, release)
   |                       |-- 功德卡周/月趋势 & 渡劫率 & 图鉴度 & 飞升耗时
   |                       |-- 设置页手动存档导入/导出 & 检查更新
   |                       +-- README 校验指南 & CHANGELOG & v0.2.0 Tag
```

## Task List

### Phase 0: 源码盘点与工程基座

- [ ] Task 1: 源码结构盘点与 `src-tauri/gen/schemas/*.json` 同步
- [x] Task 2: `.github/dependabot.yml` 更新分组与 Vitest `isolate: false` 实测评估
- [ ] Task 3: `main` 分支必过检查配置（仓库 Rulesets / Branch Protection 清单）

### Checkpoint: Engineering Baseline

- [ ] 工作区执行 `npm run check:rust` 后 `git status` 无多余 `gen/schemas` 脏 diff
- [ ] `npm run check:task` 与 `npm run check:rust` 全绿

### Phase 1: 玩法核心与存档迁移（`src/core`）

- [x] Task 4: 存档 Schema 演进与主动导入/导出纯函数校验
- [x] Task 5: 法宝扩充、套装/共鸣效果与重铸保底机制
- [x] Task 6: 低打扰奇遇/事件系统（触发窗口、冷却与结算）
- [x] Task 7: 转生道果/天赋分支（替代单一固定 +15% 加成，保持首周目节奏兼容）
- [x] Task 8: 长周期统计指标采集（周/月灵气趋势、累计渡劫成功率、图鉴收集度、飞升耗时）

### Checkpoint: Core Simulation & Compatibility

- [ ] `tests/core/pacing.sim.test.ts` 三类打工人 21 工作日平衡模拟仍符合预期区间
- [ ] 旧版 `v0.1.x` 存档 fixture 迁移、奇遇、共鸣、道果、导出/导入校验测试全部通过
- [ ] `npm run check:purity` 与 `npm run test:coverage` 达标

### Phase 2: 浮窗与洞府 UI/UX 打磨（`src/hud`, `src/panel`）

- [x] Task 9: `FloatBar` / `DisguiseSkin` 长数值悬停防压字、`:hover` 高亮与 `title`/`aria-label`
- [x] Task 10: 新增低存在感伪装皮肤（IDE 状态栏、极简终端输出行或番茄钟样式）与托盘快捷切换
- [x] Task 11: Web Audio 音效独立音量滑块与「仅关键事件提示」开关
- [x] Task 12: 「本命」页签接入法宝对比、共鸣高亮、奇遇轻量反馈与道果天赋分配 UI
- [x] Task 13: 全界面无障碍与键盘走查（`aria-label`、弹窗关闭焦点归还、明暗主题对比度）

### Checkpoint: HUD & Panel Verification

- [ ] 浮窗在常规与极长数值（如 `12500/25000`、`渡劫 28s · 罡气 180`）下悬停无压字或跳动
- [ ] 全部伪装皮肤与明暗主题切换正常，纯键盘操作完整闭环
- [ ] `npm run check:task` 与 `npm run build` 全绿

### Phase 3: 数据卡升级、分发体验与 `v0.2.0` 发布

- [ ] Task 14: 功德簿与 `480 × 640` 分享卡新增周/月趋势、渡劫成功率、图鉴度与飞升耗时
- [ ] Task 15: 设置页接入主动存档导入/导出 UI（含损坏拦截与操作确认）
- [ ] Task 16: 设置页手动「检查更新」（按需只读请求 GitHub Releases API 并跳转下载页）
- [ ] Task 17: 更新 `README.md`（下载、SmartScreen 说明与 `SHA256SUMS.txt` 校验命令）、`CHANGELOG.md` 并切出 `v0.2.0`

### Checkpoint: Release Ready (`v0.2.0`)

- [ ] `npm run check:task`、`npm run test:coverage`、`npm run check:rust` 全绿
- [ ] `npx tauri build --bundles nsis` / 云端 `Release Windows` 产物校验 `[OK]`
- [ ] 旧存档实机升级、导出再导入、检查更新与功德卡生成冒烟通过

## Risks and Mitigations

| Risk                                                      | Impact | Mitigation                                                                            |
| --------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------- |
| 法宝共鸣与道果加成叠加破坏 21 工作日修仙节奏              | High   | 先跑 `tests/core/pacing.sim.test.ts`，将道果定位在二周目以后并给重铸/共鸣设定合理上限 |
| 存档新增字段导致老玩家 `save.json` 校验失败被当成损坏备份 | High   | 读档校验层显式兼容旧版本，编写 `v0.1.1` 快照迁移回归测试                              |
| 存档导入接口接受过大或恶意结构 JSON                       | Med    | 限制文件大小、执行严格白名单解析与数值范围 clamp，导入前保留自动备份                  |
| 手动检查更新在离线/企业代理/GitHub 限流下卡死或报错弹窗   | Low    | 设置短超时、显式用户触发才请求、失败仅展示温和文案且不影响主流程                      |
| 改动 `Cargo.toml` 或依赖引发隐私守卫/编译异常             | Med    | 非必要不新增 Rust 依赖；每阶段跑完 `check:rust` 与隐私符号扫描                        |
| 在未读取现有文件前盲改源码导致类型或测试冲突              | High   | 必须先从 `git archive` 快照盘点真实文件结构与契约后逐片实现                           |

## Open Questions（收到源码后一并确认默认方案）

- 具体现有法宝清单、重铸消耗与 `src/core` 文件拆分以实际源码为准，扩充时复用既有命名与稀有度体系。
- 新增伪装皮肤默认规划 **IDE 状态栏风** 与 **极简终端风**（2 套），番茄钟作为可选第 3 套，待核对托盘菜单长度与 `DisguiseSkin` 组件结构后定稿。
- 若存在 `vitest.config.*` 中的全局 mock/状态复用限制，`isolate: false` 仅在实测无污染且确实提速后开启，否则保持默认安全隔离。
