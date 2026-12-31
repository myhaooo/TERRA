# 《泰拉：帝国时代》当前交接 · T122 · v0.1.121

原工程 earth-and-crown。下一项 T123。Dot V8 的 02 目录按卡切片，参见 DOT_V8.md 和 PLAYTEST_T109.md。

---

以下按时间保留当时的记录。

## T001 交接

**T001 盘点通过。尚未发现游戏本体。** 已记录启动阻塞，等待用户决定是否从零搭建原型。T002 未启动。V7 为资料版本，不能由此推断存档版本。

## 位置与工程基线

- 本记录位于 `/workspace/PROGRESS.md`。只读资料位于 `/workspace/大地与冠冕_开发预备包/`。下文用目录编号简写相对路径。
- 总指令为单独上传的 [大地与冠冕_V7_Codex总指令.txt](/tmp/codex-remote-attachments/6b2f7ec1-e094-83ee-8716-939d47ba711f/5E950B10-EDEB-4F7F-A582-9616933FD4E6/1-大地与冠冕_V7_Codex总指令.txt)，ZIP 内没有同名文件。包内依据为 `10_Codex开发指令/00_总开发指令.md` 和 `tasks/T001.md`。
- Linux x86_64，Python 3.12.14，Node.js 24.22.3，npm 10.19.1。解压后、写交接前，工作区全部 331 个文件都在资料目录内。未见目标仓库、工程说明、旧交接、可执行版本、存档样本或可核对的用户改动。
- `02/大地与冠冕_双图地图室.html` 可供浏览器查地名、估算陆路和试封路。`10/大地与冠冕_开发任务台.html` 用于查卡。两者都不是游戏入口。没有可确认的游戏功能、构建命令或启动命令。原有故障、设备性能、旧版城市及事件基数、扩图倍率、存档键和兼容性均未知，不能按零计算。

## V7 资料基准

| 模式与开局 | 网格 | 可通行格 | 城市 / 全部地点 | 陆路 / 铁路段 / 水面段 | 可选方 | 一次性事件 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 四国战争 1029 年 8 月 | 384 × 256 | 95,582 | 360 / 485 | 859 / 0 / 0 | 4 | 91 |
| 泰拉大陆 1096 年 11 月 | 864 × 560 | 273,881 | 509 / 613 | 1,200 / 177 / 4 | 18 | 81 |

`02/scale.json` 的早期资料基数分别为 51,727 格、80 城和 164,272 格、113 城。依表中顺序，可通行面积为早期资料的 1.8478、1.6672 倍，城市密度为 2.4353、2.7017 倍。V6 另为 240、339 城。V7 合计 869 条跨期城镇记录，可能同址。一次性事件从早期资料的 96 件增至 172 件，共 344 个选项，另有 18 类循环事务。这些数值只描述资料包。

## 双模式接入与缺口

- 建议两种开局共用 `loadScenario(map, 起算日期, 起始国家, 分支记录, 种子, 内容版本)`，按数字年份选取 `02/<年份>/` 和 `04/starts.json` 的对应记录。国家元数据用 `04/polities.json`。新局初态独立，单开 1096 不继承战史。实际接入文件待工程确定。
- `grid.json` 以 `(map,col,row)` 定位，左上零起，奇数行右移半格。中心为 `(col+0.5+0.5×(row%2), (row+0.5)×√3/2)`。保留 `rows` 和 `claims` 尾空格。按格网和路线判通行。`places.json` 以 `(map,id)` 定位，跨图核对 `placeId`，城市只筛 `isCity`。`routes.json` 按 `(map,road.id)` 索引，核对 `ends/path/through/gates`。
- `08/events.json` 按事件 `id` 与 `choices[].id` 对账。城市导出表、国别切片和开局汇总不可重复入账。运行实体键建议用 `(campaignId,entityId)`。
- `09/接口与存档.md` 规定卷首保存 `schemaVersion/contentVersion/map/epoch/campaignId/seed/revision`、回合、余时、随机游标和检查点，另存状态增量和已签回执。旧档序列化格式、ID 对照、旧河道或贴图判路逻辑均无法核实。若补交旧工程，先辨版本，再核对 V5 地点与路段对照或 V6 的 `added7.csv`。本轮未迁移。全新开局可直接使用 V7。

## 实测与回退

在工作区执行 `find /workspace -path /workspace/大地与冠冕_开发预备包 -prune -o -type f -print`，写交接前无输出。复查时应仅新增本记录。资料目录内用 `python -B` 只读核验，双图行宽、可通行格、城镇与交通计数符合 `scale.json`，图内地点和道路 ID 各自唯一，道路端点均可解析，172 个事件 ID 唯一。无随机种子。

在资料根目录重现城市与事件计数，预期两行依次为 `1029 360 91` 和 `1096 509 81`。

```bash
python -B - <<'PY'
import json, pathlib
def read(key):
    return json.loads(next(pathlib.Path().glob(key+'.json')).read_text(encoding='utf-8'))
events = read('08_*/events')
for year in (1029, 1096):
    places = read(f'02_*/{year}/places')
    print(year, sum(p['isCity'] for p in places), sum(e['map']==year for e in events))
PY
```

上述结果仅为资料核验。因缺本体和旧档，未运行游戏启动、对局、存读档、性能或旧版回归测试。原 ZIP 和 TXT 保留在附件位置。解压外仅新增本记录，无游戏代码、配置或数据键变更。回退交接只需移走本文件。

## 等待决定

建议在独立目录 `/workspace/earth-and-crown/` 用 TypeScript、Vite、Canvas 2D 搭建本地浏览器原型。现有 Node.js 可支持本地启动，类型检查有助于核对两图字段，Canvas 可按视口绘制完整网格，无需缩图。首版只验证选择开局与国家、缩放平移及点城查数。先不实现完整回合与存档。

验收时分别定位 1029 的林贡斯（G1，64,108）和 1096 的圣骏堡（URS01，540,94），切回战区仍应为 360 城。无效地图应报错并保留当前画面。若提供旧工程，先补验旧入口和样例存档。后续 T002 建立只读适配器时继承上面的键、只读定义和失败保留旧局约定，待另行授权。

下次口令可用「我确认采用交接中的最小原型方案，只搭建可启动、可验证的最小版本，完成后停止。」

## 最小原型 v0.1.0 · 已通过，等待试玩

用户已决定从零开发。工程根为 `/workspace/earth-and-crown`，本轮承接 T001 的建项方案。旧记录中的“等待决定”已解决。T002 尚未启动，收到“继续下一项”后再读其卡片。用户希望节约用量，继续每轮一项。

- `index.html`、`style.css`、`main.ts`、`paint.ts` 组成共用的选图、选国、搜索和查城界面。`atlas.json` 是按年份提取的静态预览数据，仅含格网、道路路径、开局摘要、城市及驻地字段。保留原 ID 和坐标，按法理显示所属国。萨米驻地 SAM01 属于聚落，不增加 509 城统计，无人口等数值时显示横线。插画为程序绘制的示意图。V7 资料未改动。
- Node 24 / npm 10。工程目录内首次执行 `npm ci`，开发启动用 `npm run dev`。已执行 `npm run build`（类型检查、Vite、offline.mjs 打包）通过。双图内嵌使 JS 超过 Vite 默认体积提示阈值。成品 `dist/大地与冠冕.html` 可单独拷贝。云端 Chromium 策略拦截 file://，故使用同一文件经本机 HTTP 验证。直接双击和手机真机未测。
- 测试命令 `python smoke.py`（需 Python Playwright 和 /usr/bin/chromium）。通过 4+18 个开局驻地、林贡斯和圣骏堡坐标、点选维杜尼亚、平移缩放及全图、搜索、切图恢复 360 城、无效年份 9999 保留原画面、390px 宽度无横向溢出。无局内随机种子。
- 试玩建议：①切两模式，查看 4 国 360 城和 18 国 509 城。②切换国家，地图定位对应驻地。③点城查数、放大拖动、点全图复位。尚无回合、存档、经济和战斗运行逻辑。
- 下一项 T002 继承年份与地点键、V7 权威输入和无效地图保留原画面的行为。预览快照不能代替完整适配器，勿将两者重复导入。回退可移走独立工程并保留 T001 记录，恢复可从 v0.1.0 源码包解压。下次若有反馈先暂停路线处理。

## T002 建立只读适配器 · 通过，v0.1.1

工程根 `/workspace/earth-and-crown`。基线 v0.1.0 的 `python smoke.py` 通过。按用户要求一次一项。T003 接入校验和键约束尚未开始，下次口令「继续下一项」。

- `content/v7/polities.json` 是 V7 `04_国家与城市数据库/polities.json` 的原样副本，已用 cmp 核对。V7 资料只读。包中 `09/schema_index.json` 对应 `schemas/polities.schema.json`。本轮只接国家表。
- `definitions.ts` 导出同步 `loadDefinitions('V7')`，返回无原型且冻结的 id 索引，记录及 era 数组也冻结。错误含 polities.json 和字段路径（行索引从 0 起，$ 表示文件根）。V7 共 19 个不同政权，URS、VIC、LEI 跨期复用。22 个开局以国家 id 和年份核对 era，未见缺项，开局数值仍来自原 atlas。若更新资料须重新构建。
- `main.ts`、`index.html`、`style.css` 增加默认关闭的「国家档案」。选择国家后从底栏打开，显示该国国内势力、国情和目标，查看其他城市不会替换当前国家。点「返回地图」或按 Esc 关闭。失败时只在档案中显示诊断。档案为文字说明，未实现目标结算。工程版本由 package.json 和锁文件记录。
- 工程目录内执行 `npm ci`（首次安装）、`npm run dev`。本次实测 `npm run build` 通过，保留已有体积提示。`node --test definitions.test.mjs` 4 项通过，含正常读取及禁止写入、未知版本、重复 id、缺 objective、无文件。`python smoke.py` 通过两图 22 个开局档案逐项比对、关闭时保留地点和缩放、搜索、切图、无效年份及窄屏检查。另在缺少整个 content 目录的临时工程中重复构建与浏览器测试，均通过，档案报缺表，旧地图可用。无随机种子。Chromium 通过本机 HTTP 加载单文件，未测真机和直接双击。
- 成品和源码备份在 `/workspace/shared/downloads`，名称含 v0.1.1。需完整回退可用原有 `大地与冠冕_原型_v0.1.0.zip`，不涉及存档迁移。下卡继承只读 id 索引、错误路径、默认 atlas 入口与上述回归命令。收到试玩反馈先暂停路线。

