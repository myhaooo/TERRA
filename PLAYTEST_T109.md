# 泰拉：帝国时代 · T088 至 T109 实测与复现

基准 T087 v0.1.86。Linux 上使用 Node 24、Python 3 和 Chromium。真实工时、命令回执、军需、交通、迁移等沿用原引擎。受控开局由 story-scenes.mjs 构造，浏览器入口不能接收测试开局。V8 的一致性检查只核对轨迹结构和数值，独立人工复核仍待进行。

### T088 · 战时工业和迁城

原 94 项验收、16 项定向测试，V8 六组受控轨迹和两组 UI 开局轨迹通过。A31 两路货车共用原有在途库，失守退回尚未施工工时的一半。A32 修复完好城体时记录履带检修，避免永久挂账，停靠和限速使用真实路线。A33 医舍加两个床位或修复受损工坊后按正常迁移送出百人。A34 军工实际停交，工厂失守不继续交付。A35 轮班工时不足则该期停工三回合、信誉减一，补贴影响第二席组。A36 两封密函全部签收后按现有控制权更新三地情报。修复与 A08 共用仓站时的重复断供计数。

浏览器种子 1。维多利亚利物浦第 20 回合排能源，第 32 回合改善对莱关系，38 回合通过 A06 甲，52 回合加排民用加工，56 回合发两份军需往 V5。VIC-56 两案可选，VIC-64 已完工。高卢兰斯第 20 回合排能源、第 52 回合加民用加工、第 57 回合携八成人口启程。GAU-59 可选，GAU-63 完成检修。A33–36 两案从受控条件测试，未计算自然发生率。

### T089 · 塔网、储备和战时保管

定向 15 项。六组受控双案与 A37 正常开局轨迹通过。第 98 回合在 L2–L5 排能源精制和民用加工，103 回合选乙，重载至 115 回合，确认第二个冬天断开一条塔线并恢复。A38 偿付先冲抵已有欠薪，余额作自愿募捐。A39 核实预留军需和失守自动解锁，A40 正常征募名额不足时改在所列 G5 驻地测试，停战释放劳工，两批撤离各 100 人。A41 原件被占领方截停后凭有效军事通行权或恢复控制放行，副本分藏在两座独立仓站。A42 查验真实停火提议和俘虏池。A38–42 尚未核自然触发率。

### T090 · 战时军需与归返

16 项定向、93 项原验收及 303 项阶段回归通过。六组受控双案、A43 与 A47 的正常开局双案通过。乌萨斯第 31 回合 A07 甲，115 回合在 U2 选择地方保管，存档重载至 143 回合 U1 再核北方调防。减税核对整月实际控制日和税收差额，缺税时以当月可收为限，不改写亚眠归属。A44 量床签收或失守后记录接收方，A45 核六回合修塔，A46 核实人口实到后拆分，A47 回营到达当回合结算，A48 下一站核对必须等到车辆停靠。A44–46、48 的稀有前提只做受控验证。

### T091 · 停战后的地契、预警和生产

18 项定向、92 项原验收、六组受控双案及 C01 自然双案。GAU-163 正常排产民用加工并开工农场，C01 乙冻结订单一回合，重载留存 GAU-164，需手动复工。A41 的副本至少一处有效时 C02 甲实扣 2 工业，否则 6。C03 回收并安置现有待业工人，改装则向有空位的邻郡送出一批技工。C04 第 12 回合粮食投向 U5，满仓顺延，军令按归建回执清算。C05 仅认已安置技术人员或签收量床，特许在下一次合法贸易申请抵 1 资金，不免许可、不扣初始五点。C06 按 A20 旧登记的批次、方向、人数与一年期限核对返乡，一批只免一次纠纷。C02–06 稀有条件用受控开局，未实测全境失守的流亡交涉。

### T092 · 关卡、雪中矿车、地区与四方谈判

17 项定向、92 项原验收，联动回归 252 项、T053 两项。六组受控双案和 C07 自然双案。VIC-187 撤除 P7 关卡，读档后 VIC-188 选择民运道口，V69 发 1 药品至 V77，42 格 5 回合签收 VIC-193。反向 V69 满仓拒收。C07 乙有民用过路才收过路税，月结分半给守军。C11 分税从已有税款计算，记录过关实控方。C08 从接驳仓核短缺、矿车签收后授工业，暴雪核滞留及安置。C09 按 A04 真实割税区分旧债和免费核粮。C10 公投失败不改政权，C12 逐个谈判、到期复核。C08–12 自然发生率和跨境替代关口仍待长期测试。

### T093 · 大陆早年史与历史分支

