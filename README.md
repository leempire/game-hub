# GameHub 小游戏平台

手机小游戏平台：注册登录与管理员后台、房间制多人联机（断线重连）、人机对战、历史战绩、游戏规则帮助、好友与文字私聊、好友房间邀请。
游戏（35 个）：**五子棋**、**中国象棋**、**重力四子棋**、**终极井字棋**、**翻转棋**、**海战棋**、**点格棋**、**军棋（明棋/暗棋）**、**藏色对决**、**浮岛兽团**（以上 2 人对战）、**扫雷（1-4 人同盘竞速）**、**飞行棋（2-4 人派对）**、**2048 竞速（1-4 人各自独立盘）**、**俄罗斯方块对战（1-4 人各自独立盘）**、**UNO 卡牌（2-4 人回合制）**、**斗地主（3 人叫分）**、**掼蛋（4 人组队升级）**、**精神衰弱（2–4 人记忆配对）**、**果篮抢铃（2–6 席，经典版或简化版）**、**谁是卧底（4–9 人文字推理）**、**海龟汤（1–8 人 AI 主持合作推理）**、**深空休眠（2-6 人实时合作塔防）**、**深渊回声（1–4 人合作生存）**、**风穗原野（1–6 人联机 3D 增量经营）**、**蜘蛛纸牌（1–4 人各自接龙，支持横屏全屏）**、**潮汐鱼群（1–4 人同图吃鱼竞速）**、**潮汐灯塔（单人放置经营）**、**数衍（单人增量经营）**、**岬湾航线（单人横屏 3D 驾驶）**、**雾岭行记（独行或 1–6 人结伴，横屏 3D 徒步摄影）**、**沪上纸翼（单人横屏 3D 纸飞机）**、**奇面剧场（单人横屏扑克构筑）**、**野境追踪（单人横屏 3D 动物探索）**、**矿脉竞速（1–3 席，同井抢矿）**、**星陨峡谷（1 人起，自由组队推塔或争夺灵脉）**。
支持添加人机的游戏有五子棋、藏色对决、浮岛兽团、翻转棋、海战棋、点格棋、飞行棋、中国象棋、重力四子棋、终极井字棋、UNO、斗地主、掼蛋、军棋、深空休眠、果篮抢铃、矿脉竞速、星陨峡谷和谁是卧底。谁是卧底的人机使用在线大模型并消耗房主 AI 积分，其余使用服务端本地算法。[玩法与人数](docs/游戏设计/README.md)
深渊回声支持增量同步与密集战斗批绘制；潮汐鱼群使用 12 种透明鱼贴图，按体型呈现不同鱼种，绿圈标识可吞食目标、红圈提示危险。