## T003 接入校验和键约束 · 通过，v0.1.2

工程根 `/workspace/earth-and-crown`，V7 预备包与工程并列。T002 基线的 4 项测试及浏览器回归通过。保持一轮一项，现暂停供阶段验收。收到「继续下一项」后再读取 T004 选图与时间起点。若收到试玩反馈，先记录、复现和处理反馈。

- `keys.ts` 在各静态表内以 map 和 id 建索引，拒绝同表同图重键。`main.ts` 用只读索引定位国家和驻地。全局政权仍用 T002 的 id。运行实例另用 campaignId 和 entityId，键空间独立，尚未创建战役或存档。
- `check-data.mjs` 提供只读命令 `npm run check:data`（纯 JSON 可用 `node check-data.mjs`），输出 version、counts、checks、firstInvalidReference，错误含 file、field、reason，失败返回非零。资料根为工程同级的 `大地与冠冕_开发预备包`，校验阶段调用包内 09/validate.py 和 check_schema.py。开发检查使用 Node 24、Python 3.12 和 jsonschema 4.26，可用 PYTHON 指定解释器。游戏和离线构建均不依赖 Python。
- 在工程根执行 `npm test`，6 项通过，两个资料脚本通过，47 个文件对应 41 份结构定义。报告与 V7 一致，按 1029 / 1096 顺序为 485 / 613 地点、360 / 509 城、859 / 1200 路、91 / 81 事件。19 个政权，首个无效引用为 null。
- `node --test check-data.test.mjs` 可复现。临时副本删 FR0001 端点报 1029/routes.json 的 $.roads[0].ends，删 A01 一个地点报 events.json 的 $[0].places，错填异图 URS01 报 $[0].places[0]。每次还原后引用检查通过。国别视图仅对照。原包未写入。
- `npm run build` 通过，沿用原有体积提示。`python smoke.py` 在 Chromium 本机 HTTP 回归通过，含两图 22 个开局、档案开关、定位、缩放平移、无效年份和窄屏。无随机种子。未测手机真机及双击启动。阶段验收建议切图对数、分别选择乌萨斯查驻地、关档案核对地点与缩放。
- `package.json` 及锁文件更新至 0.1.2，开发启动仍为 `npm run dev`。工程、离线版和交接包在 `/workspace/shared/downloads`。回退使用保留的 v0.1.1 工程包，无需迁移。T004 继承 mapKey、原地图入口、只读档案及回归命令，本轮未启动。

## T004 选图与时间起点 · 通过，v0.1.3

- 工程根 `/workspace/earth-and-crown`。复核 T003 报告，V7 双图 360 / 509 城、4 / 18 方，首个无效引用为 null。用户要求一次一张卡。T005 六段月历与确定性未启动，收到「继续下一项」再读卡。
- `scenario.ts` 提供异步 `loadScenario(map, epoch, actor, seed)`。地图号单列，epoch 为只读年月日，1029 对应 [1029,8,1]，1096 对应 [1096,11,1]。按地图查 starts 的既有静态投影，用 T003 的复合键核对国家和驻地。返回冻结的开局信息。地图浏览用种子 0，新局生成一次无符号 32 位种子，确认时继承。校验按浏览器空闲调度，取消及过期结果不提交。
- `index.html`、`style.css`、`main.ts` 保留原地图浏览入口。日期旁点「新建开局」预览，选剧本和国家，确认后才切换。已正式开局时改图或换国家会先进入预览。取消或 Esc 保留原局。仅保障当前页面内的进度，没有存档、刷新恢复或时间推进。
- 工程根执行 `npm test` 7 项通过，含 `scenario.test.mjs` 对照 V7 constants、starts、polities 的 22 个开局、种子 42、错图、错日期、无效种子与高卢跨期拒绝。47 个文件结构检查通过。开发测试要求同级有原 V7 资料包。`npm run build` 通过，原有体积提示仍在。开发启动仍为 `npm run dev`。
- `python smoke.py` 通过原功能和新开局测试。初次截屏比较包含悬停控件，已改为逐项比较日期、国家、地点、缩放与画布内容。来回切换两次、1096 注入无效 GAU、取消及延迟校验返回均符合预期。Chromium 本机 HTTP 和 390px 窄屏测试通过，未测手机真机及双击启动。
- 验收可选 1096 萨米查看察帕特，取消后确认原画面，重新确认后查看 1096 年 11 月 1 日。当前工程和离线 HTML 已打包到 `/workspace/shared/downloads`。回退可用 v0.1.2 工程包，无存档迁移。下卡继承 current 的 map、epoch、actor、seed 及上述测试。

## T005 六段月历与确定性 · 通过，v0.1.4

- 工程根 `/workspace/earth-and-crown`。承接 T004 的 loadScenario(map,epoch,actor,seed)。`turns.ts` 提供 startClock、calendarAt、resolveEmptyTurn 和 sample。以剧本起点为第 1 回合，按月内 1、6、11、16、21、26 日分段，末段按公历实际天数计算。新时钟不会改写旧时钟。
- 空命令依次经过回合前、下令、移动、战斗与签收、发展、报告，阶段回调在发展阶段给出每月和每 18 回合的复核标记。尚无实际收支和战斗。随机抽取按 seed、turn、子系统、实体 ID、抽取序号独立计算，不读取系统时间。
- `main.ts`、`index.html` 和 `style.css` 仅在确认新局后启用「下一回合」。地图浏览无时钟，查看档案和取消新局不推进时间。仍无持久存档，刷新后回到地图浏览。
- `npm test` 10 项通过，含 `turns.test.mjs` 的跨年、平闰年二月、36 回合阶段顺序和边界、种子 42 的 163 回合重播及插入查询。V7 资料检查另行通过。`npm run build` 通过，保留原有体积提示。`python smoke.py` 在 Chromium 本机 HTTP 实测两图推进、取消保留日期和视图、窄屏按钮及旧功能。四国战争第 25 回合为 1029 年 12 月 1 日，第 162 回合为 1031 年 10 月 26 日，继续到第 163 回合为 11 月 1 日。未测手机真机和直接双击启动。
- 离线成品和交接包在 `/workspace/shared/downloads`。试玩时点击「新建开局」→「确认开局」→「下一回合」，第 2 回合应为当月 6 日。开发入口 `npm run dev`。回退可使用 v0.1.3 工程包。阶段验收暂停，T006 指令与预留回执未启动，收到「继续」再读取该卡，沿用稳定阶段顺序。

## T006 指令与预留回执 · 通过，v0.1.5

- 以用户最新要求和独立目录 `大地与冠冕_V7_Dot独立开发总包_v3.1` 的 00、011 为准。T001–T005 已交接，不重做。按 card_route.py 定位 T006，选择性复用命令和单一账本，保留主工程时钟。变更见 CHANGELOG.md。
- 高卢开局 → 军需 → 预览 12 → 提交，兰斯在库 21、已预留 12、可用 9。重复键优先返回原回执。可撤回或锁定，锁定后跨回合保留。不同阵营切换需新开局。刷新后可在「新建开局」恢复本浏览器最近一次军需演练。
- Dot 独立检查 12 项另计。真实工程 `node --test warehouse.test.mjs` 5 项通过，含超额、旧修订、权限、撤回、进程重发。`npm test` 共 15 项和 V7 资料检查通过，`npm run build`、`python warehouse_smoke.py` 与 `python smoke.py` 通过。诊断见 PLAYTEST_T006.md。未测 iPad 真机、实际发运、AI、经济结算及战役存档。
- 回退用 v0.1.4 工程包。本批停在 T006。下次用户授权再单独做 T007 旧档保护与新档骨架，保留军需记录及原有 ID。按季度复盘仅列为后期候选。

## T007 · v0.1.6 · 通过

存档按 schemaVersion 1 和 contentVersion V7 分列。另存、导入导出、读回验证和同战役回退已接入，保留 v0.1.5 军需键只读。npm run build、python playtest.py T007 通过，覆盖提交前、预留后、锁定续局、旧档恢复、缺字段、ID 不符、写入中断和坏档。尚无完整事件选择与运输签收系统，未做 V5/V6 实档迁移。下一项 T008。 回退至 v0.1.5 工程快照。

## T008 · v0.1.7 · 通过

六角投影与反查。复用 Dot 奇行偏移格网，画布点击与反查统一。node --test map.test.mjs、浏览器 playtest.py T008 通过，核对两图尺寸、奇偶行、四角、水面、空白、末列。下一项 T009。 回退至 v0.1.6 工程快照。

## T009 · v0.1.8 · 通过

