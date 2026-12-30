# 大地与冠冕 V7｜事件验收工具 1.0

**工作范围：T083–T098 的 96 个既有事件、192 个选项。**
这是独立验收工具和测试夹具，不是游戏本体，更不是已完成 16 张开发卡。未访问 Codex 的 T004 工程，未写入存档、源代码或 V7 资料。

## 给项目主程（先读这一段，节约上下文）

1. 等原路线到 T083 再接入；当前不跳过 T004–T082。保留已有游戏入口和实际数据 ID。
2. 解压本包到工程独立测试目录，原包只读。Python 3.10+，不需要联网安装任何依赖。
3. 仅取当前卡的测试场景。例如：

```sh
python event_acceptance.py list manifest.json --card T083 --tier smoke --out T083-cases.json
```

4. 现有 `eligible/choose/submit` 等真实入口须写一个薄适配器。读取当前卡的 `setup` 布置实际状态，调用真实游戏，记录观察结果和日志；不要把 `expected` 直接复制到 result，也不要把测试夹具作为游戏运行数据。先跑 smoke，再跑 full，保存结果与版本。
5. 用以下命令验收该卡：

```sh
python event_acceptance.py check-trace manifest.json trace.json --card T083 --tier smoke --out T083-result.json
python event_acceptance.py check-trace manifest.json trace-full.json --card T083 --tier full --out T083-full-result.json
```

退出码 0：输入的实际运行记录满足该批公开断言（还应核对日志，不能代替工程真实运行证据）；1：存在失败、缺测或多余结果；2：输入文件/清单/记录格式有错误。
完成后更新 PROGRESS.md，保留实际游戏与原始测试。此包不是 T083–T098 的“全通过”凭证。

## 已做的独立工作

- 从权威主表 08/events.json 按卡号切分。A01–A48、C01–C12、B01–B24、D01–D12 各卡6起事件，保持原标识符和原顺序。与原有 09/choice_vectors.json 逐选项交叉核对，不重写它。
- 96起事件 / 192个选项 / 563条效果：526条即时，37条延迟（其中6条必须等真实签收）。检查命令表、数值注册、地点、地图、国家、权重、前件、后继和选择标记。
- 生成1,522个测试场景，其中467个 smoke 场景（快速验收），完整模式包含全部 smoke 与1,055个额外场景。每张卡可以单独运行。
- 数字窗口按回合，B/D 文字窗口按明确 years/month/months 与实际日历解释。开放结束年份不虚构截止时间；第1回合前无法布置时要登记缺测，不能造结果。
- 覆盖触发与跳过、错误地图与阶段、重复选择、单个前件失效、断言拒绝不部分扣账、相同请求回执、存读档一致、延期与签收不提前或重复执行。额外对 A01 双案用合法初始夹具验证供给守恒，对 B09 的四个约束以及未提前解除的36小时危机验证六个6小时回合和单次月末。
- 单元测试 38 个全部通过；包含人工构造的错误输入和独立断言回归。**这些不是真实游戏测试**。

## 数据与验收记录格式

`manifest.json` 中每张卡有 `events`（权威字段投影、即时效果、延迟效果、观察队列）和 `cases`（环境布置、预期结果）。使用以下命令生成当前卡的选择清单，并读取其中的 `manifest_sha256`：

```sh
python event_acceptance.py list manifest.json --card T083 --tier full --out T083-cases.json
```

真实引擎适配器输出一个 UTF-8 JSON 文件，顶层格式：

```json
{
  "trace_kind":"game_runtime",
  "manifest_sha256":"从本次 list 命令结果读取",
  "game_version":"实际工程版本或 commit",
  "adapter_version":"实际测试适配器版本",
  "results":[
    {
      "case_id":"A01/inside",
      "status":"observed",
      "eligible":true,
      "before_hash":"实际状态规范化 SHA-256 64位十六进制",
      "after_hash":"实际状态规范化 SHA-256 64位十六进制",
      "evidence":"所运行的真实测试命令、日志路径或回执标识"
    }
  ]
}
```

上面仅是字段示意，不是可运行记录或真实测试结果。记录必须和当前 `list` 的范围一致，不得补造缺测。无法布置场景：`{"case_id":"<id>","status":"not_run","reason":"具体阻塞"}`，验收不会把它算通过。

| kind | 从真实工程采集的字段 |
|---|---|
| eligibility | eligible（严格布尔）；before_hash/after_hash（只读探针的同一规范化快照） |
| choice | accepted；immediate、scheduled（效果记录含 effect_index 和与源表相同字段；按源表顺序）、observe（实际放入观察队列的后继 ID 列表）、flag（真实选择标记 A/B）、receipt_id |
| retry | receipt_id、replay_receipt_id、before_hash/after_hash、additional_applied、additional_scheduled |
| reject | accepted=false、reason（引擎拒绝原因）、before_hash/after_hash、additional_applied、additional_scheduled |
| reload | receipt_id、replay_receipt_id、before_hash/after_hash、additional_applied、additional_scheduled |
| delay | scheduled（实际延期项目）、applied_before_due、applied_on_due、applied_again；arrival 必须基于对应签收 ID，不按日期猜 |
| conservation | initial_stock、reserved、available、allocations、tracked_totals（至少三个阶段实测在途+到货+尚未发出预留，=12）、additional_debit_on_retry |
| crisis | crisis_hours、ticks、tick_hours、month_end_count |

所有 observed 行须提供 nonempty evidence。状态哈希应对**实际游戏逻辑状态**进行稳定 JSON 序列化，并覆盖资源、事件旗标、队列、账本、存档和随机游标等有意义的游戏数据；排除测试框架日志时间等非游戏信息。对 retry/reject，before 指重复/被拒请求前，after 指请求后；reload 指保存前、恢复后（再确认相同旧回执）。校验器不访问真实引擎日志，无法单独证明记录真伪或未被伪造。仍需在真实仓库里复现用户打开游戏的入口和查看日志。

## 重新编译与运行工具单元测试

配合原始 V7 ZIP 或已解压的开发预备包运行（不修改源包）：

```sh
python event_acceptance.py compile "V7.zip" --out regenerated.json
python -B test_event_acceptance.py
```

如需包括权威表的变异测试，在 shell 设置 `V7_SOURCE` 后执行：
- bash：`V7_SOURCE="/path/to/V7.zip" python -B test_event_acceptance.py`
- PowerShell：`$env:V7_SOURCE="C:\path\V7.zip"; python -B test_event_acceptance.py`

预置 manifest 对应本次核对的 V7 总包中的数据文件，其 SHA-256 列表写在清单内。若游戏数据后来变更，重新编译并查看 diff；不要编辑向量掩盖主表错误。新事件（N 系列）和循环事务不在本轮范围。实际资产、引擎接口、运行时触发可达性、跨系统守恒仍待 Codex 测试。
