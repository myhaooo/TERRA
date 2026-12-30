#!/usr/bin/env python3
"""Build/validate standalone proposal data. Does not run game or change project."""
import argparse, collections, hashlib, json, pathlib, sys, unicodedata, zipfile
ROOT=pathlib.Path(__file__).resolve().parent
NATIONS="GAU URS VIC LEI KAZ SIR LAT IBR MIN YEN HIG KZD RIM SAR SIE BOL COL KJE SAM".split()
NAMES=dict(zip(NATIONS,"高卢 乌萨斯 维多利亚 莱塔尼亚 卡西米尔 叙拉古 拉特兰 伊比利亚 米诺斯 炎国 东国 卡兹戴尔 雷姆必拓 萨尔贡 汐斯塔 玻利瓦尔 哥伦比亚 谢拉格 萨米".split()))
ERA={n:[1096] for n in NATIONS};ERA.update(GAU=[1029],URS=[1029,1096],VIC=[1029,1096],LEI=[1029,1096])
DOMAINS=set("culture industry fiscal trade governance land education workforce journalism health economy infrastructure energy disaster research housing migration food diplomacy water".split())
ANCHOR={
"GAU_03":"LSTX06","URS_02":"LST030","URS_07":"LST008","VIC_01":"LST017","VIC_02":"LST015","VIC_07":"LST012","LEI_01":"LST039","LEI_06":"LST025","KAZ_03":"LST027","KAZ_05":"LST028",
"SIR_01":"LST044","SIR_07":"LST045","LAT_01":"LST037","IBR_05":"LST038","IBR_04":"LST080","MIN_02":"LST062","MIN_03":"LSTX08","YEN_03":"LST106","YEN_06":"LST055",
"HIG_08":"LSTX02","KZD_01":"LST093","KZD_02":"LST095","KZD_05":"LST099","RIM_02":"LSTX03","SAR_01":"LST042","SAR_04":"LST058","SIE_01":"LST051","BOL_01":"LSTX05","COL_01":"LST040","COL_06":"LST087","KJE_05":"LST054","KJE_06":"LST072","SAM_05":"LST085",
"ANY_02":"LST083","ANY_04":"LST069","ANY_09":"LST052","ANY_13":"LST106","ANY_14":"LST092","ANY_15":"LST067","ANY_17":"LST114","ANY_20":"LST088","ANY_24":"LST120","PRESS_07":"LST019","PRESS_08":"LST071","PRESS_13":"LST098","PRESS_14":"LST032"}
# Every chain is a watcher on a new confirmed state, never unconditional follow-up.
CHAIN=[
("CH01",["A24","V6_GAU_06","V6_ANY_24","V6_PRESS_03"],"实际运输欠账结清/延期后出现新身份争议或重叠采购；未出现则不启动。"),
("CH02",["A26","V6_LEI_04","V6_ANY_21","V6_PRESS_14"],"实际接收/恢复后出现培训排程或通信中断的独立缺口；无课程时不启动。"),
("CH03",["A30","V6_LEI_05","V6_ANY_17","V6_PRESS_05"],"正式地方治理决定后产生实际预算交叉；不得从A30选择直接发预算。"),
("CH04",["V6_YEN_01","V6_YEN_06","V6_ANY_01","V6_PRESS_10"],"预警确认后固定农地货运受真实接驳变化影响，并出现储备缺口；只查授权地图。"),
("CH05",["V6_KAZ_01","V6_KAZ_06","V6_KAZ_03","V6_PRESS_04"],"赞助真实入账不足并出现退票、广告承诺未履约；分别记录退款和新闻版本。"),
("CH06",["V6_SIE_04","V6_SIE_08","V6_ANY_20","V6_PRESS_07"],"迁移计划导致已签服务不能履行、预付尚存；仅实际抵达后改变户籍与知情范围。"),
("CH07",["V6_COL_02","V6_COL_06","V6_ANY_14","V6_PRESS_13"],"设备预约冲突后实际项目暂停且旧资料过期；新闻只回顾真实已过时数据。"),
("CH08",["V6_VIC_01","V6_VIC_04","V6_ANY_17","V6_PRESS_03"],"郡之间实际协议与公产服务计划共用预算；不允许中央无授权提取地方资源。"),
("CH09",["V6_SAR_01","V6_SAR_08","V6_ANY_09","V6_PRESS_14"],"实际占用协议后出现专项维护欠单或真实损失；每一赔付按合法合同核。"),
("CH10",["V6_IBR_04","V6_IBR_08","V6_ANY_18","V6_PRESS_07"],"实测风险使真实运输延误且合同索赔成立；仅协定确已到期才进入过渡处置。"),
("CH11",["V6_KZD_01","V6_KZD_05","V6_ANY_10","V6_PRESS_06"],"工程或安置项目真实发生延期/住宅损坏；仅授权并匿名化的诊疗汇总进入新闻。"),
("CH12",["V6_HIG_04","V6_HIG_07","V6_ANY_18","V6_PRESS_11"],"实际跨区许可/时标差异形成沟通问题；新协定需要双边批准。"),
("CH13",["V6_RIM_07","V6_RIM_08","V6_ANY_08","V6_PRESS_02"],"专业资格评估等待影响真实工时和实际租金到期；报道仅匿名公开。"),
("CH14",["V6_SAM_01","V6_SAM_05","V6_ANY_19","V6_PRESS_10"],"实测风险/租约到期后，合法移动城确实计划进入未验收站；固定营地禁止迁移。"),
("CH15",["V6_KJE_03","V6_KJE_05","V6_ANY_21","V6_PRESS_07"],"真实教材/新闻运输延误且远程课程有可核中断；缺模块即保留待办。"),
("CH16",["V6_LAT_04","V6_LAT_08","V6_ANY_18","V6_PRESS_11"],"外交正文真实授权与未结互助赢据形成后续账；联合署名仍需双方许可。"),
("CH17",["V6_BOL_01","V6_BOL_04","V6_ANY_03","V6_PRESS_05"],"多方合法审批后确有资金冲突或新税期变化；没有真实变更则结束观察。"),
("CH18",["V6_MIN_03","V6_MIN_04","V6_ANY_07","V6_PRESS_08"],"公共建设或活动真实分阶段需款，公众有授权意见；不得用报道与民意直接付款。"),
("CH19",["V6_SIR_01","V6_SIR_08","V6_ANY_24","V6_PRESS_04"],"权属调解或重组形成实际未结款；若新订单重叠才启动归档检查。"),
("CH20",["V6_URS_08","V6_URS_05","V6_ANY_16","V6_PRESS_03"],"临时权限到期后新主体仍需审批，真实聘任或代理批准才生效。")
]
def norm(s):return "".join(c for c in unicodedata.normalize("NFKC",s).casefold() if c.isalnum())
def old_data(v7,v5):
 with zipfile.ZipFile(v7) as z:
  member=[p for p in z.namelist() if p.endswith("/events.json")]
  assert len(member)==1,member
  original=json.loads(z.read(member[0]))
 files=[("country_east/events_east_proposals.json","events"),("country_west/west_event_proposals.json","rows"),("general/general_events.json",None),("press/press_events.json",None)]
 prior=[]
 for f,k in files:
  d=json.loads((v5/f).read_text());prior.extend(d[k] if k else d)
 anchors=[]
 for filename in ("stage_title_anchors.json","supplement_country_anchors.json"):
  anchors.extend(json.loads((v5/"titles"/filename).read_text()))
 assert len(original)==172 and len(prior)==172 and len(anchors)==129,(len(original),len(prior),len(anchors))
 return original,prior,{x["anchorId"]:x for x in anchors}