分块绘制、指针锚定和双指缩放。浏览器 playtest.py T009 同格三档通过，24/6/4 块，四角及全图通过。benchmark.py 测 Chromium 1280×800，构建版冷/热各 5 次中位 1360/838 ms，旧版 1164/764 ms。1/3/9 倍各 40 次同步绘制 P95 为 3.2/1.7/2.4 ms，非 GPU 呈现帧时。下一项 T010。 回退至 v0.1.7 工程快照。

## T010 · v0.1.9 · 通过

双图管辖与地形图层按可见区绘制，国界按多环奇偶规则填充。node --test map.test.mjs、playtest.py T010 通过，逐方驻地、萨尔贡内洞、海面及切回检查通过。相同画面允许 4/255 渲染差异，主权数据精确一致。下一项 T011。 回退至 v0.1.8 工程快照。

## T011 · v0.1.10 · 通过

检索覆盖 485/613 个地点，保留 isCity 子集与 ID，跨期专名优先于同名别称，缩放避让与侧栏行政显示已接入。map.test.mjs T011、浏览器 T011 别名与切图检查通过。下一项 T012。 回退至 v0.1.9 工程快照。

阶段回归：大陆首次切图超时，改用像素格反查和地图缓存后，保留 3500ms 超时的 smoke.py 与 playtest.py T009 T010 T011 均通过。

## T012 · v0.1.11 · 通过

四资源 0–9 图层、矿区及枢纽定位与产业仓储面板，按控制权展示并读取现有军需账本。map.test.mjs T012 按两图每种 3 格比对、水面与未测区、城市仓储及 playtest.py T012 通过。仅展示潜力和当前资料，无生产结算。下一项 T013。 回退至 v0.1.10 工程快照。

## T013 · v0.1.12 · 通过

接入 routing().plan 双向逐格陆路和路线面板。修复中断时下拉空白及类型错误。node --test --test-name-pattern=T013 map.test.mjs、npm exec tsc -- --noEmit、EAC_TEST_URL=http://localhost:5176/ python playtest.py T013 均通过。两图 859/1200 边，兰斯↔帕绍 49 格、分段高亮、自点零距离、断网返回 NO_PATH。封路界面待 T014。 回退至 v0.1.11 工程快照。

## T014 · v0.1.13 · 通过

routing().walk 逐格计费，七处咽喉与十处隘口双向管制。node --test --test-name-pattern=T014 map.test.mjs、npm exec tsc -- --noEmit、EAC_TEST_URL=http://localhost:5176/ python playtest.py T014 通过 G01/G02。兰斯→帕绍 49/110/176/不可达，凡尔登到帕绍徒步 89 点。开局前公函演练在凡尔登停驶、改道，累计 124 格，签收一件且拒绝重复签收。正式战役运单和仓库入账待 T016。下一项 T015。 回退至 v0.1.12 工程快照。

## T015 · v0.1.14 · 通过

transit.mjs 逐格检查实际管辖、地方边检、驻军和过境许可。修复 100% 平移位置重读及测试抢读。npm run build、npm test 24/24、python playtest.py T007–T015 全组、restart_smoke.py、warehouse_smoke.py、smoke.py 通过。两图浏览器进程重启、模拟触控横竖屏、视图与战役隔离已验。真机未测。按 2026-12-27 补充总指令进入 T016。 回退至 v0.1.13 工程快照。

## T016 · v0.1.15 · 通过

warehouse.mjs、freight.mjs、freight-panel.ts 接入单账本装车、暂停、签收及存档 v2 重放，v1 保留读取。npm run build、node --test --test-name-pattern=T016 freight.test.mjs、python playtest.py T016 通过。E01 21=9+12，G1→G18 第 8 回合 48/49 格读档后再走 1 格，重复收货拒绝。下一项 T017。 回退至 v0.1.14 工程快照。

## T017 · v0.1.16 · 通过

traffic.mjs 按实际路段双向共用容量，军需优先、同级按受理与批号排队；截停、恢复及改道计入撤出路程。npm run build、node --test freight.test.mjs 分组、python playtest.py T017 通过。B4 便道 12 拆四批，限流与断路用副本。实局 FR0740 民用受压、相向争用与读档验证。下一项 T018。 回退至 v0.1.15 工程快照。

## T018 · v0.1.17 · 通过

按原道路轨道等级、建筑和 T06 配置接入铁路换装与停轨。npm run build、node --test freight.test.mjs 分组、python playtest.py T018 通过。0/177 段、15 格、装卸各 1 回合、G05 双列相向 49%→50% 损毁读档及拒绝铺轨。未开放建设。下一项 T019。 回退至 v0.1.16 工程快照。

## T019 · v0.1.18 · 通过

sea.mjs 载入四条逐格水路、泊位、跨月航时、封港、特殊入口。npm test、npm run build、node --test --test-name-pattern=T019 freight.test.mjs、python playtest.py T019 与 python fixture_smoke.py 通过。正式局保持未获许可，授权副本从伊比利亚月中往返，跨月封港后重启恢复并只签一次。下一项 T020。 回退至 v0.1.17 工程快照。

## T020 · v0.1.19 · 通过

relocation.mjs 由原 A02 读启动成本，林茨按真实路径迁城并更新地图、库存和人口清单。npm run build、node --test --test-name-pattern=T020 freight.test.mjs、python playtest.py T020 通过。2+23+2 回合、12 能源；取消、封路、断能停靠、接驳读档及旧址停产通过。A02 事件触发器尚未接入。下一项 T021。 回退至 v0.1.18 工程快照。

## T021 · v0.1.20 · 通过

relocation.mjs、freight.mjs、main.ts 接入十条预设与九座现代行城申请、旧址和跟随转寄。现代仓站许可只在授权副本生效。npm run build、npm test 35/35 与资料校验通过。python playtest.py 分组 T007–T015、T016–T021 全过，smoke.py、warehouse_smoke.py、restart_smoke.py、upgrade_smoke.py、fixture_smoke.py 均通过。首轮锁定后列表隐藏已修复。iPad 真机、野外救援和后续事件未测。按最新版 TXT 停在 T021，下一项 T022 气候与灾害，T023 再留黄金存档。 回退至 v0.1.19 工程快照。

## T022 · v0.1.21 · 通过

weather.mjs 及 V7 气象配置接入三回合预警、逐格去重、运输封路、行城避险与月末供暖。npm run build、node --test campaign.test.mjs freight.test.mjs 13/13、python playtest.py T022 通过。行城能源守恒现同时核对供暖扣款。灾害模板、缺暖数值为可调设计值，未另加死亡率。下一项 T023。 回退至 v0.1.20 工程快照。

## T023 · v0.1.22 · 通过

geography.mjs、图层档案和视角存档、golden/T023 两份实局回放完成。两图 95,582 与 273,881 可走格，节点全连通，峰值 3.15/3.06 ms。npm run build、npm test 37/37、python golden_smoke.py、playtest.py T007 T013–T022、smoke.py、restart_smoke.py、fixture_smoke.py 通过，warehouse_smoke.py 触屏点击超时一次原样重跑通过。真机未测。下一项 T024。 回退至 v0.1.21 工程快照。

## T024 · v0.1.23 · 通过

prepare.py、civic.mjs、books-panel.ts 以同一本账开立城市仓储和百分之一资金国库，按操作追溯，可见合计剔除受限仓。node --test campaign.test.mjs freight.test.mjs 15/15（22 局 869 城、空仓、重复初始化、撤回），npm run build、python playtest.py T024 通过。切换已开局剧本须重新开局，测试已修正。未接生产。下一项 T025。 回退至 v0.1.22 工程快照。

## T025 · v0.1.24 · 通过

labor.mjs、mobilization.json、labor-panel.ts 接入七项岗位、5%/12% 累计上限、紧急动荡与征募登记/复员。22 局实际兵额按驻城军用优先，5 处非城市驻地及缺口用本国其他城市军用余量。训练按信任 50 的基础公式，仅登记人力，未组建战斗单位。node --test campaign.test.mjs 7/7、npm run build、python playtest.py T024 T025 通过，E03 转城部分随 T026 核验。下一项 T026。 回退至 v0.1.23 工程快照。

## T024–025 补充复核

已按最新补充包 select_cases.py T024 T025 --priority P0 提取 11 项。每进经济卡用 python -B ../大地与冠冕_T024-T036经济联动验收补充包/select_cases.py 当前卡号。24-03 权利副本 YEN03 改行政权后仍授权，已修 warehouse.mjs。node --test 定向 11/11，npm run build、python playtest.py T024 T025、python warehouse_smoke.py 通过。25-05 工程锁待 T032，25-06 未执行任务无对应征募队列，24-03 为副本加载测试。回退 T025_v0.1.24。

## T026 · v0.1.25

通过。people.mjs、economy.mjs、账本接入自然增长、迁徙及战损事件接口。月限暂用迁出城月初人数，住房初始 110%，工资按市场与基建估算。npm run build、node --test 定向 T020–022/T026 10/10、python playtest.py T026 T020 通过，独立副本验证断路跨月和重复签收。战斗端未接。下一项 T027。 回退至 v0.1.24 快照。

## T027 · v0.1.26

production.mjs 采集分工、口粮、停诊与感染压力通过。node --test 定向 T019/021/026/027、npm run build、python playtest.py T027 通过。每 500 诊疗暂用 1 医疗与 1 能源，实格 2/3 已取值，建矿门槛随 T033 接入。海运回归现核对月末收支及签收增量。下一项 T028。 回退至 v0.1.25 快照。

## T028 · v0.1.27

production.mjs 接九条配方、排产与停机原因，百万分之一余数；node --test 定向 T028 2/2、npm run build、python playtest.py T028 通过，核对半产、跨月重载、串联及预留。工业工时接施工待 T032。下一项 T029。 回退至 v0.1.26 快照。

