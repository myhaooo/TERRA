# 行城深度补充和独立审核
先读 00_迁城规模及复杂度补充.txt。然后按项目实际需要选择:
- python -B test_migration_reference.py（16项既有参考测试，无第三方依赖）
- python -B audit_mobility.py /path/V7.zip --out /tmp/mobility_review.json（869记录只读，10条历史路由校验）
- migration_size_profiles.json 计算参数及20个报价样例；不作为已实现引擎。
- mobility_review.json 人工审查候选；未知不自动改；来源L编号见原著第一轮报告。旧数据不变。
实际项目验收重点: 旧Lin茨不回归；四种尺寸不同速度和燃料；分数进度跨回合/读档；灾害退出与目的地不同；取消、断能、排队、关闭、站权变化；住宅区和固定产业不重计；人口库存和货运守恒；权限；两剧本切换、AI压力与iPad实际观察。按现有工程写适配和新增测试，不另建状态引擎。
