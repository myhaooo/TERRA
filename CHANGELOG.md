# 《大地与冠冕》工程变更

## v0.1.5 · T006

- 按 Dot v3.1 接入单仓预留。在 `vendor/dot` 内只复用指令与账本相关代码，沿用项目原时钟、随机算法和稳定 ID。共用一个账本，锁定只保留库存。保留 v0.1.4 的开局、浏览与档案入口。
- `content/v7/depots.json` 由 04/starts 与 02/places 核对。每方暂选一个法理和行政均归自己、无人占领的仓库。高卢依样例指定兰斯，其余取军需最多的合格城市，同量取首条。兰斯 12 份按 V7 的 A01 分成 8、2、2，其余数量在本仓预留。未触发事件，未发运。预留日志只记成功操作。
- `warehouse.mjs`、`stock-panel.ts` 及对应测试接入主工程。每回合仅一份待锁定指令，锁定后跨回合保留。浏览器本地键 `earth-and-crown:v7:latest-supply-exercise` 存最近一局有军需操作的日志，其他局首次成功操作会取代它。核对原始指令和回执后恢复演练。该记录不含地图视角、完整战役或其他系统。浏览器禁用本地存储时仅在内存运行。
- 交接优先读取最近 PROGRESS.md 和 Dot v3.1 的 00、011，按当前卡运行 card_route.py。旧版详情见 PROGRESS.md。回退使用 v0.1.4 工程包，无需删除浏览器数据。

## T007 · v0.1.6 · 通过

存档按 schemaVersion 1 和 contentVersion V7 分列。另存、导入导出、读回验证和同战役回退已接入，保留 v0.1.5 军需键只读。npm run build、python playtest.py T007 通过，覆盖提交前、预留后、锁定续局、旧档恢复、缺字段、ID 不符、写入中断和坏档。尚无完整事件选择与运输签收系统，未做 V5/V6 实档迁移。下一项 T008。 回退至 v0.1.5 工程快照。

## T008 · v0.1.7 · 通过

六角投影与反查。复用 Dot 奇行偏移格网，画布点击与反查统一。node --test map.test.mjs、浏览器 playtest.py T008 通过，核对两图尺寸、奇偶行、四角、水面、空白、末列。下一项 T009。 回退至 v0.1.6 工程快照。

## T009 · v0.1.8 · 通过

分块绘制、指针锚定和双指缩放。浏览器 playtest.py T009 同格三档通过，24/6/4 块，四角及全图通过。benchmark.py 测 Chromium 1280×800，构建版冷/热各 5 次中位 1360/838 ms，旧版 1164/764 ms。1/3/9 倍各 40 次同步绘制 P95 为 3.2/1.7/2.4 ms，非 GPU 呈现帧时。下一项 T010。 回退至 v0.1.7 工程快照。

## T010 · v0.1.9 · 通过

双图管辖与地形图层按可见区绘制，国界按多环奇偶规则填充。node --test map.test.mjs、playtest.py T010 通过，逐方驻地、萨尔贡内洞、海面及切回检查通过。相同画面允许 4/255 渲染差异，主权数据精确一致。下一项 T011。 回退至 v0.1.8 工程快照。

## T011 · v0.1.10 · 通过

检索覆盖 485/613 个地点，保留 isCity 子集与 ID，跨期专名优先于同名别称，缩放避让与侧栏行政显示已接入。map.test.mjs T011、浏览器 T011 别名与切图检查通过。下一项 T012。 回退至 v0.1.9 工程快照。

## T012 · v0.1.11 · 通过

四资源 0–9 图层、矿区及枢纽定位与产业仓储面板，按控制权展示并读取现有军需账本。map.test.mjs T012 按两图每种 3 格比对、水面与未测区、城市仓储及 playtest.py T012 通过。仅展示潜力和当前资料，无生产结算。下一项 T013。 回退至 v0.1.10 工程快照。

## T013 · v0.1.12 · 通过

接入 routing().plan 双向逐格陆路和路线面板。修复中断时下拉空白及类型错误。node --test --test-name-pattern=T013 map.test.mjs、npm exec tsc -- --noEmit、EAC_TEST_URL=http://localhost:5176/ python playtest.py T013 均通过。两图 859/1200 边，兰斯↔帕绍 49 格、分段高亮、自点零距离、断网返回 NO_PATH。封路界面待 T014。 回退至 v0.1.11 工程快照。

## T014 · v0.1.13 · 通过

routing().walk 逐格计费，七处咽喉与十处隘口双向管制。node --test --test-name-pattern=T014 map.test.mjs、npm exec tsc -- --noEmit、EAC_TEST_URL=http://localhost:5176/ python playtest.py T014 通过 G01/G02。兰斯→帕绍 49/110/176/不可达，凡尔登到帕绍徒步 89 点。开局前公函演练在凡尔登停驶、改道，累计 124 格，签收一件且拒绝重复签收。正式战役运单和仓库入账待 T016。下一项 T015。 回退至 v0.1.12 工程快照。

## T015 · v0.1.14 · 通过

transit.mjs 逐格检查实际管辖、地方边检、驻军和过境许可。修复 100% 平移位置重读及测试抢读。npm run build、npm test 24/24、python playtest.py T007–T015 全组、restart_smoke.py、warehouse_smoke.py、smoke.py 通过。两图浏览器进程重启、模拟触控横竖屏、视图与战役隔离已验。真机未测。按 2026-12-27 补充总指令进入 T016。 回退至 v0.1.13 工程快照。

## T016 · v0.1.15 · 通过

warehouse.mjs、freight.mjs、freight-panel.ts 接入单账本装车、暂停、签收及存档 v2 重放，v1 保留读取。npm run build、node --test --test-name-pattern=T016 freight.test.mjs、python playtest.py T016 通过。E01 21=9+12，G1→G18 第 8 回合 48/49 格读档后再走 1 格，重复收货拒绝。下一项 T017。 回退至 v0.1.14 工程快照。

## T017 · v0.1.16 · 通过

traffic.mjs 按实际路段双向共用容量，军需优先、同级按受理与批号排队；截停、恢复及改道计入撤出路程。npm run build、node --test freight.test.mjs 分组、python playtest.py T017 通过。B4 便道 12 拆四批，限流与断路用副本。实局 FR0740 民用受压、相向争用与读档验证。下一项 T018。 回退至 v0.1.15 工程快照。

## T018 · v0.1.17 · 通过

按原道路轨道等级、建筑和 T06 配置接入铁路换装与停轨。npm run build、node --test freight.test.mjs 分组、python playtest.py T018 通过。0/177 段、15 格、装卸各 1 回合、G05 双列相向 49%→50% 损毁读档及拒绝铺轨。未开放建设。下一项 T019。 回退至 v0.1.16 工程快照。

## T019 · v0.1.18 · 通过

sea.mjs 载入四条逐格水路、泊位、跨月航时、封港、特殊入口。npm test、npm run build、node --test --test-name-pattern=T019 freight.test.mjs、python playtest.py T019 与 python fixture_smoke.py 通过。正式局保持未获许可，授权副本从伊比利亚月中往返，跨月封港后重启恢复并只签一次。下一项 T020。 回退至 v0.1.17 工程快照。

