# 大地与冠冕 V7 · 虚构编制与人物台账
独立 JS ESM，无第三方依赖。参考范围 T045、T051、T127–T130；**不是六张主游戏任务卡已验收**。仅实现虚构游戏资料与事务记账，不计算战斗、武器性能、路线、调度、作战策略或现实行动。
 
## 复测
在本目录用 Python 3 和 Node.js 18+：
```sh
python extract_spec.py "/path/to/大地与冠冕_V7_含总指令.zip" formations-fixture.json
node test_formations.mjs formations-fixture.json
```
实际结果见 test-results.txt：62项通过、0失败。读取用户 V7 原包中的开局两种视图、编制层级、人物基本字段与单位人数/抽象装备类别；不会提取装备性能、攻击或战斗数值，不复制原包进本交付。

## 接口和覆盖
- T045/T127：initHierarchy(row,rules) 载入新编制视图；compareOpening(row,legacy,unitRows,rules) 用旧列表逐项核对22开局的唯一叶ID、类别、驻地、人数、抽象装备记录数量。两种表是同一份数据，不把旧视图追加到新视图。父级不得存人数及装备，不会重复统计；leafIds / totals 对选中父子节点去重。开局各有可用人物的验证覆盖22组。实际主引擎加载、旧档迁移 UI、生产/退役与装备实物套件/数量、科技门槛、劳力扣账不实现。
- T128：parentIndex 检测环、重复挂接、错误层级；createParent 禁新建空壳，reparent 只改隶属不改变位置，保持唯一叶、人数和抽象装备记录；旧编制可缺编，不删编号。集团军最多4军，集群最多3集团军及2舰队。blockedIds 是由真实项目提供的锁定节点集合；叶锁定会阻止移动其上级关系。新动作一旦通过即返回建议快照，调用者须按V7规则到下一回合才应用；没有真实引擎的命令排队、撤令、线路、调防及跨区审批。
- T051/T129：roster / officerEligible 按国别、时期、截止年、国策解锁、外部不可用名单筛选54名虚构人物；appoint / recall 单人唯一任命、岗位唯一及席位上限、交接回合、外部锁定阻止调整。V7 中原始任命为空；已有任命的真实旧存档须另作映射。readyTurn 为交接完成回合；真实 UI 必须以此控制可用状态。未实现成长、经验上限、伤退事件自动处理或技能效果（含不同席位加成和伤病/冷却生命周期）；不可用由主引擎明确传入。
- T130：initPersonnel / submitReplenishment / receiveReplenishment / peopleTotal 仅做抽象人数分类台账，检验类别、目标缺口预约、来源人数限制、订单唯一、安全原子拒绝。入账前后保持人数（含在途、伤员、预备、累计损失）总和；授权和可用抽象装备容纳人数由主引擎明确提供，不创建装备，不规划运输。原文700与500人例、重复提交、授权失效拒绝有独立测试。未实现整建制运输、动态道路、改道、取消、物资库存扣除、岗位与人口系统的双向联动。peopleTotal 包含累计损失用于守恒核对，不等于存活人口。
 
## 接入例
```js
import {initHierarchy, compareOpening, totals, parentIndex} from './formations.mjs';
const snapshot=initHierarchy(hierarchyRow,formationRules);
console.log(compareOpening(hierarchyRow,legacyRow,unitRows,formationRules));
console.log(totals(snapshot,formationRules));
console.log(parentIndex(snapshot,formationRules));
```
事务函数返回 {state,replayed}，不改输入快照；唯一 token 原样重试只回放，同 token 不同业务输入拒绝。持久化须将完整 state、receipts、revision 和主游戏订单在同一事务保存；授权信息是主引擎应重新核验的事实，不是本模块代发许可。开局切换重新 init，不合并旧视图。真实路径及时间推进由主游戏负责；本模块适合先接入隔离测试适配层，旧入口保持不变。回滚仅移除新增适配导入，源 ZIP 未修改。