def load_seed():
 c=collections.Counter();rows=[]
 for line_no,line in enumerate((ROOT/"candidates.psv").read_text().splitlines(),1):
  if not line or line.startswith("#"):continue
  p=line.split("|");assert len(p)==8,(line_no,len(p))
  group,title,domains,trigger,a,b,follow,oracle=p
  assert group in set(NATIONS)|{"ANY","PRESS"},group
  c[group]+=1;eid=f"V6_{group}_{c[group]:02}"
  dom=domains.split(",")
  assert set(dom)<=DOMAINS and len(dom)>=2,(eid,dom)
  assert len(trigger)>10 and len(a)>10 and len(b)>10 and a!=b and len(follow)>5 and len(oracle)>5,eid
  rows.append(dict(id=eid,group=group,title=title,domains=dom,trigger=trigger,a=a,b=b,follow=follow,oracle=oracle))
 assert c==collections.Counter({**{n:8 for n in NATIONS},"ANY":24,"PRESS":14}),c
 return rows
def build(rows,anchors):
 out=[]
 for r in rows:
  eid=r["id"];g=r["group"];ispress=g=="PRESS"
  choices=[]
  for opt,k in (("A","a"),("B","b")):
   action,sep,tradeoff=r[k].partition("；")
   choices.append({"id":f"{eid}.{opt}","label":action,"semanticActionAndCost":r[k],"tradeoff":tradeoff or "须按真实合同、资源、权限及期限在预览列出机会成本；不得自动推定收益。","actualCommandBinding":"UNBOUND"})
  basis={"kind":"原创扩展候选；不声称原著剧情或新增设定为正史"}
  if eid[3:] in ANCHOR:
   a=anchors[ANCHOR[eid[3:]]]
   basis["optionalTitleThemeAnchor"]={k:a[k] for k in ("anchorId","title","sourceSection","sourceCode","sourceGroup","sourceRecord","originalDesignTheme") if k in a}
   basis["interpretation"]="V5已核题名仅作为美术/命名/主题灵感；非剧情复演；不构成触发前提；不把后世机构或人物倒填1029。"
  out.append({"schema":"terra.ext.event-proposal.v6","id":eid,"title":r["title"],"status":"NOT_INTEGRATED_UNBOUND","group":g,"countrySelector":[g] if g in NATIONS else ["ANY_ELIGIBLE"],"eligibleScenarioYears":ERA.get(g,[1029,1096]),"domains":r["domains"],"origin":basis,"trigger":{"semanticPredicate":r["trigger"],"requires":"当前合法存在的本国实体/授权地方/合法合同；所有实际模块、公开信息与授权具备。必须用真实状态而非题名判断。","dedupeKey":"eventId+scenarioId+countryId+actualObjectId+episodeId","evaluation":"真实状态进入条件且未有开放同对象事项时检查；未闭环不重开。","cooldownTurnsProposal":18 if ispress else 24,"parameterRule":"冷却及阈值须与真实时间/余额/地域规模匹配；不可臆造新字段。"},"presentation":{"headline":r["title"],"bodyTemplate":"{visible_entity}：{verified_fact}。两种处理方案将产生下述真实成本与待办。","bodyRule":"只从允许公开的本地真实状态填充；缺必要事实则不创建事件；不得把原始术语直接展示为代码。","previewRequired":["本国授权","实际花费","占用时段/容量","何时结算","失败如何处理"]},"choices":choices,"settlement":{"check":r["follow"],"policy":"一旦返回真实命令回执即挂接唯一结算事项；按游戏时钟/合同/有效检查点等待；无结果保持等待、失效、延期或失败；禁止自动赠送资源。","reviewAtQuarterEnd":True,"memory":"引用实际历史回执与地区结果，不在无真实依据时自动给稳定或信任加成。"},"news":{"authorizedReadOnlyProjection":True,"headline":r["title"],"rule":"只从已经授权、可见的真实事实生成；事实、评论、待核、承诺和完成须区分；发布、改版、回访不进行第二次效果结算。"},"acceptance":{"specificInvariant":r["oracle"],"requiredCases":["同一合法进度同seed分叉A/B且实际产生不同的真实代价与状态","触发前/进入/退出","资金或权限不足不得扣款或消耗事件","同一次选择重复提交只得原回执","延迟至真实履约、失败或到期","保存、重载及继续一回合与不中断一致","正常开局可达性或明确仅构造测试","AI合法性与单阵营控制","新闻无重复扣款或奖励"],"actualRuntime":"NOT_RUN","blocker":"无真实域接口则BLOCKED并隐藏候选，不实现假回执或虚构字段。"},"integration":{"activateByDefault":False,"taskScope":"T083–T117原事件先独立通过；对应国家、系统适用后于T118/T123/T134配置扩展，T135+回归；T088不额外加卡。","requiresBindingReview":True}})
 return out