## T020 · v0.1.19 · 通过

relocation.mjs 由原 A02 读启动成本，林茨按真实路径迁城并更新地图、库存和人口清单。npm run build、node --test --test-name-pattern=T020 freight.test.mjs、python playtest.py T020 通过。2+23+2 回合、12 能源；取消、封路、断能停靠、接驳读档及旧址停产通过。A02 事件触发器尚未接入。下一项 T021。 回退至 v0.1.18 工程快照。

## T021 · v0.1.20 · 通过

relocation.mjs、freight.mjs、main.ts 接入十条预设与九座现代行城申请、旧址和跟随转寄。现代仓站许可只在授权副本生效。npm run build、npm test 35/35 与资料校验通过。python playtest.py 分组 T007–T015、T016–T021 全过，smoke.py、warehouse_smoke.py、restart_smoke.py、upgrade_smoke.py、fixture_smoke.py 均通过。首轮锁定后列表隐藏已修复。iPad 真机、野外救援和后续事件未测。按最新版 TXT 停在 T021，下一项 T022 气候与灾害，T023 再留黄金存档。 回退至 v0.1.19 工程快照。

## T022 · v0.1.21 · 通过

weather.mjs 及 V7 气象配置接入三回合预警、逐格去重、运输封路、行城避险与月末供暖。npm run build、node --test campaign.test.mjs freight.test.mjs 13/13、python playtest.py T022 通过。行城能源守恒现同时核对供暖扣款。灾害模板、缺暖数值为可调设计值，未另加死亡率。下一项 T023。 回退至 v0.1.20 工程快照。

## T023 · v0.1.22 · 通过

geography.mjs、图层档案和视角存档、golden/T023 两份实局回放完成。两图 95,582 与 273,881 可走格，节点全连通，峰值 3.15/3.06 ms。npm run build、npm test 37/37、python golden_smoke.py、playtest.py T007 T013–T022、smoke.py、restart_smoke.py、fixture_smoke.py 通过，warehouse_smoke.py 触屏点击超时一次原样重跑通过。真机未测。下一项 T024。 回退至 v0.1.21 工程快照。

## T024 · v0.1.23 · 通过

prepare.py、civic.mjs、books-panel.ts 以同一本账开立城市仓储和百分之一资金国库，按操作追溯，可见合计剔除受限仓。node --test campaign.test.mjs freight.test.mjs 15/15（22 局 869 城、空仓、重复初始化、撤回），npm run build、python playtest.py T024 通过。切换已开局剧本须重新开局，测试已修正。未接生产。下一项 T025。 回退至 v0.1.22 工程快照。

## T025 · v0.1.24 · 通过

labor.mjs、mobilization.json、labor-panel.ts 接入七项岗位、5%/12% 累计上限、紧急动荡与征募登记/复员。22 局实际兵额按驻城军用优先，5 处非城市驻地及缺口用本国其他城市军用余量。训练按信任 50 的基础公式，仅登记人力，未组建战斗单位。node --test campaign.test.mjs 7/7、npm run build、python playtest.py T024 T025 通过，E03 转城部分随 T026 核验。下一项 T026。 回退至 v0.1.23 工程快照。

## T026 · v0.1.25

通过。people.mjs、economy.mjs、账本接入自然增长、迁徙及战损事件接口。月限暂用迁出城月初人数，住房初始 110%，工资按市场与基建估算。npm run build、node --test 定向 T020–022/T026 10/10、python playtest.py T026 T020 通过，独立副本验证断路跨月和重复签收。战斗端未接。下一项 T027。 回退至 v0.1.24 快照。

## T027 · v0.1.26

production.mjs 采集分工、口粮、停诊与感染压力通过。node --test 定向 T019/021/026/027、npm run build、python playtest.py T027 通过。每 500 诊疗暂用 1 医疗与 1 能源，实格 2/3 已取值，建矿门槛随 T033 接入。海运回归现核对月末收支及签收增量。下一项 T028。 回退至 v0.1.25 快照。

## T028 · v0.1.27

production.mjs 接九条配方、排产与停机原因，百万分之一余数；node --test 定向 T028 2/2、npm run build、python playtest.py T028 通过，核对半产、跨月重载、串联及预留。工业工时接施工待 T032。下一项 T029。 回退至 v0.1.26 快照。

## T029 · v0.1.28

finance.mjs 及月报通过。node --test 定向 T029 验 66 行 E04、按日征收、地方留存、借款与重复月结。npm run build、python playtest.py T029 通过。借款期限暂取六期，控制变更用隔离副本。下一项 T030。 回退至 v0.1.27 快照。

## T030 · v0.1.29

通过。market.mjs 供需分解、连通权重、月度平滑与报价。node --test 定向 T030、npm run build、python playtest.py T030、npm test 55/55 与资料校验通过。供暖回归已将采木入库独立核销。下一项 T031。 回退至 v0.1.28 快照。

## T031 · v0.1.30

通过。trade.mjs 接报价与同账本卖方仓、托管、共享运单、制裁退运、签收分账。node --test 定向 T031、npm run build、python playtest.py T031 通过。E02 30.58，真实 TR08 19.65，损失和保证金仅在隔离副本测试。原候选为公路贸易，外方收入按合同记账。下一项 T032。 回退至 v0.1.29 快照。

## T032 · v0.1.31

通过。construction.mjs 接工地勘址、预留、锁工、月结工时、取消和升级。node --test 定向 T032 及 freight/campaign，npm run build、python playtest.py T032 通过。URS03 遇灾后完好度 80%，扩建次月实际工时 6.4。材料取本地仓，可跨城运达后开工。下一项 T033。 回退至 v0.1.30 快照。

## T033 · v0.1.32

通过。接九类设施、真实地格与产出，fields.ts 回显建成等级。npm run build、python playtest.py T033 T032、node --test 定向 T027/028/033 5 项通过。对照验证粮 +3、诊疗 +500、科研工作量，科技解锁待 T037。下一项 T034。 回退至 v0.1.31 快照。

## T034 · v0.1.33

通过。roads.mjs、施工和调度接动态版本，原图独立。node --test 定向 T034、npm run build、python playtest.py T034 验 G4→G51 新路将 18 格 3 回合降到 9 格 2 回合，封路等待后读档复开，未对所有各级铁路/桥/站逐一浏览器验收。下一项 T035。 回退至 v0.1.32 快照。

## T035 · v0.1.34

通过。towns.mjs、地图索引、存档、迁移和住区。node --test 定向 T035、npm run build、python economy_fixture.py T035 通过。54 回合曾停在 65.999997 工时，修为跨月带余数。副本独立授予 T09 及物资，验证青柳埠 6000 人、预留实粮 1 与重启隔离，BLOCK +8000。正式剧本均未开局解锁 T09；1096 缺明确水源需后续供水接入。下一项 T036。 回退至 v0.1.33 快照。

## T036 · v0.1.35

