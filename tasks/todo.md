# Todo Checklist: DeskCultivation v0.2.0

> 说明：具体 `src/core` / `src/share` 内部文件名需在导入 `git archive` 快照后精确回填。

## Phase 0: 源码盘点与工程基座

### Task 1: 源码结构盘点与 `src-tauri/gen/schemas/*.json` 同步

**Description:** 读取当前 `main`（`2a2321f`）完整源码，精确确认 `src/core`、`src/share`、`src/hud`、`src/panel` 与 `vitest.config.*` 文件布局，并单独提交一次由当前 Tauri 工具链生成的 `src-tauri/gen/schemas/*.json` 消除日常 `check:rust` 脏 diff。
**Acceptance criteria:**

- [ ] 已核对现有存档 schema、法宝表、测试覆盖率阈值及 Biome 规则
- [ ] 若 4 个 schema 文件与当前工具链存在差异，已独立提交同步
      **Verification:**
- [ ] `npm run check:rust` 后 `git status --short` 保持干净
      **Dependencies:** 需要上传 `desk-cultivation-src.zip` 快照
      **Files likely touched:** `src-tauri/gen/schemas/acl-manifests.json`, `capabilities.json`, `desktop-schema.json`, `windows-schema.json`
      **Estimated scope:** Small (1–4 generated files)

### Task 2: Dependabot 分组与 Vitest 启动性能评估

**Description:** 更新 `.github/dependabot.yml` 对 `npm`、`cargo`（`src-tauri`）与 `github-actions` 合理分组减少并发 PR 噪声；实测评估 `isolate: false` 在 Vitest 5.1.2 下的耗时与用例隔离安全性。
**Acceptance criteria:**

- [ ] `.github/dependabot.yml` 语法合法，保留 3 类生态更新并合理分组
- [ ] 对比开启前后的 `npm run test` 时长与稳定性；若无副作用则启用，否则维持默认并记录原因
      **Verification:**
- [ ] `npm run check:task` 全绿（无跨用例状态泄漏）
      **Dependencies:** Task 1
      **Files likely touched:** `.github/dependabot.yml`, `vitest.config.*`（以实际文件名为准）
      **Estimated scope:** Small (1–2 files)

### Task 3: `main` 分支必过检查规则配置指引

**Description:** 在 GitHub 仓库设置中为 `main` 启用分支保护 / Ruleset，要求 PR 合并前必须通过 `Web Quality & Core Tests` 与 `Rust Native & Tauri Build (Windows)`。
**Acceptance criteria:**

- [ ] 仓库规则已激活，阻断红灯 PR 直接合入 `main`
      **Verification:**
- [ ] 手工核验（在仓库 Settings 页面确认必需检查名与 CI workflow job 名一致）
      **Dependencies:** None（可在 GitHub 网页端并行完成）
      **Files likely touched:** 无代码文件（GitHub 仓库配置）
      **Estimated scope:** XS

### Checkpoint: After Tasks 1–3

- [ ] `git status` 干净，基座 CI 规则就绪
- [ ] `npm run check:task` 与 `npm run check:rust` 全绿

---

## Phase 1: 玩法核心与存档迁移（`src/core`）

### Task 4: 存档 Schema 演进与主动导入/导出纯函数校验

**Description:** 为存档结构新增可选/迁移字段（道果天赋、奇遇状态、统计历史、图鉴、音效细化项），并编写无副作用的 `exportSavePayload` / `parseAndValidateImportedSave` 纯函数。
**Acceptance criteria:**

- [ ] 旧版 `v0.1.x` 存档可无损迁移补齐默认值
- [ ] 导入校验拒绝超限体积、非法 JSON、未知主版本与异常数值并给出明确错误原因
      **Verification:**
- [ ] 单元测试覆盖旧版迁移、损坏 JSON、字段越界与合法往返（round-trip）
- [ ] `npm run check:fast && npm run test`
      **Dependencies:** Task 1
      **Files likely touched:** `src/core/*`（存档与校验模块）, `tests/core/validation.test.ts`
      **Estimated scope:** Medium (2–4 files)

### Task 5: 法宝扩充、套装/共鸣与重铸保底

