# V7 事件引擎独立模块：T052–T053 / T054–T078 接口

**状态：独立事件事务层可执行；主项目未集成。** 仅使用原始 V7 数据包，不改游戏，不造战斗或运输结果。T052/T053 有独立实现和测试；T054–T078 的 132 个操作已全部建立注册表、签名与选项白名单校验，但实际领域处理器 **0/132 接线**，尚不能视作 25 张任务卡完成。

## 运行

依赖 Python 3、Node.js 20+，无 npm 安装，无网络依赖。

```sh
sh delegation_bundle/event_engine/run-tests.sh 大地与冠冕_V7_含总指令.zip
```

也支持解压目录。脚本临时读取 08/09 权威文件，检查 25 张任务卡的完整命令覆盖；数据仅放在临时目录，不重复打包 V7 源文件。测试使用真实事件定义及 choice_vectors，但领域状态为显式模拟数据。已实际通过 **22/22** Node 测试，包含 A01、B09、A02、A04、A08、B02、D01、NGAU01/02、NMIN01、全部 6 个 arrival 分支；见 test-results.txt 和 source-log.json。172 事件、344 选项、132 命令键。主游戏运行及游戏结果验收 0 次。

## 状态和接口（由 Codex 接入）

```js
import {EventEngine, initialState} from './event_engine.mjs';
const engine = new EventEngine(data, adapters);
let state = initialState(gameState);
// ctx 来自主项目回合引擎，不能在事件层自行推进时间
const ctx = {map:1029, turn:1, year:1029, month:1, phase:'beforeOrders'};
const observed = engine.observe(state,ctx); state=observed.state;
// observed.eligible 只表示触发条件满足，readyChoices 还需适配器已注册。
const result = engine.choose(state,'A01.A','client-request-001',ctx);
state=result.state; // 只有成功后提交
const settlement = engine.settle(state,ctx); state=settlement.state;
```

- `data` 由 load_v7.py 生成：events/vectors/predicates/commands/operations/stats/cards。构造时逐条对照原始向量、匹配命令签名和对应选项，不允许任意命令。
- `state.game` 是主状态的纯 JSON 快照，`state.events` 是持久化事件账本（决定、幂等请求、观察标记、归档、延迟队列、已执行 ID、到货令牌）。主项目应在同一持久化事务/CAS 内提交二者，禁止并行使用同一个旧快照写回，以避免并发重放。不得把未成功提交的 draft 暴露给玩家。
- `ctx.turn` 是全局单调**逻辑回合**，`ctx.modernTurn` 是 modern_start 相对回合，year/month 来自主日历。三种 phase 由主引擎提供。窗口闭区间，年份/月和相对回合同时检查；日期文本不当作回合。当前地图必须匹配事件 map；旧地图的延期效果须由主项目保留相应领域和 settle 上下文。地图切换后的结算迁移规则尚待接线。
- `adapters.canDecide(game,meta)` 必须明确返回 true（真实所属、决策方存续等）。`predicates[rule](game,meta)` 返回真实条件布尔值，未注册或非 true 均不满足；`readField(game,key,meta)` 返回数值给 check/all，缺字段、非法类型均不满足。`history(game,id,meta)` 验证真实已有历史（或独立账本决定）；观察标记不算决定。boostIf 从已提交 choice flag 获取优先级，排序按优先级降序、事件 ID 升序。
- `handlers[key](draftGame,args,meta)` 同步、无副作用地只改 draftGame；必须验证真实目标、归属、权限、库存和业务规则，再返回 `{ok:true,evidenceId:'真实订单或状态变更ID'}`。缺处理器、异常、失败或无证据回执则事务拒绝，不提交任何变更。不得用固定 success 代替玩法；示例测试处理器只是测试替身。需要运输到货的命令还返回唯一、可持久化的 arrivalToken。
- `stats.read(game,key,definition,meta)` 与 `stats.write(draftGame,key,newValue,definition,meta)` 负责将 key 解析到正确国家/仓库，不允许默认全局余额。无 existing 字段则拒绝；overrideIfMissing 按 V7 初始值。写入须返回 true 且读回一致。库存、cash/ip/pp 不允许负余额；其他指标上下界由领域 validate 校验。
- `validate(game,meta)` 必须明确返回 true，检查完整状态与领域不变量（含命令内部的扣减，不允许负库存、越权或错属）。失败不提交；沙箱只保护 draft JSON，不防止错误适配器向外发送网络请求或修改全局变量。禁止此类副作用。
- 数值 after 从当前全局逻辑回合算起。`settle`只处理到期项目；独立失败保留待重试队列及诊断，成功一次即移除待办并记录 effectId。一次选择允许多个延期项目，**各延期项目独立原子提交**；并非将所有未来回合锁成同一事务。
- 到货类型要求当前选择只有一个正确关联的 arrivalToken（多命令分支仅实际负责到货的命令返回 token）。`arrived(game,token,meta)` 必须基于真实到达记录，不能根据经过回合数推定。令牌不可跨选择复用。
- followUps 只写观察名单。不会立即触发后续事件、替代条件、真实历史或决策。再次条件满足时才能由主项目选择；未满足且超过窗口时归档。关键剧情的替代检查仍需主领域实现。
- B09 仅检查原始结构化条件及 interrupt phase；切换六个危机回合由回合模块和游戏领域协作，事件层不推进全局时钟。

## 任务对应和剩余缺口

|卡号|交付|尚待主项目完成|
|---|---|---|
|T052|窗口、优先级、阶段、check/all、historyOrDecision、boost、观察/归档|真实领域谓词、日历和 UI 联调，关键剧情替代检查|
|T053|白名单、幂等选择、事务草稿、延期、到货、回滚|真实仓库或订单、真实持久化及并发、到货监听接线|
|T054–T078|source-log.json 列出每卡操作，共 132 个；按真实参数、签名、选项 ID 拦截|全部真实处理器及领域测试，不能跳过|
|T083–T117|同一 V7 权威源，可接入前两个 acceptance 验收包|输出真实 trace 并验收，不把本模块替身当作真实游戏证据|

回滚：该目录是完全独立模块，主项目尚未修改；删除临时目录即可撤销测试。后续仅通过适配器接入，保持原项目 API。
