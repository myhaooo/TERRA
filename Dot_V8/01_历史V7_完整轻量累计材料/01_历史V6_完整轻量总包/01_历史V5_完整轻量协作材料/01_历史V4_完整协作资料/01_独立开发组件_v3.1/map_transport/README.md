# 《大地与冠冕》V7｜独立地图与交通底层 v1.0

本模块针对 T008–T023 的可独立部分，与主游戏解耦、尚未接入真实项目。没有修改游戏源码、V7资料或存档。只使用游戏自身的虚构格网与图数据。不要用本模块覆盖已有地图实现，也不要把此报告当作任一卡已完成。

## 快速验收（Node.js 20+、Python 3.10+；不需要 npm 包或联网）

将模块独立解压到测试目录，直接以原 V7 总包为数据输入：

    python -B run_tests.py "/path/to/大地与冠冕_V7_含总指令.zip"

脚本只提取必要 JSON 到临时目录，退出后清理，也接受解压后的 V7 根目录。Node 原生执行 21 项测试；本次实测 21/21 通过，记录见 test-results.txt。无需复制地图图像或资料包。

## 给 Codex 的最小接口

依当前实际项目的加载器读取 V7 02 目录中 1029/grid.json、places.json、routes.json（另一个底图同理），将 JSON 对象传入：

    import { createGrid, createPlaceIndex, createRoadNetwork } from "./map_transport.mjs";
    const grid = createGrid(gridJSON);
    const index = createPlaceIndex(placesJSON, 1029, identitiesJSON);
    const net = createRoadNetwork(routesJSON, index, grid);
    const initial = net.initialState();
    const closed = net.setClosure(initial, { kind: "gate", id: "B3", closed: true });
    const result = net.shortest("G4", "T1", {state: closed});
    const restored = net.restore(initial); // 旧状态仍在，非破坏性回滚

- grid.get(c,r)：读取地表、成本与地区，不可走格保留且不自动转为陆地。不裁剪管辖字符串末尾。grid.stats() 统计实际格数。
- grid.center / normalize / pick / pickNormalized：局部笛卡尔与归一化坐标转换、实际六边形多边形逆查；边界相同选择行列号小者。neighbors 带边界保护；visibleChunks(bounds,32) 给渲染器可见分块坐标，非绘制器。
- index.get(id) / byPlaceId(id) / search(query)：当前底图ID、跨期标识、名称及别名查找。返回副本，不把历史名字写回当前显示名。
- resourceAt(resourcesJSON,grid,c,r)：读取指定格资源强度；不可走格返回零。设施存量与潜力仍用实际工程账本分开读取。
- net.shortest(from,to,{state,allowRoad})：以道路图为基础的确定性最短距离，返回逐格路径、分段、静态瓶颈和阻塞提示。**不传 allowRoad 是不考虑实时授权的静态基线**（baselineOnly:true）。实际游戏需要传入自身权限判定，收到 {roadId,from,to,through,capacity,rail} 后仅明确返回 true 才允许；through 按行进方向由格权序列读取。不能用此回调自动授予通行/税权。核心工程应保留自己的权限版本、季节和路网更新逻辑；构造后改变格权须重建对象或实现实际动态适配。
- initialState / setClosure / restore：只操作本模块单图内的不可变道路状态；支持双向封停道路与已知关口、重开、验证与回退；不写主存档。
- net.movementRounds(distance,tilesPerRound=6)：仅估算空路无额外停顿时的游戏回合数；splitCapacity(12,3) 返回 [3,3,3,3]（纯分批，不是动态排队）。
- net.stats()：道路、铁路标记、海路数量和已知关口计数；海路未参与陆路路由。

## 实测

| 项 | 数据输入验收结果 |
|---|---|
| 1029/1096 格网 | 384×256、864×560；实际全部 582,144 格中心与归一化坐标往返验证，无偏移 |
| 可通行格 | 95,582 / 273,881 |
| 地点与城镇 | 485/360、613/509，全部坐标、地区核对 |
| 路网 | 859/1200，双向逐格相邻、端点、经过地区验证；铁路标记 0/177；海路计数 0/4 |
| G01 真实 V7 资料静态基线 | 开放、封 B3、封 B2/3/4、七关皆封：距离 49、110、176、不可达；按 6 格/回合为 9、19、30 |
| 别名 | 西钟大桥可检索凡尔登；维杜尼亚可检索现代崔林特尔梅 |
| 防回归 | 双向路径连续、原路状态恢复、跨图状态拒绝、非法关口拒绝、元数据修改不影响输入、破坏索引/路段/格区域得到异常 |

## 卡片衔接及剩余工作

| 卡 | 可直接复用的函数 | 仍待实际工程 |
|---|---|---|
| T008 | 坐标、六邻、越界保护 | 旧入口接入、实际视口坐标对照 |
| T009 | 分块索引 | 渲染、平移、缩放、iPad点击与帧时 |
| T010 | 地表与管辖查询 | 境界多环绘制和切图视觉回归 |
| T011 | 搜索、跨期名称、地点索引 | 标签避让、侧栏、实际切图 |
| T012 | 资源强度 | 资源图层与产业、仓储面板 |
| T013/T014 | 图加载、最短距离、封路回退，G01资料测试 | 主引擎路权和动态交通版本接入，G02动态运输与不同通行方式 |
| T015 | 注入游戏权限判定的接口 | 完整通行、驻防、期限、条约状态（本模块不实现） |
| T016 | 路径连续性、空路回合计算 | 运单、预留、逐格运输与签收、读档 |
| T017 | 静态容量与分批 | 动态共享容量、队列、拆批、重路由 |
| T018/T019 | 铁路标记与海路计数，海路未纳入陆路 | 铁路动态运输、换装、海路港口授权、跨月 |
| T020–T022 | 底层格与路网接口可复用 | 行城状态机、气候、预警、灾害（未实现） |
| T023 | 数据规模与 G01 已测试 | 双模式入口、实际运行与存读档 G01–G05 全测 |

实际接入前，请先比较现有引擎实现：已有且正确的模块不重写；只移植需要的函数。真实回执、经济守恒、动态权限、地图实际联动与回归仍需原工程验收。不要提前宣告 T008–T023 完成。
