# 工位飞升录 (DeskCultivation)

一款桌面原生（Tauri v2 + Rust + React）的只读键鼠脉冲修仙浮窗。应用常驻屏幕边缘（`280 × 56 px` 透明无边框置顶胶囊），将日常敲键盘、点鼠标、滚滚轮的交互脉冲转化为修仙灵气、境界渡劫、法宝共鸣、灵石坊市、轻奇遇、道果重修与离线自定义印章战报 PNG。

## 核心隐私与安全不变量

- **只读计数，零内容采集**：Windows 端使用 `Win32 Raw Input`（`HWND_MESSAGE` + `RIDEV_INPUTSINK`）统计按键按下、鼠标按键与滚轮的发生次数；底层回调不读取 `VKey`、`MakeCode`、字符、窗口标题或光标轨迹。
- **零键鼠注入**：不引入 `enigo` / `rdev` 等输入模拟 crate，不在 Windows 依赖中启用 `Win32_UI_Input_KeyboardAndMouse`，不使用全局低级钩子 `SetWindowsHookEx`。
- **默认零联网 / 本地优先**：所有进度与偏好保存在本地 `save.json`（含 FNV-1a 校验和、损坏自动备份 `save_corrupted_backup`、导入前备份 `save_pre_import_backup` 与手动 JSON 导出/导入），战报 PNG 离线离屏 Canvas 渲染；仅在用户主动点击「设置 → 检查更新」时只读请求一次 GitHub Releases API，不上传任何用户数据。
- **工位安全默认**：冷启动默认静音（支持「仅关键事件」模式与独立音量滑块）；提供 **监控条 / IDE 状态栏 / 终端日志** 三套纯视觉伪装皮肤（托盘可一键轮换，零数值加成）、全局老板键（默认 `Ctrl+Alt+H`，支持按键录制）与全屏应用自动避让。

## 下载与完整性校验（Windows）

前往 [GitHub Releases](https://github.com/AhZhe9341/desk-cultivation/releases) 下载最新正式版本：

- **安装版（推荐）**：`DeskCultivation_<version>_x64-setup.exe`（NSIS 安装向导，支持开始菜单与标准卸载）。
- **便携版（免安装）**：`desk-cultivation-windows-x64-portable.exe`（单文件直接运行，不写安装注册表）。
- **首次运行 SmartScreen 提示**：由于开源版本暂未购置商业代码签名证书，Windows 首次打开可能弹出「Windows 已保护你的电脑」，校验下方 SHA-256 一致后点击「更多信息 → 仍要运行」即可。

下载 `SHA256SUMS.txt` 与对应 `.exe` 到同一目录后，可在 PowerShell 中核对完整性：

```powershell
Get-Content .\SHA256SUMS.txt | Where-Object { $_.Trim() } | ForEach-Object {
  $expected, $name = ($_.Trim().TrimStart([char]0xFEFF) -split '\s+', 2)
  if (Test-Path $name) {
    $actual = (Get-FileHash $name -Algorithm SHA256).Hash.ToLowerInvariant()
    $status = if ($actual -eq $expected.ToLowerInvariant()) { "OK" } else { "MISMATCH" }
    Write-Host "[$status] $name"
  }
}
```

## 环境要求与快速启动

- Node.js `>= 24.0.0`
- Rust `>= 1.94`（Windows 需 MSVC Build Tools 与 WebView2 Runtime）

```powershell
# 1. 安装前端依赖
npm install

# 2. 启动桌面开发模式（同时拉起 Vite 与 Tauri 原生壳）
npx tauri dev

# 3. 仅预览前端双页（无 Rust 壳，自动使用本地 Mock 脉冲与 localStorage）
npm run dev

# 4. 构建 Release 可执行文件（不打安装包）
npx tauri build --no-bundle
```

## 常用命令

| 命令                          | 说明                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| `npm run check:fast`          | 运行 `tsc --noEmit`、`biome check .` 与核心纯度守卫 `check-purity.mjs`                |
| `npm run check:task`          | 运行 `check:fast` + 全量 Vitest 单元测试（含 21 天三画像与离线模拟）                  |
| `npm run test:coverage`       | 生成 `src/core` 覆盖率报告（门禁：`lines >= 90%`, `branches >= 85%`）                 |
| `npm run check:rust`          | 运行 `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 与 `cargo test` |
| `npm run build`               | 构建 `index.html`（主浮窗）与 `panel.html`（掌中洞府）生产静态产物                    |
| `npx tauri build --no-bundle` | 编译 Release 可执行文件 `src-tauri/target/release/desk-cultivation.exe`               |

## 架构概览

```text
src/
├── core/         # 纯 TypeScript 领域引擎（17 境界 / 15 法宝 / 共鸣 / 保底 / 奇遇 / 道果天赋 / 存档迁移）
├── shared/       # 跨进程与跨窗口强类型契约（ipc-contracts / bridge-contracts / 手动 update-checker）
├── share/        # 离屏 Canvas 480×640 宣纸战报 PNG 渲染（含 7 日趋势、渡劫胜率、图鉴与最快飞升）
├── hud/          # 主浮窗 float-hud（唯一 SSOT 状态宿主、save.json 写入方、3 套伪装皮肤、静音音效）
└── panel/        # 副窗口 cave-panel「掌中洞府」（本命 / 功德簿 / 设置，只读订阅快照并发指令）

src-tauri/src/
├── input_pulse/  # 无锁原子聚合器（150ms 批推送）+ Win Raw Input + macOS 权限检测骨架
└── overlay/      # 动态 hitbox 穿透、多屏 DPI 工作区停靠/吸附、托盘皮肤轮换、老板键、全屏避让
```

### 规格与架构决策记录（ADRs）

- 模块能力地图：`spec/capability-map.md`
- 离线调优规格：`spec/SPEC-pacing-tuning.md`
- [ADR-001: 使用 Win32 Raw Input 只读计数替代全局钩子与输入模拟库](docs/decisions/ADR-001-readonly-raw-input.md)
- [ADR-002: 双窗口单权威（SSOT）架构与防抖持久化策略](docs/decisions/ADR-002-dual-window-ssot.md)
- [ADR-003: 基于轮询与 DPI 坐标映射的动态 Hitbox 点击穿透](docs/decisions/ADR-003-dynamic-hitbox-click-through.md)

## 当前平台支持说明

- **Windows 10 / 11**：已完成全链路编译、单测、CI 自动构建与实机验证（Raw Input、透明穿透、多屏安全位置记忆、托盘退出前安全落盘、全局老板键、全屏避让、单实例、白名单直开更新页、战报 PNG、NSIS 安装包与便携版）。
- **macOS**：已提供 `CGPreflightListenEventAccess` / `CGRequestListenEventAccess` 权限检测与条件编译骨架（`src-tauri/src/input_pulse/macos_tap.rs`），`CGEventTap` 采集循环与实机签名验签待 macOS 设备联调。
