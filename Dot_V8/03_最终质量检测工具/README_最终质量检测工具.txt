《泰拉：帝国时代》最终质量检测与成果验收（独立离线工具）
位置用途：给 Codex 在真实项目内导出证据后运行；不会接管引擎，不修改游戏、存档或任务卡，不依赖网络、额外Python库。此前独立验收包包含静态数据和领域测试，本包补的是最终真实成果统一审计。当前未取得真实源码，实际项目和实机均 NOT_RUN。示例是人为构造数据，绝不能当成T087或任何任务完成证据。
一、最小调用
1. python -m unittest -v test_quality_tools.py
2. python audit_quality.py synthetic_demo_packet.json --evidence-root .
   输出 SYNTHETIC_FIXTURE_ONLY_REAL_GAME_NOT_RUN（自测结构和失败检测，不是游戏通过）。
3. Codex从当前真实构建，按照本目录证据格式导出 quality_packet.json、证据日志、两个实际连续/存读档回放、真实账本、事件状态和任务签卡报告，运行：
   python audit_quality.py quality_packet.json --evidence-root ./evidence --out quality_result.json
   BLOCKED=退出码2：证据缺失或检测到问题；EXPORTED_EVIDENCE_GATES_PASS_NOT_INDEPENDENT_PLAYTEST=导出的证据一致、门槛均报告通过且文件摘要一致，不等于Dot亲自重跑游戏。
4. 交付真实工程时：python audit_delivery_zip.py 实际源码复核包.zip
   ZIP安全路径、全成员摘要和角色通过 => ARCHIVE_INTEGRITY_PASS_RESTORE_NOT_RUN。缺manifest => INCOMPLETE_MANIFEST，不代表旧包一定损坏，意味着需补证据。真实清洁目录恢复、启动游戏、导入旧档、重跑测试仍不可省。

二、数据契约：请映射真实字段，而不是为了通过工具伪造引擎字段。
顶层 schema="terra.quality-evidence.v1", provenance="ACTUAL_ENGINE", build=真实构建ID。全部记录以实际引擎数据为准，同一构建和真实起点可重复。不支持跨构建的直接确定性差异；旧档导入后在同一当前构建跑连续/读档对照。testReports使用本包16发布门槛；每条“实际游戏通过”必须报告实际命令、全部测试计数、模式和真实日志路径及 SHA256。证据文件路径相对 --evidence-root，绝对路径、..、软链跨根目录不接受。日志摘要只证明所引用文件一致，不证明日志内所有陈述都真实，仍需复核。
- replayCases:[{id, mode, status, scope:"FULL_WORLD", fieldCoverageDeclaration, coverageReviewEvidence:{path,sha256}, provenance:{build,scenario,country,seed,commandStreamSha256,startSaveSha256,finishRound,rngStateId}, leftRun:"CONTINUOUS",rightRun:"SAVE_RELOAD",leftEvidence,rightEvidence,left,right,presentationExclusions:[]}]. 左右必须由同起始真实存档+同指令序列+同seed运行，完成回合一致，包含整个世界模拟（两图、全部国家; player仍只控制一个）、时钟、随机状态、订单、人物、仓库、财政/人口、城市与路线、事件pending与冷却、权限、历史事实。绝不能删掉实际状态或仅比较摘要对象。固定允许排除 /presentation/mapViewport、selectedPanel、selectedEntity、zoom、scrollOffset、theme；其他字段/数组顺序/类型/数值一律精确比对。声明覆盖必须有独立审查证据，两个剧本均需至少一组。
- ledgerCases:[{id,mode,status,build,scope:"FULL_LEDGER",evidence,opening:{account:{resource:整数}},closing:{...},receipts:[...],attempts:[...],orders:[...]}]. 对完整账户/资源集合，使用整数最小计量单位并显式记录0；本工具不假设不同资源可互换，不允许浮点、默认为0的漏字段。持续时间内所有实际增量都必须包括，既有余额、账户和资源由真实引擎导出。
  receipts 权威回执每个 txId、idempotencyKey只应出现一次：{txId,idempotencyKey,requestFingerprint,status:COMMITTED/REJECTED,round, effectIds:[],entries:[{account,resource,delta}],boundary:[{resource,delta,kind,factId}],settlements:[{orderId,amount,kind,factId,approvalId?}]}。
  boundary只允许PRODUCTION/CONSUMPTION/AUTHORITATIVE_MINT/AUTHORITATIVE_BURN/EXTERNAL_IMPORT/EXTERNAL_EXPORT/APPROVED_ADMIN_ADJUSTMENT，并引用真实事实ID、源/汇方向一致。内部交易净额应为0；生产/消耗/外部变化需真实原因和分类，不能把无法解释的误差记作“调整”。实际事实审核由人/真实引擎完成；此工具检查代数一致与显式证据，不判断一个事实ID是否真的合理。
  attempts按实际时间记录所有尝试（包括首发与重试）: {attemptId,idempotencyKey,receiptTxId,requestFingerprint,status:COMMITTED/REJECTED/REPLAYED}。重复只能返回相同receipt和fingerprint，不能再记账。不同载荷不得共用同key；冲突请求必须由适配层记录为单独被拒绝的key及原因。
  orders: {orderId,payer,payee,resource,openingOutstanding,closingOutstanding,status}；支付PAYMENT必须有实际付款和收款；NEW_OBLIGATION是新增义务（opening可为0），APPROVED_WAIVER必须有独立审批ID，不能把取消运输当债务清零，结清状态必须余额0。对账周期内若合并支付，按真实同一回执明确分配每项义务；本工具不允许把两个订单共用一份不足的收付款。