## T029 · v0.1.28

finance.mjs 及月报通过。node --test 定向 T029 验 66 行 E04、按日征收、地方留存、借款与重复月结。npm run build、python playtest.py T029 通过。借款期限暂取六期，控制变更用隔离副本。下一项 T030。 回退至 v0.1.27 快照。

## T030 · v0.1.29

通过。market.mjs 供需分解、连通权重、月度平滑与报价。node --test 定向 T030、npm run build、python playtest.py T030、npm test 55/55 与资料校验通过。供暖回归已将采木入库独立核销。下一项 T031。 回退至 v0.1.28 快照。

## T031 · v0.1.30

通过。trade.mjs 接报价与同账本卖方仓、托管、共享运单、制裁退运、签收分账。node --test 定向 T031、npm run build、python playtest.py T031 通过。E02 30.58，真实 TR08 19.65，损失和保证金仅在隔离副本测试。原候选为公路贸易，外方收入按合同记账。下一项 T032。 回退至 v0.1.29 快照。

## T032 · v0.1.31

通过。construction.mjs 接工地勘址、预留、锁工、月结工时、取消和升级。node --test 定向 T032 及 freight/campaign，npm run build、python playtest.py T032 通过。URS03 遇灾后完好度 80%，扩建次月实际工时 6.4。材料取本地仓，可跨城运达后开工。下一项 T033。 回退至 v0.1.30 快照。

## T033 · v0.1.32

通过。接九类设施、真实地格与产出，fields.ts 回显建成等级。npm run build、python playtest.py T033 T032、node --test 定向 T027/028/033 5 项通过。对照验证粮 +3、诊疗 +500、科研工作量，科技解锁待 T037。下一项 T034。 回退至 v0.1.31 快照。

## T034 · v0.1.33

通过。roads.mjs、施工和调度接动态版本，原图独立。node --test 定向 T034、npm run build、python playtest.py T034 验 G4→G51 新路将 18 格 3 回合降到 9 格 2 回合，封路等待后读档复开，未对所有各级铁路/桥/站逐一浏览器验收。下一项 T035。 回退至 v0.1.32 快照。

## T035 · v0.1.34

通过。towns.mjs、地图索引、存档、迁移和住区。node --test 定向 T035、npm run build、python economy_fixture.py T035 通过。54 回合曾停在 65.999997 工时，修为跨月带余数。副本独立授予 T09 及物资，验证青柳埠 6000 人、预留实粮 1 与重启隔离，BLOCK +8000。正式剧本均未开局解锁 T09；1096 缺明确水源需后续供水接入。下一项 T036。 回退至 v0.1.33 快照。

## T036 · v0.1.35

通过经济里程碑。修复冬季诊疗供能顺序、演示重复加载。npm run build、npm test 64/64、node milestone.mjs、python trade_demo.py、economic_golden.py、golden_smoke.py 通过。TR04 仅在授权副本测试，连续与月末前读档至第 90 回合一致，签收后工厂 3 级，暂缓签收为 2 级。两图正式存档可用。稳定降至 15、月结界面峰值 121.5 毫秒、1096 供水和实机反馈待跟进。见 PLAYTEST_T036.md。下一项 T037，未开始。 回退至 v0.1.34 快照。

## T037 · v0.1.36

research.mjs、research-panel.mjs、content/v7/research.json 接 22 通用课题和 22 个开局。复用 civic.research、城市课题协作工作量和财政账，warehouse.mjs 通过原命令与回放恢复。经济 → 科研与研究槽。断电、失去实验室或违约暂停加速。换题保留九成向下取整，月首次免费，之后暂定 1.00。开局已有技术沿用剧本基准，新增效果从完工时生效。

npm run build、npm test 74/74、node --test research.test.mjs 10/10、python -B playtest.py T037、python -B economic_golden.py、node milestone.mjs 均通过。T01 全流程和年界等用隔离条件。触控为 390×844 和 1024×768 模拟，未测 iPad 实机。T037 月结峰值 135.7 毫秒，T036 同批为 131。战斗等效果与 T18 行城参数待后续系统接入。下一卡沿用 researchOrder、researchView 与既有开局和账本。回退至 T036_v0.1.35.zip，另存档案后在独立目录恢复。

## T038 · v0.1.37

通过。research、purchase、equipment 与贸易、生产、财政接入 38 专研及 18 商品。暂按一件占供方装备一份，按当地价与商路托管。node --test --test-name-pattern=T038 domain.test.mjs 3/3、Vite 构建、python -B domain_ui.py T038 验 YEN63 热交换片签收装卸。一次性履带用隔离损伤测试；军团槽位待编制，未穷举所有物品消费者与易主。 下一卡 T039，可回退至 T037_v0.1.36.zip。

## T039 · v0.1.38

通过。council.mjs 沿用单一稳定和财政，新增月度点数、加权表决、季度席位。按最高感染压力、启用诊所覆盖及地方留存占比估算。node --test 定向 T039 验 29/30/44/45、季度重载与上限，构建和 python -B domain_ui.py T039 通过。政策受益随 T040。 下一卡 T040，可回退至 T038_v0.1.37.zip。

## T040 · v0.1.39

通过。policy.mjs 与劳动、工厂、税收、财政、贸易、感染联动，六类十二项。未耗点数按推行剩余时长线性折算，受益归属暂按明确的财权及工业转移。node --test 定向 T040、构建及 python -B domain_ui.py T040 验撤回、任期、替换与生产。风险和救护效果待消费者联测。 下一卡 T041，可回退至 T039_v0.1.38.zip。

## T041 · v0.1.40

通过。focus.mjs 接 114 节点。node --test 定向 T041 完成 19 国 38 路、互斥和重载，构建及 python -B domain_ui.py T041 通过。库存进首个可用仓，非实物单记，水待供水模块。 下一卡 T042，可回退至 T040_v0.1.39.zip。

## T042 · v0.1.41

通过。relations、foreign 与通行、贸易、军援衔接。按提交起算冷却，谈判期末重核关系。node --test 定向 T042 验 159 对、贸易、军通及禁运，实局 YEN63 援助 HIG 第 15 回合签收，构建与 python -B domain_ui.py T042 通过。驱逐、医疗违规与战损未全链路实测。 下一卡 T043，可回退至 T041_v0.1.40.zip。

## T043 · v0.1.42

通过。bargain.mjs 基于国别争议、真实援助运单和六回合三期。调停与让步暂用关系、担保、紧张加权。node --test 定向 T043 验重复加码、18 回合与读档，构建和 python -B domain_ui.py T043 验中期调停。未穷举第三方失约，P02 宣战授权随 T044。 下一卡 T044，可回退至 T042_v0.1.41.zip。

## T044 · v0.1.43

通过。war.mjs 接宣战依据、联约、停战区、和约赔偿与撤离。node --test 定向 T044 核对 P02、被动联约、局部停火和赔偿，构建与 python -B domain_ui.py T044 通过。移交以实际控制表为准，开局缺可直接复现的易主样本。 下一卡 T045，可回退至 T043_v0.1.42.zip。

## T045 · v0.1.44

通过。forces.mjs 从原驻地和唯一叶 ID 映射现役，领用材料、军用排产、训练和退役回库。node --test 定向 T045 以 22 组完整兵额核对（可见仓不含受限城市），构建及 python -B domain_ui.py T045 验 G4 工时与退役。进口套件与人员移交待后续联测。 下一卡 T046，可回退至 T044_v0.1.43.zip。

## T046 · v0.1.45

通过。maneuver.mjs 接实际地形、军令途经、限期集结、疲劳、遇敌停步、侦察和撤退。node --test 定向 T046 验 G4 至 T1、续档、同格、无权与断路，构建与 python -B domain_ui.py T046 通过。敌方暂按原驻军响应，长期 AI 待接。 下一卡 T047，可回退至 T045_v0.1.44.zip。

## T047 · v0.1.46

通过。combat.mjs 接合法视野、克制与反击、撤退、俘虏、按兵籍结伤亡。node --test 定向 T047 三项含 M01、被围、零血、射程与复员，构建和 python -B domain_ui.py T047 在 G4 至 T1 实战通过。掩体与卫勤后接。 下一卡 T048，可回退至 T046_v0.1.45.zip。

## T048 · v0.1.47

通过。logistics.mjs 按编制扣携行量、驻地领用与缺补惩罚，药品与军需共用实际运力，按兵籍属地收治，失散入队。T048 三项与 T017/T024/T045–048 定向回归、构建、python -B domain_ui.py T048 通过。按属地等待床位，未模拟逐格抬送。 下一卡 T049，可回退至 T047_v0.1.46.zip。

## T049 · v0.1.48

通过。原建造系统接六类城格工事，aviation.mjs 接 T13、航次、天气、观测、拦截和起降消耗。T049 定向两项，构建、python -B domain_ui.py T049 实建战壕 10%。飞行以现代编组补入机组的状态测试，未从零研发造机飞完整局。 下一卡 T050，可回退至 T048_v0.1.47.zip。

## T050 · v0.1.49

通过。towers.mjs 按 V7 九条塔线重建分量，19 项条件接地形、阶段与军令上下文。T050 定向 M02 双断得 3/2/1，雪地转平原，构建和 python -B domain_ui.py T050 实测 LEI 塔下射程。护送、岸灯、维修等后续领域当前仅条件样本。 下一卡 T051，可回退至 T049_v0.1.48.zip。

## T051 · v0.1.50

通过。officers.mjs 接 54 人、国策、交接、伤病、同类技能取大值与经验。定向 T051 三项含 22 开局与真实交战经验，跨年代以旧时期推进日期测试，T045–051 阶段回归、构建及 python -B domain_ui.py T051 通过。档案台词原表未启用，事件专长后续联测。 下一卡 T052，可回退至 T050_v0.1.49.zip。