- [游戏库](docs/使用指南.md#快速找到游戏) 可按人数、分类和玩法筛选。支持拼音首字母搜索、星标收藏和最近玩过。
- [沪上纸翼](docs/使用指南.md#沪上纸翼) 从外滩放飞纸飞机，逆着江风穿环，或在陆家嘴上空收一张明信片。
- [奇面剧场](docs/使用指南.md#奇面剧场) 组扑克、换戏面、点脚灯，带着六个剧团之一挑战十八场演出。
- [安卓游戏资源](docs/使用指南.md#安卓游戏资源) 首次进入按需下载。安装新版保留已下载文件，只补齐变化的内容。
- [风穗原野](docs/使用指南.md#风穗原野) 在一片山谷里驾驶收获车，和朋友分头收割、改良农机，合力让五座磨坊重新转起来。
- [野境追踪](docs/使用指南.md#野境追踪) 化身灰狼，循着风向与足迹追踪三种猎物。发现六处巢穴，给失散的族群备粮过冬。
- [雾岭行记](docs/使用指南.md#雾岭行记) 从松湖、喀纳斯、羊卓雍措、漓江、武陵源和鸣沙山月牙泉任选一处出发。可独自观测动物，也可以与朋友一起徒步、游泳、登顶或摆姿势合影。收队后从历史战绩打开同行相册。
- [岬湾航线](docs/使用指南.md#岬湾航线) 可横屏驾驶双机巡航艇，穿过航标、接送旅客、雾中搜救，或在日落时自由探索。支持驾驶舱、船尾和俯视三种视角。
- [数衍](docs/使用指南.md#数衍) 从第一个比特开始构建生产线，沿着物品图鉴读完轨道城的故事。支持拖动滑条或输入精确数量，独立调节音乐和音效。账号存档可在手机和电脑之间接续，离线最多积累 24 小时。
- [浮岛兽团](docs/使用指南.md#浮岛兽团) 是双人宠物自走棋。和朋友或三档人机对战，单路排好五只伙伴，利用站位触发召唤、接力和追击。航海日志可解锁称号与人机起航搭档。
- [藏色对决](docs/使用指南.md#藏色对决) 支持好友对战和三档人机。双方私下排好棋列，轮流报色，猜中越靠底的棋子，一次让对方丢掉的棋子越多。
- [星陨峡谷](docs/使用指南.md#星陨峡谷) 支持单人开局、不等队、十人以上和只读观战。七名英雄各有三项技能，按住摇杆时可施法、购买或锻造装备。

客户端一套代码三端运行：**安卓 APP / 手机浏览器 / PC 浏览器**（Expo React Native + react-native-web）。

## 协作开发

- 开发在 **`dev/<你的用户名>`** 分支上进行，测试通过后推上去，**联系维护者合并到 `main`**；
  `main` 只有维护者合并，请勿直接推。
- 合并前的测试要求、提交信息规范、**敏感信息红线**（这是公开仓库）见
  [`docs/协作开发.md`](docs/协作开发.md)。
- 远端 `main` 是**快照式提交**，不含开发历史 —— 克隆下来历史很浅是正常的。

## 地址与配置

仓库里**不存任何具体地址与口令**（这是公开仓库）。所有地址与密钥来自本机配置文件
`server/config/config.json`（**不进版本库**，模板见 `server/config/config.example.json`），
或环境变量覆盖：

| 环境变量 | 作用 |
|---|---|
| `PUBLIC_BASE` | 公网基址，如 `http://1.2.3.4:50541`（APK 下载链接、客户端 bundle 都用它） |
| `IP` | 只给主机/IP，端口取配置里的 `port` |
| `JWT_SECRET` | JWT 签名密钥；不设且配置为空时自动生成并持久化到 `server/config/jwt_secret.key` |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | 管理员账号；**密码给了就覆盖已存在账号**（改口令的正规入口） |
| `EXPO_PUBLIC_API_BASE` / `EXPO_PUBLIC_WS_BASE` | 客户端地址（`scripts/start.sh` 与 `bin/release-apk.sh` 会自动导出，一般不用手设） |

首次部署：`cp server/config/config.example.json server/config/config.json`，填好
`public_base` 与 `admin`，再 `scripts/start.sh`。

> 客户端地址是**打包期内联**的（expo 把 `EXPO_PUBLIC_*` 写进 bundle），所以改地址后
> 必须重启 web dev server 并重新打 APK —— 只改配置文件、不重启是没用的。

## 目录结构

```
game_hub/
├── CLAUDE.md          # 项目架构速览（维护前必读）
├── server/            # FastAPI 后端（端口 50541，SQLite）
│   ├── app/
│   │   ├── main.py / cfg.py / database.py / security.py   # 入口/配置/落库/鉴权
│   │   ├── room_manager.py + ws.py    # 房间生命周期 + WS 消息分发
│   │   ├── gomoku.py / minesweeper.py / reversi.py / battleship.py / dots.py / ludo.py / game2048.py   # 纯游戏引擎
│   │   ├── gomoku_ai.py / reversi_ai.py / battleship_ai.py / dots_ai.py                                # 人机 AI
│   │   └── routers/                   # auth / admin / rooms / app_update / history
│   ├── config/config.json   # 端口/JWT/管理员种子/版本号（与 app.json 双写）
│   ├── data/          # SQLite 库（users + game_records）+ app-release/（APK 托管）
│   └── test/          # pytest：引擎/AI/战绩单测 + WS 集成测试
├── app/               # Expo 前端（Web 端口 50540）
│   ├── src/           # screens/路由/socket/api/backGuard返回体系/help帮助/icons矢量图标
│   ├── assets/svg/    # 图标矢量源稿（bin/render_icons.py 渲染 PNG）
│   └── android/       # prebuild 生成的原生工程（gitignore）
├── bin/               # release-apk.sh 一键发版；render_icons.py 图标渲染
├── test/              # 浏览器 E2E（Playwright）+ visual_audit.py 视觉审计
└── docs/              # 接口协议.md（REST+WS 契约）/ 使用指南.md / design/图标草稿
```

## 快速启动

```bash
# 在仓库根准备后端虚拟环境
python3 -m venv server/.venv
server/.venv/bin/python -m pip install -r server/requirements.txt

# 安装前端依赖（用 lockfile 里的确切版本）
(cd app && npm ci)

# 启动前后端（对外服务；web 默认生产模式 bundle，手机浏览器玩家连的就是它）
bash scripts/start.sh

# 只调试前端热更新时才单独起 Metro（开发模式）
(cd app && npm run web)    # expo start --web --port 50540

# 前端原生开发（Expo Go 扫码）
(cd app && npm start)
```

改地址只改一处：`server/config/config.json` 的 `public_base`（或环境变量 `PUBLIC_BASE` / `IP`）。
前端 `app/src/config.ts` 只是读取构建期注入的 `EXPO_PUBLIC_API_BASE`，**不用手改**；
`scripts/start.sh` 起 web 前会自动从上面那处推导并导出，`bin/release-apk.sh` 打 APK 时同理
（取不到地址会直接报错中止，不会打出指向 localhost 的包）。

## 发版 APK

```bash
bash bin/release-apk.sh <版本号>   # 如 1.3.0，versionCode 自动 +1
```

脚本自动双写版本号，执行 prebuild 和 Gradle 打包，将媒体发布到 `server/data/game-packs`，
验证清单和实际文件后把 APK 拷贝到
`server/data/app-release/gamehub-latest.apk` → curl 校验 `/api/app/version`。
**发版后需重启后端**（配置 import 时加载）。用户在手机浏览器点「下载 APP」，或在 APP 内「检查更新」即可拿到新包。

## 测试

首次准备测试环境（从仓库根执行；后续测试使用这里激活的虚拟环境）：

```bash
server/.venv/bin/python -m pip install -r server/requirements-dev.txt
server/.venv/bin/python -m playwright install chromium
source server/.venv/bin/activate
```

```bash
# 后端单测（引擎/AI/战绩/WS 协议）
(cd server && python -m pytest test/ -q)
(cd server && python test/test_ws_game.py)      # 脚本式：真实后端对局/断线重连（需后端已启动）

# 浏览器 E2E（需启动 Web，未标注独立后端的脚本还需启动后端）
python test/e2e_web_game.py           # 双人五子棋 11 步（含断线重连）
python test/e2e_mine_smoke.py         # 扫雷竞技淘汰+排名 12 步
python test/e2e_reversi_smoke.py      # 翻转棋 8 步（翻转/非法着/认输终局）
python test/e2e_battleship_smoke.py   # 海战棋 9 步（布阵→开战→开炮→认输）
python test/e2e_bot_smoke.py          # 人机 8 步（加人机→自动准备→开始→bot 应招）
python test/e2e_back_behavior.py      # 返回行为 7 步（双击退出/关弹窗/对局确认）
python test/e2e_history_smoke.py      # 历史战绩 7 步（认输落库→我的→历史列表）
python test/e2e_dots_smoke.py         # 点格棋 8 步（画边/回合移交/认输终局）
python test/e2e_ludo_smoke.py         # 飞行棋 6 步（掷骰广播/认输弃权/排名结算）
python test/e2e_2048_smoke.py         # 2048 竞速 12 步（同种子/各自走子/认输只结束自己/单人开局）
python test/e2e_luzhanqi_smoke.py     # 军棋 20 步（明棋/暗棋选择→布阵→走子→认输；暗棋下对手只画牌背）
python test/e2e_spider_smoke.py       # 蜘蛛纸牌：独立测试库，双端竖屏操作、刷新、退出、通关和战绩
python test/e2e_uttt_smoke.py         # 终极井字棋：独立测试库，双端预览确认/指派/自由选盘/三连/战绩/三档人机
python test/e2e_undercover_smoke.py   # 谁是卧底：四人联机、角色配置、白板词卡、投票和续开（独立后端和测试库）
python test/run_e2e_isolated.py e2e_guandan_smoke  # 掼蛋：四席联机与四种视口（独立后端和测试库）
python test/visual_audit.py           # 视觉审计 + 浏览器专属 API 静态扫描
```

完整的脚本清单、每一步断言与发布前自检顺序见
[docs/测试矩阵.md](docs/测试矩阵.md)。

## 文档

- [CLAUDE.md](CLAUDE.md) —— 跨游戏通用约定、关键机制、常用命令、已知坑（维护必读）
- [docs/游戏设计/](docs/游戏设计/README.md) —— 游戏索引与跨游戏设计规范；每款游戏的规则、数值与踩坑在 `docs/游戏设计/<游戏中文名>/`
- [docs/测试矩阵.md](docs/测试矩阵.md) —— 单测 / E2E / 发布前自检
- [docs/接口协议.md](docs/接口协议.md) —— REST/WebSocket 全量契约
- [docs/使用指南.md](docs/使用指南.md) —— 玩家与管理员使用手册

AI 游戏接入与积分维护见 [AI接入与积分](docs/AI接入与积分.md)。谁是卧底支持 AI 人机，积分由管理员设置；纯真人和本地算法人机无需 AI 积分。

新增[海龟汤](docs/游戏设计/海龟汤/设计.md)：1–8 人合作、AI 主持、三批 23 道公开题随机抽取，按全体成员的账号记录排除已玩汤底；开局需房主至少 100 AI 积分。
