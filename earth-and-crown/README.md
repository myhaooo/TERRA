# 泰拉：帝国时代

正式显示名为《泰拉：帝国时代》。稳定回退点为 T098（v0.1.97），交接时工作树含尚未验收的 T099。后续进度请看工程同级的 `PROGRESS.md` 和最新交接记录。历史资料沿用旧文件名，工程目录与旧存档键保持兼容。

## 运行和恢复

正式离线文件为 `dist/泰拉：帝国时代.html`。执行 `npm run build` 生成文件，也可直接打开交接包的 `play/T098/泰拉：帝国时代.html`。浏览器需启用脚本。若本机文件预览不运行脚本，在解压目录执行 `python -m http.server 8080 --bind 127.0.0.1`，在浏览器打开本机 8080 端口并选择 HTML。换浏览器、设备、端口或版本前，在「战役存档」导出 JSON，新页面用导入恢复。浏览器本地副本依赖来源和本机存储。

工程包自带运行所需数据。开发使用 Node.js 24、npm，在 earth-and-crown 目录执行 `npm ci`，再执行 `npm run dev`。用 `npm run build` 生成 dist 下的单文件。源码比对和校验需将交接包中的 V7 原始资料解压成同级「大地与冠冕_开发预备包」目录，保持中文目录名。Python 3.10+，浏览器检查使用 Playwright、Chromium 和 Pillow，本次环境中 Chromium 在 /usr/bin/chromium。回退时解压对应快照到独立目录，并保留旧档原件。

## T098 试玩

在「战役存档」中分别导入 `KJE-14.json`、`RIM-8.json`、`COL-14.json`，可体验雪崩后保通、矿道分流和医院电网决策。开局存档与操作提示在交接包的 `play/T098/`。

## T087 试玩

从「战役存档」导入 URS-36.json，打开「经济」的「事件与决策」，比较六回合侦察和十二回合运输，点「定位 奥廖尔」回到地图。LEI-40.json 备有真实民工工时和一批待安置居民。选择乙案后需等十八回合，也可直接载入 LEI-57.json 推进一回合，检查草场恢复。

本批回归用 `node --test --test-name-pattern='T086|T087' stories.test.mjs campaign-chain.test.mjs haul.test.mjs`。构建后分别运行 `python -B domain_ui.py T086` 和 `python -B domain_ui.py T087`。V5 复核命令、受控条件、已知限制和回退说明见同级目录的 PLAYTEST_T087.md 和 DOT_V5.md。

## T086 试玩

导入 GAU-38.json，进入经济的事件与决策，查看两种矿运方案。GAU-39.json 可直接继续运输并签收。导入 LEI-20.json 可核对中继塔断联和临时接线。测试步骤与当前进度见同级交接目录的 PLAYTEST_T087.md 和 PROGRESS.md。更早的样例在对应历史交接包中。

## T085 试玩

从「战役存档」导入根目录的样例。GAU-6 在「经济」的「事件与决策」选择兰斯，比较驮运和侦察。GAU-162 推进一回合后查看评定。LEI-1096 在「历史与海岸」检查旧名、权属和挂账。原局可从四国战争的存档窗口另存并进入现代。独立现代开局不会读取旧战史。

复测用 `node --test review.test.mjs inheritance.test.mjs stories.test.mjs` 和 `npm test`。构建后逐项执行 `python -B domain_ui.py T085`，更换卡号可检查 T081 至 T084。条件设置、实测范围和已知限制见包内 PLAYTEST_T085.md。

## T080 试玩

在「战役存档」导入试玩包根目录的 URS-12.json 或 URS-13.json，再点「经济」，选择切尔诺伯格和「事件与决策」。前一份从预警开始，推进一段后可以花 8 工业停机。后一份在跨月后中断，恢复、选择疏散、再处置三段即可回到普通回合。详细步骤见试玩说明.txt。

从新游戏重现时选择泰拉大陆、乌萨斯、种子 1。开局在 URS01、URS03、URS05 分别排产民用加工。第 5 回合选切尔诺伯格，在事件面板分离核心。第 12 回合预警生效，普通军令冻结。每段 6 小时，第三段跨入 1097 年，正常结算一次 12 月收支。中断后可从「战役存档」保存副本或导出。伊比利亚开局的「历史与海岸」面板可查看试航条件。

