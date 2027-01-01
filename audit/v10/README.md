# 操作台和高卢国策对照

当前以 myhaooo/TERRA 的 b1706ce（T122）为接入基准。保留国家事件、地方事务、AI、触控和路径预览。在单独的审阅分支上对齐了本地 d8da0dc 至 9f37324 的改动。没有更改已签收卡号。

## 人工检查

1. 选择 1029 年高卢，种子 17，打开林贡斯的「国策」。初始有两项可启动。展开完整树，可查原 6 项和新增 94 项，其中 10 项政治与行政条款已接入，84 项未绑定处理器，禁止下令。原有国策查询保持兼容。浏览完整树显式传入 catalog=v10。1096 年不新增高卢。
2. 先办听证，选皇权法典或城邦权利章程，核对另一侧封锁。归档前须在协调期连续通过两个月结。履约服务、人员锁定和撤回走已有国库及岗位。A 线复议容差为 4.5 个百分点，只能消解已有动荡。B 线以实收的 3% 向下取整留作地方服务，实际扣款后才增加信任。数值仍待平衡。
3. 对比地块潜力、城市潜力与现有仓储。两剧本 869 城，其中 838 城的两项潜力不同。保留原始数值，无推定矿藏余额。进入路线、备货或军报验证定位。可用原称搜索，界面显示瓦莱讷大桥和克兰维茨，原位置 ID 不变。

## 复现

在完整 Git 克隆中使用 Node 24、Python 3.10+、Playwright 和 Chromium。旧档用例先从已有提交导出 T122 的代码。程序仅写入被忽略的工作目录。若目录已存在，请核对是否为同一基准。有意保留其他基准时可另建工作树。

```sh
cd earth-and-crown
npm ci
npm run build
npm run check:data
python -X utf8 domain_ui.py T122
npm test
cd ..
python -X utf8 audit/v10/prepare-base.py
node --test audit/v10/gaul.mjs audit/v10/old-saves.mjs
node audit/v10/resources.mjs
python -X utf8 audit/v10/verify-ui.py
```

Chromium 路径可通过 EAC_CHROMIUM（T122）和 CHROMIUM（V10）设置。资源审计可通过 PYTHON 设置解释器。verify-ui 在本地临时端口运行普通离线构建。截图和导出的新局保存在 audit/v10/evidence。saves 下四份样本来自 1029 与 1096 的历史浏览器局。旧档回归如遇不兼容，保留原档，以当前版本真实结果记录，不能略过失败。

graph.mmd 为高卢依赖图。coverage.csv 为原审阅分支的逐国统计，供对照。gaul.mjs 重跑会生成当前分支的 launch.json 与两套路线记录。旧实验 100/300 回合的稳定度及国库归零风险仍需核验。可在专项测试后运行 node audit/v10/endurance.mjs 及 node audit/v10/control.mjs，两个脚本会检查回放及原账本。

原工程的全部验收记录仍由主线维护。界面自动化采用 Chromium 触控模拟，未验证真机 iPad。仅供内部查看的第三方参考图、私有数据包和旧审阅截图不随公开变更提交。未在本次推进 T123–T137、同步回合或建城扩容。
