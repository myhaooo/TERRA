#!/usr/bin/env python3
"""Design-data compiler and portable static validator; actual engine is not present."""
from pathlib import Path
import argparse,json,zipfile,collections,re,unicodedata,hashlib
R=Path(__file__).resolve().parent
NATIONS="GAU URS VIC LEI KAZ SIR LAT IBR MIN YEN HIG KZD RIM SAR SIE BOL COL KJE SAM".split()
ERA={x:[1096] for x in NATIONS}; ERA.update(GAU=[1029],URS=[1029,1096],VIC=[1029,1096],LEI=[1029,1096],ANY=[1029,1096])
NAMES=dict(zip(NATIONS,"高卢 乌萨斯 维多利亚 莱塔尼亚 卡西米尔 叙拉古 拉特兰 伊比利亚 米诺斯 炎国 东国 卡兹戴尔 雷姆必拓 萨尔贡 汐斯塔 玻利瓦尔 哥伦比亚 谢拉格 萨米".split()));NAMES['ANY']='合法适用任意国家'
PHASES={'everyday','long','crisis','recovery','rare'}
# Keywords are indicative mentions, not semantic classifications. Exact V6 tags reported separately.
TAG_WORDS={
'health':'医|药品|药物|诊疗|就诊|伤病|病例|病患|检疫|医疗|疗养|健康|卫生',
'family':'家庭|托幼|出生|亲属|儿科|照护|团聚|保育|监护|新生|儿童|家属|老年',
'rights':'申诉|复核|合法资格|无障碍|知情|隐私|被拒|权利|正当程序|保护信息|行政救济',
'environment':'环境|生态|污染|废物|废弃物|绿地|垃圾|土壤|盐碱|植被|自然保护|水质',
'education':'教学|学校|教师|学籍|学员|教育|学徒|课位|学生|课程|学馆',
'culture':'文化|演出|节庆|剧院|档案|工艺|合奏|展览|乐谱|雕塑|习俗|艺术',
'water':'供水|水源|蓄水|水质|水压|灌溉|水渠|水量|淡水|水井|水费',
'labor':'工时|就业|劳工|工资|薪资|工伤|职业|休假|就业|劳动|退休|在岗|聘任',
'housing':'住房|宿舍|安置|收容|房租|住所|床位|公共住房|居住|租屋|住址',
'migration':'迁城|迁徙|迁居|迁移|迁出|移动城|行城|撤离|流离|回迁|户籍',
'research':'科研|研究|样本|实验|仪器|科学|科技|专利|试验|学术',
'governance':'议会|治理|公证|行政|自治|地方|政府|审批|许可|议席|税务|伯爵|公爵|总督',
'diplomacy':'外交|双边|跨国|协定|国籍|中立|两国|互认|边境|外交条约',
'food':'粮食|作物|粮仓|粮价|农业|农业产量|食物|食堂|供餐|收成|饭|口粮',
'economy':'财政|预算|现金|经济|税收|税费|资金|贷款|信贷|金融|赔付|债务|债权|保险',
'trade':'贸易|进出口|运单|订单|市场|货物|货运|付款|交易|物流|清关|合约|合同',
'infrastructure':'工程|设施|道路|接驳|站台|修缮|公共空间|维修|通行|铁路|桥梁|建设',
'journalism':'报刊|新闻|公报|报纸|报道|刊物|社论|更正|舆论|公告|信息发布',
}
def norm(s):return ''.join(c for c in unicodedata.normalize('NFKC',s).casefold() if c.isalnum())
def save(name,d): (R/name).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def load(p):return json.loads(p.read_text())
def old_data(base):
 z=zipfile.ZipFile(base/'大地与冠冕_V7_含总指令.zip')
 ov=json.loads(z.read(next(n for n in z.namelist() if n.endswith('/events.json'))))
 polys=json.loads(z.read(next(n for n in z.namelist() if n.endswith('/polities.json'))));realera={p['id']:p['era'] for p in polys};assert all(ERA[n]==realera[n] for n in NATIONS)
 b=base/'output/event_expansion_bundle'
 v5=[]
 for f,k in [('country_east/events_east_proposals.json','events'),('country_west/west_event_proposals.json','rows'),('general/general_events.json',None),('press/press_events.json',None)]:
  d=load(b/f);v5+=d[k] if k else d
 v6=load(base/'output/v6_events/events_v6.json')
 assert tuple(map(len,(ov,v5,v6)))==(172,172,190)
 return [('V7原',ov),('V5候选',v5),('V6候选',v6)]
