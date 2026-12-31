# 《泰拉：帝国时代》项目交接文档（T123–T137 续接指南）

> 本文档面向接手本仓库并完成剩余 **T123–T137（共 15 张卡）** 的下一位 AI 协作者。完成后请向主仓库 `myhaooo/TERRA` 的 `main` 分支提交 **Pull Request**。

## 1. 交接概览与当前基线

| 项目字段 | 当前状态 |
| --- | --- |
| 项目名称 | 《泰拉：帝国时代》（原工程目录 `earth-and-crown/`） |
| GitHub 仓库 | https://github.com/myhaooo/TERRA |
| 基准分支 | `main`（合入本 PR 后） / 开发分支 `feat/t121-t137-completion` |
| 当前版本 | `v0.1.121`（最新已验收卡片：**T122**） |
| 总体进度 | **122 / 137** 已完成并独立提交，剩余 **15 张卡（T123–T137）** |
| T121 提交 | `0bd834b` (`T121: complete battlefield and supply AI (v0.1.120)`) |
| T122 提交 | `8815142` (`T122: complete map interaction and tablet adaptation (v0.1.121)`) |
| 里程碑 Tag | `M4-T112` (`97ba399`)、`M5-T117` (`2412741`) |
| 下一待做卡片 | **T123（国家面板与战史）** |

### 接手后必读入口（按顺序）

1. `00_先读我_Gemini交接说明.txt`（项目总说明与交接约定）
2. `PROGRESS.md`（从 T001 到 T122 的完整验收记录与基线）
3. `handoff/02_任务索引.md`、`handoff/03_工程地图与操作.md`、`handoff/04_需求与验收边界.md`
4. `handoff/39张任务移交表.csv`（T099–T137 全量清单与验收提醒）
5. `Dot_V8/00_最新入口_只先读此文件.txt`（Dot V8 增量台账边界）

## 2. Git 协作与 Pull Request 交付流程

请严格遵循以下分支与 PR 规范，确保每次变更可审计、可回退：

1. **拉取最新基准并创建工作分支**：
   - 从 `myhaooo/TERRA` 的最新 `main` 分支（合入 T121–T122 后）或你的 Fork 同步 `main` 后切出新分支，例如：`feat/t123-t137-completion`（也可按阶段拆分为多个顺序 PR，但须保持卡片顺序连续）。
2. **逐卡独立提交**：
   - 每完成一张卡的代码、独立验证（`evidence/Txxx-run01/`）及 `PROGRESS.md` / `CHANGELOG.md` / `package.json` 版本号更新后，立即做一次独立 commit，延续既有提交格式，例如：`T123: complete nation panels and war history (v0.1.122)`。
   - 每 3–5 张卡的关键里程碑（如 `T123`、`T126`、`T130`、`T134`、`T137`）保留里程碑说明与可玩构建。
   - 严禁执行 `git clean`、`git reset --hard` 或改写已有历史提交。
3. **提交 Pull Request 到 `myhaooo/TERRA` (`main`)**：
   - 完成 `T123–T137`（或约定的阶段范围）并自检工作区无未跟踪垃圾文件后，向 `https://github.com/myhaooo/TERRA` 的 `main` 分支发起 PR。
   - PR 描述必须包含：
     - **逐卡完成状态表**（每张卡的 commit、版本号、对应 `evidence/Txxx-run01/` 证据路径）；
     - **测试与构建汇总**（`npm run check:data`、`npm test`、`npm run build`、`golden_smoke.py`、`economic_golden.py` 及专项回归结果）；
     - **本地阻塞项清单（`BLOCKED`）**（例如无物理 iPad 时的横竖屏真机触控项，须如实标明，严禁伪造通过）。

## 3. 已完成进度速览（T099–T122，无需返工）

以下卡片均已完成开发、独立验证与提交：

| 范围 | Commit / Tag | 完成内容与版本 |
| --- | --- | --- |
| 基线与 M0 | `66181f5`、`6a8c00b` | T098 原始基线（`v0.1.97`）+ Windows Chrome / `npm.cmd` / UTF-8 跨平台适配 |
| T099–T102 | `4eca53d`..`09d7a08` | URS、KAZ、VIC、LEI（`v0.1.98`–`v0.1.101`，含 M2 里程碑） |
| T103–T107 | `5ebd039`..`749dfd4` | YEN、HIG、KZD、SIR、LAT（`v0.1.102`–`v0.1.106`，含 M3 里程碑） |
| T108–T112 | `34bcd4d`..`97ba399` (`M4-T112`) | IBR、RIM、SAR、MIN、SIE（`v0.1.107`–`v0.1.111`，含 M4 里程碑） |
| T113–T117 | `4d71017`..`2412741` (`M5-T117`) | BOL、COL、KJE、SAM、GAU（`v0.1.112`–`v0.1.116`，**全部 19 国事件收官**） |
| T118 | `89e0ef7` | 地方事务与军报（`v0.1.117`） |
| T119 | `d2e560d` | 发展与政治 AI（`v0.1.118`） |
| T120 | `368ba4c` | 外交与事件 AI（`v0.1.119`） |
| T121 | `0bd834b` | 战场与补给 AI（`v0.1.120`，`evidence/T121-run01/`） |
| T122 | `8815142` | 地图操作与平板适配（`v0.1.121`，`evidence/T122-run01/`；`Q13` 物理 iPad 真机项标为 `BLOCKED`） |

