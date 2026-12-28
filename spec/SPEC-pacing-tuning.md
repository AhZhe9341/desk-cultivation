# Spec Delta: cultivation-core 离线闭关与轻伤溢出调优

Status: approved (2026-12-24; awaiting Task B1 verification)
Target spec: `spec/SPEC-cultivation-core.md` (V1)

## Objective

修正 Task 10 `pacing.sim.test.ts` 模拟中暴露的两处数值体验问题：

1. 每晚 `12h × 1.0` 离线闭关在后期（太虚摸鱼玺 `+100%` + 天道功德佩 `+20%`）单晚产出 **`82,944` 灵气**，盖过白天完整 8 小时活跃办公，将均衡族总周期从 **24 天**压扁至 **11–12 天**。
2. 轻伤吐纳（`180s`）期间发生长时间离线时，`canBreakthrough` 为 `false` 导致灵气无上限堆高，随后手动重试开劫时又被 `startTribulation` 钳制回 `10%` 暂存上限，造成“凭空蒸发一大截灵气”的挫败观感。

## Approved Behavior

1. **区分「运行期在线闭关」与「关机/退出离线补算」**：
   - 新增常量 `OFFLINE_QI_MULTIPLIER = 0.5`，并将 `MAX_OFFLINE_SEC` 收紧为 **`4 * 3600`**（`14,400s`）。
   - 为 `tick(state, nowMs, dateKey?, options?)` 增加可选参数 `options?: TickOptions`（`{ readonly isOffline?: boolean }`，默认 `false`，向后兼容）；`float-hud` 仅在冷启动根据 `savedAtMs` 补算关机收益时传 `{ isOffline: true }`。
   - 离线补算下：基础速率 `0.8 × 0.5 = 0.4/s`（`4h` 封顶 `5,760` 灵气）；后期（太虚+功德佩）`1.92 × 0.5 = 0.96/s`（`4h` 封顶 `13,824` 灵气）。
   - 离线补算期间不倒计时或触发新灵珠刷新（已有灵珠若过期仍按 `nowMs >= expiresAtMs` 静默清除）。
2. **轻伤期灵气暂存钳制**：
   - 当 `!state.isAscensionReady && state.injuryRemainingSec > 0` 时，脉冲与闲置新增灵气同样钳制在 `stage.qiRequired * (1 + TRIBULATION_QI_BUFFER_RATIO)`（`1.1 × qiRequired`）；`isAscensionReady === true` 仍可自由累计灵气。
3. **重模拟目标（3 画像，含每晚 `4h × 0.5` 离线）**：
   - 重度码农 `9d`、均衡办公 `20d`（命中 `18–26` 工作日目标）、开会党 `22d`。

## Success Criteria

1. `tick` 不传 `options` 时向后兼容，运行期闭关仍按 `×1.0` 结算（单次跳表封顶 `4h`）。
2. `tick(state, nowMs, dateKey, { isOffline: true })` 严格遵守 `4h` 封顶与 `×0.5` 倍率，且不触发新灵珠刷新。
3. 轻伤期无论收到多少脉冲或闭关时间（未达终劫），`state.qi <= stage.qiRequired * 1.1` 恒成立。
4. `pacing.sim.test.ts` 中含每晚离线补算的均衡族在 **`18–26` 工作日**内达成金丹圆满并解锁兵解重修。
5. `npm run check:task` 与 `npm run test:coverage`（`lines >= 90 / branches >= 85`）全绿。

## Boundaries

- 继承 `spec/SPEC-cultivation-core.md` 全部 Boundaries。
- 严禁修改 `SaveEnvelopeV1` 结构或升级 `schemaVersion`。

## Resolved Decisions

1. 采用 **`4h` 封顶 + `×0.5` 离线倍率**（均衡族 20d 飞升）。