def group(x):
 if x.get('nation') in NATIONS:return x['nation']
 if x.get('group') in NATIONS:return x['group']
 sel=x.get('countrySelector',[])
 if len(sel)==1 and sel[0] in NATIONS:return sel[0]
 return 'ANY_OR_PRESS'
def mentions(d):
 # Exclude common requirement/guard boilerplate, which would artificially inflate counts.
 selected=['title','body','basis','theme','trigger','triggerProposal','triggerSpec','choices','followUpSpec','followupSpec','followUp','afterText','delayedResolutionAndNews','domainBindingsSemantic','lorePointer']
 clean={k:d[k] for k in selected if k in d}
 # Keep semantics only, omit generic repeated rules.
 def compact(x):
  if isinstance(x,dict):return {k:compact(v) for k,v in x.items() if k not in {'rule','required','when','scope','retry','repeatPolicy','binding','nameBasis','dedupeScope','interpretationLimit','cooldownTurnsSuggested','acceptance','status','bindingStatus','followUpIds','actualCommandBinding','effectBinding','requires','dedupeKey','parameterRule','evaluation','cooldownTurnsProposal','scopeGuard','instanceKey','cooldownNote','tradeoff'}}
  if isinstance(x,list):return [compact(y) for y in x]
  return x
 s=json.dumps(compact(clean),ensure_ascii=False)
 return [k for k,p in TAG_WORDS.items() if re.search(p,s)]
def compile_rows():
 rows=[l.split('|') for l in (R/'rows.psv').read_text().splitlines() if l.strip() and not l.startswith('#')]
 assert len(rows)==143;assert all(len(x)==9 for x in rows)
 ctr=collections.Counter();result=[]
 for group,domain,phase,title,trigger,a,b,follow,invariant in rows:
  assert group in ERA and domain in TAG_WORDS and phase in PHASES and a!=b and all((title,trigger,a,b,follow,invariant))
  ctr[group]+=1; eid=f'EXT7_{group}_{ctr[group]:02}'
  # primary domain intentionally exact; related domain inference is separated in audit.
  record={'schema':'terra.ext.event-proposal.ext7','id':eid,'title':title,'group':group,'countrySelector':[group] if group!='ANY' else ['ANY_ELIGIBLE'],'eligibleScenarioYears':ERA[group],
   'primaryDomain':domain,'lifecyclePhase':phase,'status':'NOT_INTEGRATED_UNBOUND','origin':'原创架空机制候选，非原著剧情、角色、日期或地理事实；国别语言借原著制度环境，具体场所从真实游戏数据取得',
   'trigger':{'actualStateSemantic':trigger,'checkMoment':'状态版本变化/已有回合结束检查点；低成本索引，不每格每回合全量扫描','scopeGuard':'本国经授权对象、有效角色与现行场景；外方由其合法AI/真实批准决定；不存在实际前置模块就BLOCKED，而不是制造字段','cooldownTurnsProposed':{'everyday':12,'long':36,'crisis':6,'recovery':18,'rare':36}[phase],'cooldownNote':'建议，须根据真实回合尺度校准；仅新问题周期可重开，不因冷却到期自动再发','instanceKey':'countryId+scenarioId+semanticIssueKey+actualObjectId+episodeId','overlapGate':'与原V7/V5/V6相同问题对象/状态/履约ID的候选最多一个活动实例；先匹配已实装事件，不抢占当前卡；误报不消耗资格'},
   'choices':[{'id':eid+'.A','decisionTradeoff':a,'actualCommandBinding':'UNBOUND'},{'id':eid+'.B','decisionTradeoff':b,'actualCommandBinding':'UNBOUND'}],
   'followup':{'actualResultCheck':follow,'pendingRule':'选择不等于完成；保存唯一真实命令回执/订单/事项ID；失败与延期仍可见，按实装合同或批准期限核销；无证据不结算','review':'跨月/季度查真实履约；保留历史已结、拒绝、过期及未完状态'},
   'presentation':{'title':title,'requiredPreview':['适格对象','真实费用及来源','实际容量与时段','延迟/失败后果','合法权限与不可选理由'],'bodyRule':'只显示有权可见且已确认实际事实；不用虚构国家、设施、人名、时代或数字；基础/高级共用一套规则','news':'按已有新闻系统只读投影已授权事实、待核或评论。不二次奖惩；未经许可的个人资料不得展示'},
   'acceptance':{'specificInvariant':invariant,'cases':['真实正常开局可达路径或已注明的构造路径','同一合法存档同seed分别选A/B并比较真实回执、成本、状态','无资格或前置不满足时隐藏/明确不可选，资金不足不能部分扣款','同对象不同版本的重复提交和交叉候选必须同一合法回执或明确拒绝','跨回合/存档/延期/取消/失效保留真实责任和唯一结算','同一台设备、同一人口、同一物料、同一合同或预算守恒','仅玩家选定阵营可操作，外方经真实AI或审批','长局观测效果与信息投影一致；缺模块标BLOCKED'],'runtime':'NOT_RUN'},
   'integration':{'activateByDefault':False,'route':'先保留原137卡和实际PROGRESS；按T099–T117国别及T118/T123/T134相关真实模块选择增量，T124–126/T135–137实际长局与交付验证；任何不适用模块留后续。','noStoryMode':True,'noAdditionalVictoryModes':True}}
  result.append(record)
 assert len(ctr)==20 and all(ctr[n]==5 for n in NATIONS) and ctr['ANY']==48
 return result
