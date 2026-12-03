# 矿脉竞速实施计划

**目标**：实现已确认的 [黄金矿工玩法接入设计](../../游戏设计/黄金矿工/设计.md)，从 GameHub 现有房间可完整进行单人、真人竞速和三档人机对局。

**架构**：静态矿物、纯 Python 事件推进、每房一个最早到期任务。React Native 端按权威运动段绘制。平台照常处理登录、房间、返回和战绩。

## 共同约束

- 在现有开发分支落地，沿用 Expo SDK 57、FastAPI、SQLite 和项目自带 SVG/UI。关卡、图形、玩法文案为原创。
- 房间游戏键 `gold_miner`，标题「矿脉竞速」，路由 `gold-miner/:code`。首版一至四席，三层各 45 秒，单人逐层过线，多席同图独立竞分。
- 写测试并证实失败后实现，接口消息使用 snake_case，比赛状态使用持久化兼容的 JSON 字段。遵守仓库的提交授权规则。

## 逐人视图契约

`game_start`、`sync`（进行中）、`gold_miner_state`、`game_over` 都可携带 `game` 视图。等待中如有本席上一局结果，`sync.gold_miner_result` 可携带同一视图。动作响应状态带顶层 `action_id`，错误携带 `message` 和相应 `action_id`。

- 主字段 `match_id, revision, stage, stage_count, phase, elapsed_ms, phase_end_ms, width, height, pivot:[number,number], sweep_degrees, sweep_period_ms, your_seat, solo, target, objects, hook, stage_score, score, stage_scores, releases_left, can_cast, can_release, standings, last_gain, reason, finished, paused`。层从 1 开始，席位从 0 开始。`phase` 为 `countdown/mining/intermission/finished`，`target` 在多人时为 null。
- `objects[]` 含 `id,kind,x,y,radius,value,return_speed`，种类 `small_gold/medium_gold/large_gold/crystal/rock`。
- `hook` 含 `phase,angle,direction,started_ms,ends_ms,from_length,to_length,cargo`。状态 `swing/extend/empty/loaded`。角度为度，向下为 0，向右为正。swing 从给定逻辑毫秒和角度按 direction 反射摆动。静止末时刻可为 null。`cargo` 为已命中矿物或 null。
- `standings[]` 含 `user_id,seat,username,nickname,is_bot,ai_difficulty,score,stage_score,stage_scores,rank,finish_reason,connected`。取消排名时 rank 为 null。未弃权时 finish_reason 为 null。connected 由房间层覆写。
- `last_gain` 为 null 或 `{revision,value,kind}`，本局终局 reason 为 `cleared/target_missed/ranking/aborted`，进行中为 null。快照含 `game:'gold_miner', match_id, solo, stage, standings, reason`。
- `gold_miner_cast` / `gold_miner_release` 输入 `{match_id,stage,action_id}`，每席每层动作 ID 为稳定短字符串。时钟探测从 `{type:'ping',gold_miner_probe:number}` 收到 `{type:'pong',gold_miner_probe,elapsed_ms,match_id,paused}`。REST/WS 能力值接受逗号分隔的 `fruit_bell,gold_miner`，单值仍有效。

## 开发与验证

- [x] **引擎与人机**。新增 `server/app/game/gold_miner.py`、`gold_miner_ai.py`，走 `create_game(players,seed,match_id)` → `advance(state,dt_ms)` → `apply_action(state,user_id,action,stage,action_id)`；另需 `next_deadline(state)`、`view_for(state,user_id)`、`snapshot(state)`、`forfeit(state,user_id,reason)`。人机提供 `plan_action(view,difficulty,rng)`。定时推进覆盖恰到截止时归位、空钩、弃矿、并列以及独立盘面。
- [x] **房间与协议**。在 `server/app/gold_miner_timing.py` 管理单调时钟，注册 `competition_rules.py`、`room_manager.py`、`ws.py` 和战绩代码。跑隔离 WS 验证不同席位、保座、恢复、旧消息、重复动作和同房续开。
- [x] **Expo 界面**。在 `app/src/screens/GoldMinerScreen.tsx` 及矿井组件实现对局，接游戏目录、房间、历史、深链与返回双路径。事件更新按局和版本保护，前台/重连后从当前轨迹绘制。完成类型检查和改动范围 lint。
- [x] **端到端**。完成固定种子的人机跑分，Playwright 检查新房、双人、小屏、键盘、重连、战绩与续开，逐项回填协议和测试矩阵。
- [ ] **设备实测**。在 Android 真机补测安全区、触控和高延迟网络，记录手感与角差。