通过经济里程碑。修复冬季诊疗供能顺序、演示重复加载。npm run build、npm test 64/64、node milestone.mjs、python trade_demo.py、economic_golden.py、golden_smoke.py 通过。TR04 仅在授权副本测试，连续与月末前读档至第 90 回合一致，签收后工厂 3 级，暂缓签收为 2 级。两图正式存档可用。稳定降至 15、月结界面峰值 121.5 毫秒、1096 供水和实机反馈待跟进。见 PLAYTEST_T036.md。下一项 T037，未开始。 回退至 v0.1.34 快照。

## T037 · v0.1.36

- 接入通用科技依赖、槽位、换题、暂停、加速、完成记录与实际设施前置。T16 上限六槽。沿用 T036 命令重放及存档键。
- 新完成科技可改变采矿、粉尘、工业消耗、设备生产及修复、建设、铁路吞吐、运费、关税、气象预警与研究速度。行城规模与军事等效果按后续系统接入。
- 测试与暂定口径见 PROGRESS.md 文末。T036_v0.1.35.zip 可供回退。

## T038 · v0.1.37

通过。research、purchase、equipment 与贸易、生产、财政接入 38 专研及 18 商品。暂按一件占供方装备一份，按当地价与商路托管。node --test --test-name-pattern=T038 domain.test.mjs 3/3、Vite 构建、python -B domain_ui.py T038 验 YEN63 热交换片签收装卸。一次性履带用隔离损伤测试；军团槽位待编制，未穷举所有物品消费者与易主。 下一卡 T039，可回退至 T037_v0.1.36.zip。

## T039 · v0.1.38

通过。council.mjs 沿用单一稳定和财政，新增月度点数、加权表决、季度席位。按最高感染压力、启用诊所覆盖及地方留存占比估算。node --test 定向 T039 验 29/30/44/45、季度重载与上限，构建和 python -B domain_ui.py T039 通过。政策受益随 T040。 下一卡 T040，可回退至 T038_v0.1.37.zip。

## T040 · v0.1.39

通过。policy.mjs 与劳动、工厂、税收、财政、贸易、感染联动，六类十二项。未耗点数按推行剩余时长线性折算，受益归属暂按明确的财权及工业转移。node --test 定向 T040、构建及 python -B domain_ui.py T040 验撤回、任期、替换与生产。风险和救护效果待消费者联测。 下一卡 T041，可回退至 T039_v0.1.38.zip。

## T041 · v0.1.40

通过。focus.mjs 接 114 节点。node --test 定向 T041 完成 19 国 38 路、互斥和重载，构建及 python -B domain_ui.py T041 通过。库存进首个可用仓，非实物单记，水待供水模块。 下一卡 T042，可回退至 T040_v0.1.39.zip。

## T042 · v0.1.41

通过。relations、foreign 与通行、贸易、军援衔接。按提交起算冷却，谈判期末重核关系。node --test 定向 T042 验 159 对、贸易、军通及禁运，实局 YEN63 援助 HIG 第 15 回合签收，构建与 python -B domain_ui.py T042 通过。驱逐、医疗违规与战损未全链路实测。 下一卡 T043，可回退至 T041_v0.1.40.zip。

## T043 · v0.1.42

通过。bargain.mjs 基于国别争议、真实援助运单和六回合三期。调停与让步暂用关系、担保、紧张加权。node --test 定向 T043 验重复加码、18 回合与读档，构建和 python -B domain_ui.py T043 验中期调停。未穷举第三方失约，P02 宣战授权随 T044。 下一卡 T044，可回退至 T042_v0.1.41.zip。

## T044 · v0.1.43

通过。war.mjs 接宣战依据、联约、停战区、和约赔偿与撤离。node --test 定向 T044 核对 P02、被动联约、局部停火和赔偿，构建与 python -B domain_ui.py T044 通过。移交以实际控制表为准，开局缺可直接复现的易主样本。 下一卡 T045，可回退至 T043_v0.1.42.zip。

## T045 · v0.1.44

通过。forces.mjs 从原驻地和唯一叶 ID 映射现役，领用材料、军用排产、训练和退役回库。node --test 定向 T045 以 22 组完整兵额核对（可见仓不含受限城市），构建及 python -B domain_ui.py T045 验 G4 工时与退役。进口套件与人员移交待后续联测。 下一卡 T046，可回退至 T044_v0.1.43.zip。

## T046 · v0.1.45

通过。maneuver.mjs 接实际地形、军令途经、限期集结、疲劳、遇敌停步、侦察和撤退。node --test 定向 T046 验 G4 至 T1、续档、同格、无权与断路，构建与 python -B domain_ui.py T046 通过。敌方暂按原驻军响应，长期 AI 待接。 下一卡 T047，可回退至 T045_v0.1.44.zip。

## T047 · v0.1.46

通过。combat.mjs 接合法视野、克制与反击、撤退、俘虏、按兵籍结伤亡。node --test 定向 T047 三项含 M01、被围、零血、射程与复员，构建和 python -B domain_ui.py T047 在 G4 至 T1 实战通过。掩体与卫勤后接。 下一卡 T048，可回退至 T046_v0.1.45.zip。

## T048 · v0.1.47

通过。logistics.mjs 按编制扣携行量、驻地领用与缺补惩罚，药品与军需共用实际运力，按兵籍属地收治，失散入队。T048 三项与 T017/T024/T045–048 定向回归、构建、python -B domain_ui.py T048 通过。按属地等待床位，未模拟逐格抬送。 下一卡 T049，可回退至 T047_v0.1.46.zip。

## T049 · v0.1.48

通过。原建造系统接六类城格工事，aviation.mjs 接 T13、航次、天气、观测、拦截和起降消耗。T049 定向两项，构建、python -B domain_ui.py T049 实建战壕 10%。飞行以现代编组补入机组的状态测试，未从零研发造机飞完整局。 下一卡 T050，可回退至 T048_v0.1.47.zip。

## T050 · v0.1.49

通过。towers.mjs 按 V7 九条塔线重建分量，19 项条件接地形、阶段与军令上下文。T050 定向 M02 双断得 3/2/1，雪地转平原，构建和 python -B domain_ui.py T050 实测 LEI 塔下射程。护送、岸灯、维修等后续领域当前仅条件样本。 下一卡 T051，可回退至 T049_v0.1.48.zip。

## T051 · v0.1.50

通过。officers.mjs 接 54 人、国策、交接、伤病、同类技能取大值与经验。定向 T051 三项含 22 开局与真实交战经验，跨年代以旧时期推进日期测试，T045–051 阶段回归、构建及 python -B domain_ui.py T051 通过。档案台词原表未启用，事件专长后续联测。 下一卡 T052，可回退至 T050_v0.1.49.zip。

## T052 · v0.1.51

通过。复用 Dot 日期与比较函数，events.mjs 接范围、阶段、前件、排序、缺失字段、过期和去重。T052 定向、构建及 python -B domain_ui.py T052 验 A01 只读预告及过期；B09 以危机字段测两端日期，尚未接核心城危机。 下一卡 T053，可回退至 T051_v0.1.50.zip。

## T053 · v0.1.52

