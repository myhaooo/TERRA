from pathlib import Path
import json,zipfile,hashlib,re,collections
root=Path(__file__).resolve().parent
base=root.parent.parent
v7=base/'大地与冠冕_V7_含总指令.zip'
lore=base/'terra_lore_full/overview.zip'
sources={
'Y1':('L07','支线/32.怀黍离/03.赴大荒(下).txt','农业地块、灾害与移动工程','后期剧情作设计线索，不预设1096工程完成'),
'Y2':('L06','支线/50.辞岁行/11.双飞燕(下).txt','城体改造与工程','后期剧情作设计线索，不预设百灶未来史'),
'Y3':('L19','故事集/06.此地之外/04.信仰号街车.txt','跨境经营依赖通行许可','龙门权限由原V7设定/当前引擎核验，故事仅运输主题'),
'Y4':('L23','支线/09.画中人/10.一日之祸.txt','灾后污染与小镇生活','主题线索，不复现故事'),
'Y5':('L07','干员档案/万顷_char_4119_wanqin.txt','耐源石耕种与粮食产业','粮价和国策为原创游戏机制'),
'Y6':('L22','干员档案/月禾_char_343_tknogi.txt','信使与观测可信度','跨国比较线索，不输入东国制度或人物'),
'Y7':('L06','支线/50.辞岁行/11.双飞燕(下).txt','城市改造与居民影响','户籍为原创抽象行政模型'),
'H1':('L08','干员档案/绮良_char_478_kirara.txt','东国小型移动城与商业环境','双边授权参照原V7 NHIG01；不声称双印为原著条款'),
'H2':('L08','干员档案/绮良_char_478_kirara.txt','小型移动城市','灾害数值和接驳周期参照实际游戏配置'),
'H3':('L22','干员密录/月禾_寻常夕阳.txt','传统信使/地方文化主题','预警的具体事件为原创'),
'H4':('L19','故事集/06.此地之外/04.信仰号街车.txt','合法商货跨境','跨区双权依据V7，不属于原著命名'),
'H5':('L08','干员档案/绮良_char_478_kirara.txt','东国地方生活与文化','双历和课程纯原创地区机制'),
'H6':('L08','干员档案/绮良_char_478_kirara.txt','小城生活和生产','维修队列为原创游戏机制'),
'K1':('L09','支线/34.巴别塔/16.阴影显现(下).txt','卡兹戴尔的移动城市','居民回归条款结合V7 NKZD02，非原著法令'),
'K2':('L09','支线/34.巴别塔/16.阴影显现(下).txt','移动城治理和资源约束','不强制剧情结局'),
'K3':('L09','支线/34.巴别塔/23.灵魂尽头.txt','流散、离别和家园主题','合同/技工回流依据 V7 NKZD02'),
'K4':('L09','支线/34.巴别塔/02.宏伟愿景(上).txt','重建和社会愿景','外援合同为原创选择'),
'K5':('L09','支线/34.巴别塔/04.命途何在(上).txt','社区身份与归属主题','登记规则为原创，不固定真实人物'),
'K6':('L09','支线/34.巴别塔/02.宏伟愿景(上).txt','重建和治理选择主题','地方程序为原创'),
'K7':('L27','支线/34.巴别塔/08.在疲惫中苏醒.txt','社区生计及恢复的题名灵感','医疗制度依据当前游戏'),
'R1':('L15','干员档案/莱伊_char_4117_ray.txt','矿区、荒野地理和灾害风险','固定矿井/模块配置由当前游戏核验'),
'R2':('L15','干员档案/莱恩哈特_char_373_lionhd.txt','井下作业、灾害研究','维修规则为原创'),
'R3':('L19','故事集/06.此地之外/04.信仰号街车.txt','合法跨区物流主题','铁路维护来自V7配置，不强行开放'),
'R4':('L21','故事集/06.此地之外/05.盲盒旅途.txt','天灾、撤离、能源及接驳','只借机制，不复制故事'),
'R5':('L15','干员档案/莱伊_char_4117_ray.txt','移动矿业与区域产业','具体税制原创'),
'R6':('L15','干员密录/莱恩哈特_暗境求生.txt','矿业安全与劳力保障主题','非真实职业安全技术指导；仅游戏抽象指标'),
'S1':('L22/L28','特殊/07.生息演算/01.沙中之火/00.沙中之火.txt','沙区生存与水资源主题','演算的假设不作为历史；水权机制参照原V7 NSAR01'),
'S2':('L19','特殊/07.生息演算/02.沙洲遗闻/01.初来乍到.txt','沙洲地理与聚落题材','合法路线来自实际游戏，非特定剧情'),
'S3':('L28','支线/06.密林悍将归来/10.各有所长(上).txt','部族、雨林、地方技艺','雨林不等同沙区'),
'S4':('L28','特殊/07.生息演算/02.沙洲遗闻/02.见证往昔.txt','地方组织题名灵感','税权参照原V7，不声称具体原著制度'),
'S5':('L28','支线/06.密林悍将归来/10.各有所长(上).txt','地方技艺与社区差异','学校为原创机制'),
'S6':('L23','特殊/07.生息演算/01.沙中之火/00.沙中之火.txt','干旱与居民保障主题','各地现状来自动态数据'),
'SI1':('L12','支线/28.火山旅梦/19.晴天.txt','汐斯塔火山风险与城市','后期迁城不能倒灌1096，动态规划分支'),
'SI2':('L12/L21','支线/28.火山旅梦/19.晴天.txt','灾害与城市生活','舞台/能源冲突来自V7 NSIE01及机制提案'),
'SI3':('L12','支线/28.火山旅梦/19.晴天.txt','旧城与新城主题','仅合法迁城以后才能触发'),
'SI4':('L30','支线/28.火山旅梦/08.一个水手出海了(上).txt','海滨城市与航运题名灵感','停航由实际引擎规则驱动'),
'SI5':('L25','支线/28.火山旅梦/01.到站旁.txt','商业及公共利益（整部活动商务竞标主题）','此场景名仅作为活动定位，不声称逐条竞标机制'),
'SI6':('L12','支线/28.火山旅梦/19.晴天.txt','居民迁移与灾害','游客和户籍区分为原创'),
'SI7':('L25/L30','支线/28.火山旅梦/01.到站旁.txt','城市发展与商业题材','公共融资为原创模型'),
'B1':('L28/L30','支线/13.多索雷斯假日/01.不期而遇.txt','多索雷斯与玻利瓦尔的联系','多税单机制依据 V7 NBOL02，后续活动不预置1096'),
'B2':('L25','支线/13.多索雷斯假日/04.首轮竞赛(上).txt','商业活动与比赛题材','商业活动仅在玩家已开启的真实城市'),
'B3':('L30','干员密录/杜宾_在玻利瓦尔以外.txt','跨地区身份题名灵感','担保人结合原V7 NBOL02'),
'B4':('L28/L30','支线/13.多索雷斯假日/01.不期而遇.txt','城市与国家权力差异主题','通行与中立章为原创'),
'B5':('L28','支线/13.多索雷斯假日/01.不期而遇.txt','地方政治与公共生活题材','采访及舆情完全原创'),
'B6':('L28','干员密录/杜宾_在玻利瓦尔以外.txt','身份与生计题名灵感','培训/资助原创'),
'C1':('L24/L26','干员档案/承曦格雷伊_char_1027_greyy2.txt','民用源石能源与研究','电网预约以V7 NCOL01为入口'),
'C2':('L16','支线/29.不义之财/13.猎人之夜(上).txt','过渡开拓聚落与产业','项目升级规则原创'),
'C3':('L26','支线/26.孤星/24.推开未来之门.txt','科研愿景与公共责任主题','后期科技不提前解锁'),
'C4':('L26','支线/20.绿野幻梦/13.挣脱美梦(上).txt','科研伦理与参与者主题','只抽象授权与治理，非剧情复现'),
'C5':('L03','干员档案/响石_char_4214_cairn.txt','后期移动城金融账户信息','不能把15写成1096初值数字'),
'C6':('L16/L25','支线/29.不义之财/13.猎人之夜(上).txt','拓荒及过渡地区产业','售后担保为原创'),
'C7':('L26','支线/26.孤星/24.推开未来之门.txt','科研成果和社会影响主题','新闻规则为原创且不强制科技'),
'KJ1':('L11/L28','支线/15.风雪过境/03.入乡随俗.txt','山地地方治理与文化题材','多方许可基于 V7 NKJE01，非原著条文'),
'KJ2':('L11','支线/31.银心湖列车/12.登山铁道.txt','山地铁路题名与交通','后期线路不可预设已开'),
'KJ3':('L11','干员档案/银灰_char_172_svrash.txt','特殊高地地理及风险差异','供给与封山为游戏条件'),
'KJ4':('L28','支线/15.风雪过境/03.入乡随俗.txt','地方文化与政治协调题材','听证程序原创'),
'KJ5':('L11','干员档案/银灰_char_172_svrash.txt','险峻地形、较少天灾及固定聚落','坚持固定城原著例外'),
'KJ6':('L11/L28','支线/31.银心湖列车/12.登山铁道.txt','铁路建设主题','外部合同与自治约束原创'),
'KJ7':('L28','支线/15.风雪过境/03.入乡随俗.txt','节庆地方文化题名灵感','财务版面原创'),
'SM1':('L22/L29','特殊/06.集成战略/03.探索者的银凇止境/迷途所见/01.失败的科考记录.txt','科考数据与不确定性','非无条件历史；不模拟原故事超常结果'),
'SM2':('L22/L29','特殊/06.集成战略/03.探索者的银凇止境/00.序章.txt','探索与向导题材','现有 V7 NSAM01 的观测过期概念'),
'SM3':('L29','特殊/06.集成战略/03.探索者的银凇止境/迷途所见/01.失败的科考记录.txt','记录的不确定和考据','不同假设不作真实历史'),
'SM4':('L22','特殊/06.集成战略/03.探索者的银凇止境/迷途所见/06.盲目的先知.txt','观察与预示题名灵感','不能将模拟/传言当实际灾害证据'),
'SM5':('L22/L29','特殊/06.集成战略/03.探索者的银凇止境/迷途所见/02.求援信.txt','偏远地救助主题','抽象医疗调度，不复现结局'),
'SM6':('L29','特殊/06.集成战略/03.探索者的银凇止境/探索者档案/05.没有终点的小径_Part I.txt','探索记录题名灵感','多称地名是原创的数据治理事件')
}
cards={'YEN':'T103','HIG':'T104','KZD':'T105','RIM':'T109','SAR':'T110','SIE':'T112','BOL':'T113','COL':'T114','KJE':'T115','SAM':'T116'}
with zipfile.ZipFile(lore) as zl:
    files=set(zl.namelist())
    for k,(l,p,t,c) in sources.items():assert '剧情一览/'+p in files,(k,p)
