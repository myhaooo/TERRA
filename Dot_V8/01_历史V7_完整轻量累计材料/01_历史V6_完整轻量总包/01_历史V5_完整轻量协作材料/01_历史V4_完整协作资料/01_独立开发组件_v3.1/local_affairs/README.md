# 地方事务与治理（T118、T134）

独立 ESM 规则和事务协调层，使用真实 V7 表，不修改主游戏。不声称已完成主工程或 UI 验收。T118 的 18 项循环事务、T134 的 4 项地方政策均已核对；未提供真实地点、库存、路线、人口或资金系统，因此领域执行必须接线。

## 复测

Node.js 20+、Python 3，无外部包。仓库根目录运行：

```sh
sh delegation_bundle/local_affairs/run-tests.sh 大地与冠冕_V7_含总指令.zip
```

也接受解压目录。extract_spec.py 从 V7 提取 field_tasks.json、culture.json 和 interface_zh.json，输出临时 JSON；不重复复制原包。test-results.txt 包含原始表 SHA256 与真实执行结果。

## T118：地方事务

`LocalAffairs(data,adapters)`；`initialLocalState(game)` 创建 JSON 状态，包含 game、receipts、lastTrigger、notices、cities、migration 等。与既有 event_engine 并列，不写一次性事件账本，不调用其选择命令。

- `eligible / trigger(state, taskId, entity, ctx)`：实际地点 + 事务去重，冷却从最近实际触发回合开始；易手不清除冷却，跨月/读档不重发。ctx 为真实主回合提供的 {map,turn,monthIndex,monthEnd}，turn 单调，monthIndex 为跨年单调月序。地点实体需用 V7 稳定 ID，不用显示名。两旬用设计文档规定的连续四战役回合。
- `adapters.resolve(game,map,entity)` 返回 {exists,map,entity,owner,ownershipEpoch,kind}。ownershipEpoch 是主游戏真实易手序号，复归原主也必须变更；城市政策要求 kind='city'。
- `metrics(game,taskId,place,ctx)` 返回可核实的真实局部数值及布尔量。严格边界如候车 >2、利用率 >0.8、征用比 >0.25、观察 >12、开采 >=3 月、许可剩余=6。原著未给“低温”“长期”等数值的用明确领域布尔量，不能猜测阈值；缺字段默认不满足。storm、refuge 等只使用游戏事实，不自动生成动作或奖励。
- `noticeTarget(state,noticeId,ctx)` 返回可跳转 action='openFieldTask' 和 entity；失效/不在当前地图/地点删除/所有权变化/条件解除返回明确拒绝。 `dismissNotice` 只允许隐藏已失效旧通知。再次触发为新 notice，旧未决通知 superseded。
- `resolveNotice(state,noticeId,choiceIndex,key,ctx)` 仅接受 0/1（V7 原始中文 choice 中两个选项的顺序）。调用 `fieldHandlers[taskId](draftGame,row,choiceIndex,notice,ctx)`。处理器需验证资金、通达、权限，产生真实状态或订单，再返回 {ok:true,evidenceId}；否则拒绝。不存在处理器，不可提交。真实“运抵才增加库存”等后效交给主领域，不能因触发/选择立即发奖励。现阶段 **0/18 实际领域处理器接线**。
- 冷却按最近触发，与处置结果无关；状态仅在触发或成功选择后更新。复用同一 key 返回同回执，冲突 key 拒绝；已处置通知用新 key 也不会再次发奖励。

## T134：地方治理

- `startPolicy(state,entity,policyId,key,ctx)`：每城一项、18 回合后才可换、启动扣 PP、C02/T01 技术和工厂条件、C03/T05 技术条件。选择后等待月末维护，不能马上加效果。
- `settleMonth(state,entity,ctx)`：主回合系统必须在月末调用（六回合/月）；每城/月幂等。月末支付现金维护，欠费记录 arrears 且不发正负政策增益；独立信任因素按原文分别 −3 缺粮、−4 强制迁居、+1 P03 门诊覆盖、+1 持续六回合和平贸易。信任限制 0–100。policyOwner/epoch 不符不继续旧政，前置失效不发增益。更换后的归属及欠费追偿策略由原项目确认，未推定。
- `canGovern(game,p,ctx)`、`hasTech(game,nation,tech,ctx)`、`cityHasFactory(game,p,ctx)`、`cityMetrics(game,p,ctx)` 由游戏事实提供。cityMetrics 四项均须布尔值：foodShort、forcedRelocation、clinicCovered、peacefulTradeSixTurns。 `account(game,p,'pp'|'cash')` 读取实际国库，`pay(draftGame,p,kind,amount,receiptKey)` 扣真实账并返回 true；成功必须读回精确扣款。所有领域 adapter 同步且只操作 draft、无外部副作用；`validate(game)` 必须明确 true。
- 月末回执含 previousTrust、trust、gain、callUpBP，交给真实月初征募/当地工厂和 LAB；不要与国家级 governance.mjs 相互覆盖。整数公式 `trainingQuota(labor,priorTrust,callUpBP)` 使用 BigInt 避免浮点误差，三组 V7 例均为 200 / 224 / 190。它仅计算上限，不能凭空生人；装备经费空缺及岗位转移由人口/经济系统完成。C02 效益只加权该城份额，C01 `taxAllocation` 守恒拆分本地专款与中央税。C03 `tradePolicyGain` 仅计算相邻、TRADE、未 BAN 时税率降低 3 个百分点且最低零、每国对每月关系最多 +1；主外交系统必须按国对和月去重，模块不写外交关系。
- `migrationCap` 在信任<30 且缺粮时提供本月上限（平民千分之三向下取整）；`rankMigrationDestinations` 按信任降序、运费升序、ID 升序，过滤非邻城/无住房/无粮/跨境无许可或配额。
- `departMigration`：传来源、目的、数量、orderId、幂等 key、ctx；真实 `migrationSource(game,p,ctx)` 给 civilians、monthStartCivilians、foodShort，月内累计上限、当前人口和接收配额均检查；`migrationDestinations(game,p,ctx)` 提供邻城候选事实。真实 `migrationDepart(draftGame,order)` 原子扣来源、登记在途、预留配额并返回 {ok:true,evidenceId,arrivalToken}；必须读回真实人口扣除。不自动假设运输成功。
- `arriveMigration`：必须由 `migrationArrived(game,order,ctx)` 确认真实到达，再调用 `migrationReceive(draftGame,order,destination,ctx)` 清在途、兑现预留，将居民入户（读回人口验证）；重复回执不增人口。途中死亡、回迁、取消、路线选择等非本模块推定，交真实迁移系统。上限以主账给定月初平民人口为基线。主账负责确保在途、家属与军籍不重复。

## 接入和状态

真实游戏回合层负责日历、事件调用顺序和月初/月末；主游戏同一持久化事务保存 game 与模块账本，禁止两个旧快照并发覆盖。此目录没有修改既有 event_engine、turn_system、governance 或经济模块；接入可撤回 import/adapter。测试使用 V7 真表、模拟地点/账户/领域替身，覆盖所有 18 冷却、边界、读档/易手、失败原子性、幂等、信任上下界、欠费、无配额、真实源公式 3 个样例。主游戏运行和 UI 测试为 0。
