《泰拉：帝国时代》事件可玩性审计｜V8协作增量
目的：不把“触发函数返回true、构造环境通过、文字回执成功”当成玩家正常开局能遇到并真正玩到的事件。本包读取原始V7 ZIP、事件/选项/地名/国家开局/谓词/任务卡和V5/V6/EXT7候选，补充真实回合轨迹和结果证据检查，不重复原V4的1522+1857构造验收用例。实际最新源码和存档未拿到，运行全部NOT_RUN，T083–087的30个事件仅Codex报告签卡，不是本包独立通过。

一、数据与边界
原172事件、344选项全量映射T083–117，T088–117共30卡、142事件/284选项（1029=61，1096=81）。122个具同图合法国家开局的事件只代表可能有自然路径；20个B/D事件窗口早于1096独立开局，属于只读历史记录或另立有根据的独立旧时代构造验收，不在现代强行重演或计入自然覆盖率。实际正常触发0、实际游戏构造验收0（均未测，不表示失败）。
original_event_audit.json 各事件字段：国家、地图、决策者、地点ID/名称/原始移动标识、原窗口、phase/priority/once、附加check/all/前件/优先级、开局线索、精确A/B效果、延迟及原处理器卡、自然探查路线、域证据、失效说明、实际状态标签。所有条目均列路径，但不是捏造的实际UI步骤，须按现有引擎操作验证。extension_gate_index.json 索引505个扩展候选（V5 172、V6 190、EXT7 143），全部UNBOUND/禁用待映射；原137卡及已有ID不改，不抢T088–T117。新增候选同一真实问题须共用对象/问题周期键，避免同一范围跨版本重复奖励。

二、具体质量隐患，均为原数据证据，非已确认新版BUG
P0 时代与事件真实可达：20个旧时代事件不可在1096冒充自然发生，不制造前件；区分只读回顾、独立开局合法历史事实、真实游戏决策及履约。
P0 迁城链：B17（迁城后旧驿路）原百灶YEN01、江陵YEN16均mobile=False、原1096预设迁城路线0。新版未知。先核真正合法迁移、旧址/城体ID和实在邮路，不直接写cityMoved=1；A32兰斯原可移、其余两个对象不是移动城，应核真实合法泊位；B09切尔诺伯格/龙门必须本身符合危机窗口和真实状态，不必每局发生。
P0 权限与守恒：同一人口不得同时在两地安置，同一库存不得重复调拨；到达或签收才算履约。拒绝、取消、延期、过期、读档和AI不允许部分扣款、发奖或复制资产；新闻只读真实回执，同一玩家只控一阵营。
P1 国别事件质量：原76国别事件中74个A/B只含delta/flag，无domain command；76组A/B数值效果不完全相同，但仅6种通用触发：work 27、service 16、merchant 15、border 10、local 6、government 2。不同文案与数值不等于强联动，核当前真实代码是否已把价格、政策、科研、能源、地方制度、人口、角色等信号接入实在领域。原卡先验收，然后逐国挑重点联动，禁止重复影子账本或凭空造事件字段。
P1 通用谓词与原事件文本：A10 chapter 原要求第162回合还应按存续/占领/流亡分支；A11 gateThreat 原文含限载，通用描述不同；A13、C11 gateDown措辞略异。D07 passSnow 的all只列snowRisk但rule还要求关口关闭及药物不足，单测snowRisk不可标合格。B09不能只测四字段，还要真实场景、月份、特殊时钟。原文/原任务与真实引擎比对解决，不改原义。
P1 时钟与调度：modern_start走真实现代剧本相对回合；B07 1077年9月、B09跨年月需额外月份门槛；boostIf只提高优先级、不是强制前件；historyOrDecision需真实承继档或独立开局正式前提。多个事件同时满足须留调度、延期及失效记录，防止饥饿。
P1 A/B结果：文字回执成功不代表实变。实际账本/订单/实体/UI应产生差异；仅flag与文案不同退回检查；延时必须看真实结算和后续状态，不只即时数值。
P2 体验性能：完整开局须可找到事件并清楚原因、代价、时间、不可选理由、延时与新闻状态。检查键盘/实际iPad；无实机写未测。避免每回合扫描地图×677候选，按实际域/国家/时间/对象变化建立索引；留固定seed长局耗时、内存、待结算队列证据，不能删规则凑性能。

三、工具使用（解压后标准Python3，均不跑实际引擎）
python playability_audit.py --card T088
python playability_audit.py --card T099 --json
python playability_audit.py --country YEN --system 迁城
python playability_audit.py --event B17
python playability_audit.py --summary
python playability_audit.py --verify SYNTHETIC_NURS07_trace.json
python -m unittest -v test_playability_audit.py
如需从原数据重新建索引：python build_audit.py /拥有原V7ZIP与V5/V6/EXT7数据的工作区。现有原V4验收工具继续负责各原选项构造分支/处理器，本包补足正常路径、真实结果与缺口。

