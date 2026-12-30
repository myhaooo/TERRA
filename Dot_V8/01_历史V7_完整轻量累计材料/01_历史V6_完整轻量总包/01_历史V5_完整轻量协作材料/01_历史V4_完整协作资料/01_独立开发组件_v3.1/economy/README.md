# 大地与冠冕 V7｜独立经济工具（ECON v1）

**先读：**本包为 T024–T036 用到的独立计算与事务基础，不是主游戏替代品，也不是整批任务完成证明。未读取或改动 Codex 当前本体、旧存档、V7 资料。主程接到相应任务时仅取需用函数、确认真实单位与接口，使用游戏实际状态测试，随后更新 PROGRESS.md。

## 最小接入

`economy.mjs` 是无依赖 ESM，Node 与现代浏览器均可直接 import：

```js
import {marketPrice, tradeQuote, createLedger, transact} from './economy.mjs';
const price = marketPrice({baseCents:700,previousCents:700,supply:10,demand:18});
const quote = tradeQuote({unitPriceCents:price.priceCents,quantity:3,weightPerUnit:2,length:49});
// price.priceCents === 820，quote.escrowCents === 3058（E02）
```

所有金额一律整数分，人口、资源量为整数；比率 bp=万分之一，接受安全整数，内部计算使用 BigInt，输出均普通 JSON 可序列化值。显示价格和托管按两位四舍五入，月终增长使用向零截断，分数独立余数。**不要先舍入中间步骤**。财政静态函数按全额征收、指定税基与开局实役进行试算，与实际跨城权利、公共支出、订单和债务结算分开。

## 接口

- `verifyOpening(cities,start)`：从两份城市表分别汇总同地图同国开局（城市数、人口、七类工种、库存、建筑、税基），反复调用无副作用；不可同时再把国家汇总库存另加一遍。`aggregateCities` 只处理**一张地图**，由适配器选图。禁止重复城市 ID。
- `initialLabor(pop)`、`checkWorkforce(w,available)`：按 floor(42%P) 与七工种守恒验证；`registerActive` 为初始化登记，先占 military，再占 free，并返回锁定数，**不从居民减一次，也不应重复执行登记**。`reassign` 单笔岗位改派，接受当回合累计使用量与实际锁定数；普通 5%、紧急 12%；紧急动荡 +2 须主程在同回合记录一次，未在纯函数里改权威国家状态。
- `populationGrowth` 自然增长量和余数；foodShortageBP 0–10000，remainder 保留分母 10^10 的有符号余数；迁居、死亡、住房仍由主程处理。`foodRequirement`、`farmOutput`、`extractOutput`、`infectionUpdate` 为基础口粮、开采、感染计算；建筑加产、可达半径、净化减免、有效诊疗由主程实测并作为输入传递。函数不解释或伪造设施效果。
- `recipeBatch` 只计算单条产线的同一比例上限，参数 workers、stock、powerBP、conditionBP，quantityScale 表示每标准资源单位多少实际最小单位。返回 input、output、inputRemainder、outputRemainder、exact、rate、scaleUnits。**exact=false 时不得直接从 stock 按截断数字扣账并发放产物**；相同分母余数放入专用账户、先确认精度或使用足够的最小单位后由主程原子结算。多个工厂需依序锁料、实际分配电力与共有工时，不能并行复用同一库存。本轮不实现调度器。
- `fiscalStatic` 采用 V7 基础算式（incomeBase、稳定、年代、税基场景、upkeep100、workers、active、treasury），返回六项报告分值及预测六个月余额。按样例基准 10000bp、封锁6500bp、繁荣11500bp，**不是自动改变实际税率的命令**。实际征收权、账期、控制日、利息以及本月余数由主程建立。
- `marketPrice`：V7 价格目标 clamp、实际通量权重、70/30 平滑，单位价格分。reserved=0 不连接市场，marketCents 由真实可达市场计算；断路用 flow=0。例 E02 目标价1100分、现价820分。 `tradeQuote` 仅全陆路或全铁路报价（后者按55%运费），混合运输、保险、制裁、真实路径权利必须由主程处理，不擅自假设混合段取整。最大关税3000bp。
- `createLedger(balances)` 与 `transact(state,{id,actions})`：独立、无副作用的原子事务 primitive。每个余额单位对应自己的键（建议现金 `cashCents`，避免与资源数量混淆）。支持 reserve、release、consume（可带目标 account 到账）和 transfer。reservation 唯一；相同 id + 相同 actions 返回原收据（不再次扣减），不同 actions 拒绝 KEY_CONFLICT。任何步骤失败原样返回旧 state。保存整个 JSON 再读档即可重放；不同 campaign 人工使用不同状态或键空间。实际权限、expectedRevision、合同、运单签收、仓储容量和事件回执应在**主程**原子事务边界校验，本函数不担当权限判断或真实货运。