- outcomeCases:[{id,mode,eventId,choice:"A"/"B"/"NO_TRIGGER",build,evidence,openingRound,closingRound,dueRound?,effectStatus?:"PENDING"/"FULFILLED"/"BLOCKED"/"FAILED"/"EXTENDED",failureFactId?,before,after,effectReceipts:[{ledgerCaseId,txId,effectId}],assertions:[{path:"/真实JSON路径",op:"delta"/"same"/"changed"/"equals"/"increased"/"decreased",value:?}]}]。由原卡或真实接口定义结果断言，至少一个真正改变的领域状态，不能只检查文案；明确失败/待执行。回执要实际记录对应effectId和回合，不能提前履约；延迟到期未履约要有实际原因；重复兑现不能重复提交相同效应。若真实非账本效果（如路线开放/科研批准），适配真实领域的操作记录导出空财务entries、真实effectId和回执，而非造虚拟支出。至少一项实际状态断言是必需；工具只对传入断言负责，不自动判断断言是否覆盖全部选项影响。
- testReports: {gateId,mode:"ACTUAL_ENGINE",status:"PASS"/"FAIL"/"NOT_RUN"/"BLOCKED"/"PARTIAL",build,command,total,passed,failed,skipped,notRun,evidence:[{path,sha256}],...}；PASS必须total>0、passed=total、其他0；Q13还要physicalDevice:true、device真实iPad机型、osVersion，附真实运行证据。
- performance: [{scenario:"1029"或"1096",mode:"ACTUAL_ENGINE",build,seed,device,elapsedGameTurns, isolation:"ISOLATED"/"CONCURRENT",monthEndMs:[原始毫秒],evidence:{path,sha256}}]。独立完整至少90回合、10次月结样本，两图均需，最大值目标≤100ms；并行竞争单独报警，不将不同机器或缺失样本做优劣结论。原项目真实测量口径不改。实际原始采样方式、月结周期和硬件固定；若90回合只有少于10个月结，继续运行直至10个样本，不能复制伪样本。
- progress:{totalOriginalTasks:137,currentCheckpoint:"当前真实签卡", currentBuild,declaredCompletedTaskIds:["T001",...],cardReports:[{cardId,mode:"ACTUAL_ENGINE",status,acceptedBuild,evidence:{path,sha256}}]}. 历史已通过卡可保留真实历史构建的签卡证据；当前版本的全量回归另外证明兼容。新增候选绝不填T138，不将534/677候选或静态测试工具等同正式完成进度。
- ZIP根目录 delivery_manifest.json:{build,taskCheckpoint,members:[{path,role,bytes,sha256}]};列出除manifest自身之外每个真实成员，角色至少SOURCE/PROGRESS/TESTS/SAVES/ROLLBACK/RUN_GUIDE/TEST_EVIDENCE。如真实工程没有某角色，门槛保留缺口。ZIP检查不解压执行文件、不联网、不修改工程。

三、报告解释与继续工作规则
BLOCK：字段不合法、机制不守恒、重试不同回执、拒绝命令副作用、延迟后果丢失/提前、同seed状态变化、门槛未实际运行、证据无效或未覆盖两个剧本。先复现并保留回退点，按当前真实卡修正；不允许把门槛修改成略过错误。WARN：并行耗时和预期外的情景需分析；合成模式的缺少真实门槛均明确warning，不是发行通过。
本次工具不足：无法通过静态导出验证源游戏代码完全真实、剧情触发概率充分、全部图像授权、实机手感、经济玩法是否有趣或实际性能采样方法。release gates中Q06/07/09/10/11/13/15/16需真实游戏的手工/自动回归、用户试玩证据。要求稳定原工程，不要求一次性补完整137卡；中途阶段执行与当前卡相关门槛，其他NOT_RUN，发行时全量。
