# 大地与冠冕 V7｜回合时钟与指令外壳（T005–T006）

独立参考实现，未接入旧游戏本体。只读 V7 规范，无须 npm、无需整个地图。用相邻 `../economy/economy.mjs` 中 `createLedger / transact` 统一持有数量与预留；不要另建第二套库存扣费。

## 使用与约定

`calendar(epoch,turn)`：回合从 1 起算，epoch 是 [年,月,1]。输出日期、当轮实际天/小时数、月末/季末标志及 monthKey。公历闰年规则（资料未规定闰年细节，接入前确认泰拉历法）。地图号独立存放，不推导年份；1029 战役从 [1029,8,1]，1096 全图从 [1096,11,1]。第 25/162 回合分别为 1029-12-01/1031-10-26；没有 162 回合强制终止。

`phaseSchedule(epoch,turn)` 只给稳定顺序及结算标记；阶段名除样例 beforeOrders 之外是本模块约定，请由适配器映射已有项目字段：

|阶段|03/01 对应事项|
|---|---|
|beforeOrders|到期义务、天气、边界、前置决议|
|orders|统一观测、修改命令、各行动主体决策|
|lockAndMove|锁单、预留、移动|
|resolveAndReceive|世界状态结算、签收|
|progressAndSettle|事业进度、月结及每18轮季审标记|
|dispatchAndSnapshot|决议派发、战史、快照|

`createClock({epoch,seed,turn})` 与 `advanceEmptyPhase(clock)` 仅推进隔离空命令时钟，纯函数，不能替代 resolveTurn。第六阶段结束才加一轮，不读系统时间，不移动原局时钟。monthSettlement 标记不是已结账回执。真实引擎应在本阶段成功处理并持久化后再推进；不得把锁单后的状态直接用空时钟推进。局部36小时危机、月结 exactly-once、存档事务尚未实现。

`randomDraw(seed,turn,subsystem,entity,index)` 使用 UTF-8 JSON 元组，FNV-1a 64位哈希加 SplitMix64 终混合，取最高53位形成 [0,1) 双精度数（非密码学算法，资料未指定算法）。地址包含独立子系统与实体；相同地址同结果，与额外界面查询、不同实体取样无关。固定 seed 类型、序列化协议及稳定实体 ID；链式抽样的 index 由游戏自身明确管理并随档保存。本模块不偷偷递增随机游标，不适用于旧随机流兼容替换。

## T006 通用指令外壳

```js
import {createCommandState,quote,submit,withdraw,lock,stockView}
 from './turn_system.mjs';
const s=createCommandState({
 map:1029,gameId:'example',epoch:[1029,8,1],seed:42,
 actors:['GAU'],revision:8,balances:{G4:{supply:21}}
});
const request={schema:6,map:1029,gameId:'example',expectedRevision:8,
 turn:1,phase:'beforeOrders',actor:'GAU',kind:'Choose',
 idempotencyKey:'example/A01/1',body:{eventId:'A01',option:'A01.A'}};
// 以下仅演示适配器接口。正式接入必须使用真正的观测、权限、事件/费用检查。
const policy={
 observe:(state,actor)=>({actor}), 
 plan:(obs,r)=>obs.actor==='GAU'&&r.kind==='Choose'&&r.body.option==='A01.A'
  ?{accepted:true,reservations:[8,2,2].map(quantity=>({account:'G4',key:'supply',quantity}))}
  :{accepted:false,reason:'NO_RIGHT'}
};
const preview=quote(s,request,policy); // 仅报价，不提交
const result=submit(s,request,policy);
stockView(result.state,'G4','supply'); // stock 21, reserved 12, free 9
const replay=submit(result.state,request,policy); // 原回执、不扣第二次
```