通过。decisions.mjs 接选项预检、白名单、延迟队列与真实签收检查。沿用中断前 node --test 定向 T053 两项、vite build、离线打包及 python -B domain_ui.py T053 日志，核对 C09 三期、读档、末项拒绝、G1 至 G18 签收。A17 完整运输选项留给物流领域。 下一卡 T054，可回退至 T052_v0.1.51.zip。

## T054 · v0.1.53

通过。tower-actions.mjs 接六种操作、两类修复、临时接线和战损。施泰尔 L22 无独立库存，A12 从最近连通己城向所选东侧城市转运。node --test 定向 T054 七项通过，含受控战场、回滚、权限、重复提交、东撤 4 份签收、重放。npm run build 与 python -B domain_ui.py T054 验第 25 回合无目标预警；前线战损未从开局全程手推。 下一卡 T055，可回退至 T053_v0.1.52.zip。

## T055 · v0.1.54

通过。接 A37 冬储停线及 C02 民用预警、军用通信，修正延迟结算晚一回合。npm test 112/112、原表校验、构建、90 回合经济、双剧本旧档、T037 及 T052–055 浏览器复测通过。LEI 第 25/98 回合存档导出重载均通过。C02 使用受控战损场景，真实 iPad、完整战役和 Library 上传待验证，详见 PLAYTEST_T055.md。 下一卡 T056，可回退至 T054_v0.1.53.zip。

## T056 · v0.1.55

PASS。宣战、借道、援助、两路撤离、民车许可、局部停火。17 项本卡与 19 项定向回归通过，浏览器新旧档和 90 回合经济通过。配对月结峰值 72.8 ms，另一次 194.2 ms，详见 PLAYTEST_T056.md。A07.A 等 T075，iPad、Library 未确认。 下一卡 T057，可回退至 T055_v0.1.54.zip。

## T057 · v0.1.56

PASS。7 项定向本体断言通过。换俘、联防、公投、联席通行、保证、撤退进实际队列。G37 无居民，公投以合格本国城镇计数。历史条件用受控时点。A42.B 待 T067，B21.B 待 T058。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T058，可回退至 T056_v0.1.55.zip。

## T058 · v0.1.57

PASS。6 项定向本体断言通过。仲裁、米诺斯联防与撤军承认、援军洽商、改名与缓办。增援按第三方防务保证洽谈，不凭空生成军队。B22.A 整项待 T070。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T059，可回退至 T057_v0.1.56.zip。

## T059 · v0.1.58

PASS。6 项定向本体断言通过。核心停机、监督通商、试运表决、峰会改期、按到会名单授予医疗通行。B09 分段时钟待 T080。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T060，可回退至 T058_v0.1.57.zip。

## T060 · v0.1.59

PASS。3 项定向本体断言通过。清算重复税单、听审延后至期、双向驿站。B18.A 完整停矿待 T074，驿站按既有双向道路登记。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T061，可回退至 T059_v0.1.58.zip。

## T061 · v0.1.60

PASS。22 项定向本体断言通过。A01 军需分批预留，五处成对成本仅记一笔，A17 到货奖励和失控释放、民车救援、医疗承诺、山道联动。X07 的 A16.A、A39.A 用领域入口，A16.A 待 T075。含 T052–054 回归。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T062，可回退至 T060_v0.1.59.zip。

## T062 · v0.1.61

PASS。6 项定向本体断言通过。征粮复核、交付推迟、手稿与量床实际运输、道路运量调节。无时长的占车按一期六回合，整项 A34、A44、C08 待后续。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T063，可回退至 T061_v0.1.60.zip。

## T063 · v0.1.62

PASS。6 项定向本体断言通过。优先启运、实运矿石、驮队占用、护送、改道、陆路救援。C08.B 到货后工业信用入账一次，A48.B 待 T073。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T064，可回退至 T062_v0.1.61.zip。

## T064 · v0.1.63

PASS。2 项定向本体断言通过。贸易停运与补员暂停真实生效。修复 T062 引入的报价变量错误，T062、T063 快照补正并独立复跑各 4 项通过。T061 浏览器、贸易与货运回归通过。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T065，可回退至 T063_v0.1.62.zip。

## T065 · v0.1.64

PASS。10 项定向本体断言通过。接迁城、停靠、撤离、延后复工安置。X23 四档仅用受控城市配置实走 46 格，18/27/37/54 回合，8/12/18/25 能源。L2 事件按八成分两批、仅扣 12 能源。原档仍用原路线。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T066，可回退至 T064_v0.1.63.zip。

## T066 · v0.1.65

PASS。7 项定向本体断言通过。战舰修复、牵引改道、人员改派、分流与城体修复。A32.A、A34.A、D10.B 已重验。A23.A、A26.B 完整分支待后续。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T067，可回退至 T065_v0.1.64.zip。

## T067 · v0.1.66

PASS。6 项定向本体断言通过。停靠、南线牵引、分批返乡、迁移登记、复员及换俘床位。A42.B 已联验，A34.B 待 T076。V31 为医院，返乡按经停地和原籍核对。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T068，可回退至 T066_v0.1.65.zip。

## T068 · v0.1.67

PASS。1 项定向本体断言通过。B20.A 按有效城镇、粮食、实际征募额度动员两镇加入协防。历史字段使用受控场景。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T069，可回退至 T067_v0.1.66.zip。

## T069 · v0.1.68

PASS。6 项定向本体断言通过。道口容量、临时加运、侦察、清雪、限重和封闭进入交通调度。A11、A29 延迟操作在到期回合核验。轻车上限暂按两份。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T070，可回退至 T068_v0.1.67.zip。

## T070 · v0.1.69

PASS。6 项定向本体断言通过。限速、撤卡、备用道口、仲裁放行、封线和民用小径。C11.B 同一操作两次按顺序核 B2 与 B5，B22.A 整项通过。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T071，可回退至 T069_v0.1.68.zip。

## T071 · v0.1.70

PASS。8 项定向本体断言通过。让税、停工、城防与档案、工程队占用。A08、A23、A44 复测，A04、D10 待末项。地方工程队每支按 100 人。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T072，可回退至 T070_v0.1.69.zip。

## T072 · v0.1.71

PASS。6 项定向本体断言通过。农场、工坊、转移印版、仓储保护、劳工占用、拆解高塔。A26.B、A33.B 已联验；A39.B、A40.A 待末项。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T073，可回退至 T071_v0.1.70.zip。

## T073 · v0.1.72

PASS。6 项定向本体断言通过。临时救护床位、户籍复核、税率冻结、在建订单暂停、旧工场修复。A48.B 联验，多段迁移按下一调度点核对。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T074，可回退至 T072_v0.1.71.zip。

## T074 · v0.1.73

PASS。6 项定向本体断言通过。原籍、分享供暖、分期移交、停矿、分批口粮。B03.A、B18.A、D10.A 联验，移交按实控设施、间隔六回合处理。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T075，可回退至 T073_v0.1.72.zip。

## T075 · v0.1.74

PASS。8 项定向本体断言通过。民兵、护送、南调、视距、骑兵与守军。A07.A 宣战及两队南调、失败原子回滚和浏览器复测通过。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T076，可回退至 T074_v0.1.73.zip。