16 项定向及 98 项原验收通过。B01–06 六组历史只读、六组受控双案分别导出。RIM-1 查看史实、定位奥古斯塔、读档推进至 RIM-2，1096 开局无早年选择回执。受控年代分别核对矿区两年货运和自治复核、旧港停航、舰只和居民分账、分批守恒、守胜改停火、信使交涉时长、侨民撤离和两哨回师。奥古斯塔是资源点，按相邻受控仓站处理。没有增加早年可选开局，未验证从 1029 连续运行至各年代。

### T094 · 改名、核心预警与联席会议

17 项定向，100 项原验收，271 项阶段回归。B07–08 仅在战史查阅，早期受控局核更名、安置及换俘。六组受控双案、四组浏览器正常双案。URS-12 从警报起点分叉，URS-13 跨月中断，URS-14 撤离 300 人，六个六小时阶段只月结一次。KJE-13 三族决议，LAT-85 对叙拉古借道后信使走完 66 格，中途许可失效会等候。COL-13 军工与科研同时排产，能源低于六份不触发，电网负荷作用于诊所与工厂。长局未测全部邀请路径。

### T095 · 六条现代地区事件

18 项定向、93 项原验收。六组受控与六组正常开局均可选择两案。SAR-44 第三回合后查看向导，BOL-11 核对先前税单、DOS 与 UNION 两次过境，SIR-2 证人车可护送或绕行，SAM-3 连续未观测两个回合。RIM-7 先由接驳仓开采源石，再派出可改道的车队。YEN-25 真实建成 YEN07 后迁移玉门，24 回合尚不能触发，25 回合用迁城回执、3 能源、残留人口和两条旧驿路核对。百灶、江陵保持既有地点属性，旧址独立保留。YEN-26 验证重编后的两条路线。尚未实测全部季节、占领变化或全部城体。

### T096 · 早年驻防与边镇

B19–24 均在 1096 年前。受控年代两案走游戏命令，正式开局只读履历。B23 取 1048 年时 D05 可观察，另验 1049 年不补过期机会。军械六份分期抵还，重结不重扣。B24 甲第 145 回合生效并提高接驳站实际商运。浏览器 SAR-2 可核对回程、地点、保存与续局。

### T097 · 前事与地方选择

IBR-2 在历史页点 D01–06 可回看前事与位置，不会代选。两案仅在受控历史年份取已登记的独立剧本前提，继承模式移除前事均拒绝。D01 甲耗四能源，仅完成测绘，仍须协定。乙耗三粮，实际装车。D02 护送已有药物车队，D04 暂停补员，D06 小径限民用。

### T098 · 雪崩、矿路与电网

KJE-14 的洛桑出境两路均封，雪险为正且药少于六期，接力站清雪不能越过军令。SAM-2 两路复核，KZD-2 两批到达安置后才给维修人手，RIM-8 两矿真实采收、超载和分车，COL-14 先选 B12 再开诊所与工厂。以上五条从正常开局导出并实测两案。D11 在受控炎国场景接收真实乌萨斯核心城转移警报，核对当地医疗许可，不代决 B09。炎国独立开局未验证自主接警。原操作测试用真实观测与矿区场景替代不足的旧前提，原断言保留。阶段回归 366/366。

### T099 · 乌萨斯（冻原戍卫）

定向 26 项（`country-cards.test.mjs`）、原验收 211/211（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 11/11（`NURS01–10` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NURS07-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）、全量 `npm test` 587/587 与资料校验、`golden_smoke.py` 及 `economic_golden.py` 均通过（独立证据见 `evidence/T099-run01/`）。浏览器 UI 实测（`domain_ui.py T099`）：1029 乌萨斯（U1）与 1096 乌萨斯（URS01）依次核验国策启用与互斥（`URS_F1` / `URS_F2`）、军官任免队列、专研与 `SPEC_URS`（`snow` 条件专长）及事件国家目标；1096 局启动 `URS_F1`、专研与 `REC01` 民用排产并推进至第 7 回合导出 `URS-7.json`（含第 7 回合节点快照，供复核 `NURS07` 触发前态），随后选择 `NURS07.B`、存档并整页刷新读回继续推进一回合，确认 `已决 NURS07.B` 持久留存且 `NURS07.A` 不可重复提交。同步核验通畅与封路物流履约（`transportStatus` 与外层 `status: observed` 互不覆盖）、`NURS01`/`03`/`07`/`09` 的空 `c.followUps` 保留 `[]` 与优先级不替代前提，以及 `foreign.mjs`、`country-stories.mjs`、`production.mjs`、`events.mjs` 守护修复。

### T100 · 卡西米尔（征战骑士旗队）