- 请求按 09/sample_transaction.json 采用 schema=6；revision 由新次成功动作加一。实际项目 schema 有差异时应加适配器而不是全局替换。
- `policy.observe` 和 `policy.plan` 是可信引擎适配函数（输入副本，需保持纯函数）。observe 独立负责正确过滤隐信息；plan 必须主动检查权限、互斥、时代、先决条件、路径、容量及真实费用，返回 accepted=true 与 reservations[] 或 accepted=false 与规范 reason/说明。不允许客户自己提交费用作为权威，不支持类型必须拒绝。未提供函数直接 UNSUPPORTED。空 reservations[] 可表示无费用命令。
- quote 试算完整预留但不写状态；submit 再算一次。接受之后以经济模块原子占用；任何一项不足，全量拒绝。物理 stock = free + reserved，ledger.balances 表示 free。
- 状态内 receipt 以 gameId+actor+idempotencyKey 的稳定 JSON 元组作键。先查同一请求回执，再验旧 revision/phase/turn；相同 key 不同请求（包括版本/命令类别差异）拒绝 CORRUPT，不覆盖原收据。重发应原样发送旧 request；其他新操作用新 key。仅接受的动作产生历史回执；失败不落账。更换游戏/角色身份先验权，不泄露其他角色收据。保存整个 JSON（包括 receipts、commands、history、ledger）后可重发；这不是磁盘崩溃安全写档实现。
- `withdraw(state,request)`：新 key，body.commandId 为 submit 回执中 commandId。只允许当轮该角色、未锁定的预留；原子释放，重复撤销原样回执。 `lock(state,request)`：调用方用 kind=Lock 的新请求；本角色锁所有当轮未撤单，全部 actors 锁后才进入 lockAndMove。两者只负责命令壳的权限（actor 与锁定），真正 API 路由、认证、过程权限及种类由引擎校验。两个下令阶段均可提交/锁，符合样例 beforeOrders；具体阶段门控由游戏适配。
- `quote` / 动作失败返回 reason、rule、entityId、required、available、nextAction（无具体信息时 null）。state 为拒绝前的原状态引用，只读使用；成功返回新的可序列化状态，回执与内部历史不共享写引用。
- 路程、命令执行与签收都**不在这里**。测试演示 locked 后用 economy.transact 的 consume + to='onRoad' 处理单笔虚构游戏样例，21=9+12 并保证重复出发不扣第二次。正式主程要把实际记录、运输实体、在途账及命令完成标记合并到同一事务。不能把测试中的模拟账号当成真实项目 schema。

## 测试及接入边界

在原 V7 ZIP 所在路径运行：

```sh
python -B delegation_bundle/turn_system/run_tests.py '大地与冠冕_V7_含总指令.zip'
```

读取 ZIP 内 09/constants.json、09/sample_transaction.json 到临时 JSON，不修改/提取原数据。2026-12-26 实跑 23 项通过，0失败；见 test-results.txt。也可 `node --test delegation_bundle/turn_system/turn_system.test.mjs` 运行内置极小夹具；真实源测试应使用上面的 Python 命令。测试涵盖两个纪元、指定日期、闰年/世纪/跨年、每年总天数、阶段/月季标记、不推进旧状态、确定性与独立随机地址、21/12/9、原子拒绝、权限、过期请求、同 key 跨操作冲突、撤单、全员锁定、读档重发与演示出发守恒。

|任务|独立已具备|真实游戏仍待|
|---|---|---|
|T005|六段时历、空时钟、稳定阶段、独立随机地址与检查点数据测试|现有入口/T004、实际阶段系统、游标与存档兼容、36小时子时钟、真实旧局回放|
|T006|预览/原子预留/锁定/撤回、回执、内存与JSON重发; 与 economy 共用 ledger|真实观察与权限/路网/费用/互斥适配、战史原子落盘、进程崩溃恢复、实际运输离站/到达、真实全员回合结算|

**回滚**：本模块无外部写入，撤销接入 import 即回到原逻辑；试验用单独新档，不修改旧存档，不将本模块的独立测试标为卡片本体验收通过。接入时逐卡在原项目重跑测试、记录变更与风险，再更新 PROGRESS.md。

依据：03/01_总体设计.md、09/constants.json、09/sample_transaction.json、09/接口与存档.md、10/tasks/T005.md、T006.md。
