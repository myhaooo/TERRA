# 大地与冠冕 V7｜历史图层、阶段评分和继承审计（T079–T082）

独立可复用 ESM，依赖相邻 turn_system/turn_system.mjs 的六段月历；不启动本体、不调用事件效果、不改历史资料或存档。此处“历史”是虚构泰拉背景史，与玩家实际走出的分支严格区分。

## T079 历史窗口与地形

- timelineAt(timeline,'1031-10-17') 按原资料的年月、年份/日期区间及“以后”查询，仅返回 descriptiveOnly 背景记录。背景史从不强制执行事件。
- planLayers(eras,{map,date,mode,flags,confirmedLayers,coastalSide}) 遍历13组覆盖；mode 为 independent/inherited；flags 仅认显式 true 的权威分支事实，confirmedLayers 是适配器确认的候选。不凭日期修改控制权。返回 future/otherMap/undetermined/superseded/missingFlag/previewOnly/candidate/treatyVerificationRequired 等状态，全部 mayMutate=false。独立开局须剧本适配器选定；任何战后移交必须另验实控、存续、已签条约和账本。
- 1038 不知具体分界日，年内须提供 coastalSide='before' 或 'after'，否则保持 undetermined。现代底图已为灾后。
- coastalPatch(rows,patch,'reverse'|'forward') 用 south.coastalPatch 的 [col,row,此前,此后] 生成新地形行。174格全部匹配源 glyph 才通过，重复应用、已有异变、越界或重复格均拒绝，原输入不动。输出需重验港口、陆海路网、订单、权利、主权、资源的清单，不负责开放航段或实际重绘。海域/地下层是独立逻辑，不猜坐标或税权。

## T080 局部危机时间计算（非事件引擎）

crisisEligible(B09,date,metrics) 检查原定义4项精确条件与1096-12/1097-01窗口；缺任一项不触发。引擎还须核查 once、事件派发和已有决议以及 D11 的 B09 前件。
createCrisisClock({event,date,metrics,epoch,parentTurn,offsetHours}) 校验日期与普通回合实际小时对应，生成36小时局部快照；stepCrisisClock(state) 消耗6小时，返回新父时间位置与 monthBoundaries；第三段JSON读档可继续。第一段后以 stepCrisisClock(state,{stop:true}) 返回30小时未用时间，保留实际6小时消耗。禁止关闭后推进。

turn/offsetHours 是普通时间坐标，只自然跨边界，不是额外六个普通回合。monthBoundaries 是待处理的去重月份键、不是成功月结收据；主程须按真实 settleMonth 幂等键消费。不得用返回的普通 turn 直接重跑全部阶段。冻结原界面、局部选择、D11派发、真实阶段同步持久化尚未实现。

## T081 双图评分与续局

示例（objectives 载自 09/objectives.json；metrics 必须由真实统计提供）：

    evaluateObjectives(objectives,{map:1029,nation:'GAU',
      metrics:{selfRule:1,factories:3,peakTowers:3,wings:2,peaceOrEvac:0}})
    // score 80, active false, outcome conditional, canContinue true
    reviewStatus(objectives,{map:1029,turn:162,turnCompleted:true,reviewed:[]})
    // due true, reviewKey '1029:162', noHardEnd true

- 1029 五项各20分，activeAny 按定义。>=70且主动项通过为 victory；>=50但不胜为 conditional，其余 crisis。
- 1096 前四项 round(20×比率)，第五项 allGte 全满足20分。使用 meanStability(0–100)、servedCityMonths/cityMonths、populationOnLiveRoutes/population、fulfilled/due。空分母得0，分子大于分母、负数、缺失或未知国家均拒绝。无条约不得履约分；不默认缺失指标为0或满分。
- 1029 第162轮末报告，163–420是战后/重建时间区间，421以后继续；1096 第216轮末首评，此后按定义72轮滚动。reviewStatus 只在指定回合完成时 due，reviewed 是真实已生成报告回合。不可错过后拿较晚快照冒充旧报告。stage 只是时间区间标签，非实际政治状态。canContinue/noHardEnd 始终 true。
- 真实控制区、人口/通量/签收/许可统计、事件去重、现代滚动窗口、快照落盘及续局 UI 待接入。此处不构造历史。

## T082 地点与账本审核

identityIndex(identities) 根据权威 placeId 与两图 site ID 构建双向索引。lookup(1029,'L1',1096) 返回 placeId=LEI01、target.id=LEI01、target.name=崔林特尔梅，名称变化不改ID。单图标识 unpaired，未知标识 unknown，禁止同名猜测。validateSite(map,siteId,placeId) 仅验明确绑定。

reconcileInheritance(index,{mode,fromMap,toMap,parentId,source,proposed}) 只读审核：
- 独立局不得提供 parentId 或历史账本。
- 继承源行 {id,siteId,placeId,key,amount,status}。id 唯一，key 为明确计量单位（人口、资金分、库存等不同键），amount 为非负安全整数，status 为 anchored/moved/destroyed/uncertain。源交接账须是已对齐实际存量或待查额，不能把毁坏前货物冒充可用库存。
- 每条唯一对应 proposal 为 {id,key,amount,origin:'inheritance',mode:'replaceNotAdd',disposition:'match',siteId,placeId} 或 {…,disposition:'hold',reason}（无目的地）。match 只认双向身份精确、原地且 placeId 一致；迁城、毁损、未知者只能人工挂账。
- 输出 sourceTotals/matchedTotals/heldTotals、匹配与挂账明细，检查分键守恒，拒绝超额、遗漏、重复、来源不明。apply=false 不执行转移。replaceNotAdd 仅审计标识，真实引擎须在新档重算以保证开局账本不重复计入，此处不保证实施。审计整条、不支持拆行；主程如需拆行，先建立唯一原子子行与父明细对账。实际历史、资产债权承继、挂账消解、原档文件验证未实现。

## 测试与边界

运行：
    python -B delegation_bundle/history_objectives/run_tests.py '大地与冠冕_V7_含总指令.zip'

读取原 V7 ZIP 临时夹具：01/timeline.json、02/eras.json、02/layers.json、02/identities.json、02/1096/grid.json、09/objectives.json、08/events.json 中 B09/D11。无需 npm，不在交接包重复保存地图。实跑40项通过，0失败，见 test-results.txt。

|任务|独立测试证据|尚未真实执行|
|---|---|---|
|T079|13组覆盖规划，日期/前件，无强制分支，真实1096网格174格逆正向一致（H02部分）|动态权利、条约、港口路网复核、商单改道、地表外层|
|T080|B09四前件、跨月6×6小时、第三段JSON恢复、第一段早停（H03部分）|事件/界面、D11派发、月结事务与真实档案|
|T081|4战役国/18现代国、主动项、零条约、162/163/420/421/4854、216/滚动（H01部分）|真实统计、报告及续档、长局回归|
|T082|168对双向身份、迁城/毁仓挂账、独立局无承继、守恒与拒绝重复（H04部分）|真实档案桥接、地区资产债务迁移、S01崩溃恢复|

源依据：T079–T082、03/01_总体设计.md、09/接口与存档.md、09/测试与性能.md 和上述数据。回滚仅需移除独立 import；无外部写入，测试不触碰原游戏或资料。任何卡最终通过须真实项目逐卡验收，不能把本离线工具当作已完成任务。