定向 7 项（`country-cards.test.mjs`）、原验收 40/40（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 2/2（`NKAZ01` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NKAZ01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 594/594 通过（独立证据见 `evidence/T100-run01/`）。浏览器 UI 实测（`domain_ui.py T100`）：1096 卡西米尔（`KAZ01`）核验 `KAZ_F1` / `KAZ_F2` 启用与前置限制、军官任免、专研与 `SPEC_KAZ`（`open_charge` 条件专长）及国家目标显示；开局启动 `KAZ_F1` 与科研并推进至第 10 回合进入 `NKAZ01` 窗口，确认 `NKAZ01.A`（买断合约：`cash -7`、`reserve +3`、6 回合后 `credit +2`）与 `NKAZ01.B`（让替补参赛：`credit +2`、`loyalty -2`、6 回合后 `intel +2`）预览与按钮均可用，导出 `KAZ-10.json` 后执行 `NKAZ01.A`，存读档刷新并推进一回合确认 `已决 NKAZ01.A` 持久留存且不可重复提交。同步实测 `merchant` 规则在通路阻断时 `reachable = 0`、通畅与封路物流履约及 `KAZ_F1..6` / `KAZ_T1..2` 数值。

### T101 · 维多利亚（蒸汽装甲卫队）

定向 24 项（`country-cards.test.mjs` 含 1029 与 1096 双图国策/专研/物流；全表 60/60）、原验收 175/175（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 10/10（`NVIC01–08` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NVIC01-normal` 与 `NVIC05-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 621/621 通过（独立证据见 `evidence/T101-run01/`）。浏览器 UI 实测（`domain_ui.py T101`）覆盖双年代开局：1029 维多利亚（`V1` 开局检查 `VIC_F1` / `VIC_F2`、军官、`SPEC_VIC` `adjacent_factory` 专长与国家目标，因 `V1` 满仓切换至有空仓容的 `V3` 启动 `VIC_F1`、专研与 `REC01` 并推进至第 12 回合导出 `VIC-12.json`，验证 `NVIC01.A/B` 预览后决选 `NVIC01.A` 并存档刷新推进复核）；1096 维多利亚（`VIC01` 开局受限，经可调度仓站 `VIC03` 核验开局界面并推进至第 42 回合导出 `VIC-42.json`，验证 `NVIC05.A/B` 预览后决选 `NVIC05.A` 并存档刷新推进复核）。同步核验 `border`/`government` 规则及 `NVIC02.A` 负向 `study -2` 与延迟回补结算。

### T102 · 莱塔尼亚（高塔调律师）

定向 29 项（`country-cards.test.mjs` 含 `NLEI01–10` 双案、1029/1096 双图国策/专研/物流及 `NLEI07.A/B` `capacity` 运量变更与到期恢复断言；全表 89/89）、原验收 213/213（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 11/11（`NLEI01–10` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NLEI01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 650/650 通过（独立证据见 `evidence/T102-run01/`）。浏览器 UI 实测（`domain_ui.py T102`）：1029 莱塔尼亚（`L1`）核验 `LEI_F1` / `LEI_F2` 启用与前置限制、军官任免、专研与 `SPEC_LEI`（`powered_tower` 专长）及国家目标显示；开局启动 `LEI_F1`、专研与 `REC01` 并推进至第 12 回合进入 `NLEI01` 窗口，确认 `NLEI01.A/B` 预览与选项均可用，导出 `LEI-12.json` 后执行 `NLEI01.A` 并存档刷新推进一回合确认 `已决 NLEI01.A` 持久留存且不可重复提交。同步构建打包 M2 试玩目录 `play/M02_T102/`。

### T103 · 炎（边关巡城营）

定向 11 项（`country-cards.test.mjs` 含 `NYEN01–03` 双案、国策 `YEN_F1..6`/专研 `YEN_T1..2`/军官/开局驻地 `YEN01`、`SPEC_YEN` `own_territory` 专长与通畅/封路履约）、原验收 78/78（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 4/4（`NYEN01–03` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NYEN01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 661/661 通过（独立证据见 `evidence/T103-run01/`）。浏览器 UI 实测（`domain_ui.py T103`）：1096 炎（`YEN01`）核验 `YEN_F1` / `YEN_F2` 启用与前置限制、军官任免、专研与 `SPEC_YEN` 专长及国家目标显示；开局启动 `YEN_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NYEN01` 窗口，确认 `NYEN01.A`（`med -2`、`quarantine 4`、6 回合后 `credit 2`）与 `NYEN01.B`（`credit -2`、`goodwill 3`、6 回合后 `intel 2`）预览与选项均可用，导出 `YEN-10.json` 后执行 `NYEN01.A` 并存档刷新推进一回合确认 `已决 NYEN01.A` 持久留存且不可重复提交。

### T104 · 东（两朝斥候）