## T052 · v0.1.51

通过。复用 Dot 日期与比较函数，events.mjs 接范围、阶段、前件、排序、缺失字段、过期和去重。T052 定向、构建及 python -B domain_ui.py T052 验 A01 只读预告及过期；B09 以危机字段测两端日期，尚未接核心城危机。 下一卡 T053，可回退至 T051_v0.1.50.zip。

## T053 · v0.1.52

通过。decisions.mjs 接选项预检、白名单、延迟队列与真实签收检查。沿用中断前 node --test 定向 T053 两项、vite build、离线打包及 python -B domain_ui.py T053 日志，核对 C09 三期、读档、末项拒绝、G1 至 G18 签收。A17 完整运输选项留给物流领域。 下一卡 T054，可回退至 T052_v0.1.51.zip。

## T054 · v0.1.53

通过。tower-actions.mjs 接六种操作、两类修复、临时接线和战损。施泰尔 L22 无独立库存，A12 从最近连通己城向所选东侧城市转运。node --test 定向 T054 七项通过，含受控战场、回滚、权限、重复提交、东撤 4 份签收、重放。npm run build 与 python -B domain_ui.py T054 验第 25 回合无目标预警；前线战损未从开局全程手推。 下一卡 T055，可回退至 T053_v0.1.52.zip。

## T055 · v0.1.54

通过。接 A37 冬储停线及 C02 民用预警、军用通信，修正延迟结算晚一回合。npm test 112/112、原表校验、构建、90 回合经济、双剧本旧档、T037 及 T052–055 浏览器复测通过。LEI 第 25/98 回合存档导出重载均通过。C02 使用受控战损场景，真实 iPad、完整战役和 Library 上传待验证，详见 PLAYTEST_T055.md。 下一卡 T056，可回退至 T054_v0.1.53.zip。

## T056 · v0.1.55

PASS。宣战、借道、援助、两路撤离、民车许可、局部停火。17 项本卡与 19 项定向回归通过，浏览器新旧档和 90 回合经济通过。配对月结峰值 72.8 ms，另一次 194.2 ms，详见 PLAYTEST_T056.md。A07.A 等 T075，iPad、Library 未确认。 下一卡 T057，可回退至 T055_v0.1.54.zip。

## T057 · v0.1.56

PASS。7 项定向本体断言通过。换俘、联防、公投、联席通行、保证、撤退进实际队列。G37 无居民，公投以合格本国城镇计数。历史条件用受控时点。A42.B 待 T067，B21.B 待 T058。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T058，可回退至 T056_v0.1.55.zip。

## T058 · v0.1.57

PASS。6 项定向本体断言通过。仲裁、米诺斯联防与撤军承认、援军洽商、改名与缓办。增援按第三方防务保证洽谈，不凭空生成军队。B22.A 整项待 T070。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T059，可回退至 T057_v0.1.56.zip。

## T059 · v0.1.58

PASS。6 项定向本体断言通过。核心停机、监督通商、试运表决、峰会改期、按到会名单授予医疗通行。B09 分段时钟待 T080。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T060，可回退至 T058_v0.1.57.zip。

## T060 · v0.1.59

PASS。3 项定向本体断言通过。清算重复税单、听审延后至期、双向驿站。B18.A 完整停矿待 T074，驿站按既有双向道路登记。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T061，可回退至 T059_v0.1.58.zip。

## T061 · v0.1.60

PASS。22 项定向本体断言通过。A01 军需分批预留，五处成对成本仅记一笔，A17 到货奖励和失控释放、民车救援、医疗承诺、山道联动。X07 的 A16.A、A39.A 用领域入口，A16.A 待 T075。含 T052–054 回归。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T062，可回退至 T060_v0.1.59.zip。

## T062 · v0.1.61

PASS。6 项定向本体断言通过。征粮复核、交付推迟、手稿与量床实际运输、道路运量调节。无时长的占车按一期六回合，整项 A34、A44、C08 待后续。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T063，可回退至 T061_v0.1.60.zip。

## T063 · v0.1.62

PASS。6 项定向本体断言通过。优先启运、实运矿石、驮队占用、护送、改道、陆路救援。C08.B 到货后工业信用入账一次，A48.B 待 T073。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T064，可回退至 T062_v0.1.61.zip。

## T064 · v0.1.63

PASS。2 项定向本体断言通过。贸易停运与补员暂停真实生效。修复 T062 引入的报价变量错误，T062、T063 快照补正并独立复跑各 4 项通过。T061 浏览器、贸易与货运回归通过。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T065，可回退至 T063_v0.1.62.zip。

## T065 · v0.1.64

PASS。10 项定向本体断言通过。接迁城、停靠、撤离、延后复工安置。X23 四档仅用受控城市配置实走 46 格，18/27/37/54 回合，8/12/18/25 能源。L2 事件按八成分两批、仅扣 12 能源。原档仍用原路线。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T066，可回退至 T064_v0.1.63.zip。

## T066 · v0.1.65

PASS。7 项定向本体断言通过。战舰修复、牵引改道、人员改派、分流与城体修复。A32.A、A34.A、D10.B 已重验。A23.A、A26.B 完整分支待后续。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T067，可回退至 T065_v0.1.64.zip。

## T067 · v0.1.66

PASS。6 项定向本体断言通过。停靠、南线牵引、分批返乡、迁移登记、复员及换俘床位。A42.B 已联验，A34.B 待 T076。V31 为医院，返乡按经停地和原籍核对。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T068，可回退至 T066_v0.1.65.zip。

## T068 · v0.1.67

PASS。1 项定向本体断言通过。B20.A 按有效城镇、粮食、实际征募额度动员两镇加入协防。历史字段使用受控场景。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T069，可回退至 T067_v0.1.66.zip。

## T069 · v0.1.68

PASS。6 项定向本体断言通过。道口容量、临时加运、侦察、清雪、限重和封闭进入交通调度。A11、A29 延迟操作在到期回合核验。轻车上限暂按两份。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T070，可回退至 T068_v0.1.67.zip。

## T070 · v0.1.69

PASS。6 项定向本体断言通过。限速、撤卡、备用道口、仲裁放行、封线和民用小径。C11.B 同一操作两次按顺序核 B2 与 B5，B22.A 整项通过。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T071，可回退至 T069_v0.1.68.zip。

## T071 · v0.1.70

PASS。8 项定向本体断言通过。让税、停工、城防与档案、工程队占用。A08、A23、A44 复测，A04、D10 待末项。地方工程队每支按 100 人。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T072，可回退至 T070_v0.1.69.zip。

## T072 · v0.1.71

PASS。6 项定向本体断言通过。农场、工坊、转移印版、仓储保护、劳工占用、拆解高塔。A26.B、A33.B 已联验；A39.B、A40.A 待末项。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T073，可回退至 T071_v0.1.70.zip。

## T073 · v0.1.72

PASS。6 项定向本体断言通过。临时救护床位、户籍复核、税率冻结、在建订单暂停、旧工场修复。A48.B 联验，多段迁移按下一调度点核对。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T074，可回退至 T072_v0.1.71.zip。

## T074 · v0.1.73

PASS。6 项定向本体断言通过。原籍、分享供暖、分期移交、停矿、分批口粮。B03.A、B18.A、D10.A 联验，移交按实控设施、间隔六回合处理。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T075，可回退至 T073_v0.1.72.zip。

## T075 · v0.1.74

PASS。8 项定向本体断言通过。民兵、护送、南调、视距、骑兵与守军。A07.A 宣战及两队南调、失败原子回滚和浏览器复测通过。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T076，可回退至 T074_v0.1.73.zip。

## T076 · v0.1.75

PASS。8 项定向本体断言通过。六项军令与侦察。A47.A、C04.B 实际行军回到集结地才加预备，A36.A 两路密函全签收才记情报。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T077，可回退至 T075_v0.1.74.zip。

## T077 · v0.1.76

PASS。6 项定向本体断言通过。防冻、分段撤退、雇守备、岸基搜救与当期减税、守仓、条件收复。B05 受控失地数据，不推断未观测驻军。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T078，可回退至 T076_v0.1.75.zip。

## T078 · v0.1.77

PASS。7 项定向本体断言通过。撤哨、SEA2 测绘、侦察占用、医疗许可。132 种操作各有唯一正式处理器；阶段回归 192 项、数据核验与构建通过。事件整体验收留给 T083–117。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T079，可回退至 T077_v0.1.76.zip。

## T079 · v0.1.78

PASS。7 项定向本体断言通过。13 组历史覆盖、20 项时代过滤、签约交接、174 格海岸正反变换及停航待改道。H02 受控继承分支与独立开局浏览器均通过，跨图继承留 T082。 测试命令与边界见 PLAYTEST_T080.md。 下一卡 T080，可回退至 T078_v0.1.77.zip。

## T080 · v0.1.79

PASS。局部危机 6×6 小时，四前件、中断恢复、跨月结算与停机归还余时。定向 6 项、全测 279/279、双剧本五档导入及 90 回合经济回放通过。同步月结峰值 94.9 ms，含绘制 130.2 ms。D11 用受控预警验证，真机 iPad 与远端 Library 未核实。使用本地 HTTP 试玩，见 PLAYTEST_T080.md。 下一卡 T081，可回退至 T079_v0.1.78.zip。

## T081 · v0.1.80

PASS。5 项定向测试。双图评分、续局和报告另存。22 开局、战时 162 至 421、现代 216 与 288、旧档 Chromium 另存及续局通过。未接的后续目标不发完成分。 详见 PLAYTEST_T085.md。 下一卡 T082，可回退至 T080_v0.1.79.zip。

