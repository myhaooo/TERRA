# V7 扩展国别事件验收包（T099–T117）
独立准备完成；真实游戏尚未验收，不代表任何开发卡已经完成。不依赖主工程、不安装第三方包，不改原V7。

## Codex 接入（只读当前卡，不重复扫描19国）
到 T099 后，将本目录放在独立测试区。Python 3.10+：
    python national_acceptance.py list manifest.json --card T099 --tier smoke --out cases.json
    python national_acceptance.py list manifest.json --card T099 --tier full --out full-cases.json
    python national_acceptance.py check-trace manifest.json trace.json --card T099 --tier smoke --out result.json

每轮只处理当前卡；其他卡以同样方式替换编号。若真游戏的入口用 Node/JS等技术，保留它，用薄适配层产生 JSON；不要为了适配工具改成 Python 游戏。
使用已存在的事件/国策/专研/开局/合同入口。不得直接将 expected 复制成运行结果；失败或缺测写入 PROGRESS.md。
退出 0：所提交记录匹配公开断言；1：不完整或测试不通过；2：输入错误。工具不是引擎，也无法自行判断记录真伪。

## 当前成果
- 19张卡按原文件顺序映射19国，76个 N 事件、152个选项、607项效果（152延期）。
- 1,857 个验收场景，快速 478、完整另加 1,379；其中国别独立用例 421。
- 交叉检查权威事件/选项向量、国别分表、地图地点、国家、原任务事件ID、命令和统计注册、国策互斥、科技依赖、开局驻地、军官候选；支持一项前置不满足、优先级旗标仅加权不强制派发、相对回合钟、选择重试/拒绝/延期与读档。
- 真实游戏联调还需：两国策分支逐步完成、互斥反例，专研前置及一次生效，游戏专长有/无条件差异，国别起始界面目标、驻地、编制与名册，物资充足/受阻下真实合同履约或拒绝。均已有独立案例。
- 32 项工具单元/源变异测试通过（见 test-results.txt）；真实游戏运行次数 0。

原资料发现 22 处 cityCount 投影不一致：07/by_country 中开局表城市数仍较旧（如 URS 1096: 40），04/starts.json 中为60。警告详细列表在 summary.json、manifest.json；不静默修订V7，不双重加载。主程应核实真实开局并使用唯一权威表，不能直接把静态编译标作整卡通过。其他字段按实际数据核对。

## 记录格式
和 T083–T098 包共有记录约定一致；此包的 manifest 哈希独立。每个 observed 行应有真实执行日志/命令/回执的 evidence。
    {
      "trace_kind": "game_runtime",
      "manifest_sha256": "list 生成的当前清单哈希",
      "game_version": "项目提交或版本",
      "adapter_version": "适配脚本版本",
      "results": [
        {"case_id":"NURS01/inside","status":"observed","eligible":true,
         "before_hash":"64位实际逻辑状态sha256","after_hash":"64位实际逻辑状态sha256",
         "evidence":"真实日志文件与行号"}
      ]
    }

未运行：{"case_id":"实际ID","status":"not_run","reason":"真实阻塞"}。缺测不能通过。

### 字段与验收方式
- eligibility：实际 eligible 布尔值、只读查询前后哈希相同；时间以实际地图/年份/相位为准，clock=modern_start 的相对回合不能当年份。
- priority：实际 eligible、候选 priority、前后哈希（加权仅改变顺序，不替代触发条件）。
- choice：实际 accepted、immediate、scheduled（效果结构包含 effect_index 与源表字段，按源表顺序）、observe（实际进入观察队列的后继ID数组）、flag、receipt_id；延期效果到期前仅调度。
- retry/reload：receipt_id/replay_receipt_id、before_hash/after_hash、additional_applied/additional_scheduled；reject：accepted=false、reason、两哈希、两额外次数。哈希须基于完整真实游戏逻辑状态，排除日志时间。
- delay：scheduled、applied_before_due、applied_on_due、applied_again。延期计数须实际推进与读档后验证。
- national：按 setup.probe 运行真实功能，采集 expected 同名字段（不抄值）；有 state_unchanged 字段时改采 before_hash/after_hash。focus、tech 的费用/回合/生效数来自真实日志；missing_prereq 必须移除 allOf 任一必需项或 anyOf 全部备选；专长测试应隔离其他加成。start 的 roster_ids 为按开局时期列出的实际候选ID，启用/锁定态按 officers 解锁条件另实测；目标可读出才令 objective_visible=true。合同 blocked 要实际构造受阻条件，不允许凭空生成履约回执。
- 所有场景各用独立初态。引擎暂不支持的布置记未测，不转成自动通过。工具通过仅说明记录与断言一致，还须查看真实引擎日志。

## 验证/更新
    python national_acceptance.py compile "/path/to/V7.zip" --out regenerated.json
    V7_SOURCE="/path/to/V7.zip" python -B test_national_acceptance.py

也支持解压的 V7 根目录。PowerShell 使用 $env:V7_SOURCE="C:/path/V7.zip"; python -B test_national_acceptance.py。未设置 V7_SOURCE 会跳过源变异测试，不是完整回归。若未来 V7 修改内容重新编译并查 diff，不能悄悄改清单绕过错误。