**T121–T122 最新回归基线**：

- **T121（`evidence/T121-run01/`）**：`ai-battle.test.mjs` 4/4 + `ai-battle-challenger.test.mjs` 8/8（12/12）、全量 `npm test` `854/854`、`npm run check:data`、`npm run build`、`golden_smoke.py`、`economic_golden.py` 全部通过；`1096` 整回合 AI 增量 `< 2 ms/turn`（冷态 `1.9184 ms/turn` / 热态 `0.9851 ms/turn`）。
- **T122（`evidence/T122-run01/`）**：`npm run build`、`domain_ui.py T122`（`T122 OK`，含 `1024x768`/`768x1024`/`390x844`/`1280x800` Playwright `has_touch=True` 触控模拟）、`smoke.py`、`golden_smoke.py`、`economic_golden.py`、`domain_ui.py T118`、`npm run check:data` 全部通过；单独运行 `ai-diplomacy + ai-battle + ai-battle-challenger` 17/17 通过（`full122.log` 并行 `npm test` 为 `852/854`，0 功能失败，仅 2 项受并行 CPU 争抢触发的 T120/T121 `< 2ms/turn` 计时告警）。
- **已知硬件阻塞项（`BLOCKED`）**：`Q13` 物理 iPad 真机测试（Safari/WebKit 多指缩放惯性、真实 iOS 软键盘 `visualViewport` 缩放、物理 Safari `localStorage` 与导出分享表、真机横竖屏拇指操作人体工学）因无物理 iPad 设备标为 `BLOCKED`，详见 `evidence/T122-run01/ipad_blocked.md`。

## 4. 剩余 15 张任务卡清单（T123–T137）

每张卡开始前，请先阅读对应原卡文件（`大地与冠冕_开发预备包/10_Codex开发指令/tasks/Txxx.md`），并可用 `python -B tools/receive.py --card T123` 查看卡面与依赖。

### 阶段 A（续）：国家面板（T123）

| 卡号 | 任务名称 | 核心范围与验收重点 | 建议代码入口 |
| --- | --- | --- | --- |
| T123 | 国家面板与战史 | 财政、外交、国策与历史面板整理；赤字追到订单、目标追到缺口；缺粮/失约/无权通行/战后继承各验一条；报刊与季度回顾只读已公开事实 | `departments.mjs`、`economy-panel.mjs`、`finance.mjs`、`review.mjs`、`history.mjs` |

### 阶段 B：性能、短局平衡与长局稳定（T124–T126）

| 卡号 | 任务名称 | 核心范围与验收重点 | 建议代码入口 |
| --- | --- | --- | --- |
| T124 | 性能抽样 | 分冷/热启动与两图测启动、平移、寻路、月末；只修最高成本一处并留前后数字；数据规模不缩水，复测 5 次对账同种子账本 | `benchmark.py`、`economy_benchmark.py`、`economy_ui_benchmark.py`、`warehouse.mjs` |
| T125 | 短局平衡 | 从 3 种子 72 回合开始分批跑 22 开局；统计赤字、补给中断、存续与分支偏好；先记录分布不先调参，禁止样本补零，复跑最差样本 | `warehouse.mjs`、`review.mjs`、`finance.mjs`、`scenario.ts` |
| T126 | 长局稳定与调优 | 延伸至 162/216/420 及更远检查点；同档可续、无强制终局；命中失衡先复现再单参调优；H01/H04/S01，966 与 4854 未实测须明标未测 | `warehouse.mjs`、`turns.ts`、`review.mjs`、`inheritance.mjs`、`saves.ts` |

### 阶段 C：军事编制、战舰产线与地方治理（T127–T134）