定向 7 项（`country-cards.test.mjs` 含 `NHIG01` 双案、国策 `HIG_F1..6`/专研 `HIG_T1..2`/军官 `HIG_O1..2`/开局驻地 `HIG01`、`SPEC_HIG` `forest` 专长与通畅/封路履约）、原验收 40/40（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 2/2（`NHIG01` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NHIG01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 668/668 通过（独立证据见 `evidence/T104-run01/`）。浏览器 UI 实测（`domain_ui.py T104`）：1096 东（`HIG01`）核验 `HIG_F1` / `HIG_F2` 启用与前置限制、军官任免、专研与 `SPEC_HIG` 专长及国家目标显示；开局启动 `HIG_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NHIG01` 窗口，确认 `NHIG01.A`（`supply -3`、`loyalty 4`、6 回合后 `reserve 1`）与 `NHIG01.B`（`pp -5`、`goodwill 5`、6 回合后 `intel 2`）预览与选项均可用，导出 `HIG-10.json` 后执行 `NHIG01.A` 并存档刷新推进一回合确认 `已决 NHIG01.A` 持久留存且不可重复提交。

### T105 · 卡兹戴尔（流散护送队）

定向 9 项（`country-cards.test.mjs` 含 `NKZD01–02` 双案、国策 `KZD_F1..6` 含 `KZD_F5` `water` `待接水源` 校验、专研 `KZD_T1..2`/军官 `KZD_O1..2`/开局驻地 `KZD01`、`SPEC_KZD` `escorting_refugees` 专长与通畅/封路履约）、原验收 60/60（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 3/3（`NKZD01–02` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NKZD01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 677/677 通过（独立证据见 `evidence/T105-run01/`）。浏览器 UI 实测（`domain_ui.py T105`）：1096 卡兹戴尔因 `KZD01` 开局受限从可调度仓站 `KZD53` 核验 `KZD_F1` / `KZD_F2`、军官、专研与 `SPEC_KZD` 专长及国家目标显示；开局启动 `KZD_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NKZD01` 窗口，确认 `NKZD01.A`（`cash -6`、`repair 5`、12 回合后 `study 2`）与 `NKZD01.B`（`autonomy 3`、`ip 2`、12 回合后 `repair 2`）预览与选项均可用，导出 `KZD-10.json` 后执行 `NKZD01.A` 并存档刷新推进一回合确认 `已决 NKZD01.A` 持久留存且不可重复提交。同步核对 `NKZD01–02` 不干扰 `D09` 迁移与维修班登记。

### T106 · 叙拉古（公证护卫）

定向 9 项（`country-cards.test.mjs` 含 `NSIR01–02` 双案、国策 `SIR_F1..6`/专研 `SIR_T1..2`/军官 `SIR_O1..2`/开局驻地 `SIR01`、`SPEC_SIR` `urban` 专长与通畅/封路履约）、原验收 60/60（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 3/3（`NSIR01–02` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NSIR01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 686/686 通过（独立证据见 `evidence/T106-run01/`）。浏览器 UI 实测（`domain_ui.py T106`）：1096 叙拉古（`SIR01`）核验 `SIR_F1` / `SIR_F2` 启用与前置限制、军官任免、专研与 `SPEC_SIR` 专长及国家目标显示；开局启动 `SIR_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NSIR01` 窗口，确认 `NSIR01.A`（`pp -5`、`justice 4`、6 回合后 `goodwill 2`）与 `NSIR01.B`（`cash -3`、`goodwill 3`、6 回合后 `archive 2`）预览与选项均可用，导出 `SIR-10.json` 后执行 `NSIR01.A` 并存档刷新推进一回合确认 `已决 NSIR01.A` 持久留存且不可重复提交。同步核对 `NSIR01–02` 与 `B15` 证人车队路线和签收兼容。

### T107 · 拉特兰（信使护卫）

定向 9 项（`country-cards.test.mjs` 含 `NLAT01–02` 双案、国策 `LAT_F1..6` 含 `LAT_F5` `goodwill` 修复、专研 `LAT_T1..2`/军官 `LAT_O1..2`/开局驻地 `LAT01`、`SPEC_LAT` `escorting_envoy` 专长与通畅/封路履约；全表 134/134）、原验收 60/60（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 3/3（`NLAT01–02` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NLAT01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 695/695 通过（独立证据见 `evidence/T107-run01/`）。浏览器 UI 实测（`domain_ui.py T107`）：1096 拉特兰（`LAT01`）核验 `LAT_F1` / `LAT_F2` 启用与前置限制、军官任免、专研与 `SPEC_LAT` 专长及国家目标显示；开局启动 `LAT_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NLAT01` 窗口，确认 `NLAT01.A`（`cash -4`、`goodwill 4`、12 回合后 `study 2`）与 `NLAT01.B`（`pp -3`、`intel 3`、12 回合后 `repair 2`）预览与选项均可用，导出 `LAT-10.json` 后执行 `NLAT01.A` 并存档刷新推进一回合确认 `已决 NLAT01.A` 持久留存且不可重复提交。同步构建打包 M3 试玩目录 `play/M03_T107/`。

