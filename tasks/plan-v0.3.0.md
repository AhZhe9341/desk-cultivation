# Implementation Plan: 工位飞升录 (DeskCultivation) v0.3.0

## Overview

聚焦 Windows 桌面原生体验完善、灵石经济闭环、图鉴与成就印章及工程质量加固（暂不纳入 macOS）。

## Batches

### Batch 1: 工程清理 + 纯核心升级 (`src/core`, `src/shared`, `ci.yml`)

- [x] 移除闲置 `@tauri-apps/plugin-window-state`，启用 Vitest `isolate: false` 提速
- [x] 在 `ci.yml` 增加 `cargo audit` 依赖漏洞审计
- [x] 新增灵石坊市（重铸石 / 护劫灵符 / 凝神聚气香）、副词条锁定洗练（+60 灵石）、共鸣配方清单、8 项成就与自定义功德印章
- [x] 保持 `v0.1.x` / `v0.2.0` 旧档零损迁移并补齐 `validation.ts` 分支单测

### Batch 2: 桌面端手感（Rust + HUD 视觉反馈）

- [x] 多屏安全浮窗位置记忆（启动还原 + 断屏自动 `clamp_to_work_area` + 重置位置同步）
- [x] 托盘退出前安全落盘（`overlay://request-quit` -> `flushSave()` -> `quit_app`，含超时兜底）
- [x] 严格白名单 `open_release_url` 命令，点击更新链接直开系统默认浏览器
- [x] `SpriteCanvas` / `FloatBar` 补全剑意、归心、聚气香三类临时 Buff 视觉微光与短标

### Batch 3: 洞府新交互 + 功德自定义印章 + `v0.3.0` 发版

- [ ] `NatalTab` 新增灵石坊市、副词条锁定按钮、折叠式 15 法宝图鉴与 4 组共鸣配方一览
- [ ] `MeritTab` 与 `src/share` 接入成就进度与自定义朱砂印章选择器
- [ ] `SettingsTab` 接入 `open_release_url` 直开浏览器
- [ ] 更新 `README.md`、`CHANGELOG.md` 并切出 `v0.3.0`