## T082 · v0.1.81

PASS。15 项定向测试。168 对双向地点校验，原档与子档分存，按实控替换或挂账，承接战史和同国债务。Chromium 实测双档往返。离城、毁仓、旧债使用受控局面。 详见 PLAYTEST_T085.md。 下一卡 T083，可回退至 T081_v0.1.80.zip。

## T083 · v0.1.82

PASS。14 项定向测试。A01–06 两案、地图定位与战史，补真实断供和夺塔工业额度。浏览器兰斯定位、发运及战史通过。第 1 回合事件无合法前一回合。 详见 PLAYTEST_T085.md。 下一卡 T084，可回退至 T082_v0.1.81.zip。

## T084 · v0.1.83

PASS。13 项定向测试。A07–12 真实双案、跨期还款、六格道口判定和断供。乌萨斯第 31 回合两案读档、Chromium 宣战南调通过。受控分支另列。 详见 PLAYTEST_T085.md。 下一卡 T085，可回退至 T083_v0.1.82.zip。

## T085 · v0.1.84

PASS。15 项定向测试。A13–18 双案、凡尔登重载道检修、雪封退租、救助转岗、签收防寒。全量 331/331，构建、旧档、90 回合及解包后十份样例通过。并行月结峰值 107.49 ms，单独 24.25 ms。真机和自然长局平衡待测。 详见 PLAYTEST_T085.md。 下一卡 T086，可回退至 T084_v0.1.83.zip。

## T086 · v0.1.85

PASS。21 项定向测试，V5 完整检查 95/95。A19–24 双案。塔网断联、街区安置、医疗承诺、雪道、修船与运矿。A24 乙修复工业额度和运输欠单，实测排车、撤销、延期、读档、签收。两条开局 Chromium 复测通过，实机未测。 详见 PLAYTEST_T087.md。 下一卡 T087，可回退至 T085_v0.1.84.zip。

## T087 · v0.1.86

PASS。26 项定向测试，V5 完整检查 93/93。A25–30 双案与窗口。实测战时冬马、安置与草场、候车、断供、关口和征粮券。全量 378/378，90 回合续局一致。T085 十档重放、新十档解包触控模拟通过。真机与全局自然触发率未测。 详见 PLAYTEST_T087.md。 下一卡 T088，可回退至 T086_v0.1.85.zip。

## T088 · v0.1.87

通过。A31–36 双案，浏览器从正式开局验证 A31、A32。T087 旧档口径保留。 定向 16 项，原验收 94/94，V8 轨迹见 PLAYTEST_T095.md。下一卡 T089。回退至 T087_v0.1.86.zip。

## T089 · v0.1.88

通过。A37–42。实测第二个冬天、军需预留、手稿保管和两批撤离。 定向 15 项，原验收 92/92，V8 轨迹见 PLAYTEST_T095.md。下一卡 T090。回退至 T088_v0.1.87.zip。

## T090 · v0.1.89

通过。A43–48。核税收、运输、返营和到站核对。乌萨斯两处存档可复现，阶段回归 303/303。 定向 16 项，原验收 93/93，V8 轨迹见 PLAYTEST_T095.md。下一卡 T091。回退至 T089_v0.1.88.zip。

## T091 · v0.1.90

通过。C01–06。订单复工、修塔减免、边镇粮食、技术转移及返乡登记，保留高卢 163/164 回合。 定向 18 项，原验收 92/92，V8 轨迹见 PLAYTEST_T095.md。下一卡 T092。回退至 T090_v0.1.89.zip。

## T092 · v0.1.91

通过。C07–12。民运道口、暴雪搜救、税权前件、自治和多方通行。252 项回归及旧 T053 两项通过。 定向 17 项，原验收 92/92，V8 轨迹见 PLAYTEST_T095.md。下一卡 T093。回退至 T091_v0.1.90.zip。

## T093 · v0.1.92

通过。B01–06。六条历史回顾，六组受控双案，独立开局禁止早年决策。浏览器读档、定位与回合继续通过。 定向 16 项，原验收 98/98，V8 轨迹见 PLAYTEST_T095.md。下一卡 T094。回退至 T092_v0.1.91.zip。

## T094 · v0.1.93

通过。B07–12。两个早年窗口只读，四个正常开局实测。36 小时危机、三族议会、逐段信使、实验室供能，271 项回归通过。 定向 17 项，原验收 100/100，V8 轨迹见 PLAYTEST_T095.md。下一卡 T095。回退至 T093_v0.1.92.zip。

## T095 · v0.1.94

通过。B13–18。六条正常开局双案与存档回放，B17 从建站至 25 回合接驳及 26 回合改驿均可复现。 定向 18 项，原验收 93/93，V8 轨迹见 PLAYTEST_T095.md。下一卡 T096。回退至 T094_v0.1.93.zip。

## T096 · v0.1.95

通过。B19–24 历史分支、驻防/征税实据、三期偿还、两年后调度。浏览器已验历史与续局，早年两案为受控测试。 定向 16 项，原验收 99/99，V8 轨迹见 PLAYTEST_T109.md。下一卡 T097。回退至 T095_v0.1.94.zip。

## T097 · v0.1.96

通过。D01–06 窗口、独立前事与继承缺失、路线权限，实机浏览器验定位保存续局。 定向 16 项，原验收 108/108，V8 轨迹见 PLAYTEST_T109.md。下一卡 T098。回退至 T096_v0.1.95.zip。

## T098 · v0.1.97

通过。D07–12 两案，五条正常浏览器档，D11 双阵营接触为受控场景。阶段回归 366/366。 定向 18 项，原验收 95/95，V8 轨迹见 PLAYTEST_T109.md。下一卡 T099。回退至 T097_v0.1.96.zip。

## T099 · v0.1.98

通过。URS 乌萨斯 NURS01–10 双案、国策/专研/军官/snow 专长、通畅与封路履约（transportStatus 与外层 status:observed 互不覆盖）、followUp 空数组回退回归及 domain.test/operations.test 守护修复。定向 26 项、原验收 211/211、V8 审阅 11/11、全量 587/587 通过。独立证据见 evidence/T099-run01/。下一卡 T100。回退基准：M0 commit 6a8c00b9e3 / T098_v0.1.97.zip。

## T100 · v0.1.99

通过。KAZ 卡西米尔 NKAZ01（`merchant` 连通本方另一在控且未封锁仓站）双案、国策 `KAZ_F1..6`/专研 `KAZ_T1..2`/军官/开局驻地 `KAZ01`、`SPEC_KAZ`（`open_charge`）专长、通畅与封路履约及 `domain_ui.py T100` 导出 `KAZ-10.json` 通过。定向 7 项、原验收 40/40、V8 审阅 2/2（`NKAZ01` + `NKAZ01-normal`）、全量 `npm test` 594/594 通过。独立证据见 `evidence/T100-run01/`。下一卡 T101。回退基准：commit `4eca53d`（T099 v0.1.98）。

## T101 · v0.1.100

通过。VIC 维多利亚 NVIC01–08（覆盖 1029 `NVIC01–04` 与 1096 `NVIC05–08`；接入 `border` `f.foreignContact >= 1` 与 `government` `f.pp >= 12` 及 `N*` 负向 `study`/`tax`/`unrest` 修正）、双图国策/专研/军官/开局驻地（`V1` / `VIC01`）、`SPEC_VIC`（`adjacent_factory`）专长、双图通畅与封路履约及 `domain_ui.py T101`（导出 `VIC-12.json` 与 `VIC-42.json`）通过。定向 24 项（全表 60/60）、原验收 175/175、V8 审阅 10/10（含 `NVIC01-normal` 与 `NVIC05-normal`）、全量 `npm test` 621/621 通过。独立证据见 `evidence/T101-run01/`。下一卡 T102。回退基准：commit `6e9e45f`（T100 v0.1.99）。

## T102 · v0.1.101

通过（M2 里程碑 `T100–T102` 收口）。LEI 莱塔尼亚 `NLEI01–10`（1029 单图事件，`NLEI07.A/B` `capacity` 运量调整按精确时长生效并在到期回合恢复，不重复结算）、双图开局与国策 `LEI_F1..6`/专研 `LEI_T1..2`/军官/开局驻地（`L1` / `LEI01`）、`SPEC_LEI`（`powered_tower`）专长、双图通畅与封路履约及 `domain_ui.py T102`（导出 `LEI-12.json`）通过。定向 29 项（全表 89/89）、原验收 213/213、V8 审阅 11/11（含 `NLEI01-normal`）、全量 `npm test` 650/650 通过。独立证据见 `evidence/T102-run01/`，M2 可试玩包位于 `play/M02_T102/`。下一卡 T103。回退基准：commit `46dda1e`（T101 v0.1.100）。

## T103 · v0.1.102

通过（M3 首卡）。YEN 炎 `NYEN01–03`（1096，`merchant` 连通本方仓站与 `local` 地方行政/救济组织；`departments.mjs` 补充 `quarantine: '隔离'` 中文显示）、国策 `YEN_F1..6`/专研 `YEN_T1..2`/军官/开局驻地 `YEN01`、`SPEC_YEN`（`own_territory`）专长、通畅与封路履约及 `domain_ui.py T103`（导出 `YEN-10.json`）通过。定向 11 项、原验收 78/78、V8 审阅 4/4（`NYEN01–03` + `NYEN01-normal`）、全量 `npm test` 661/661 通过。独立证据见 `evidence/T103-run01/`。下一卡 T104。回退基准：commit `09d7a08`（T102 v0.1.101）。