### T108 · 伊比利亚（海岸提灯队）

定向 12 项（`country-cards.test.mjs` 含 `NIBR01–03` 双案、`NIBR01.B` `survey('SEA2')` 测绘与旧海岸历史过滤断言、国策 `IBR_F1..6`/专研 `IBR_T1..2`/军官 `IBR_O1..2`/开局驻地 `IBR07`、`SPEC_IBR` `coast` 专长与通畅/封路履约）、原验收 78/78（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 4/4（`NIBR01–03` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NIBR01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 707/707 通过（独立证据见 `evidence/T108-run01/`）。浏览器 UI 实测（`domain_ui.py T108`）：1096 伊比利亚（`IBR07`）核验 `IBR_F1` / `IBR_F2` 启用与前置限制、军官任免、专研与 `SPEC_IBR` 专长及国家目标显示；开局启动 `IBR_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NIBR01` 窗口，确认 `NIBR01.A`（`tradeTime 1`、`intel 4`、6 回合后 `reserve 1`）与 `NIBR01.B`（`energy -3`、`survey['SEA2']`、6 回合后 `intel 2`）预览与选项均可用，导出 `IBR-10.json` 后执行 `NIBR01.A` 并存档刷新推进一回合确认 `已决 NIBR01.A` 持久留存且不可重复提交。

### T109 · 雷姆必拓（矿道工兵）

定向 11 项（`country-cards.test.mjs` 含 `NRIM01–03` 双案、国策 `RIM_F1..6`/专研 `RIM_T1..2`/军官 `RIM_O1..2`/开局驻地 `RIM01`、`SPEC_RIM` `repair_rail` 专长与通畅/封路履约）、原验收 78/78（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 4/4（`NRIM01–03` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NRIM01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 718/718 通过（独立证据见 `evidence/T109-run01/`）。浏览器 UI 实测（`domain_ui.py T109`）：1096 雷姆必拓（`RIM01`）核验 `RIM_F1` / `RIM_F2` 启用与前置限制、军官任免、专研与 `SPEC_RIM` 专长及国家目标显示；开局启动 `RIM_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NRIM01` 窗口，确认 `NRIM01.A`（`cash -4`、`tradeTime -1`、6 回合后 `goodwill 2`）与 `NRIM01.B`（`pp -3`、`stability 4`、6 回合后 `archive 2`）预览与选项均可用，导出 `RIM-10.json` 后执行 `NRIM01.A` 并存档刷新推进一回合确认 `已决 NRIM01.A` 持久留存且不可重复提交。同步核对 `NRIM01–03` 与 `B18`/`D10` 矿路调度互不干扰。

### T110 · 萨尔贡（王酋驮队）

定向 9 项（`country-cards.test.mjs` 含 `NSAR01–02` 双案、国策 `SAR_F1..6`/专研 `SAR_T1..2`/军官 `SAR_O1..2`/开局驻地 `SAR03`、`SPEC_SAR` `desert` 专长有效与失效对照、通畅与封路履约）、原验收 60/60（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 3/3（`NSAR01–02` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NSAR01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 727/727 通过（独立证据见 `evidence/T110-run01/`）。浏览器 UI 实测（`domain_ui.py T110`）：1096 萨尔贡（`SAR03`）核验 `SAR_F1` / `SAR_F2` 启用与前置限制、军官任免、专研与 `SPEC_SAR` 专长及国家目标显示；开局启动 `SAR_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NSAR01` 窗口，确认 `NSAR01.A`（`pp -4`、`water 4`、6 回合后 `credit 2`）与 `NSAR01.B`（`steel -2`、`shelter 3`、6 回合后 `intel 2`）预览与选项均可用，导出 `SAR-10.json` 后执行 `NSAR01.A` 并存档刷新推进一回合确认 `已决 NSAR01.A` 持久留存且不可重复提交。

### T111 · 米诺斯（城邦盾列）

