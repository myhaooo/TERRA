# 大地与冠冕 V7：政治、科研、外交规则参考模块
范围 T037–T044。独立 ESM，纯规则与 JSON 可序列化状态；原项目尚未提供，**不是主游戏功能已验收或八张任务卡已完成**。不修改 V7、不安装依赖，不引用原工程路径。

## 如何复测
Node.js 18+，Python 3；在本目录执行：
```sh
python extract_spec.py "/path/to/大地与冠冕_V7_含总指令.zip" governance-fixture.json
node test_governance.mjs governance-fixture.json
```
提取器仅从原 ZIP 读取七个 JSON 表；原数据不复制到交接包。实际运行结果：123 PASS / 0 FAIL（test-results.txt）。数据驱动独立行为测试，不是 UI 或真实读档验收。

## 入口与接入边界
- T037 / T038 科研：validateTechGraph 检验依赖引用、循环与国家边界；initResearch、assignResearch、researchTurn 提供槽位、年份、前置、重复占位、每月加速2单位/每6点1进度、60%时间下限、T16 槽上限6；断电、失实验室、失约按设计正文仅暂停额外加速，基础每回合+1（任务卡有“断电暂停”简写，接入时确认）。换题以整数进度向下取整保留九成，每月第一次免费；后续付费数值未给，调用方必须完成扣费后明确 paidSwitch。month 与研究点分配由主循环传入；同一回合仅调用一次，不提供事件去重；国家专研回执带 nation，单位权限绑定留给主引擎。itemEligibility 验证科技、贸易、货架、已到货与重复持有；不实现抽四件、价格、装备槽、卸装、一次性消耗/计时或真实采购账。
- T039：monthlyPP 限额200；vote 使用席位加权与30/45门槛；localSupport 使用压力、诊所覆盖阈值。季度席位迁移、受益/受损集团归属映射、谈判 UI 未具备精确输入，留主游戏实现。
- T040：startPolicy / completePolicy / cancelPolicy 施政12回合、同组单项、最低有效期36、替换、可取消、事务幂等；替换仅移除旧持续修正，不反转已发生的稳定/信誉。取消的未耗政治点由主账明确传入，返一半向下取整。activeRates 输出当前持续值；感染压力及非稳定/信誉/政治点字段作为修正交给真实消费者解释；extraPP 仅在主引擎完成投票判定后传0或10。取消政策和国策不自行推测政治点消耗曲线。
- T041：focusEligibility / startFocus / completeFocus / cancelFocus，单槽、国别、全/任一前置、互斥、完成复核、永久传递一次、flag。focusDelivery 给确定唯一 ID 与 onComplete 实物回执，**真实仓站交付必须由主账按此ID幂等处理**，调用此查询不会派送。支持19国每国两条路线，共38条。
- T042：relationIndex 159 对关系唯一无镜像重算；validateAction / submitAction 验证14种定义、双边关系/和平/战事/许可等外部已核实条件、资金（整数分）和政治点、冷却；合法提交只扣一次。提交结果只登记谈判，不自动签署、处理同意、自动套用 onAccept 或到期清算。冷却起点当前 helper 记录提交回合，主游戏须确认实际口径并传入已计算 cooldownUntil。treatyActive / transitPermission 区分第三方、到期、贸易非军用、医疗仅医疗；在途货物处理、到期撤离路径不实现。
- T043：initPlay / playPhase / addDemand / addSupporter / resolvePlay 三期各6回合（start为首回合的零基偏移），最多2次附加要求、一期一次且紧张+8；期二支持者必须由主账证明订单库存和路径，拒绝并不自动开战，失败仅解锁后续宣战许可，撤回信誉-4。中途调停/接受可收束。抵押扣取、担保真实性、外交评分、外交 UI 和主游戏具体 P02 剧情不在模块内。
- T044：defensiveResponse 仅被动受袭且有效双边盟约，历史许可布尔值仅作为已核实的主引擎输入，不能自行产生；停战区、撤军、占领移交、税权唯一登记、命令再鉴权及战争状态持久化全部留真实引擎。

### 示例
```js
import { initResearch, assignResearch, researchTurn, initGovernment,
 startPolicy, completePolicy, activeRates } from './governance.mjs';
let r = initResearch('URS',5);
r = assignResearch(r, tech,0,'T01',1096,0);
r = researchTurn(r,tech,{month:0,points:{T01:12},powered:true}).state;
let p=initGovernment('URS',62,62);
p=startPolicy(p,policies,'P01',0,'unique-start-id').state;
p=completePolicy(p,policies,'P01',12,'unique-complete-id').state;
console.log(activeRates(p));
```
政府/外交事务用唯一 token，原样重复为 replayed=true，同 token 不同输入抛错；方法不原地修改传入状态，失败保持原样。调用方必须在同一持久化事务保存 state 和 receipts，不能将独立调用等同真实数据库提交。外交 submitAction 输入 state 至少含 pp、cashCents、receipts，conditions 来自主引擎验证。实际真实项目接口未确认；请先建立适配层和存档迁移，不要替换整个游戏。回滚方法：不接入或删除从主工程新增的 import 与适配器即可，V7 原包不改动。
