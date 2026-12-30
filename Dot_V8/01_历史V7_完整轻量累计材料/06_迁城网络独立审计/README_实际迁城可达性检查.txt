原工程数据当前Dot不可读，不能提供当前真实路线总数、可达率。此独立工具先从真实工程导出一个剧本的共享迁城网，不是把原普通道路等同实际航道。脚本：python audit_migration.py exported_1029.json；1096单独运行。--self-test仅测试人工最小样例。
输入：
{"scenario":"1029","stations":[{"id":"真实泊位ID","active":true,"dock":true,"energyCompatible":true,"max_size":"large","allowedCountries":["真实阵营ID"]}],"routes":[{"id":"真实网段ID","a":"站1","b":"站2","kind":"trunk 或 branch","active":true,"terrainValidated":true,"capacity":3,"max_size":"large","allowedCountries":["真实阵营ID"],"geometryKey":"真实路线格序列规范化指纹","bidirectional":true}],"cities":[{"id":"真实移动城ID","stationId":"真实站ID","country":"真实阵营ID","size":"large","mobileClass":"FULL_CITY","exceptionReason":"可选，真正的物理或历史例外说明","emergencyEvacuationVerified":false}]}
- geometryKey 必须用真实有序地图格序列和逆序规范化得到（同一物理线逆向不重复统计），不能直接随意写一个ID。重合支线不重复算主干，实际拓扑复杂时按共享网段规范导出。
- active仅已启用通道；terrainValidated只有真实地形、通过权、尺寸与路径验收通过才为true；allowedCountries应使用实际可通行阵营，而不是默认所有。max_size为小/中/大/巨型的实际适配等级；脚本无需修改核心数据。需要容量、地形、灾害、能源及跨境许可的真实工程验证；本脚本仅图可达检查，不能验证实际迁城时间、贸易、排队或灾害回避的真实性。
- 报告每剧本已核独立主干/支线数、未核几何行、独立移动城数量、可达泊位、起始路段封闭后无目的地的城、待修正及有验证应急方案的例外。所有固定/未知/附属不可独立迁移节点不强行计入。
- 目标是每个剧本至少50–70条以上主干航道，分批验证新增城市、共享主干和支路。不能为凑数添加无效孤立网段。每个独立移动城应可达2个合法目的泊位；物理例外要有真实应急疏散。扩大路网不会自动证明游戏中真正能迁、能安全到达、能签收贸易。实际地图小样、各级城市、灾害封路、能源不足、跨境权限、同回合订单和存档延续需专门回归。