定向 13 项（`country-cards.test.mjs` 含 `NMIN01–04` 双案、国策 `MIN_F1..6`/专研 `MIN_T1..2`/军官 `MIN_O1..2`/开局驻地 `MIN01`、`SPEC_MIN` `adjacent_ally` 专长有效与失效对照、通畅与封路履约）、原验收 98/98（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 5/5（`NMIN01–04` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NMIN01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）、`B20`/`D04` 历史兼容回归及全量 `npm test` 740/740 通过（独立证据见 `evidence/T111-run01/`）。浏览器 UI 实测（`domain_ui.py T111`）：1096 米诺斯（`MIN01`）核验 `MIN_F1` / `MIN_F2` 启用与前置限制、军官任免、专研与 `SPEC_MIN` 专长及国家目标显示；开局启动 `MIN_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NMIN01` 窗口，确认 `NMIN01.A`（`food -4`、`stability 5`、6 回合后 `credit 2`）与 `NMIN01.B`（`food -3`、`reserve 3`、6 回合后 `intel 2`）预览与选项均可用，导出 `MIN-10.json` 后执行 `NMIN01.A` 并存档刷新推进一回合确认 `已决 NMIN01.A` 持久留存且不可重复提交。

### T112 · 汐斯塔（火山疏散队）

定向 12 项（`country-cards.test.mjs` 含 `NSIE01–03` 双案、国策 `SIE_F1..6`/专研 `SIE_T1..2`/军官 `SIE_O1..2`/开局驻地 `SIE01`、`SIE01` 1096 固定聚落不可迁城约束、`SPEC_SIE` `disaster` 专长有效与失效对照、通畅与封路履约）、原验收 78/78（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 4/4（`NSIE01–03` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NSIE01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 752/752 通过（独立证据见 `evidence/T112-run01/`）。浏览器 UI 实测（`domain_ui.py T112`）：1096 汐斯塔（`SIE01`）核验 `SIE_F1` / `SIE_F2` 启用与前置限制、军官任免、专研与 `SPEC_SIE` 专长及国家目标显示；开局启动 `SIE_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NSIE01` 窗口，确认 `NSIE01.A`（`timber -3`、`repair 4`、6 回合后 `study 2`）与 `NSIE01.B`（`cash -3`、`goodwill 3`、6 回合后 `archive 2`）预览与选项均可用，导出 `SIE-10.json` 后执行 `NSIE01.A` 并存档刷新推进一回合确认 `已决 NSIE01.A` 持久留存且不可重复提交。同步构建打包 M4 试玩目录 `play/M04_T112/`。

### T113 · 玻利瓦尔（自治民兵）

定向 14 项（`country-cards.test.mjs` 含 `NBOL01–04` 双案、国策 `BOL_F1..6`/专研 `BOL_T1..2`/军官 `BOL_O1..2`、`BOL01` 与 `BOL57` 法理/行政/实控/征税区分、`SPEC_BOL` `cut_supply` 专长有效与失效对照、`B23`/`D05`/`D06` 历史隔离与通畅/封路履约）、原验收 98/98（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 5/5（`NBOL01–04` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NBOL01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 766/766 通过（独立证据见 `evidence/T113-run01/`）。浏览器 UI 实测（`domain_ui.py T113`）：1096 玻利瓦尔（因 `BOL01` 行政受限 `DOS`，开在可调度仓站 `BOL57`）核验 `BOL_F1` / `BOL_F2` 启用与前置限制、军官任免、专研与 `SPEC_BOL` 专长及国家目标显示；开局启动 `BOL_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NBOL01` 窗口，确认 `NBOL01.A`（`supply -3`、`credit 4`、6 回合后 `goodwill 2`）与 `NBOL01.B`（`pp -4`、`reserve 3`、6 回合后 `intel 2`）预览与选项均可用，导出 `BOL-10.json` 后执行 `NBOL01.A` 并存档刷新推进一回合确认 `已决 NBOL01.A` 持久留存且不可重复提交。

### T114 · 哥伦比亚（拓荒机动队）

定向 10 项（`country-cards.test.mjs` 含 `NCOL01–02` 双案、国策 `COL_F1..6`/专研 `COL_T1..2`/军官 `COL_O1..2`/开局驻地 `COL01`、`SPEC_COL` `new_town` 按 `age < 12` 切换 `buildBP` `2500 / 0`、1096 建镇规则保持及 `B12`/`D12` 电网科研共存回归、通畅与封路履约）、原验收 60/60（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 3/3（`NCOL01–02` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NCOL01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 776/776 通过（独立证据见 `evidence/T114-run01/`）。浏览器 UI 实测（`domain_ui.py T114`）：1096 哥伦比亚（`COL01`）核验 `COL_F1` / `COL_F2` 启用与前置限制、军官任免、专研与 `SPEC_COL` 专长及国家目标显示；开局启动 `COL_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NCOL01` 窗口，确认 `NCOL01.A`（`study -2`、`gridLoad -6`、12 回合后 `study 2`）与 `NCOL01.B`（`cash -6`、`repair 4`、12 回合后 `credit 2`）预览与选项均可用，导出 `COL-10.json` 后执行 `NCOL01.A` 并存档刷新推进一回合确认 `已决 NCOL01.A` 持久留存且不可重复提交。