## T076 · v0.1.75

PASS。8 项定向本体断言通过。六项军令与侦察。A47.A、C04.B 实际行军回到集结地才加预备，A36.A 两路密函全签收才记情报。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T077，可回退至 T075_v0.1.74.zip。

## T077 · v0.1.76

PASS。6 项定向本体断言通过。防冻、分段撤退、雇守备、岸基搜救与当期减税、守仓、条件收复。B05 受控失地数据，不推断未观测驻军。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T078，可回退至 T076_v0.1.75.zip。

## T078 · v0.1.77

PASS。7 项定向本体断言通过。撤哨、SEA2 测绘、侦察占用、医疗许可。132 种操作各有唯一正式处理器；阶段回归 192 项、数据核验与构建通过。事件整体验收留给 T083–117。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T079，可回退至 T077_v0.1.76.zip。

## T079 · v0.1.78

PASS。7 项定向本体断言通过。13 组历史覆盖、20 项时代过滤、签约交接、174 格海岸正反变换及停航待改道。H02 受控继承分支与独立开局浏览器均通过，跨图继承留 T082。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T080，可回退至 T078_v0.1.77.zip。

## T080 · v0.1.79

PASS。局部危机 6×6 小时，四前件、中断恢复、跨月结算与停机归还余时。定向 6 项、全测 279/279、双剧本五档导入及 90 回合经济回放通过。同步月结峰值 94.9 ms，含绘制 130.2 ms。D11 用受控预警验证，真机 iPad 与远端 Library 未核实。使用本地 HTTP 试玩，见 PLAYTEST_T080.md。 下一卡 T081，可回退至 T079_v0.1.78.zip。

## T081 · v0.1.80

PASS。5 项定向测试。双图评分、续局和报告另存。22 开局、战时 162 至 421、现代 216 与 288、旧档 Chromium 另存及续局通过。未接的后续目标不发完成分。 详见 PLAYTEST_T085.md。 下一卡 T082，可回退至 T080_v0.1.79.zip。

## T082 · v0.1.81

PASS。15 项定向测试。168 对双向地点校验，原档与子档分存，按实控替换或挂账，承接战史和同国债务。Chromium 实测双档往返。离城、毁仓、旧债使用受控局面。 详见 PLAYTEST_T085.md。 下一卡 T083，可回退至 T081_v0.1.80.zip。

## T083 · v0.1.82

PASS。14 项定向测试。A01–06 两案、地图定位与战史，补真实断供和夺塔工业额度。浏览器兰斯定位、发运及战史通过。第 1 回合事件无合法前一回合。 详见 PLAYTEST_T085.md。 下一卡 T084，可回退至 T082_v0.1.81.zip。

## T084 · v0.1.83

PASS。13 项定向测试。A07–12 真实双案、跨期还款、六格道口判定和断供。乌萨斯第 31 回合两案读档、Chromium 宣战南调通过。受控分支另列。 详见 PLAYTEST_T085.md。 下一卡 T085，可回退至 T083_v0.1.82.zip。

## T085 · v0.1.84

PASS。15 项定向测试。A13–18 双案、凡尔登重载道检修、雪封退租、救助转岗、签收防寒。全量 331/331，构建、旧档、90 回合及解包后十份样例通过。并行月结峰值 107.49 ms，单独 24.25 ms。真机和自然长局平衡待测。 详见 PLAYTEST_T085.md。 下一卡 T086，可回退至 T084_v0.1.83.zip。

## T086 · v0.1.85

PASS。21 项定向测试，V5 完整检查 95/95。A19–24 双案。塔网断联、街区安置、医疗承诺、雪道、修船与运矿。A24 乙修复工业额度和运输欠单，实测排车、撤销、延期、读档、签收。两条开局 Chromium 复测通过，实机未测。 详见 PLAYTEST_T087.md。 下一卡 T087，可回退至 T085_v0.1.84.zip。

## T087 · v0.1.86

PASS。26 项定向测试，V5 完整检查 93/93。A25–30 双案与窗口。实测战时冬马、安置与草场、候车、断供、关口和征粮券。全量 378/378，90 回合续局一致。T085 十档重放、新十档解包触控模拟通过。真机与全局自然触发率未测。 详见 PLAYTEST_T087.md。 下一卡 T088，可回退至 T086_v0.1.85.zip。

## T088 · v0.1.87

通过。A31–36 双案，浏览器从正式开局验证 A31、A32。T087 旧档口径保留。 定向 16 项，原验收 94/94，V8 轨迹见 PLAYTEST_T095.md。下一卡 T089。回退至 T087_v0.1.86.zip。

## T089 · v0.1.88

通过。A37–42。实测第二个冬天、军需预留、手稿保管和两批撤离。 定向 15 项，原验收 92/92，V8 轨迹见 PLAYTEST_T095.md。下一卡 T090。回退至 T088_v0.1.87.zip。

## T090 · v0.1.89

通过。A43–48。核税收、运输、返营和到站核对。乌萨斯两处存档可复现，阶段回归 303/303。 定向 16 项，原验收 93/93，V8 轨迹见 PLAYTEST_T095.md。下一卡 T091。回退至 T089_v0.1.88.zip。

## T091 · v0.1.90

通过。C01–06。订单复工、修塔减免、边镇粮食、技术转移及返乡登记，保留高卢 163/164 回合。 定向 18 项，原验收 92/92，V8 轨迹见 PLAYTEST_T095.md。下一卡 T092。回退至 T090_v0.1.89.zip。

## T092 · v0.1.91

通过。C07–12。民运道口、暴雪搜救、税权前件、自治和多方通行。252 项回归及旧 T053 两项通过。 定向 17 项，原验收 92/92，V8 轨迹见 PLAYTEST_T095.md。下一卡 T093。回退至 T091_v0.1.90.zip。

## T093 · v0.1.92

通过。B01–06。六条历史回顾，六组受控双案，独立开局禁止早年决策。浏览器读档、定位与回合继续通过。 定向 16 项，原验收 98/98，V8 轨迹见 PLAYTEST_T095.md。下一卡 T094。回退至 T092_v0.1.91.zip。

## T094 · v0.1.93

通过。B07–12。两个早年窗口只读，四个正常开局实测。36 小时危机、三族议会、逐段信使、实验室供能，271 项回归通过。 定向 17 项，原验收 100/100，V8 轨迹见 PLAYTEST_T095.md。下一卡 T095。回退至 T093_v0.1.92.zip。

## T095 · v0.1.94

通过。B13–18。六条正常开局双案与存档回放，B17 从建站至 25 回合接驳及 26 回合改驿均可复现。 定向 18 项，原验收 93/93，V8 轨迹见 PLAYTEST_T095.md。下一卡 T096。回退至 T094_v0.1.93.zip。

## T096 · v0.1.95

通过。B19–24 历史分支、驻防/征税实据、三期偿还、两年后调度。浏览器已验历史与续局，早年两案为受控测试。 定向 16 项，原验收 99/99，V8 轨迹见 PLAYTEST_T109.md。下一卡 T097。回退至 T095_v0.1.94.zip。

## T097 · v0.1.96