def main():
 p=argparse.ArgumentParser();p.add_argument("--v7",type=pathlib.Path);p.add_argument("--v5",type=pathlib.Path);p.add_argument("--build",action="store_true");p.add_argument("--country");p.add_argument("--domain");p.add_argument("--id");p.add_argument("--json",action="store_true");a=p.parse_args()
 if a.build:
  assert a.v7 and a.v5,"--build requires original V7 archive and V5 expanded directory"
  old,prior,anchors=old_data(a.v7,a.v5);rows=load_seed()
  old_titles={norm(x["title"]):x["id"] for x in old+prior}
  ids={x["id"] for x in old+prior}
  seen={};duplicates=[]
  for row in rows:
   eid=row["id"];t=norm(row["title"])
   if t in old_titles:duplicates.append((eid,row["title"],old_titles[t]))
   if t in seen:duplicates.append((eid,row["title"],seen[t]))
   assert eid not in ids,eid
   ids.add(eid);seen[t]=eid
  assert not duplicates,duplicates
  new=build(rows,anchors); assert len(new)==190
  options=[c["id"] for r in new for c in r["choices"]];assert len(options)==len(set(options))==380
  used={x["id"] for x in new};ch=[]
  for cid,seq,condition in CHAIN:
   assert all(x in ids for x in seq),(cid,seq)
   ch.append({"id":cid,"candidateWatcherSequence":seq,"additionalGuard":condition,"rule":"按顺序只登记观察关系；下一候选必须独立满足其真实触发条件和产权/时钟/权限，前件仅供回执关联。可跳过或关闭；不自动发事件、奖励或统一历史。","status":"NOT_RUN_UNBOUND"})
  def save(name,data):(ROOT/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
  save("events_v6.json",new);save("chain_watchers.json",ch);save("source_title_anchors_subset.json",[anchors[k] for k in sorted(set(ANCHOR.values()))])
  save("old_identity_index.json",{"oldV7":[{"id":x["id"],"title":x["title"]} for x in old],"v5":[{"id":x["id"],"title":x["title"]} for x in prior]})
  report={"status":"STATIC_PASS_RUNTIME_NOT_RUN","newEvents":len(new),"newChoices":len(options),"nationalEvents":152,"generalEvents":24,"pressEvents":14,"verifiedTitleAnchorsDistinct":len(set(ANCHOR.values())),"candidatesReferencingVerifiedAnchors":len(ANCHOR),"watcherChains":len(ch),"oldV7Count":len(old),"v5ProposalCount":len(prior),"v5AndV6CandidateCount":len(prior)+len(new),"hypotheticalTotalIfAllIntegrated":len(old)+len(prior)+len(new),"hypotheticalTotalChoices":2*(len(old)+len(prior)+len(new)),"countryDistribution":dict(collections.Counter(r["group"] for r in new)),"domainDistribution":dict(collections.Counter(d for r in new for d in r["domains"])),"titlesIDCollisions":duplicates,"oldSourceSHA256":hashlib.sha256(a.v7.read_bytes()).hexdigest(),"limitations":"不表示旧版或新增游戏运行通过；仅检查结构、唯一ID/题名、跨链引用和候选数量。语义去重及数值由人工和真实引擎最终把关。"}
  save("validation_report.json",report);print(json.dumps(report,ensure_ascii=False,indent=2));return
 candidates=json.loads((ROOT/"events_v6.json").read_text());idx=json.loads((ROOT/"old_identity_index.json").read_text())
 old=idx["oldV7"]+idx["v5"]; ids={x["id"] for x in old}; titles={norm(x["title"]) for x in old}; optionids=set()
 for x in candidates:
  assert x["id"] not in ids and norm(x["title"]) not in titles
  ids.add(x["id"]);titles.add(norm(x["title"]))
  assert len(x["choices"])==2 and x["choices"][0]["semanticActionAndCost"]!=x["choices"][1]["semanticActionAndCost"]
  assert x["status"]=="NOT_INTEGRATED_UNBOUND" and x["acceptance"]["actualRuntime"]=="NOT_RUN" and not x["integration"]["activateByDefault"]
  for c in x["choices"]:
   assert c["id"] not in optionids;optionids.add(c["id"])
 assert len(candidates)==190 and len(optionids)==380
 for ch in json.loads((ROOT/"chain_watchers.json").read_text()):assert all(x in ids for x in ch["candidateWatcherSequence"])
 if a.country:candidates=[x for x in candidates if x["group"]==a.country.upper()]
 if a.domain:candidates=[x for x in candidates if a.domain in x["domains"]]
 if a.id:candidates=[x for x in candidates if x["id"]==a.id.upper()]
 if a.json:print(json.dumps(candidates,ensure_ascii=False,indent=2))
 else:print("STATIC OK; runtime NOT_RUN; selected",len(candidates));print("\n".join(x["id"]+" "+x["title"]+" ["+",".join(x["domains"])+"]" for x in candidates))
if __name__=="__main__":main()