### T115 · 谢拉格（雪线接力队）

定向 10 项（`country-cards.test.mjs` 含 `NKJE01–02` 双案、国策 `KJE_F1..6`/专研 `KJE_T1..2`/军官 `KJE_O1..2`/开局驻地 `KJE01`、`SPEC_KJE` `mountain` 专长山地/平地对照及 `B10`/`D07` 三条件反例不干扰回归、通畅与封路履约）、原验收 60/60（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 3/3（`NKJE01–02` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NKJE01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 786/786 通过（独立证据见 `evidence/T115-run01/`）。浏览器 UI 实测（`domain_ui.py T115`）：1096 谢拉格（`KJE01`）核验 `KJE_F1` / `KJE_F2` 启用与前置限制、军官任免、专研与 `SPEC_KJE` 专长及国家目标显示；开局启动 `KJE_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NKJE01` 窗口，确认 `NKJE01.A`（`med -2`、`repair 4`、6 回合后 `goodwill 2`）与 `NKJE01.B`（`pp -3`、`credit 3`、6 回合后 `intel 2`）预览与选项均可用，导出 `KJE-10.json` 后执行 `NKJE01.A` 并存档刷新推进一回合确认 `已决 NKJE01.A` 持久留存且不可重复提交。

### T116 · 萨米（树痕向导）

定向 10 项（`country-cards.test.mjs` 含 `NSAM01–02` 双案、国策 `SAM_F1..6`/专研 `SAM_T1..2`/军官 `SAM_O1..2`、`SAM01` 非城市 `seat` 与 `SAM51` 开局仓站兼容、`SPEC_SAM` `stale_intel` 有界侦察对照及 `B16`/`D08` 不干扰回归、通畅与封路履约）、原验收 60/60（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 3/3（`NSAM01–02` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NSAM01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）及全量 `npm test` 796/796 通过（独立证据见 `evidence/T116-run01/`）。浏览器 UI 实测（`domain_ui.py T116`）：1096 萨米（因 `SAM01` 非城市，开在可调度仓站 `SAM51`）核验 `SAM_F1` / `SAM_F2` 启用与前置限制、军官任免、专研与 `SPEC_SAM` 专长及国家目标显示；开局启动 `SAM_F1`、专研与 `REC01` 并推进至第 10 回合进入 `NSAM01` 窗口，确认 `NSAM01.A`（`supply -3`、`intel 5`、6 回合后 `justice 1`）与 `NSAM01.B`（`timber -4`、`risk -4`、6 回合后 `loyalty 2`）预览与选项均可用，导出 `SAM-10.json` 后执行 `NSAM01.A` 并存档刷新推进一回合确认 `已决 NSAM01.A` 持久留存且不可重复提交。

### T117 · 高卢（老近卫纵队）

定向 32 项（`country-cards.test.mjs` 含 `NGAU01–12` 双案、国策 `GAU_F1..6`/专研 `GAU_T1..2`/军官 `GAU_O1..2`/开局驻地 `G1`、`GAU` 仅限 `1029` 开局校验、`SPEC_GAU` `after_capture` 有效与失效对照、跨 162 回合与 `A01–A48`/`C01–C12` 标记不干扰及通畅/封路履约）、原验收 250/250（`PASS_REPORTED_RUNTIME_TRACE`）、V8 审阅 13/13（`NGAU01–12` 为 `FIXTURE_TRACE_CONSISTENT_REVIEW`，`NGAU01-normal` 为 `NORMAL_TRACE_CONSISTENT_REVIEW`）、`stories.test.mjs + event-cards.test.mjs` 249/249 及全量 `npm test` 828/828 通过（独立证据见 `evidence/T117-run01/`）。浏览器 UI 实测（`domain_ui.py T117`）：1029 高卢（`G1`）核验 `GAU_F1` / `GAU_F2` 启用与前置限制、军官任免、专研与 `SPEC_GAU` 专长及国家目标显示；开局启动 `GAU_F1`、专研与 `REC01` 并推进至第 12 回合进入 `NGAU01` 窗口，确认 `NGAU01.A`（`cash -5`、`credit 3`、6 回合后 `archive 2`）与 `NGAU01.B`（`pp -3`、`repair 4`、6 回合后 `study 2`）预览与选项均可用，导出 `GAU-12.json` 后执行 `NGAU01.A` 并存档刷新推进一回合确认 `已决 NGAU01.A` 持久留存且不可重复提交。同步构建打包 M5 试玩目录 `play/M05_T117/`。

### T118 · 地方事务与军报

