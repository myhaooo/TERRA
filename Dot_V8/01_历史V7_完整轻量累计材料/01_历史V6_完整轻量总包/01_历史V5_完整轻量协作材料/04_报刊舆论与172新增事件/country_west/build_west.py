import json,zipfile,collections,re,sys,pathlib
root=pathlib.Path(__file__).resolve().parent
v7=pathlib.Path('大地与冠冕_V7_含总指令.zip'); z=zipfile.ZipFile(v7)
def obj(x):return json.loads(z.read(next(n for n in z.namelist() if n.endswith('/'+x))))
pol={x['id']:x for x in obj('polities.json')}
ev={x['id']:x for x in obj('events.json')}
story=json.load(open('terra_lore_full/story_review_table.json'))
r=collections.Counter()
out=[]
for i,line in enumerate((root/'design_rows.txt').read_text().splitlines(),1):
 n,era,title,group,stage,refs,tag,trigger,a,b,follow,cooldown=line.split('|')
 eras=list(map(int,era.split(',')));r[n]+=1
 assert n in pol and set(eras)<=set(pol[n]['era']), (n,era,pol[n]['era'])
 references=refs.split(',')
 assert all(ref in ev and ev[ref]['nation']==n and ev[ref]['map'] in eras for ref in references),(i,references)
 assert group in story
 entries=[e for e in story[group]['infoUnlockDatas'] if (e.get('storyCode')==stage or (not e.get('storyCode') and e.get('storyName')==stage))]
 assert entries,(group,stage)
 titles={e['storyName'].strip() for e in entries}
 assert len(titles)==1,(i,titles)
 st=entries[0];stage_title=st['storyName'].strip();assert all(x.strip() for x in [title,tag,trigger,a,b,follow])
 id=f'EXPW_{n}_{r[n]:02d}'
 hist = ('原V7 B07为历史背景，不是1096新事件触发；仅引用其时代隔离及既有系统，现代应选用真实合法本体接口。' if 'B07' in references else '')
 src='仅以现代作品中的叙事情境/标题启发架空机制；若在1029运行，禁止倒填后世刊名制度人物。' if 1029 in eras else '标题/主题启发，事件由模拟中的真实前置产生，不强制复演原著。'
 out.append({
 'id':id,'nation':n,'eligibleScenarioYears':eras,'title':title,'theme':tag,'status':'NOT_INTEGRATED_UNBOUND','origin':'original_design',
 'inspiration':{'storyGroup':group,'storyName':story[group]['name'],'stageCode':st['storyCode'] or None,'stageTitle':stage_title,'storyId':st['storyId'],'storyTxt':st['storyTxt'],'referenceKind':'verified_title_and_thematic_inspiration_not_canon_event','eraRestriction':src},
 'originalV7References':[{'id':ref,'title':ev[ref]['title'],'map':ev[ref]['map'],'role':'existing_data_reference_not_trigger'} for ref in references],
 'triggerProposal':{'dynamicState':trigger,'when':'正常回合推进时且实装能力具备；不得依据真实活动上线日期触发','scope':'真实授权的本国实体或依法双边合同；非本国AI自行决策','cooldownTurnsSuggested':int(cooldown),'repeatPolicy':'同一对象+同一问题周期仅触发一次；真实状态变化且冷却结束才可再触发。已拒绝的决策不被消耗。'},
 'choices':[{'id':id+'.A','decisionAndTradeoff':a,'binding':'先核实已有真实域API、费用与权限，禁止文本假回执'},
            {'id':id+'.B','decisionAndTradeoff':b,'binding':'先核实已有真实域API、费用与权限，禁止文本假回执'}],
 'delayedResolutionAndNews':follow,
 'dependencyAndIntegration':'先保留T086–T137原任务边界；' + pol[n]['name']+'对应T099–117国别联动、T118地方事务或T123界面/T134治理时再按真实接口选择试点。扩展提案优先不抢占当前T086，' + hist,
 'acceptance':{'prepare':'使用真实合法状态复现前置；缺模块标BLOCKED，不写虚构字段。','A_B':'同seed同存档独立执行两案，比较实际回执和收益/代价；权利、库存/现金、人口身份、订单状态和地方账分别核对。','negative':'条件未满或无权限/资金/物料时不得发放效果；双击/重复提交及跨期读档不能重复扣款、奖励、消费或新闻。','followUp':'按延迟记录与真实事件结果判定是否结清、失败、挂账或更正；未完成的不可当成功。','status':'NOT_RUN'}
 })
assert len(out)==60 and len({e['id'] for e in out})==60
assert len({e['title'] for e in out})==60 and all(e['title'] not in {v['title'] for v in ev.values()} for e in out)
assert r=={'GAU':6,'URS':7,'VIC':7,'LEI':7,'KAZ':7,'SIR':7,'LAT':6,'IBR':7,'MIN':6},r
report={'schema':'EXPW_proposals_v1','status':'design_only','sourceNotes':'V7原始polities.json/events.json核对国家、时代、旧事件引用，story_review_table.json核实关卡标题、ID、所属故事；本地剧情语料的关键词定位用于取材配合此前全量索引，未声称人工逐字通读。所有标题/台词以原创为主，不复制原著对白、不复演既定剧情。无最新游戏源码，所有接口与数值待核，不修改旧事件表、不等于60张任务卡、不等于真实游戏通过。','count':len(out),'distribution':dict(r),'rows':out}
(root/'west_event_proposals.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print('PASS',len(out),'unique ids/titles',r)
print('bytes',(root/'west_event_proposals.json').stat().st_size)