**Description:** 维持 3 槽结构，扩充法宝池（补强天劫短时爆发与切屏/断连容错），加入 2 件/3 件套装或共鸣词条与重铸保底逻辑。
**Acceptance criteria:**

- [ ] 新增法宝均纳入现有稀有度与图鉴校验
- [ ] 共鸣效果与重铸保底在纯核心内有确定性计算函数（不依赖 RNG 泄漏）
- [ ] 重铸消耗合理，避免无限刷满词条或洗废无法挽回
      **Verification:**
- [ ] `tests/core/artifacts.test.ts` 覆盖新法宝、共鸣触发/失效与保底计数
- [ ] `npm run check:purity && npm run test`
      **Dependencies:** Task 4
      **Files likely touched:** `src/core/*`（法宝模块）, `tests/core/artifacts.test.ts`
      **Estimated scope:** Medium (2–4 files)

### Task 6: 轻量奇遇 / 事件系统

**Description:** 新增低打扰的工位奇遇池（如灵脉波动、心魔试炼、古修遗泽），基于纯时间戳/累计脉冲触发与冷却，支持选择确认或超时默认安全收束。
**Acceptance criteria:**

- [ ] 奇遇有严格冷却与离线屏蔽规则，不抢夺用户焦点或阻断正常挂机
- [ ] 渡劫与重伤阶段按规则抑制冲突事件
      **Verification:**
- [ ] 新增奇遇单测覆盖触发窗口、冷却、超时兜底与离线不堆积
- [ ] `npm run check:task`
      **Dependencies:** Task 4
      **Files likely touched:** `src/core/*`（引擎与事件模块）, `tests/core/*`
      **Estimated scope:** Medium (3–4 files)

### Task 7: 转生道果 / 天赋分支

**Description:** 将固定 `+15%` 灵气轮回加成升级为可分配的道果点数与天赋节点（离线收益上限、雷劫护盾厚度、法宝重铸减耗、掉落品质倾向等），首周目零影响、二周目起解锁构筑差异。
**Acceptance criteria:**

- [ ] 老存档已有转生次数可平滑折算为对应可分配道果点数
- [ ] 各天赋节点有上限、前置校验与重置机制，所有数值受 clamp 保护
      **Verification:**
- [ ] 新增单测覆盖折算、加点上限、效果生效与平衡模拟
- [ ] `tests/core/pacing.sim.test.ts` 仍满足 18–26 工作日基准
      **Dependencies:** Task 4, Task 5
      **Files likely touched:** `src/core/*`（转生/天赋/引擎模块）, `tests/core/engine.test.ts`, `tests/core/pacing.sim.test.ts`
      **Estimated scope:** Medium (3–5 files)

### Task 8: 长周期统计指标采集

**Description:** 在存档中维护轻量定长历史桶（日/周/月灵气增量、渡劫成功/失败次数、法宝图鉴解锁集、单轮飞升耗时），用于功德簿与分享卡渲染。
**Acceptance criteria:**

- [ ] 历史桶定长裁剪（防止 `save.json` 无限膨胀）
- [ ] 跨天/跨周/跨月统计边界正确（按本地日期键）
      **Verification:**
- [ ] 新增单测覆盖跨天翻转、定长裁剪、除零防护（0 次渡劫时成功率展示）
- [ ] `npm run check:task`
      **Dependencies:** Task 4, Task 5
      **Files likely touched:** `src/core/*`（统计/引擎模块）, `tests/core/*`
      **Estimated scope:** Small–Medium (2–3 files)

### Checkpoint: After Tasks 4–8

- [ ] `npm run check:purity` 与 `npm run test:coverage` 全绿
- [ ] 21 工作日模拟与旧存档迁移回归测试通过

---

## Phase 2: 浮窗与洞府 UI/UX 及无障碍打磨（`src/hud`, `src/panel`）

### Task 9: 浮窗长数值防压字、悬停高亮与图标无障碍

**Description:** 优化 `FloatBar.tsx` 与 `DisguiseSkin.tsx` 在长数值场景下的布局与渐隐遮罩，补充按钮 `:hover` 高亮、`title` 提示与完整 `aria-label`。
**Acceptance criteria:**