本轮验收在工程目录执行 `node --test crisis.test.mjs`、`npm run build` 与 `python -B domain_ui.py T080`。全量测试用 `npm test`。回退到 T079 时请把回退点中的压缩包解至单独目录，使用旧版存档。完整测试记录见 PLAYTEST_T080.md。

## T056 试玩

在「战役存档」导入 golden/T056 下的存档，打开「经济」并选择「事件与决策」。两份均由 1029 剧本种子 1 的实盘推进生成。

- VIC-32 选择多佛 V5。开局已改善对莱塔尼亚的关系。A06.A 提交宣战与借道，分别在第 33、38 回合复核。A18.A 发放的民车证在本国参战时失效。
- 重新导入 VIC-32，选择 A06.B。第 38 回合军需从预留转在途。第 54 回合在「双边外交」选择莱塔尼亚核验签收。已出发的货物可在协议到期后抵达。
- GAU-162 选择林贡斯 G1，当回合选择 A10.B，指定经 G22 或 G21 迁出，抵达后办理安置。

## T055 试玩

游戏入口在交接包根目录。打开「战役存档」导入 golden/T055 中的 JSON，点击「经济」，选林茨 L2，在事务菜单里选「事件与决策」。两份存档都从 1029 莱塔尼亚开局逐回合推进，种子为 1。

- LEI-25.json 用于查看 A05 预计结果。首项在缺少可见敌军时改为民用预警，消耗零能源。
- LEI-98.json 用于 A37。首都仓满时选择会受限。改选林茨，再点「储存三能源」。在「特色兵种与塔网」可见 T5 与 T7 之间的连线暂停，最大连续七座。导出后重新导入，推进至第 115 回合应恢复八座。

在「经济」的同一菜单中，可查看国策、外交、编制、军令、补给和军官。带有「仅供预览」提示的事件选项须等相应领域接入。原表共 172 个一次性事件，当前定向载入 11 条供窗口和操作联测。战役 AI、后续章节、真实设备性能仍待后续验收。

## 科研与研究槽

战役中点「经济」，选择「科研与研究槽」。先选槽位，再从课题菜单或科技依赖图选择目标。暂停保留槽位。换题保留原进度的 90% 并向下取整，每月首次免费，之后暂定每次 1.00 资金。可在「实验室与科研记录」查看产地、结余、换题和完成记录。

1029 高卢可在林贡斯 G1 的「工厂排产」勾选「课题协作」并确认，再选 T02 分层采掘。第 7 回合看到 6.18 点，推进至第 8 回合后研究进度为 8 / 18，余 0.18 点。点数由有电实验室按槽号自动分配。1096 乌萨斯可并行研究 T04 和 T12，再研 T16 增至六槽。已掌握的开局科技按剧本基准计算，新完成科技从结算时生效。

## 经济里程碑

开始战役后，地图选择己方城市，点击「经济」。从下拉菜单查看人口、生产、财政、价格、贸易、建设和科研。军需 → 城市账本可查库存预留、追溯流量及岗位。六回合结算一次。首次试用可导入 golden/T036 两份存档，详细步骤见该目录 README。另附的矿石贸易演示使用授权测试战役。

生产在「工厂排产」勾选配方并确认。建造前先排产民用加工，钢和木材要在本地仓，手头不足时可调运或生产。工时按队列于月末分配。诊所需在「采集与诊疗」启用。初始超容的仓库保留原库存，腾出空间后才能继续签收。

## 当前可以操作

- 1029 高卢开局，军需仓预留 12，锁定后进入运输调度发运。可逐回合前进，到站签收。同城发放记入领取单位，跨城调拨在目的仓签收后入库。
- 1096 乌萨斯开局，军需 → 运输调度 → 新建调拨。从圣骏堡调往图利斯卡亚，选铁路优先，观察装车、行车、卸车和签收。
- 1029 莱塔尼亚开局，选择军需 → 运输调度 → 行城迁移 → 林茨。可改随行比例，准备期间可取消。启动后按格耗能。固定仓站和留守人口与城体分开。新建调拨可选旧址或追随城体。