四、实际轨迹导出与检验
顶层 eventId、mode=normal/fixture/historical、engineBuild真实版本、singlePlayerFaction、seed、evidenceRefs（真实回放/日志/存档/截图和hash引用）。任何sourcePath示例均为占位，不代表当前实装接口；只读adapter必须从实际工程取得。
1. normal：start.kind=new_game_ui、scenario、playerFaction、真实stateHash；steps按合法UI命令、回合、AI、通知、选择、保存/加载记录连续beforeHash/afterHash/turn与证据，禁止直接写状态、调试作弊冒充正常开局。路径最终hash等于checkpoint。罕见条件另做fixture，不能修改标签假装normal。
2. fixture：记录实际fixtureSetupDescription/EvidenceRefs。构造路径不计自然覆盖，不得只证明能人工设一个flag。
3. historical：检验1096开局的旧事件历史回顾只读、无激活或奖励；不要求在现代重复旧历史。
4. checkpoint：scenario、nation、phase、year/month/turn（modern_start需modernStartTurn）、actorExists、onceChosen、authorized、ruleTrue（实际谓词输出）、engineEligible、observedFields（原all/check字段）、placeIds（原实际对象映射）、predicateReads（领域读路径、value、实际evidenceRefs）、prehist（前件真实记录或独立剧本正式预设证据）、stateHash。校验显式守卫是否与引擎结果一致；域谓词真假与字段适用范围仍需真实人工查证。
5. negativeProbes：wrong_map/wrong_phase/already_chosen/rule_false/before_window/after_window（无前后界依原事件），各项真实不可触发及前后世界hash不变；constraintNegatives逐一测试all/check必要条件失败。缺功能NOT_RUN/BLOCKED，禁止填空值通过。
6. branches：同一合法存档同seed同checkpoint hash分别A/B；selectionReceipt、实际末状态hash、逐索引effects(op/key/index/receipt/evidence/status/appliedTurn)。delta实际账路径before/after符合原效果，command实参及非flag领域状态变化（实际交易/实体/订单等），flag真实开关。原延时需兑现证据；after=arrival需实际签收而非经过时间。合法失败/延期留记录，不算成功兑现；重复操作同回执、额外效果=0；拒绝分支前后hash相同；延时读档和不中断结果一致、重复结算=0。最终A/B实际领域变化需不同，不能只改选择flag/文字。
7. 输出TRACE_*_CONSISTENT_REVIEW仅意味着输入关系及可算字段一致，源文件、hash、日志真伪和实际UI需要独立审计；actualGamePass、normalStartPass始终false。缺字段/证据=INCOMPLETE、矛盾=CONTRADICTION、不合法参数=MALFORMED。示例SYNTHETIC_NOT_GAME；20合成单测通过、真实游戏NOT_RUN。

五、分层实测策略与验收
当前T088先六事件：A31、A34真实合法战争状态；A32正常迁城与接驳；A33、A35关键库存/用量；A36真实多国关系/断供组合。按原窗口、合法权限逐项，若同一局自然触发则保存回合及合法操作链，极难遇到的组合另做构造证明并标自然UNKNOWN。T087以前不重跑无关测试，共同迁城/账本变动时追加受影响早卡回归。
每卡两案实际结果、拒绝、重复、保存/加载及真实延时；选过后继续观察实际后果；若当前只有构造结果，不把自然可玩性列已完成。自然路径缺失记录WHY（接口/权限/年代/资源/对象/真实路线），不直接改全局状态。22个真实开局分别选一个国家用固定seed观察，以本包确认的122可能未来事件为自然分母，不把20历史记录或禁用扩展混进去。状态分层：自然复现/真实可构造但未自然复现/年代合法缺功能/实际条件未出现/未测。先选迁城、断供、能源、延期、契约、人口及地方治理高风险，再普通事件。新候选每域先1–2个实装代表，用真实对象/订单ID建立跨域链后扩展；未启用候选不可报进度。
实玩验收必须让玩家看到条件、代价、责任、后果、实际履约与新闻；同一A/B实际推进6/12/季度（按原延时）检验，配合100/300/500回合已有长周期测试。最终交付至少含实际build、源/回放/存档/日志、正常与fixture分别数（事件+选项）、历史只读情况、两案及拒绝/重复/读档证据、失败/未测/阻塞原因、回退点。保持单阵营、原著时代、无多胜利与暂不做剧情模式。