def validate(new,idx,chains):
 titlemap={}; idmap={}
 for x in idx:
  titlemap[norm(x['title'])]=x['id'];idmap[x['id']]=x['title']
 assert len(idx)==534 and len(idmap)==534
 options=set()
 for x in new:
  assert x['id'] not in idmap and norm(x['title']) not in titlemap,(x['id'],x['title'],titlemap.get(norm(x['title'])))
  idmap[x['id']]=x['title']; titlemap[norm(x['title'])]=x['id']
  assert x['status']=='NOT_INTEGRATED_UNBOUND' and x['acceptance']['runtime']=='NOT_RUN' and not x['integration']['activateByDefault']
  assert x['eligibleScenarioYears']==ERA[x['group']]
  assert len(x['choices'])==2 and x['choices'][0]['decisionTradeoff']!=x['choices'][1]['decisionTradeoff']
  for c in x['choices']:
   assert c['id'] not in options and c['actualCommandBinding']=='UNBOUND';options.add(c['id'])
 for ch in chains:assert all(x in idmap for x in ch['watcherSequence'])
 assert len(new)==143 and len(options)==286
 return {'newEvents':len(new),'newChoices':len(options),'priorTotal':len(idx),'totalIfAllIntegrated':len(idx)+len(new),'totalChoicesIfAllIntegrated':2*(len(idx)+len(new)),'idTitleCollisionCount':0,'newCountryCounts':dict(collections.Counter(x['group'] for x in new)),'phaseCounts':dict(collections.Counter(x['lifecyclePhase'] for x in new)),'primaryDomains':dict(collections.Counter(x['primaryDomain'] for x in new)),'chains':len(chains),'result':'STATIC_PASS_GAME_NOT_RUN'}