通过。D01–06 窗口、独立前事与继承缺失、路线权限，实机浏览器验定位保存续局。 定向 16 项，原验收 108/108，V8 轨迹见 PLAYTEST_T109.md。下一卡 T098。回退至 T096_v0.1.95.zip。

## T098 · v0.1.97

通过。D07–12 两案，五条正常浏览器档，D11 双阵营接触为受控场景。阶段回归 366/366。 定向 18 项，原验收 95/95，V8 轨迹见 PLAYTEST_T109.md。下一卡 T099。回退至 T097_v0.1.96.zip。

## T099 · v0.1.98

通过。URS 乌萨斯 NURS01–10 双案、国策/专研/军官/snow 专长、通畅与封路履约（transportStatus 与外层 status:observed 互不覆盖）、followUp 空数组回退回归及 domain.test/operations.test 守护修复。定向 26 项、原验收 211/211、V8 审阅 11/11、全量 587/587 通过。独立证据见 evidence/T099-run01/。下一卡 T100。回退基准：M0 commit 6a8c00b9e3 / T098_v0.1.97.zip。

## T100 · v0.1.99

通过。`prepare.py` 推至 `storyCard=100` 并修复按最后一条 `SPEC_XXX` 解析当前卡国家键；`country-stories.mjs` 接入 `merchant` 规则（基于 `finance.mjs` 的 `reach(s, seat)` 核对本方另有在控、未封锁且 `DEPOT > 0` 的可达城市，并写入 `f.reachable`，缺省字段已做最小状态守护）；`country-fixtures.mjs` 补齐 `merchant` 的 `rule_false` 断路构造；`domain_ui.py` 与 `v8-run.mjs` 接入 `T100` 与 `NKAZ01: 'KAZ-10'`。定向 7 项、原验收 40/40、V8 审阅 2/2、全量 `npm test` 594/594 通过，独立证据见 `evidence/T100-run01/`。下一卡 T101。回退基准：commit `4eca53d`（T099 v0.1.98）。

## T101 · v0.1.100

通过。`prepare.py` 推至 `storyCard=101`；`country-stories.mjs` 接入 `border`（`otherCountries(s)` + `relation(s, o.id)` 统计 `!war && !embargo` 写入 `f.foreignContact`）与 `government`（写入 `f.pp = a.gov.pp`）；`decisions.mjs` 放行 `N*` 的负向 `overrideIfMissing` 调整（`study`/`tax`/`unrest`）；`country-cards.test.mjs` 按国家全部开局地图分别测试国策/专研/物流；`country-fixtures.mjs` 补齐 `border`/`government` 的 `rule_false`；`domain_ui.py` 与 `v8-run.mjs` 接入 `T101`（`VIC-12.json` 1029 与 `VIC-42.json` 1096）。定向 24 项、原验收 175/175、V8 审阅 10/10、全量 `npm test` 621/621 通过，独立证据见 `evidence/T101-run01/`。下一卡 T102。回退基准：commit `6e9e45f`（T100 v0.1.99）。

## T102 · v0.1.101

通过（M2 里程碑 `T100–T102`）。`prepare.py` 推至 `storyCard=102`；核验 `convoys.mjs` 与 `traffic.mjs` 对 `NLEI07.A/B` `capacity` 命令的逐回合运量增减与到期恢复并在 `country-cards.test.mjs` 增补定向断言；`domain_ui.py` 与 `v8-run.mjs` 接入 `T102` 与 `NLEI01: 'LEI-12'`。定向 29 项、原验收 213/213、V8 审阅 11/11、全量 `npm test` 650/650 通过，独立证据见 `evidence/T102-run01/`；另构建并打包 `play/M02_T102/`。下一卡 T103。回退基准：commit `46dda1e`（T101 v0.1.100）。

## T103 · v0.1.102

通过。`prepare.py` 推至 `storyCard=103`；`departments.mjs` 补充 `quarantine: '隔离'` 名称映射；`domain_ui.py` 与 `v8-run.mjs` 接入 `T103` 与 `NYEN01: 'YEN-10'`。定向 11 项、原验收 78/78、V8 审阅 4/4、全量 `npm test` 661/661 通过，独立证据见 `evidence/T103-run01/`。下一卡 T104。回退基准：commit `09d7a08`（T102 v0.1.101）。

## T104 · v0.1.103

通过。`prepare.py` 推至 `storyCard=104`；接入东 `NHIG01`（`service` 规则）并核对 `HIG_F1..6`、`HIG_T1..2`、`HIG_O1..2`、`HIG01` 与 `SPEC_HIG`（`forest`）；`domain_ui.py` 与 `v8-run.mjs` 接入 `T104` 与 `NHIG01: 'HIG-10'`。定向 7 项、原验收 40/40、V8 审阅 2/2、全量 `npm test` 668/668 通过，独立证据见 `evidence/T104-run01/`。下一卡 T105。回退基准：commit `5ebd039`（T103 v0.1.102）。

## T105 · v0.1.104

通过。`prepare.py` 推至 `storyCard=105`；`country-audit.mjs` 允许 `KZD_F5` `water` 交付保持 `待接水源`（与 `domain.test.mjs` T041 一致）；接入 `NKZD01–02`（`work`/`service`）并核对与 `D09` 迁移/劳役契约兼容性；`domain_ui.py` 与 `v8-run.mjs` 接入 `T105`（`KZD53`）与 `NKZD01: 'KZD-10'`。定向 9 项、原验收 60/60、V8 审阅 3/3、全量 `npm test` 677/677 通过，独立证据见 `evidence/T105-run01/`。下一卡 T106。回退基准：commit `bade653`（T104 v0.1.103）。

## T106 · v0.1.105

通过。`prepare.py` 推至 `storyCard=106`；接入叙拉古 `NSIR01–02`（`border`/`work` 规则，保持 `B15` 证人车队路径与签收兼容）并核对 `SIR_F1..6`、`SIR_T1..2`、`SIR_O1..2`、`SIR01` 与 `SPEC_SIR`（`urban`）；`domain_ui.py` 与 `v8-run.mjs` 接入 `T106` 与 `NSIR01: 'SIR-10'`。定向 9 项、原验收 60/60、V8 审阅 3/3、全量 `npm test` 686/686 通过，独立证据见 `evidence/T106-run01/`。下一卡 T107。回退基准：commit `d7c9207`（T105 v0.1.104）。

## T107 · v0.1.106

通过（M3 里程碑 `T103–T107`）。`prepare.py` 推至 `storyCard=107`；`focus.mjs` 修复在 `onComplete` 交付前统计 `applied` 以消除 `LAT_F5` 的 `goodwill` 重复计数；接入 `NLAT01–02`（`work`/`local`）并复核 `B11` 会谈邀请未签署不入有效条约；`domain_ui.py` 与 `v8-run.mjs` 接入 `T107` 与 `NLAT01: 'LAT-10'`。定向 9 项、原验收 60/60、V8 审阅 3/3、全量 `npm test` 695/695 通过，独立证据见 `evidence/T107-run01/`；另构建并打包 `play/M03_T107/`。下一卡 T108。回退基准：commit `447f1a7`（T106 v0.1.105）。