定向 `field-tasks.test.mjs` 5/5（18 类循环事务按真实状态触发与单次有界奖励、`(city, taskId)` 冷却防刷与冷却期满可重复、与一次性 `events` 冷却严格隔离、地点易手/封锁/失效拒绝结算且安全跳过旧通知、跨月存读档完全一致、多回合延迟签收）及全量 `npm test` 833/833 与 `check:data` 通过（独立证据见 `evidence/T118-run01/`）。浏览器 UI 实测（`domain_ui.py T118` 与 `smoke.py`）：进入「地方事务与军报」页签核验军报跳转（`#notice-jump-*` 定位地图并切换对应部门页签）、处理循环事务、跨月存读档整页刷新复核、旧通知跳过与失效地点 `story-place` 无异常保护均通过。

### T119 · 发展与政治 AI

定向 `ai-politics.test.mjs` 4/4（19 国 `ai.json` 权重/分支/科研/安全储备偏好明细、饥荒/财政赤字/和平繁荣三快照对照、非法/越权/不支持度 `< 30` 候选零副作用拒绝、幂等重放不双扣、同种子回放与单玩家 `apply(r)` 隔离）、`golden_smoke.py`、`economic_golden.py` 及全量 `npm test` 837/837 与 `check:data` 通过（独立证据见 `evidence/T119-run01/`；1096 17 个 AI 国家每回合开销 `+1.577 ms/turn`）。

### T120 · 外交与事件 AI

定向 `ai-diplomacy.test.mjs` 5/5（同种子回放与存读档一致、外交授权过期拒绝且零副作用、互斥条约/承诺拒绝、无力支付过滤与无合法选项 `NO_LEGAL_OPTION` 零扣费、事件 `aiWeight × exp(clamp(-2, 2, gain/40))` 与提案/签署/生效/过期生命周期及接受度阈值/违约重算）、`golden_smoke.py`、`economic_golden.py` 及全量 `npm test` 842/842 与 `check:data` 通过（独立证据见 `evidence/T120-run01/`；`1029` / `1096` `ai.turn` 耗时分别为 `0.235 / 0.419 ms/turn`）。

### T121 · 战场与补给 AI

定向 `ai-battle.test.mjs` 4/4 与 `ai-battle-challenger.test.mjs` 8/8（共 `12/12`：前线 `restock`/`supply_convoy`/`reinforce` 优先于撤退与前线进攻调度、严控 `S02` 有界侦察与 `lastSeen` 3 回合过期零泄漏未观测敌军、AI 作用域 `permitsFor`/`hostileFor`/`legalFor`、封路逐段安全撤回/改道与干净 `ROAD_CLOSED` 停步、`sample(seed, turn, 'ai-battle', nation, index)` 确定性与 `st.receipts` 幂等回执、`T046`/`T047`/`T054`/`B05.A` 行为保持）、`golden_smoke.py`、`economic_golden.py`、全量 `npm test` `854/854` + `check:data` 与 `npm run build` 通过（独立证据见 `evidence/T121-run01/`；`1096` 开销 `< 2 ms/turn`，冷态 `1.9184 ms/turn` / 热态 `0.9851 ms/turn`）。

### T122 · 地图操作与平板适配

浏览器 UI 实测（`domain_ui.py T122` 输出 `T122 OK`、`smoke.py`、`golden_smoke.py`、`economic_golden.py`、`domain_ui.py T118`）、`npm run build`、单独 `ai-diplomacy + ai-battle + ai-battle-challenger` `17/17` 与 `check:data` 均通过（`full122.log` 并行 `npm test` 为 `852/854`，0 项功能失败，2 项并行 CPU 争抢引起 T120/T121 `< 2ms/turn` 计时告警；独立证据见 `evidence/T122-run01/`）。验证内容覆盖键盘/鼠标/触控平移缩放等价性、460ms 触控长按查看与 `longPressFired` 点击防误触、连续缩放 `cellAt`/`closest` 命中检测、按优先级地名避让与 `__terraMapDebug`、`quoteTrip` 返回 `segments`/`path` 并在 `#freight-map` 绘制长单路径预览、`#routes`↔`#freight` `#trace` 跳转与 `planner.clear()` 交接、`#colorblind` 模式（`paint.ts` `cacheKey` 刷新与 `saves.ts` `camera` 排除）、`#hubs`/军报跳转，以及 `1024x768`、`768x1024`、`390x844` 响应式布局。`Q13` 物理 iPad 真机实测记为 `BLOCKED`（`evidence/T122-run01/ipad_blocked.md`）：无物理 iPadOS 真机，桌面 Playwright `has_touch=True` 触控模拟不可替代物理 iPadOS 设备测试（Safari 捏合惯性、虚拟键盘 `visualViewport` 缩放、Safari 导出共享面板及实机握持手感）。