- [ ] 中后期长数值与渡劫倒计时文案悬停时清晰可读，不抖动
- [ ] 全部纯图标按钮具备语义化 `aria-label` 与简短提示
      **Verification:**
- [ ] `tests/hud/format.test.ts` / `tests/hud/runtime.test.ts` 更新并全绿
- [ ] 实机检查长文案与常规文案两种悬停态
      **Dependencies:** Task 1
      **Files likely touched:** `src/hud/FloatBar.tsx`, `src/hud/DisguiseSkin.tsx`, `src/hud/HudIcons.tsx`, 相关 CSS/HTML
      **Estimated scope:** Small–Medium (3–4 files)

### Task 10: 新增低存在感伪装皮肤与托盘切换

**Description:** 在现有 `CPU / RAM` 监控皮肤外新增 2 套贴合工位场景的皮肤（如 IDE 状态栏风、极简终端输出行），并接入设置与托盘菜单一键切换。
**Acceptance criteria:**

- [ ] 各皮肤保持相同点击穿透 hitbox 契约与 `tabular-nums` 等宽显示
- [ ] 切换皮肤后重启可正确持久化恢复
      **Verification:**
- [ ] `npm run check:task` 与 `npm run check:rust`（若调整托盘菜单）
- [ ] 实机核验全部皮肤在深色/浅色桌面背景上的可读性
      **Dependencies:** Task 9
      **Files likely touched:** `src/hud/DisguiseSkin.tsx`, `src/panel/tabs/SettingsTab.tsx`, `src-tauri/src/*`（如需更新托盘菜单）
      **Estimated scope:** Medium (3–5 files)

### Task 11: 音效独立音量滑块与「仅关键事件提示」

**Description:** 扩展 Web Audio SFX 控制层与设置项，增加 `0–100%` 独立音量滑块及「仅关键事件（雷劫预警、突破、掉宝、奇遇）」开关，保持默认静音策略。
**Acceptance criteria:**

- [ ] 开启「仅关键事件」时普通脉冲音效静音，关键事件正常触发
- [ ] 全屏自动隐藏与 Boss Key 时仍自动挂起音频
      **Verification:**
- [ ] `tests/hud/sfx.test.ts` 覆盖音量缩放与关键事件过滤
      **Dependencies:** Task 4
      **Files likely touched:** `src/hud/*`（sfx 模块）, `src/panel/tabs/SettingsTab.tsx`, `tests/hud/sfx.test.ts`
      **Estimated scope:** Small (2–3 files)

### Task 12: 「本命」页签法宝对比、共鸣高亮、奇遇与道果界面

**Description:** 在 `NatalTab.tsx` / `view-model.ts` 中接入备选法宝属性对比、共鸣激活徽章、重铸保底进度、轻量奇遇入口及道果天赋加点区域（维持 `360 × 260 px` 面板紧凑不溢出）。
**Acceptance criteria:**

- [ ] 当前装配 vs 备选差异一目了然，不破坏键盘左右键切 tab
- [ ] 无未处理奇遇或无道果点数时保持界面克制整洁
      **Verification:**
- [ ] `tests/panel/view-model.test.ts` 补充对应派生状态测试
- [ ] `npm run check:task && npm run build`
      **Dependencies:** Task 5, Task 6, Task 7
      **Files likely touched:** `src/panel/tabs/NatalTab.tsx`, `src/panel/view-model.ts`, `panel.html`, `tests/panel/view-model.test.ts`
      **Estimated scope:** Medium (4 files)

### Task 13: 无障碍与键盘导航走查

**Description:** 统一核查 `CavePanel`、预览弹窗、设置表单与确认态的焦点环、关闭弹窗后焦点归还、`aria-live` 关键通知以及明暗双主题文字对比度（目标 WCAG AA 4.5:1）。
**Acceptance criteria:**

- [ ] 弹窗打开/关闭后焦点正确捕获并归还触发按钮
- [ ] 明暗主题下主要文字、次要文字与徽章对比度合格
      **Verification:**