## T104 · v0.1.103

通过。HIG 东 `NHIG01`（1096，`service` 在役编队检查）、国策 `HIG_F1..6`/专研 `HIG_T1..2`/军官 `HIG_O1..2`/开局驻地 `HIG01`、`SPEC_HIG`（`forest`）专长、通畅与封路履约及 `domain_ui.py T104`（导出 `HIG-10.json`）通过。定向 7 项、原验收 40/40、V8 审阅 2/2（`NHIG01` + `NHIG01-normal`）、全量 `npm test` 668/668 通过。独立证据见 `evidence/T104-run01/`。下一卡 T105。回退基准：commit `5ebd039`（T103 v0.1.102）。

## T105 · v0.1.104

通过。KZD 卡兹戴尔 `NKZD01–02`（1096，`work` 民用产线与 `service` 在役部队检查；`country-audit.mjs` 允许 `water` 交付保持 `待接水源`）、国策 `KZD_F1..6`/专研 `KZD_T1..2`/军官 `KZD_O1..2`/开局驻地（`KZD01` 受限，可调度 `KZD53`）、`SPEC_KZD`（`escorting_refugees`）专长、通畅与封路履约及 `domain_ui.py T105`（导出 `KZD-10.json`）通过。定向 9 项、原验收 60/60、V8 审阅 3/3（`NKZD01–02` + `NKZD01-normal`）、全量 `npm test` 677/677 通过。独立证据见 `evidence/T105-run01/`。下一卡 T106。回退基准：commit `bade653`（T104 v0.1.103）。

## T106 · v0.1.105

通过。SIR 叙拉古 `NSIR01–02`（1096，`border` 外部联系与 `work` 民用产线检查，兼容 `B15` 证人车队路径与签收）、国策 `SIR_F1..6`/专研 `SIR_T1..2`/军官 `SIR_O1..2`/开局驻地 `SIR01`、`SPEC_SIR`（`urban`）专长、通畅与封路履约及 `domain_ui.py T106`（导出 `SIR-10.json`）通过。定向 9 项、原验收 60/60、V8 审阅 3/3（`NSIR01–02` + `NSIR01-normal`）、全量 `npm test` 686/686 通过。独立证据见 `evidence/T106-run01/`。下一卡 T107。回退基准：commit `d7c9207`（T105 v0.1.104）。

## T107 · v0.1.106

通过（M3 里程碑 `T103–T107` 收口）。LAT 拉特兰 `NLAT01–02`（1096，`work` 民用产线与 `local` 地方行政/救济组织检查，确认 `B11` 会谈邀请未签署前不入有效条约；修复 `focus.mjs` `after()` 在 `deliver` 前结算 `applied` 避免 `LAT_F5` `onComplete.goodwill` 重复计入 `effects`）、国策 `LAT_F1..6`/专研 `LAT_T1..2`/军官 `LAT_O1..2`/开局驻地 `LAT01`、`SPEC_LAT`（`escorting_envoy`）专长、通畅与封路履约及 `domain_ui.py T107`（导出 `LAT-10.json`）通过。定向 9 项（全表 134/134）、原验收 60/60、V8 审阅 3/3（`NLAT01–02` + `NLAT01-normal`）、全量 `npm test` 695/695 通过。独立证据见 `evidence/T107-run01/`，M3 可试玩包位于 `play/M03_T107/`。下一卡 T108。回退基准：commit `447f1a7`（T106 v0.1.105）。

## T108 · v0.1.107

通过（M4 首卡）。IBR 伊比利亚 `NIBR01–03`（1096，`service` 与 `merchant`；实测 `NIBR01.B` `survey('SEA2')` 仅登记测绘且不授予航标/航行协定，`NIBR03.B` `water -1` 与 `1096` 旧海岸历史过滤保持隔离）、国策 `IBR_F1..6`/专研 `IBR_T1..2`/军官 `IBR_O1..2`/开局驻地 `IBR07`、`SPEC_IBR`（`coast`）专长、通畅与封路履约及 `domain_ui.py T108`（导出 `IBR-10.json`）通过。定向 12 项、原验收 78/78、V8 审阅 4/4（`NIBR01–03` + `NIBR01-normal`）、全量 `npm test` 707/707 通过。独立证据见 `evidence/T108-run01/`。下一卡 T109。回退基准：commit `749dfd4`（T107 v0.1.106）。

## T109 · v0.1.108

通过。RIM 雷姆必拓 `NRIM01–03`（1096，`border` 外部联系与 `work` 民用产线检查，兼容 `B18`/`D10` 矿路调度）、国策 `RIM_F1..6`/专研 `RIM_T1..2`/军官 `RIM_O1..2`/开局驻地 `RIM01`、`SPEC_RIM`（`repair_rail`）专长、通畅与封路履约及 `domain_ui.py T109`（导出 `RIM-10.json`）通过。定向 11 项、原验收 78/78、V8 审阅 4/4（`NRIM01–03` + `NRIM01-normal`）、全量 `npm test` 718/718 通过。独立证据见 `evidence/T109-run01/`。下一卡 T110。回退基准：commit `34bcd4d`（T108 v0.1.107）。

## T110 · v0.1.109

通过。SAR 萨尔贡 `NSAR01–02`（1096，`merchant` 连通本方仓站与 `work` 民用产线检查；`country-audit.mjs` 补齐 `desert` 等 `T110–T117` 专长正例上下文）、国策 `SAR_F1..6`/专研 `SAR_T1..2`/军官 `SAR_O1..2`/开局驻地 `SAR03`、`SPEC_SAR`（`desert`）专长、通畅与封路履约及 `domain_ui.py T110`（导出 `SAR-10.json`）通过。定向 9 项、原验收 60/60、V8 审阅 3/3（`NSAR01–02` + `NSAR01-normal`）、全量 `npm test` 727/727 通过。独立证据见 `evidence/T110-run01/`。下一卡 T111。回退基准：commit `340dfed`（T109 v0.1.108）。

## T111 · v0.1.110

通过。MIN 米诺斯 `NMIN01–04`（1096，`merchant`/`border`/`local`；兼容 `B20`/`D04` 历史只读与不干扰检查）、国策 `MIN_F1..6`/专研 `MIN_T1..2`/军官 `MIN_O1..2`/开局驻地 `MIN01`、`SPEC_MIN`（`adjacent_ally`）专长、通畅与封路履约及 `domain_ui.py T111`（导出 `MIN-10.json`）通过。定向 13 项、原验收 98/98、V8 审阅 5/5（`NMIN01–04` + `NMIN01-normal`）、全量 `npm test` 740/740 与 `check:data` 通过。独立证据见 `evidence/T111-run01/`。下一卡 T112。回退基准：commit `9e8da2a`（T110 v0.1.109）。

## T112 · v0.1.111

通过（M4 里程碑 `T108–T112` 收口）。SIE 汐斯塔 `NSIE01–03`（1096，`border`/`work`；新增固定聚落回归断言确认 `SIE01` 不可迁城及 `SPEC_SIE` `disaster` 专长在有/无灾害态下 `recoveryBP` 精确切换 `4000 / 0`）、国策 `SIE_F1..6`/专研 `SIE_T1..2`/军官 `SIE_O1..2`/开局驻地 `SIE01`、通畅与封路履约及 `domain_ui.py T112`（导出 `SIE-10.json`）通过。定向 12 项、原验收 78/78、V8 审阅 4/4（`NSIE01–03` + `NSIE01-normal`）、全量 `npm test` 752/752 与 `check:data` 通过。独立证据见 `evidence/T112-run01/`，M4 可试玩包位于 `play/M04_T112/`。下一卡 T113。回退基准：commit `9a01cb6`（T111 v0.1.110）。

## T113 · v0.1.112

通过（M5 首卡）。BOL 玻利瓦尔 `NBOL01–04`（1096，`merchant`/`service`；修正 `country-stories.mjs` `merchant(s)` 与 `country-fixtures.mjs` 在 `seat` `BOL01` 因 `admin: 'DOS'` 受限时的有效仓站锚点回退，区分 `BOL01` 法理/行政/税权与 `BOL57` 实控开局仓，并回归 `B14`/`B23`/`D05`/`D06`）、国策 `BOL_F1..6`/专研 `BOL_T1..2`/军官 `BOL_O1..2`、`SPEC_BOL`（`cut_supply`）专长、通畅与封路履约及 `domain_ui.py T113`（`BOL57` 导出 `BOL-10.json`）通过。定向 14 项、原验收 98/98、V8 审阅 5/5（`NBOL01–04` + `NBOL01-normal`）、全量 `npm test` 766/766 与 `check:data` 通过。独立证据见 `evidence/T113-run01/`。下一卡 T114。回退基准：commit `97ba399`（T112 v0.1.111）。

## T114 · v0.1.113

通过。COL 哥伦比亚 `NCOL01–02`（1096，`work`/`merchant`；保留 `towns.mjs` 1096 不建新镇规则，核验 `SPEC_COL` `new_town` 在 `age < 12` 与 `>= 12` 的 `buildBP` 切换及与 `B12`/`D12` 电网负荷/科研延迟共存不干扰）、国策 `COL_F1..6`/专研 `COL_T1..2`/军官 `COL_O1..2`/开局驻地 `COL01`、通畅与封路履约及 `domain_ui.py T114`（导出 `COL-10.json`）通过。定向 10 项、原验收 60/60、V8 审阅 3/3（`NCOL01–02` + `NCOL01-normal`）、全量 `npm test` 776/776 与 `check:data` 通过。独立证据见 `evidence/T114-run01/`。下一卡 T115。回退基准：commit `4d71017`（T113 v0.1.112）。