| 卡号 | 任务名称 | 核心范围与验收重点 | 建议代码入口 |
| --- | --- | --- | --- |
| T127 | 编制树与旧档 | 原部队映射唯一叶节点，展开指挥树与只读上级汇总；22 开局总人数及装备守恒；拒绝重复挂接，切换开局无残留 | `forces.mjs`、`officers.mjs`、`saves.ts`、`inheritance.mjs` |
| T128 | 合编与分兵 | 整编、脱离、调防预览与撤令；集团军与集群独立命令；满额拒绝再编（四军集团军+1、三集团军集群+1）、守军锁不可离开 | `forces.mjs`、`maneuver.mjs`、`logistics.mjs` |
| T129 | 将领席位 | 主官/参谋/后勤岗位，按作用域合并加成；单团 1 席、集团军最多 3 席、空席可用；同名技能取最大、伤退/换将/冷却与年代阵营校验 | `officers.mjs`、`towers.mjs`、`equipment.mjs`、`forces.mjs` |
| T130 | 补员运输 | 整团调动与补缺分离；先预占缺额再扣来源经真实线路抵达；调动不增员、断路改道；700/500 人样例、重复提交与通行过期 | `logistics.mjs`、`people.mjs`、`labor.mjs`、`freight.mjs`、`maneuver.mjs` |
| T131 | 战舰产线 | 船坞、科技、能源、装备接入造舰与改装；三种舰型可造（定义见 06）；进口不绕科技；缺动力舱、船坞被毁、读档退款 | `construction.mjs`、`production.mjs`、`research.mjs`、`purchase.mjs`、`trade.mjs` |
| T132 | 舰队与集群 | 舰队编成、路权、重载容量与分路会合；两舰可编队、两舰队可配属、第三支拒绝；分清海运/陆上行城/战舰；断能停驶与慢舰会合时点 | `sea.mjs`、`maneuver.mjs`、`traffic.mjs`、`freight.mjs` |
| T133 | 战线拥堵 | 接敌宽度与共用枢纽负荷，显示下一步代价；负荷翻倍符合倍率表；拆编不消除负荷；雪地、同盟军、轮换与三倍负荷实测 | `combat.mjs`、`maneuver.mjs`、`logistics.mjs`、`traffic.mjs` |
| T134 | 地方治理 | 地方政策、信任、人口迁移连接征兵/税收/科研；可调劳力 8000 三组算例；信任上下界、政策维护不足、无接收配额 | `towns.mjs`、`people.mjs`、`finance.mjs`、`labor.mjs`、`council.mjs` |

### 阶段 D：跨系统回归与终验交付（T135–T137）

| 卡号 | 任务名称 | 核心范围与验收重点 | 建议代码入口 |
| --- | --- | --- | --- |
| T135 | 跨系统回归 | 封锁进口、损失补员、工业转岗、外交解禁与边贸恢复；AI 改道/分兵；同种子加载两次一致；V6 存档不重生城市人口 | `inheritance.mjs`、`review.mjs`、`trade.mjs`、`logistics.mjs`、`saves.ts` |
| T136 | 兼容性和完整性闸门 | 盘点 137 张卡证据与旧功能；悬空 ID/未知操作/未通过必需卡列为阻塞；旧档损坏恢复与人口货量核对 | `check-data.mjs`、`saves.ts`、`offline.mjs`、`upgrade_smoke.py`、`golden_smoke.py` |
| T137 | 统一入口与总验收 | 合并功能入口与回退开关；双图全路径实测（开局→账本→运输→战斗→事件→季度评议→存读档）；G/E/P/M/H/S 全套与 162→163、216→217 演示 | `main.ts`、`offline.mjs`、`index.html`、`package.json`、`review.mjs` |

## 5. 开发环境与常用验证命令

- **技术栈**：Node.js 24+（ESM `.mjs` + TypeScript）、Vite 7、Canvas 2D，离线单文件构建位于 `earth-and-crown/dist/`。
- **浏览器测试环境**：Python 3.12+（推荐设 `PYTHONUTF8=1`）+ `playwright` + `Pillow` + Chrome/Chromium（`M0` 提交 `6a8c00b` 已兼容 Windows 本机 Chrome 与 Linux `/usr/bin/chromium`）。

```bash
# 1. 安装前端与测试依赖（首次拉取仓库后）
cd earth-and-crown
npm ci

# 2. 查卡与核对交接清单（在仓库根目录执行）
python -B tools/receive.py --card T123

# 3. 常规构建与测试（在 earth-and-crown/ 目录执行）
npm run check:data
npm test
npm run build
python golden_smoke.py
python economic_golden.py
```

## 6. 硬性验收红线（必须遵守）

1. **严禁跳卡与造假**：按 `T123 → T137` 顺序推进；每张卡在独立新目录（如 `evidence/T123-run01/`）跑完整验证，严禁跨 run 拼接日志或修改历史 JSON 报告。
2. **保护只读基线**：严禁修改或覆盖 `checkpoints/`、`大地与冠冕_开发预备包/` 以及已完成卡片的历史证据目录。
3. **兼容性与台账**：保留 1029 / 1096 双剧本、旧存档、原有 ID/别名及《泰拉：帝国时代》显示名；同步更新 `PROGRESS.md`、`CHANGELOG.md` 与 Dot V8 增量台账，不把未绑定扩展候选（如 505 条扩展事件、200 座新增移动城）标为已实现。
4. **真机与硬件限制如实标注**：严禁用静态检查、受控夹具或桌面模拟器冒充物理真机或长局验收；若执行环境无物理 iPad，凡需物理 iPad 横竖屏真机触控的门槛，必须在最终验收台账与 PR 说明中明确标注为 `BLOCKED`（待真机补测）。