## T108 · v0.1.107

通过。`prepare.py` 推至 `storyCard=108`；接入伊比利亚 `NIBR01–03`（`service`/`merchant` 规则）并在 `country-cards.test.mjs` 增补 `NIBR01.B` `survey('SEA2')` 仅完成勘察不附带航标/协定及 `B02`/`D01..02` 历史过滤断言；`domain_ui.py` 与 `v8-run.mjs` 接入 `T108` 与 `NIBR01: 'IBR-10'`。定向 12 项、原验收 78/78、V8 审阅 4/4、全量 `npm test` 707/707 通过，独立证据见 `evidence/T108-run01/`。下一卡 T109。回退基准：commit `749dfd4`（T107 v0.1.106）。

## T109 · v0.1.108

通过。`prepare.py` 推至 `storyCard=109`；接入雷姆必拓 `NRIM01–03`（`border`/`work` 规则，兼容 `B18`/`D10` 矿路调度）并核对 `RIM_F1..6`、`RIM_T1..2`、`RIM_O1..2`、`RIM01` 与 `SPEC_RIM`（`repair_rail`）；`domain_ui.py` 与 `v8-run.mjs` 接入 `T109` 与 `NRIM01: 'RIM-10'`。定向 11 项、原验收 78/78、V8 审阅 4/4、全量 `npm test` 718/718 通过，独立证据见 `evidence/T109-run01/`。下一卡 T110。回退基准：commit `34bcd4d`（T108 v0.1.107）。

## T110 · v0.1.109

通过。`prepare.py` 推至 `storyCard=110`；`country-audit.mjs` 的 `activeContexts` 补齐 `desert` 等 `T110–T117` 专长正例上下文；接入萨尔贡 `NSAR01–02`（`merchant`/`work`）与 `domain_ui.py T110` / `NSAR01: 'SAR-10'`。定向 9 项、原验收 60/60、V8 审阅 3/3、全量 `npm test` 727/727 通过，独立证据见 `evidence/T110-run01/`。下一卡 T111。回退基准：commit `340dfed`（T109 v0.1.108）。

## T111 · v0.1.110

通过。从 WIP 提交 `c086584` 续接完成 `T111`：`prepare.py` 推至 `storyCard=111`，接入米诺斯 `NMIN01–04`（`merchant`/`border`/`local` 与 `NMIN04.A` `ip: -2`/`water: +4`）并更新 `country-costs.json`，核对 `MIN_F1..6`、`MIN_T1..2`、`MIN_O1..2`、`MIN01` 与 `SPEC_MIN`（`adjacent_ally`），兼容 `B20`/`D04` 历史只读；`domain_ui.py` 与 `v8-run.mjs` 接入 `T111` 与 `NMIN01: 'MIN-10'`。定向 13 项、原验收 98/98、V8 审阅 5/5、全量 `npm test` 740/740 通过，独立证据见 `evidence/T111-run01/`。下一卡 T112。回退基准：commit `9e8da2a`（T110 v0.1.109）。

## T112 · v0.1.111

通过（M4 里程碑 `T108–T112`）。`prepare.py` 推至 `storyCard=112`，接入汐斯塔 `NSIE01–03`（`border`/`work` 与 `NSIE03.B` `ip: -3`）；`country-cards.test.mjs` 新增 `SIE01` 1096 固定聚落约束（不可迁城）与 `SPEC_SIE` `disaster` 专长动态开关回归；`domain_ui.py` 与 `v8-run.mjs` 接入 `T112` 与 `NSIE01: 'SIE-10'`。定向 12 项、原验收 78/78、V8 审阅 4/4、全量 `npm test` 752/752 通过，独立证据见 `evidence/T112-run01/`；另构建打包 `play/M04_T112/`。下一卡 T113。回退基准：commit `9a01cb6`（T111 v0.1.110）。

## T113 · v0.1.112

通过（M5 首卡）。`prepare.py` 推至 `storyCard=113`，接入玻利瓦尔 `NBOL01–04`（`merchant`/`service` 与 `NBOL04.B` `ip: -2`）；`country-stories.mjs` 与 `country-fixtures.mjs` 修复 `seat`（`BOL01` 因 `admin: 'DOS'` 受限）时 `merchant` 连通检查回退至在控仓站锚点（`BOL57`）；`country-cards.test.mjs` 新增 `BOL01`/`BOL57` 法理-行政-实控-征税区分、`SPEC_BOL` `cut_supply` 动态校验及 `B23`/`D05`/`D06` 历史隔离回归；`domain_ui.py`（`BOL57`）与 `v8-run.mjs` 接入 `T113` 与 `NBOL01: 'BOL-10'`。定向 14 项、原验收 98/98、V8 审阅 5/5、全量 `npm test` 766/766 通过，独立证据见 `evidence/T113-run01/`。下一卡 T114。回退基准：commit `97ba399`（T112 v0.1.111）。

## T114 · v0.1.113

通过。`prepare.py` 推至 `storyCard=114`，接入哥伦比亚 `NCOL01–02`（`work`/`merchant`）并核对 `COL_F1..6`、`COL_T1..2`、`COL_O1..2`、`COL01`；`country-cards.test.mjs` 新增 `towns.mjs` 1096 建镇规则保持、`SPEC_COL` `new_town`（`buildBP` `2500 / 0` 按 `age < 12` 切换）及 `B12`/`D12` 共存回归；`domain_ui.py` 与 `v8-run.mjs` 接入 `T114` 与 `NCOL01: 'COL-10'`。定向 10 项、原验收 60/60、V8 审阅 3/3、全量 `npm test` 776/776 通过，独立证据见 `evidence/T114-run01/`。下一卡 T115。回退基准：commit `4d71017`（T113 v0.1.112）。

## T115 · v0.1.114

通过。`prepare.py` 推至 `storyCard=115`，接入谢拉格 `NKJE01–02`（`service`/`merchant`）并核对 `KJE_F1..6`、`KJE_T1..2`、`KJE_O1..2`、`KJE01`；`country-cards.test.mjs` 新增 `SPEC_KJE` `mountain`（`ap +2 / 0`）地形动态校验及 `B10`/`D07` 三条件反例不干扰回归；`domain_ui.py` 与 `v8-run.mjs` 接入 `T115` 与 `NKJE01: 'KJE-10'`。定向 10 项、原验收 60/60、V8 审阅 3/3、全量 `npm test` 786/786 通过，独立证据见 `evidence/T115-run01/`。下一卡 T116。回退基准：commit `6598709`（T114 v0.1.113）。

## T116 · v0.1.115

通过。`prepare.py` 推至 `storyCard=116`，接入萨米 `NSAM01–02`（`local`/`border`）并核对 `SAM_F1..6`、`SAM_T1..2`、`SAM_O1..2`、`SAM01`/`SAM51`；`country-cards.test.mjs` 新增 `SAM01` 非城市 `seat` 在 `reach`/`review`/`local()` 中的兼容、`SPEC_SAM` `stale_intel` 有界侦察（不揭全图）及 `B16`/`D08` 不干扰回归；`domain_ui.py`（`SAM51`）与 `v8-run.mjs` 接入 `T116` 与 `NSAM01: 'SAM-10'`。定向 10 项、原验收 60/60、V8 审阅 3/3、全量 `npm test` 796/796 通过，独立证据见 `evidence/T116-run01/`。下一卡 T117。回退基准：commit `943fa23`（T115 v0.1.114）。