- [ ] 纯键盘（`Tab` / `Shift+Tab` / `Enter` / `Space` / `ArrowLeft` / `ArrowRight` / `Esc`）完成全流程操作
      **Dependencies:** Task 9, Task 12
      **Files likely touched:** `panel.html`, `src/panel/CavePanel.tsx`, `src/panel/tabs/*.tsx`
      **Estimated scope:** Small–Medium (3–5 files)

### Checkpoint: After Tasks 9–13

- [ ] `npm run check:task` 与 `npm run build` 全绿
- [ ] 浮窗与洞府面板实机视觉及键盘交互验收通过

---

## Phase 3: 功德簿增强、分发体验与 `v0.2.0` 发布

### Task 14: 功德簿与 `480 × 640` 分享卡数据维度升级

**Description:** 在 `MeritTab.tsx` 与 `src/share` 宣纸水墨卡片渲染中展示周/月灵气趋势迷你柱图/折线、累计渡劫成功率、法宝图鉴收集度与飞升耗时。
**Acceptance criteria:**

- [ ] 无历史数据时优雅降级不报错、不出现 `NaN%`
- [ ] `480 × 640`（最高 `2×` DPR）卡片排版不溢出、预览弹窗清晰
      **Verification:**
- [ ] `tests/share/layout.test.ts` 覆盖满数据与空数据布局边界
      **Dependencies:** Task 8
      **Files likely touched:** `src/share/*`, `src/panel/tabs/MeritTab.tsx`, `tests/share/layout.test.ts`
      **Estimated scope:** Small–Medium (2–3 files)

### Task 15: 设置页主动存档导入 / 导出 UI

**Description:** 在 `SettingsTab.tsx` 新增「导出存档 JSON」与「导入存档 JSON」按钮，复用 Task 4 严格校验逻辑，导入前二次确认并保留回滚备份。
**Acceptance criteria:**

- [ ] 导出文件带时间戳与版本号，导入失败明确提示且不覆盖现有存档
- [ ] 导入成功后立即刷新 HUD 与洞府状态
      **Verification:**
- [ ] 实机完成「导出 -> 修改/切换 -> 导入 -> 校验一致性」闭环测试
      **Dependencies:** Task 4
      **Files likely touched:** `src/panel/tabs/SettingsTab.tsx`, `src/panel/CavePanel.tsx`（或存档桥接层）
      **Estimated scope:** Small–Medium (2–3 files)

### Task 16: 设置页手动「检查更新」

**Description:** 在 `SettingsTab.tsx` 新增手动触发按钮，仅点击时只读请求 GitHub Releases API 最新正式版本并与当前 `version` 做 SemVer 比较；发现新版时展示更新入口链接（不后台轮询、不静默下载）。
**Acceptance criteria:**

- [ ] 离线、超时、限流均温和提示且不影响使用
- [ ] 通过现有纯函数比较 SemVer，不误报草稿或预发布版
      **Verification:**
- [ ] 单元测试覆盖新版/已是最新/非法响应/网络失败四类分支
      **Dependencies:** Task 1
      **Files likely touched:** `src/panel/tabs/SettingsTab.tsx`, `src/shared/*`（或轻量更新检查模块）, 对应单测
      **Estimated scope:** Small (2–3 files)

### Task 17: 文档、变更日志与 `v0.2.0` 发布收口

**Description:** 在 `README.md` 补充 Windows NSIS / 便携版下载说明、SmartScreen 首次提示说明与 `SHA256SUMS.txt` PowerShell 校验命令；完善 `CHANGELOG.md` 的 `[0.2.0]` 条目，使用 `scripts/bump-version.mjs 0.2.0` 同步版本号并打标触发 `Release Windows`。
**Acceptance criteria:**

- [ ] `README.md`、`CHANGELOG.md` 符合 Biome Markdown 排版检查
- [ ] 三处清单版本号与 `v0.2.0` 标签严格一致
- [ ] Draft Release 附件齐全且哈希校验 `[OK]`
      **Verification:**
- [ ] `npm run check:task && npm run test:coverage && npm run check:rust`
- [ ] 云端 `Release Windows` 流水线全绿
      **Dependencies:** Tasks 1–16
      **Files likely touched:** `README.md`, `CHANGELOG.md`, `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`
      **Estimated scope:** Medium (docs + release manifests)