# Exact title references, not forced chronology. Each next predicate must occur in its own legitimate state.
CHAINS=[
('长期家庭服务',['告别日的候车厅','团聚之前的地址','家庭账本的下一代'],'真实接收地过渡住房、照护需求分别发生；若长期人口模块不存在则不触发。'),
('灾后药品闭环',['迟到的救护车','冷藏柜的报警记录','复诊并未结束'],'独立药品储藏失效、病人续疗实际发生；未用药不等于康复。'),
('城市接驳质量',['停靠之前','两种时钟的停靠许可','接头落雨'],'真实站点容量冲突以及独立供水验收失败；不是靠同一事件强制后续。'),
('原址权属与服务',['旧地新址','住址迁回租约未迁','同户两扇门的邮递'],'旧址合法租约与实际地址送达错误独立发生才观察。'),
('矿业闭环',['另一种矿石税','灰色工衣的定期检查','休养结束的工牌'],'真实合法检查或复工记录，工资、健康和产量各自实账。'),
('研究的真实失败',['不合格的样本','一箱只有标签的样本','失败也须收入库'],'样本合规、已实际完成的试验不达标各自出现，永不自动授科技。'),
('跨国协定连续性',['失效协定之后','互认期满之前','合作站台同时停用'],'仅相应实有协定、申请与公共服务停用；他国需独立AI批准。'),
('预算和审计',['两项政策共享的预算','不是今年的新资金','年度审计未清的三项'],'真实结转余额和年末未结事项，角色任期不抹账。'),
('公共作品与生态',['未完工的国徽','一年以后还在的坑','整修后的服务质量'],'确实有恢复义务或保修合同且质量实查不合格；无合同则跳过。'),
('报刊版本',['更正的更正','档案更正不是删档','撤回后的旧印次'],'独立正式更正、受影响决定和已传播旧印次；仅授权信息，可见但不奖惩。'),
('居民权益',['乡约与城籍','未送达的地方告知','签字前仍有时间'],'仅现实送达缺口、合法申诉期及提交记录；不强制地方决定。'),
('展品权属',['剪报册的过去时','展柜里的两种年代','把返还日期写清'],'合法材料年代争议和有真实跨国借物超期，独立触发，不抄原著事实。')]
def build(base):
 prev=old_data(base);idx=[{'id':x['id'],'title':x['title'],'version':v,'group':group(x)} for v,d in prev for x in d]
 new=compile_rows(); m={x['title']:x['id'] for x in idx+new}
 chains=[{'id':f'EXT7_CHAIN{i:02}','name':n,'watcherSequence':[m[t] for t in ts],'additionalGuard':g,'rule':'登记可选观察关系；下一个事件必须独立真实触发，不自动发新事件或奖励；终止与未发生都合法。','status':'UNBOUND_NOT_RUN'} for i,(n,ts,g) in enumerate(CHAINS,1)]
 summary=validate(new,idx,chains)
 nat={n:{v:sum(group(x)==n for x in d) for v,d in prev} for n in NATIONS}
 for n in NATIONS:nat[n]['EXT7候选']=5;nat[n]['合计不含通用']=sum(nat[n].values())
 dom={}
 for tag in TAG_WORDS:
  dom[tag]={v+'_线索提及':sum(tag in mentions(x) for x in d) for v,d in prev}
  dom[tag]['V6显式域标签']=sum(tag in x.get('domains',[]) or (tag=='labor' and 'workforce' in x.get('domains',[])) for x in prev[2][1])
  dom[tag]['EXT7明确主域']=sum(x['primaryDomain']==tag for x in new)
 audit={'warning':'V7/V5/V6线索提及量是关键词近似，只能辅助发现覆盖盲区；与明确主域不能直接相加；单个候选可命中多域；V6显式标签仅由现有字段统计。国别直接归属不包括ANY/新闻通用。所有候选未实装。','nationCoverage':nat,'ambiguousOrGeneralByVersion':{v:sum(group(x)=='ANY_OR_PRESS' for x in d) for v,d in prev},'domainCoverage':dom,'newPhaseCoverage':summary['phaseCounts'],'notes':['新增重点为家庭照护、权利与行政救济、公共卫生、环境和水务，原V6显式标签尤其薄。','旧事件使用世界状态前置与具体地点的结构，本期不复制历史剧情或制造固定年代事件。','新增每国5条是覆盖底线，不追求所有国家各抽同量。通用48条需按权利与各国实际系统适用后选择。']}
 save('events_ext7.json',new);save('old_index.json',idx);save('chain_watchers.json',chains);save('coverage_audit.json',audit);save('validation_report.json',summary)
 print(json.dumps(summary,ensure_ascii=False,indent=2))
def main():
 p=argparse.ArgumentParser();p.add_argument('--build',type=Path,metavar='WORKSPACE_ROOT');p.add_argument('--country');p.add_argument('--domain');p.add_argument('--phase');p.add_argument('--id');p.add_argument('--json',action='store_true');a=p.parse_args()
 if a.build:build(a.build);return
 new=load(R/'events_ext7.json');idx=load(R/'old_index.json');chains=load(R/'chain_watchers.json')
 summary=validate(new,idx,chains)
 for f,val in [('group',a.country),('primaryDomain',a.domain),('lifecyclePhase',a.phase),('id',a.id)]:
  if val:new=[x for x in new if x[f].lower()==val.lower()]
 if a.json:print(json.dumps(new,ensure_ascii=False,indent=2))
 else:
  print(f'STATIC PASS; actual engine NOT_RUN; selected {len(new)}')
  print('\n'.join(f'{x["id"]} :: {x["title"]} [{x["primaryDomain"]}/{x["lifecyclePhase"]}]' for x in new))
if __name__=='__main__':main()