## T117 · v0.1.116

通过（M5 里程碑 `T113–T117` 收官）。`prepare.py` 推至 `storyCard=117`，接入高卢 `NGAU01–12`（`1029` 剧本 12 事件 24 选项，含 `NGAU04.B` `ip:+4`、`NGAU08.A`/`NGAU11.B` `tax:-2`、`NGAU09.A` `mandate:-2`）并核对 `GAU_F1..6`、`GAU_T1..2`、`GAU_O1..2`、`G1`；`country-cards.test.mjs` 新增 `GAU` 仅限 `1029` 开局校验、`SPEC_GAU` `after_capture` 动态对比及跨 162 回合与 `A01–A48`/`C01–C12` 互不干扰回归；`domain_ui.py`（`G1` 第 12 回合）与 `v8-run.mjs` 接入 `T117` 与 `NGAU01: 'GAU-12'`。定向 32 项、原验收 250/250、V8 审阅 13/13、全量 `npm test` 828/828 通过，独立证据见 `evidence/T117-run01/`；另构建打包 `play/M05_T117/`。下一卡 T118。回退基准：commit `d8417a9`（T116 v0.1.115）。

## T118 · v0.1.117

通过（M6 首卡）。`prepare.py` 导出 `content/v7/field_tasks.json`（18 类循环事务）并在 `check-data.mjs` 校验；新建 `field-tasks.mjs`（接入 `domains.mjs`），实现 `(city, taskId)` 冷却与重复触发、与 `s.civic.events` 冷却隔离、军报 `action`/`entity` 跳转、失守/封锁/失效地点安全拒绝结算与跳过旧通知；`departments.mjs`、`index.html`、`main.ts` 接入 `地方事务与军报` 页签及失效地点防护；新建 `field-tasks.test.mjs` 与 `domain_ui.py T118`。定向 5 项、浏览器 `T118` 与 `smoke.py`、全量 `npm test` 833/833 通过，独立证据见 `evidence/T118-run01/`。下一卡 T119。回退基准：commit `2412741`（T117 v0.1.116）。

## T119 · v0.1.118

通过。`prepare.py` 导出 `content/v7/ai.json`（19 国偏好）并在 `check-data.mjs` 校验；新建 `ai.mjs`（接入 `domains.mjs`），实现基于 `observe → quote → submit` 的政治/建设/科研/国策 AI（同规则校验、幂等回执、无透支无双扣、`sample` 确定性与 `+1.577 ms/turn` 轻量开销）；新建 `ai-politics.test.mjs` 覆盖 19 套国别偏好与饥荒/赤字/和平繁荣三快照。定向 4 项、`golden_smoke.py`、`economic_golden.py`、全量 `npm test` 837/837 通过，独立证据见 `evidence/T119-run01/`。下一卡 T120。回退基准：commit `89e0ef7`（T118 v0.1.117）。

## T120 · v0.1.119

通过。新建 `ai-diplomacy.mjs` 并集成至 `ai.mjs`，实现谈判、担保、退让与事件加权 AI（先过滤非法、过期授权、互斥条约及无力支付项，区分提案/签署/生效/过期生命周期，按接受度公式与 `aiWeight` × `exp(clamp(-2, 2, gain/40))` 选型并记录种子与拒绝明细；无合法选项时返回 `NO_LEGAL_OPTION` 且零扣费）；新建 `ai-diplomacy.test.mjs`。定向 5 项、`golden_smoke.py`、`economic_golden.py`、全量 `npm test` 842/842 通过，独立证据见 `evidence/T120-run01/`。下一卡 T121。回退基准：commit `d2e560d`（T119 v0.1.118）。

## T121 · v0.1.120

通过。新建 `ai-battle.mjs` 并集成至 `ai.mjs`，实现战场与补给 AI：优先于撤退或前线推进前处理 `restock` / `supply_convoy` / `reinforce`，严格遵守 `S02` 有界侦察与 `lastSeen` 缓存（3 回合过期、零泄漏未观测敌军），按 AI 自身作用域构建 `permitsFor` / `hostileFor` / `legalFor`，在封路或断线时执行逐段安全撤回/改道或干净 `ROAD_CLOSED` 停步，并以 `sample(seed, turn, 'ai-battle', nation, index)` 与 `st.receipts` 保障确定性与幂等回执；`1096` 整回合耗时 `< 2 ms/turn`（冷态 `1.9184 ms/turn` / 热态 `0.9851 ms/turn`），保持 `T046` / `T047` / `T054` / `B05.A` 语义不变；新建 `ai-battle.test.mjs`（4/4）与 `ai-battle-challenger.test.mjs`（8/8）。定向 12/12、`golden_smoke.py`、`economic_golden.py`、全量 `npm test` 854/854、`check:data` 与 `npm run build` 通过，独立证据见 `evidence/T121-run01/`。下一卡 T122。回退基准：commit `368ba4c`（T120 v0.1.119）。

## T122 · v0.1.121

通过（软件/桌面触控模拟通过；`Q13` iPad 真机实测 `BLOCKED`）。修改 `main.ts`、`paint.ts`、`directions.ts`、`freight.mjs`、`freight-panel.ts`、`index.html`、`style.css` 与 `domain_ui.py T122`，实现地图操作与平板/窄屏适配：统一键盘/鼠标/触控缩放与平移、460ms 触控长按查看与 `longPressFired` 点击防误触、连续缩放 `cellAt`/`closest` 命中检测、按优先级地名避让与 `__terraMapDebug`；在 `freight.mjs` `quoteTrip` 增量返回 `segments`/`path` 并接入 `#freight-map` 长单画布路径预览、打通 `#routes`↔`#freight` `#trace` 跳转与 `planner.clear()` 交接；接入 `#colorblind` 色盲模式（联动 `paint.ts` `cacheKey` 且保持 `saves.ts` 排除 `camera`）、`#hubs`/军报跳转及 `1024x768`/`768x1024`/`390x844` 响应式布局。`npm run build`、`domain_ui.py T122`（`T122 OK`）、`smoke.py`、`golden_smoke.py`、`economic_golden.py`、`domain_ui.py T118`、单独 `ai-diplomacy + ai-battle + ai-battle-challenger` `17/17` 与 `check:data` 通过（`full122.log` 并行 `npm test` `852/854`，0 功能失败、2 项 CPU 争抢导致 T120/T121 `< 2ms/turn` 计时告警）。`Q13` 物理 iPad 实机测试标记 `BLOCKED`（`evidence/T122-run01/ipad_blocked.md`），桌面 Playwright `has_touch=True` 不可替代物理 iPadOS 设备实测。独立证据见 `evidence/T122-run01/`。下一卡 T123。回退基准：commit `0bd834b`（T121 v0.1.120）。