with zipfile.ZipFile(v7) as z:
    event_file=[p for p in z.namelist() if p.endswith('/events.json')][0]
    existing=json.loads(z.read(event_file))
    names={r['title'] for r in existing}; ids={r['id'] for r in existing}
    assert len(existing)==172
records=[]; counts=collections.Counter()
for line in (root/'event_candidates_seed.txt').read_text().splitlines():
    if not line or line.startswith('#'):continue
    n,s,title,trig,A,B,effects,delay,cool,accept=line.split('|')
    counts[n]+=1; i=f'EXPE_{n}_{counts[n]:02}'
    L,p,theme,limit=sources[s]
    assert i not in ids and title not in names
    rows={
      'id':i,'nation':n,'era':[1096],'title':title,'nameBasis':'原创事件名，可能呼应所列原著题名；不作为原著关卡名证据',
      'lorePointer':{'archive':'HX0922/ark_story 26-11-27-15-06-12-14016618','entry':'剧情一览/'+p,'priorResearch':L,'theme':theme,'interpretationLimit':limit},
      'trigger':{'required':'玩家所选国家或合法AI角色＋实际当前1096剧本；状态变化后才检测；阈值为可校准提案，不得新造字段或虚构设施','predicateSemantics':trig,'cooldownTurnsProposal':int(cool),'dedupeScope':'eventId+countryId+authorizedRegionIdOrContractId+episodeId'},
      'choices':[{'id':'A','labelAndTradeoff':A},{'id':'B','labelAndTradeoff':B}],
      'effectsBinding':{'status':'UNBOUND','semanticDomains':effects,'rule':'必须逐项映射当前唯一实际状态/动作/订单入口；失败原子回滚，若需协商须实际对方批准；不存在功能时标BLOCKED；仅已发生交易或已完成事项生效；不把数值建议直接作为字段。'},
      'followUp':{'check':delay,'rule':'该次事件的真实回执为凭；未达成按现有合同失效或延期；只允许唯一一次结清；不能自动触发无依据事件。首次状态进入条件后发布，可继续检查至合法终态。'},
      'news':{'publication':'若报纸系统已接入，按授权视角读取当前已确认事件/履约状态，不能将提案、承诺写成完成，不能直接修改游戏状态。','headline':title},
      'acceptance':{'specific':accept,'common':'同seed同存档A/B，复核授权、预算/资源、重复提交、拒绝路径、延时、存档重载和到期失效；如实际机制未实现则NOT_RUN/BLOCKED。不得通过空断言标绿。'},
      'dependency':{'relatedOriginalCountryCard':cards[n],'basePrerequisites':['T083–T098原基础事件验收','相应国别卡既有原事件与相关专属机制验收','若涉及地方制度则T134；报纸若未实现只留可追溯日志'],'status':'proposal_not_enabled','scope':'新增候选池、原137张卡不变；不得抢占T085/T086。'}
    }
    records.append(rows);ids.add(i);names.add(title)
assert len(records)==65
assert set(counts)==set(cards)
assert len({r['id'] for r in records})==65
assert set(sources)==set(l.split('|')[1] for l in (root/'event_candidates_seed.txt').read_text().splitlines() if l and not l.startswith('#'))
payload={'version':'EXPE.proposal.v1','status':'DESIGN_NOT_INTEGRATED','sources':{'V7_SHA256':hashlib.sha256(v7.read_bytes()).hexdigest(),'lore_archive':'26-11-27-15-06-12-14016618','prior_research':'2026-12-27 泰拉原著考据第一轮 L01–L30；候选中的所有本地archive路径均机器校验存在，主题来自此前重点考据/标题灵感及本次定向关键字核读，不声称全篇逐字精读。'},'counts':dict(counts),'total':len(records),'choices':2*len(records),'events':records}
(root/'events_east_proposals.json').write_text(json.dumps(payload,ensure_ascii=False,indent=2)+'\n')
print('VALIDATED',dict(counts),'total',len(records),'options',2*len(records),'unique path pointers',len(set(r['lorePointer']['entry'] for r in records)),'bytes',(root/'events_east_proposals.json').stat().st_size)
