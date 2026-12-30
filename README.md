<div align="center">

<!--
预留主视觉图（截图后取消注释）：
建议截取 1200 × 420 深色桌面局部：右下角为 280 × 56 浮窗胶囊，上方紧贴展开的 360 × 260「掌中洞府」本命页，右侧留出工作窗口背景以体现低打扰悬浮感。
<img src="docs/assets/hero.png" alt="工位飞升录桌面浮窗与掌中洞府" width="720" />
-->

# 工位飞升录 · DeskCultivation

常驻 Windows 屏幕边缘的只读键鼠脉冲修仙浮窗，以 Tauri v2、Rust 与纯 TypeScript 核心构建，默认静音且零内容采集。

[下载 (Releases)](https://github.com/AhZhe9341/desk-cultivation/releases) · [内部实现](#内部实现) · [操作与运行](#操作与运行) · [性能实测](#性能实测) · [架构文档](#延伸文档与协议)

![Version](https://img.shields.io/badge/release-v0.3.0-2f6f62)
![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-3a506b)
![Stack](https://img.shields.io/badge/stack-Tauri%20v2%20%7C%20Rust%20%7C%20React%2019-4a5568)
![Tests](https://img.shields.io/badge/tests-116%20TS%20%2B%2030%20Rust-2b6cb0)

</div>

---

打开应用后，一条 `280 × 56 px` 的透明置顶胶囊停靠在任务栏上方。你在编辑器里敲字、在文档间点按、滚动长网页，底层只记录事件发生次数，每 150 ms 汇成一缕灵气注入浮窗里的像素修士。停手超过 90 秒，修士闭目进入吐纳；灵气攒满时雷云压顶，按下护体盾即可扛过天劫，破境掉落法宝并在日终落成一张 `480 × 640` 宣纸战报。

整个项目包含约 12,800 行 TypeScript（39 个文件）与约 2,620 行 Rust（12 个文件）。其中 `src/core/` 约 4,550 行纯 TypeScript 承载全部数值与规则引擎，不依赖 DOM、Tauri 或任何外部运行时包；全量状态与偏好仅存于本地 `save.json`，冷启动默认静音、零后台联网。

## 核心体验

<table>
  <tr>
    <td width="50%" valign="top">
      <!-- 建议截图：浮窗悬停态与三套伪装皮肤并排对比 -->
      <strong>低打扰浮窗与三套伪装皮肤</strong><br />
      280 × 56 px 透明胶囊平时允许鼠标穿透下方窗口，悬停展开控制区；系统托盘可一键轮换监控条、IDE 状态栏与终端日志三套纯视觉伪装。
    </td>
    <td width="50%" valign="top">
      <!-- 建议截图：掌中洞府「本命」页，展示三槽法宝、共鸣徽章与折叠坊市 -->
      <strong>掌中洞府与法宝构筑</strong><br />
      360 × 260 px 悬浮面板整合 17 阶境界、15 件法宝、4 组套装共鸣、玄/仙品副词条锁定洗练（3 次保底顶级词条），以及可兑换重铸石、护劫灵符与凝神聚气香的灵石坊市。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <!-- 建议截图：奇遇浮条与二周目道果天赋树 -->
      <strong>克制奇遇与轮回重修</strong><br />
      工作间隙偶发灵脉波动、心魔试炼与古修遗泽三类轻奇遇，45 秒无人处置即温和退场；金丹圆满后可兵解重修，保留全部法宝并解锁 4 分支道果天赋。
    </td>
    <td width="50%" valign="top">
      <!-- 建议截图：480 × 640 宣纸战报 PNG 高清预览 -->
      <strong>功德簿与自定义印章战报</strong><br />
      滚动记录 30 天输入与灵气走势，离线离屏 Canvas 生成 480 × 640 宣纸 PNG，支持展示近 7 日柱图、累计渡劫胜率，并自由切换 8 项成就解锁的四字朱砂印章。
    </td>
  </tr>
</table>

## 内部实现

**只读原始输入与隐私边界。** Windows 端通过隐藏消息窗口（`HWND_MESSAGE`）注册 `Win32 Raw Input`（`RIDEV_INPUTSINK`），在无锁原子计数器中累加按键按下、鼠标按键与滚轮次数，每 150 ms 推送一次批次快照。代码不读取 `VKey`、`MakeCode`、字符、剪贴板或窗口标题，依赖清单明确排除 `Win32_UI_Input_KeyboardAndMouse`、`enigo`、`rdev` 与 `SetWindowsHookEx`，并由 CI 脚本在每次提交时做静态符号阻断。

**双窗口单权威与动态点击穿透。** 主浮窗 `float-hud` 是唯一的状态持有者与 `save.json` 写入方，副窗口 `cave-panel` 仅订阅只读快照并通过校验契约回传用户指令，避免跨窗口写竞争。Rust 侧按活跃 `50 ms` / 空闲 `250 ms` 轮询物理光标坐标，经 DPI 缩放换算后比对前端上报的命中框，仅在状态翻转时切换窗口穿透属性。

**纯核心引擎与 21 天节奏仿真。** `src/core/` 禁止引入 `Date.now`、`Math.random`、DOM 或宿主 API，由 `scripts/check-purity.mjs` 自动巡检。输入经令牌桶限流（击键 6 次/秒、点击 3 次/秒、滚轮 0.25 s 冷却）与急躁态抑制，配合确定性 PRNG，在测试套件内完成 21 个工作日的重度/均衡/会议三类画像与 4 小时 `×0.5` 离线闭关仿真校验。

**预分配粒子池与三档自适应帧率。** `SpriteCanvas` 在 `40 × 40` 逻辑画布（`2×` 像素渲染）上绘制水墨小人与雷劫特效，底层复用固定 36 槽位的 `FxPool` 对象池，连续敲击时不产生每帧数组分配。运行时随状态在活跃 `30 fps`、闭关 `10 fps` 与隐藏 `0 fps` 之间切换；音效由 Web Audio API 实时合成，无外部音频资源，冷启动默认静音且木鱼节流间隔不低于 `280 ms`。

**校验和存档、多屏记忆与白名单更新。** `save.json` 采用带 FNV-1a 校验和的 `schemaVersion: 1` 信封，关键事件 `800 ms` 防抖、常规脉冲 `15 s` 节流落盘；损坏或导入前自动保留备份，导入体积上限 `256 KB`，无损兼容 `v0.1.x` 与 `v0.2.0` 旧档。浮窗拖拽停靠坐标随配置持久化，外接屏断开时自动回钳主屏工作区；托盘退出先发落盘请求并附 `1.5 s` 看门狗兜底；手动检查更新受 CSP 限制仅访问 `https://api.github.com`，跳转浏览器仅放行本仓库 Releases 前缀。

## 操作与运行

### 核心交互

| 操作 / 入口      | 行为                                                              |
| ---------------- | ----------------------------------------------------------------- |
| `Ctrl + Alt + H` | 全局老板键，立刻隐藏或恢复浮窗与洞府（可在设置页录制修改）        |
| 拖拽浮窗         | 移动至任意显示器并贴边吸附，下次启动自动还原位置                  |
| 托盘左键         | 快速显示或隐藏浮窗                                                |
| 托盘右键         | 打开掌中洞府、轮换伪装皮肤、暂停/恢复监听、重置浮窗位置、落盘退出 |
| `Esc` / `←` `→`  | 在掌中洞府中收起窗口或切换「本命 / 功德簿 / 设置」页签            |

### 本地运行

环境要求：Node.js `>= 24.0.0`，Rust `>= 1.94`（Windows 需 MSVC Build Tools 与 WebView2 Runtime）。

```powershell
npm install
npx tauri dev           # 启动 Vite 与 Tauri 原生桌面壳
npm run dev             # 仅在浏览器预览双页（自动回退本地 Mock 脉冲与 localStorage）
npx tauri build --no-bundle
```

### Windows 安装包与校验

直接使用者可前往 [GitHub Releases](https://github.com/AhZhe9341/desk-cultivation/releases) 下载安装版 `DeskCultivation_<version>_x64-setup.exe` 或单文件便携版 `desk-cultivation-windows-x64-portable.exe`，同目录放入 `SHA256SUMS.txt` 后在 PowerShell 核对哈希（开源包暂未购置商业签名证书，校验一致后可通过 SmartScreen「更多信息 → 仍要运行」启动）：

```powershell
Get-Content .\SHA256SUMS.txt | Where-Object { $_.Trim() } | ForEach-Object {
  $expected, $name = ($_.Trim().TrimStart([char]0xFEFF) -split '\s+', 2)
  if (Test-Path $name) {
    $actual = (Get-FileHash $name -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-Host ($(if ($actual -eq $expected.ToLowerInvariant()) { "[OK]" } else { "[MISMATCH]" }) + " $name")
  }
}
```

### 常用脚本

| 命令                                  | 作用                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| `npm run check:fast`                  | 运行 `tsc --noEmit`、`biome check .` 与 `scripts/check-purity.mjs`                    |
| `npm run check:task`                  | 运行 `check:fast` 与全量 Vitest 单测（含 21 天节奏仿真）                              |
| `npm run test:coverage`               | 输出 `src/core/` 覆盖率报告（CI 门禁：行 `>= 90%`，分支 `>= 85%`）                    |
| `npm run check:rust`                  | 运行 `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings` 与 `cargo test` |
| `npm run build`                       | 构建 `index.html` 与 `panel.html` 生产前端产物                                        |
| `node scripts/bump-version.mjs <ver>` | 同步更新 `package.json`、`Cargo.toml` 与 `tauri.conf.json` 版本号                     |

## 性能实测

以下为 `v0.3.0` 在 Windows x64 环境下的构建与测试实测数据；运行态硬件资源占用待实机长测后补齐。

| 指标                | 实测值 / 约束                   | 说明                                                                |
| ------------------- | ------------------------------- | ------------------------------------------------------------------- |
| 前端生产构建耗时    | `220–288 ms`                    | `vite build`（61 modules）                                          |
| 前端静态产物体积    | `393 kB` 原文件 / `122 kB` gzip | `main` 13.08 kB、`panel` 19.47 kB、共享 chunk 88.03 kB（均为 gzip） |
| 核心测试与覆盖率    | `116` TS + `30` Rust 用例全绿   | `src/core/` 行覆盖率 `96.27%`、分支 `91.40%`、函数 `100%`           |
| 设计帧率档位        | `30` / `10` / `0 fps`           | 活跃敲击 / 闭关吐纳 / 老板键或全屏避让隐藏                          |
| 常驻内存与 CPU 占用 | `[TODO: 补充实测数据]`          | 建议记录 Windows 11 静置闭关与高频敲击 30 分钟均值                  |
| 安装包与便携版体积  | `[TODO: 补充实测数据]`          | 建议记录 Release 产物 `.exe` 字节数                                 |

## 目录结构

```text
desk-cultivation/
├── src/
│   ├── core/            纯 TypeScript 领域引擎（17 境界、15 法宝、坊市、奇遇、道果、成就、存档校验）
│   ├── hud/             主浮窗 float-hud（SSOT 运行时、粒子像素画布、3 套伪装皮肤、Web Audio 音效）
│   ├── panel/           掌中洞府 cave-panel（本命、功德簿、设置三页签与只读视图模型）
│   ├── share/           离屏 Canvas 480 × 640 宣纸战报布局与 PNG 导出
│   └── shared/          跨窗口与跨进程强类型契约、手动 GitHub Releases 检查器
├── src-tauri/src/
│   ├── input_pulse/     无锁原子批聚合器（150 ms）、Win32 Raw Input 监听（含 macOS 权限检测骨架）
│   └── overlay/         DPI 动态 hitbox 穿透、多屏停靠与位置记忆、托盘、老板键、全屏避让、白名单链接打开
├── tests/               16 个前端/核心单测与 21 天三画像节奏仿真测试
├── scripts/             核心纯度守卫（check-purity.mjs）与多清单版本同步脚本（bump-version.mjs）
├── docs/decisions/      架构决策记录（ADR-001 至 ADR-003）
└── spec/                模块能力地图与离线节奏调优规格
```

## 延伸文档与协议

### 设计规格与架构决策

| 文档                                                              | 主题                                                      |
| ----------------------------------------------------------------- | --------------------------------------------------------- |
| [ADR-001](docs/decisions/ADR-001-readonly-raw-input.md)           | 采用 Win32 Raw Input 只读计数替代全局低级钩子与输入模拟库 |
| [ADR-002](docs/decisions/ADR-002-dual-window-ssot.md)             | 双窗口单权威（SSOT）状态架构与分级防抖落盘策略            |
| [ADR-003](docs/decisions/ADR-003-dynamic-hitbox-click-through.md) | 基于轮询与物理 DPI 坐标映射的动态 Hitbox 点击穿透         |
| [capability-map.md](spec/capability-map.md)                       | 系统模块边界与能力地图                                    |
| [SPEC-pacing-tuning.md](spec/SPEC-pacing-tuning.md)               | 离线闭关折算与轻伤溢出节奏调优规格                        |

### 平台边界、依赖与协议

当前版本完整支持并实机验证了 **Windows 10 / 11**。`src-tauri/src/input_pulse/macos_tap.rs` 仅包含输入监控权限预检骨架，暂未提供 macOS 采集实现与安装包。

桌面壳基于 [Tauri v2](https://v2.tauri.app/) 与官方插件（`store`、`global-shortcut`、`single-instance`、`autostart`），Windows 底层绑定使用 `windows-sys`，界面使用 React 19 与 Vite 8 构建。

协议：`[TODO: 在仓库根目录补充 LICENSE 文件后于此处注明对应开源协议]`