## T115 · v0.1.114

通过。KJE 谢拉格 `NKJE01–02`（1096，`service`/`merchant`；核验 `SPEC_KJE` `mountain` 专长在山地 `'m'` 与平地 `'.'`/`'h'` 切换 `ap +2 / 0`，确认 `NKJE01–02` 与 `B10`/`D07` 雪险/关口关闭/缺药三条件反例共存不干扰）、国策 `KJE_F1..6`/专研 `KJE_T1..2`/军官 `KJE_O1..2`/开局驻地 `KJE01`、通畅与封路履约及 `domain_ui.py T115`（导出 `KJE-10.json`）通过。定向 10 项、原验收 60/60、V8 审阅 3/3（`NKJE01–02` + `NKJE01-normal`）、全量 `npm test` 786/786 与 `check:data` 通过。独立证据见 `evidence/T115-run01/`。下一卡 T116。回退基准：commit `6598709`（T114 v0.1.113）。

## T116 · v0.1.115

通过。SAM 萨米 `NSAM01–02`（1096，`local`/`border`；验证 `seat` `SAM01`（`isCity: false`）在 `finance.reach`、`review.metrics`、`NSAM01` `local()` 与 `SAM51` 开局仓站锚点下兼容，`SPEC_SAM` `stale_intel` 仅按 `stale >= 6` 有界侦察而不揭全图，且 `NSAM01–02` 不干扰 `B16`/`D08` `watchPost` 复核）、国策 `SAM_F1..6`/专研 `SAM_T1..2`/军官 `SAM_O1..2`、通畅与封路履约及 `domain_ui.py T116`（`SAM51` 导出 `SAM-10.json`）通过。定向 10 项、原验收 60/60、V8 审阅 3/3（`NSAM01–02` + `NSAM01-normal`）、全量 `npm test` 796/796 与 `check:data` 通过。独立证据见 `evidence/T116-run01/`。下一卡 T117。回退基准：commit `943fa23`（T115 v0.1.114）。

## T117 · v0.1.116

通过（M5 里程碑 `T113–T117` 收口，19 国 76 国别事件 152 选项全部接入完成）。GAU 高卢 `NGAU01–12`（1029，`merchant`/`service`/`work`，窗口覆盖第 12 至 281 回合；核验 `NGAU04.B` `ip:+4`、`NGAU08.A`/`NGAU11.B` `tax:-2`、`NGAU09.A` `mandate:-2`，确认高卢仅限 `1029` 开局、`SPEC_GAU` `after_capture` 有效/失效对照及与 `A01–A48`/`C01–C12` 标记互不干扰）、国策 `GAU_F1..6`/专研 `GAU_T1..2`/军官 `GAU_O1..2`/开局驻地 `G1`、通畅与封路履约及 `domain_ui.py T117`（导出 `GAU-12.json`）通过。定向 32 项、原验收 250/250、V8 审阅 13/13（`NGAU01–12` + `NGAU01-normal`）、`stories.test.mjs + event-cards.test.mjs` 249/249、全量 `npm test` 828/828 与 `check:data` 通过。独立证据见 `evidence/T117-run01/`，M5 可试玩包位于 `play/M05_T117/`。下一卡 T118。回退基准：commit `d8417a9`（T116 v0.1.115）。

## T118 · v0.1.117

通过（M6 首卡）。接入 18 类循环地方事务与军报系统（`prepare.py` 导出 `content/v7/field_tasks.json` 并在 `check-data.mjs` 校验；新建 `field-tasks.mjs` 并挂接 `domains.mjs`、`departments.mjs`、`index.html`、`main.ts`），实现按 `(city, taskId)` 联合去重与独立冷却（与一次性 `events` 完全隔离）、军报含 `action`/`entity` 跳转字段、易手/封锁/失效地点安全拒绝结算并允许跳过旧通知、跨月存读档一致性。定向 `field-tasks.test.mjs` 5/5、浏览器 `domain_ui.py T118`、`smoke.py`、全量 `npm test` 833/833 与 `check:data` 通过。独立证据见 `evidence/T118-run01/`。下一卡 T119。回退基准：commit `2412741`（T117 v0.1.116）。

## T119 · v0.1.118

通过。接入发展与政治 AI（`prepare.py` 导出 `content/v7/ai.json` 并在 `check-data.mjs` 校验 19 国权重与阈值；新建 `ai.mjs` 并接入 `domains.mjs`），以轻量分国隔离态运行 `observe → quote → submit`（同规则/成本/前置/议会支持门限校验，严格幂等不重扣不透支，使用 `sample(seed, turn, 'ai-politics', nation, index)` 保持确定性；1096 17 个 AI 国家整回合增量仅 `+1.577 ms/turn`）。定向 `ai-politics.test.mjs` 4/4（19 国偏好明细与回执、饥荒/赤字/和平繁荣三组快照、非法/越权拒绝、同种子与单玩家隔离）、`golden_smoke.py`、`economic_golden.py`、全量 `npm test` 837/837 与 `check:data` 通过。独立证据见 `evidence/T119-run01/`。下一卡 T120。回退基准：commit `89e0ef7`（T118 v0.1.117）。

## T120 · v0.1.119

通过。接入外交与事件 AI（新建 `ai-diplomacy.mjs` 并集成至 `ai.mjs`），严格执行先过滤非法/不可支付项再评分（`observe → filter → quote → score → submit`），区分提案、签署、生效窗口与过期授权，按 `04_政治科研与AI.md` 接受度公式、违约信誉 `-8` 重算及 `aiWeight` × `exp(clamp(-2, 2, gain/40))` 决策并记录候选分值、种子与拒绝原因；无合法选项时安全空转且零扣费（`1029` / `1096` 整回合 AI 耗时 `0.235 / 0.419 ms/turn`）。定向 `ai-diplomacy.test.mjs` 5/5（同种子存读档一致、外交授权过期拒绝、互斥承诺拒绝、无合法选项零扣费、`aiWeight`/条约生命周期/接受度阈值）、`golden_smoke.py`、`economic_golden.py`、全量 `npm test` 842/842 与 `check:data` 通过。独立证据见 `evidence/T120-run01/`。下一卡 T121。回退基准：commit `d2e560d`（T119 v0.1.118）。

## T121 · v0.1.120

通过。接入战场与补给 AI（新建 `ai-battle.mjs` 并集成至 `ai.mjs`），优先执行前线补给/补给车队/增援（`restock` / `supply_convoy` / `reinforce`），再依据严控 `S02` 有界侦察与 `lastSeen` 缓存（3 回合过期、绝不泄漏未观测敌军）判定撤退或前线目标调度；路由与权限按 AI 主体作用域核算 `permitsFor` / `hostileFor` / `legalFor`，遇到封路/断线时执行逐段安全撤离/改道或干净停步并记录 `ROAD_CLOSED`；采用 `sample(seed, turn, 'ai-battle', nation, index)` 确定性抽取与 `st.receipts` 幂等提交，`1096` 整回合增量 `< 2 ms/turn`（冷态 `1.9184 ms/turn` / 热态 `0.9851 ms/turn`），且不破坏 `T046` / `T047` / `T054` / `B05.A` 原有机制。定向 `ai-battle.test.mjs` 4/4 + `ai-battle-challenger.test.mjs` 8/8（共 `12/12`）、`golden_smoke.py`、`economic_golden.py`、全量 `npm test` `854/854` + `check:data` 与 `npm run build` 均通过。独立证据见 `evidence/T121-run01/`。下一卡 T122。回退基准：commit `368ba4c`（T120 v0.1.119）。

## T122 · v0.1.121

通过（软件/桌面触控模拟验证通过；`Q13` iPad 真机硬件实测 `BLOCKED`）。完成地图操作、路径预览与平板/移动端触控适配（修改 `main.ts`、`paint.ts`、`directions.ts`、`freight.mjs`、`freight-panel.ts`、`index.html`、`style.css` 及 `domain_ui.py T122`）：实现键盘/鼠标/触控缩放与平移等价操作、460ms 触控长按查看格点与 `longPressFired` 点击防误触保护、连续缩放下的 `cellAt`/`closest` 精准命中检测、按优先级进行的地名标签避让与 `__terraMapDebug` 调试视图；在 `freight.mjs` 的 `quoteTrip` 增量补充 `segments`/`path` 并在 `#freight-map` 长单画布预览中绘制路径，打通 `#routes`↔`#freight` 的 `#trace` 跳转与 `planner.clear()` 交接，接入 `#colorblind` 色盲友好配色（联动 `paint.ts` `cacheKey` 刷新且遵循 `saves.ts` 不写入 `camera` 状态），完善 `#hubs`/军报跳转及 `1024x768`/`768x1024`/`390x844` 响应式布局。实测：`npm run build` 通过，`domain_ui.py T122`（`T122 OK`）、`smoke.py` + `golden_smoke.py` + `economic_golden.py` + `domain_ui.py T118` 通过，单独运行 `ai-diplomacy + ai-battle + ai-battle-challenger` `17/17` 通过且 `npm run check:data` `ok: true`；`full122.log` 并行跑 `npm test` 为 `852/854`（0 项功能失败，仅 2 项受并行 CPU 争抢触发的 T120/T121 `< 2ms/turn` 耗时告警）。`Q13` 物理 iPad 实机硬件项标记为 `BLOCKED`（见 `evidence/T122-run01/ipad_blocked.md`），桌面 Playwright `has_touch=True` 触控模拟不可替代物理 iPadOS 真机测试。独立证据见 `evidence/T122-run01/`。下一卡 T123。回退基准：commit `0bd834b`（T121 v0.1.120）。