示例：
```js
const old=createLedger({buyer:{cashCents:3058},seller:{cashCents:0}});
const req={id:'campaign/trade/001',actions:[{
 type:'reserve',account:'buyer',key:'cashCents',quantity:3058,reservation:'h1'
}]};
const r=transact(old,req);
// r.state.balances.buyer.cashCents=0; old 不变
// 取消时换唯一请求 id，action=release，不会重复退款。
```

## 卡片边界（仅独立模块完成，全部真实工程验收待办）

|任务|可复用组件|仍待本体|
|---|---|---|
|T024|22开局城市库存、人口、工种、建筑、税基核对；余额初始化|建城账户、明细界面、存档及真实初始化幂等|
|T025|七类分工、现役分配、限额单笔改派|各城锁工汇总、紧急动荡、复员实际状态|
|T026|自然增长与有符号余数|迁徙批次、住房、人口与劳力月末衔接|
|T027|粮需求、基础产量、感染压力计算|开采地格、设施、污染、医院优先、连续缺粮|
|T028|单产线共同投入率、明确余数|全厂排产顺序、共享工时、电力、实际库存原子提交|
|T029|66行静态财政对照，余额事务 primitive|真实月结、债券、税权、控制日与欠款|
|T030|本地目标价、连通权重及平滑|计算各城需求、实际运输量及连通权重|
|T031|E02报价、预留、签收基础、拒绝/退款/重放幂等|合同、路线授权、制裁、损失保险、集团结算|
|T032|预留工具可作费用与材料基元|勘址、科技与工位、施工计时、取消、升级|
|T033|单批配方和设施完好率输入|真实设施挂接与月末产量变化|
|T034|未实现（地图模块另行负责部分基础）|动态线路、地块权限、科技与版本|
|T035|未实现|新建城市、迁居与索引|
|T036|静态 E01 部分与 E02、E04 数值；E03 部分边界|真实六个月游戏回归及月末读档差异|

## 可重复的测试

本次：`node economy/test_economy.mjs <fixture.json>` 100项通过、0失败。包含12个基础/边缘测试，22个从实际 V7 读取的独立开局对账，66个财政敏感性数据行对照（每列误差 ≤2 分）。E01 事务储量不重扣，E02 820分与3058分精确一致；错误输入、超额岗位锁定、支付后第二操作失败时原子拒绝、重复退款、延期外部状态仍保留。

```sh
# 在任意路径，以下假设当前目录为 economy；Python 只读 ZIP，JSON 写到明确的新文件。
python extract_spec.py "/path/to/大地与冠冕_V7_含总指令.zip" economy-fixture.json
node test_economy.mjs economy-fixture.json
# 无 V7 原包时可运行 12 个独立基本测试：
node test_economy.mjs
```

生成夹具约数MB，不包含在交接包；原始资料库已有 V7 总包，不需要重复下载。node 标准库，无 npm 安装。test-results.txt 是本次真实独立运行的原始记录，**不是游戏引擎测试证据**。

源依据：03/02_财政生产与贸易.md；04/starts.json, cities_1029.json, cities_1096.json；05/recipes.json, trade.json, resources.json, buildings.json, 财政敏感性.csv；06/starting_forces.json；09/测试与性能.md；T024–T036。