## 工程索引与契约

|入口|职责与依赖|覆盖|
|---|---|---|
|main.ts、scenario.ts、paint.ts、fields.ts|地图、按 map 与地点 id 索引、仓库和迁移投影。placeId 用于跨期映射|T001–T012|
|definitions.ts、check-data.mjs、prepare.py|读原 V7，校验开局与引用，重建派生地图数据。站点、城市按 isCity 区分|资料接入|
|turns.ts、warehouse.mjs、vendor/dot/commands.mjs、ledger.mjs|一份回合序列和事务账本。每一申请带战役、阵营、回合、版本、幂等键。预留、锁定、撤回及发运共用回执|T005–T007、T016 起|
|saves.ts、stock-panel.ts|另存副本、读回校验、同战役回退。v1 军需日志或战役按原指令重放，v2 增加运输状态核对，读档不直接相信余额|T007、T016|
|routes.mjs、directions.ts、transit.mjs|静态陆路、地表、通行范围与期限。开局前公函和边检为地图演练|T013–T015|
|freight.mjs、traffic.mjs、sea.mjs、freight-panel.ts|单仓预留发运、城市调拨、双方共用路段、装卸与签收。海路按实际日历天数计|T016–T019|
|relocation.mjs|迁城计划、居民设备清单、逐格燃料、旧址保留与到站转寄。读取 moves.json、traffic.json 和权威账本|T020–T021|
|weather.mjs、geography.mjs、golden/T023|天气、供暖、路网统计与回放|T022–023|
|civic.mjs、labor.mjs、people.mjs|城仓、岗位、迁移和月末增长|T024–026|
|production.mjs、finance.mjs、market.mjs、trade.mjs|物资、工时、收支与合同|T027–031|
|construction.mjs、roads.mjs、towns.mjs|施工、增量路网与运行期城市|T032–035|
|economy.mjs、economy-panel.mjs、milestone.mjs|结算入口、账本界面与六个月对照|T036|
|research.mjs、research-panel.mjs、research.test.mjs|通用课题、研究槽、科研工作量与回放|T037|
|purchase.mjs、council.mjs、policy.mjs、focus.mjs|本国课题、采购、议会与政策|T038–041|
|foreign.mjs、bargain.mjs、war.mjs|条约、谈判、交战和停战|T042–044|
|forces.mjs、maneuver.mjs、combat.mjs、logistics.mjs、aviation.mjs|编制、行军、交战、领用、收治、工事与航次|T045–049|
|towers.mjs、officers.mjs|条件专长、军官任免与成长|T050–051|
|events.mjs、decisions.mjs、tower-grid.mjs、tower-actions.mjs|事件检查、选择结算、塔网连线、操作证据|T052–055|

库存、能源、数量、人口均用整数。道路每回合计重量，军需车单批最多 12，速度 6 格，轨道 15 格。行城每回合最多 2 格，启动费与每 6 格块预付的 1 能源独立记账。交易只从 orders 提交，库存展示只读。跨系统新增内容先检查地图、归属、稳定 ID 和权限。受控测试副本中的临时许可不写入开局数据。

## 测试与交接

`npm test` 运行 Node 行为和原始数据校验。`python playtest.py T016 T017 T018 T019 T020 T021` 可选卡测试，请指定对应卡号，授权演示需使用独立测试页面。另有 smoke.py、warehouse_smoke.py、restart_smoke.py、fixture_smoke.py、benchmark.py。用 `python upgrade_smoke.py 旧版HTML路径` 核对 v0.1.14 实档升级。经济里程碑还包括 python economy_fixture.py T035、node milestone.mjs 与 python economic_golden.py。范围和证据见同包 PLAYTEST_T036.md。

天气和地理档案入口在地图界面。weather.mjs 处理灾害、供暖及季节，geography.mjs 统计两图路网，地图存档与回放步骤见 golden/T023。科研测试用 node --test research.test.mjs 和 python -B playtest.py T037。外交定向检查用 `node --test foreign-events.test.mjs` 和 `python -B domain_ui.py T056`。下一卡 T081。最新版补充总指令随包保存，地方治理、政权变化、历史记忆、新闻、AI、百科与编辑器按原依赖排期。
