"""Generate field-level normal-start audit from original V7 + existing card route data.
No game runtime, no modification to original project. Python stdlib only.
"""
import argparse,collections,hashlib,json,pathlib,re,sys,zipfile
ROOT=pathlib.Path(__file__).resolve().parent
MAP={
'open':('时钟/决策','按真实开局推进至窗口，核实决策人及事件面板。','event clock; actor existence'),
'neutral':('外交/政务','保留本国合法中立状态直到窗口；对照已有外交记录。','diplomatic relations; actor scope'),
'war':('外交/历史状态','使用真实模拟的既定关系或事件分支；不要人工改外交状态以冒充正常触发。','diplomatic relations; declared status'),
'threat':('地图/风险','等待模拟产生目标附近威胁，核实际地图距离与归属；正常难遇到则标构造。','actual threat on referenced map; distance and object IDs'),
'gateThreat':('运输/风险','经普通推进遇到道路威胁或预警；查对应道口，区分威胁与已封闭。','target gate; valid threat/warning receipt'),
'gateDown':('运输/风险','正常路网出现中断或限载后检查原定对象，禁止直接写触发标记。','actual gate capacity and status'),
'cut':('供应/运输','等待路网中断并按真实回合累计；用订单/供给网络核连续断供，恢复供给作反例。','supply network; two consecutive turns'),
'coalition':('外交/供应','按真实政治和供应局势推进，等待两个条件同时成立；不控制对方国家。','relation states; cut border-city supplies'),
'crisis':('历史/地图','推进历史局势到合法检查点；若安全则记录替代分支，不手改世界。','crisis state; scheduled checkpoint'),
'chapter':('历史/时钟','到真实第162回合完成行动，查政权、控制与存续状态后再验对应分支。','turn completion; government/occupation/exile'),
'winter':('天气/时钟','正常越过季节或特报检查点，区分季节条件与专门检查时间，不伪造灾害。','season; warning; special checkpoint'),
'snow':('天气/道路','实际出现积雪或降雪预警时查看目标隘口状态；无雪作负例。','weather and target pass'),
'queue':('运输/容量','合法运输请求遇到真实等待，连续两回合核同一队列；容量恢复作对照。','queue ID; elapsed waiting turns'),
'low':('经济/库存','真实生产/民用消费改变实际库存，计算所列区域的供需比；库存充足作反例。','local stock and actual period consumption'),
'damaged':('工业/设施','由正常天气/设施状态产生损坏或断联；核实体、状态及维修后的负例。','tower entity; integrity; connectivity'),
'taken':('地图/控制','只读取真实控制权变化与设施既存状态，核首次变化；无需专门构造异常正常开局。','historical control change; facility operational; first occurrence'),
'moving':('迁城/接驳','给本国已合法具备迁移能力城市正常安排迁城；开始与抵达各观测一次。','mobile entity movement status; docking receipts'),
'displaced':('人口/安置','通过真实迁移/灾情或正常剧情产生待安置需求；查同一人口登记的在途与接收。','displaced people records; region; unmet housing need'),
'legacy':('政权/历史','只使用真实政府存续或合法流亡记录，到窗口后验证实际接收者。','government existence or exile record'),
'merchant':('市场/供应','先保持至少一个本国仓站可连，检查实际路径许可与库存/运输账；不凭国家资金猜连通。','reachable warehouse network and country authorization'),
'work':('民用工业','正常生产和建设下检查至少一条可用民用线；建筑数量不等于可运转线。','usable civil industry lines totalCIV'),
'service':('组织/在役状态','用开局正常编制及后续合法组织状态，核至少一支实际在役编队；停役与注销作反例。','activeFormations from real organizational registry'),
'government':('政务/预算','正常推进至可支配政治点门槛；保留预算和授权记录，不改变量。','unreserved political points'),
'local':('地方治理','保持本地合法行政/救济组织，核真实开闭状态与权限；仅有城市名不证明组织开门。','local administrative or relief organization'),
'border':('外交/外部联系','按正常外交/贸易接触系统核合法可联系主体，不直接操作外国。','foreignContact, visibility permission and legal relation'),
'oreAuction':('勘探/矿业/合同','完成真实勘测和市场报价才查竞买人数；涉及历史时期先走时代门槛。','survey results; actual bids'),
'silenceSignal':('航路/灾害/历史','读取实际历史灾害及航路关闭记录，区分各实体的损失凭证。','historical incident; route closed; separate receipts'),
'successionRoad':('历史/政务/地图','读取真实政权继承状态与相关地区实体；没有实际前件留阻塞。','vacancy; organization; historical chronology'),
'localRising':('历史/地方治理','读取实际前件记录及地方支持/仓储，不补写前史。','B19 outcome and local governance facts'),
'familyTalk':('地方制度/协商','等待真实参与方提出会议，核真实出席与缺席名单。','negotiation session; attendees'),
'templeSiege':('历史/地区控制','从模拟局势读取争议控制和供给，不手改为争夺。','disputed control and route connectivity'),
'tripleDraft':('地方制度/多方请求','等待同一城市收到多个真实治理请求，核各来源与时间。','multiple distinct authorized requests'),
'academyGrant':('科研/财政/灾害','核实际拨款到账与两类真实申请，保留预算订单。','grant receipt and requests'),
'reparation':('外交/财政/人口','实际议和后核控制权、撤离与供应事实，等待合同凭证。','negotiation; controlled places; population; supply'),
'envoyTalk':('外交/仲裁','等待真实三方意愿记录并区分接触、邀请和同意。','qualified willing partners'),
'eastMobilized':('历史/前件/组织','只读实际前件及历史状态，不补造B03失地清单。','B03 outcome and relevant current state'),
'conflictingOrders':('组织/政务','等模拟出现真实权限冲突，核不同请求与合法授权。','distinct conflicting orders'),
'courtChange':('历史/政务','读取真实首都控制与政治支持，确认符合时间才分支。','capital control; political support; government state'),
'rescueLines':('医疗/人口/运输','等待两条真实救助请求同时发生，核不同对象，不能重复计一批人口。','distinct rescue requests'),
'movingCore':('迁城/危机/时钟','在正常历史模拟中仅当真实地块状态、动力与轨迹满足条件才进入特殊时钟；不强迫危机。','core mobility; current movement; crisis clock'),
'councilVote':('地方制度/贸易','真实商贸议题获准进入议会，核议题状态和参与资格。','pending council issue'),
'delegatesDue':('外交/运输','合法派出信使后结合真实行程回执，到达与迟延分开。','valid invitations and segment/arrival records'),
'powerBid':('科研/能源/授权','等待合法资料请求与研究机构真实能源状态，保留许可与预算。','authorized request; actual research energy'),
'drought':('灾害/水务/贸易','正常天气产生旱季压力且多个真实取水申请，查水源容量。','drought signal; distinct water claims'),
'overlappingTax':('贸易/行政/财政','正常商队跨多个合法实控区时核既有税票和重复收费关系。','distinct tax claims; route and receipt'),
'witnessSummons':('司法/行政/交通','真实行政案件中同一对象的不同传唤及道路控制，缺制度则阻塞。','witness ID; distinct summons; lawful road control'),
'lostSignal':('灾害观察/信息','正常观测中断，核同一地点连续两期缺失；恢复报告作负例。','observation ID and elapsed missing periods'),
'movedOffice':('迁城/行政/运输','真实城市迁移后检查旧址与目前城体对应关系和实际邮路，不能伪造迁移。','city moved receipt; old mail routes'),
'undergroundEcho':('工业/勘探/灾害','只通过游戏真实勘探状态核异常发现；无法正常出现则标构造或阻塞。','actual exploration receipt; anomaly'),
'survivorBeacon':('灾害/观察/救助','检查实际历史前件及灯塔状态；无前件或未来年份时不触发。','B02 record; outstanding beacon reports'),
'waterShort':('人口/水务/灾害','真实迁移需求导致服务压力；核水务库存和居住登记。','population and local water stock'),
'sluiceControl':('交通/地方治理','核实际运河、城镇控制域是否分离及前件记录。','canal / town rights and B19'),
'foodShort':('人口/市场/供应','连续两期读取真实供应缺口及前件；库存或消费单位必须可核。','food-months ratio and B20'),
'exportConflict':('贸易/合同','读取两方不同真实合同要求与历史前件，不重复计同一许可证。','distinct trade permits and B23'),
'disputedCensus':('人口/税务','实际登记与税务不一致及历史前件；核缺口具体对象。','unregistered records; B23'),
'passSnow':('天气/医疗/运输','封闭真实运输通道且医疗状态达到缺口时观测；只雪风险而无药物缺口作负例。','closed pass; medical stock-to-use; snow risk'),
'staleScout':('观察/信息','实际观测返回重复坐标，核两条观察路径独立ID；单次迟报不足以证明条件。','distinct observation paths and staleness'),
'laborClaim':('人口/劳动/合同','真实在途组织收到不同合法合同请求，核对象ID与时间。','two distinct genuine renewal notices'),
'branchQueue':('基础设施/资源/合同','正常公路受损且两处真实资源项目同时招标，核当前订单。','road damage; distinct project bids'),
'gridOverload':('能源/科研/医疗','正常服务请求同时超出真实能源容量，核分项需求与可供量。','distinct demand sources; actual capacity'),
'crisis36':('迁城/行政','真实城体改道后核旧驿站签发通行记录；无权限时不触发。','actual city route change and old-site permits'),
}
def get_zip(z,s,raw=False):
    paths=[x for x in z.namelist() if x.endswith('/'+s)]
    assert len(paths)==1,(s,len(paths));b=z.read(paths[0]);return b if raw else json.loads(b)
def main():
    a=argparse.ArgumentParser();a.add_argument('workspace',type=pathlib.Path);args=a.parse_args();w=args.workspace
    path=w/'大地与冠冕_V7_含总指令.zip'
    with zipfile.ZipFile(path) as z:
        events=get_zip(z,'events.json'); starts=get_zip(z,'starts.json'); places={m:{r['id']:r for r in get_zip(z,f'{m}/places.json')} for m in (1029,1096)}
        vec={x['id']:x for x in get_zip(z,'choice_vectors.json')};pred=get_zip(z,'predicates.json')
        owner = {}
        for n in range(83,118):
            t=get_zip(z,f'tasks/T{n:03}.md',True).decode()
            if n<=98:
                lo,hi=re.search(r'([A-D]\d{2})[–—-]([A-D]\d{2})',t.splitlines()[0]).groups()
                ids=[e['id'] for e in events if e['id'][0]==lo[0] and lo<=e['id']<=hi]
            else:ids=list(dict.fromkeys(re.findall(r'\bN[A-Z]{3}\d{2}\b',t)))
            for i in ids:
                assert i not in owner;owner[i]=n
        assert set(owner)=={e['id'] for e in events}
        o_cards={}
        for n in range(54,79):
            t=get_zip(z,f'tasks/T{n:03}.md',True).decode()
            for op in re.search(r'仅查 (.*?)。',t).group(1).split('、'):
                assert op not in o_cards;o_cards[op]=f'T{n:03}'
    start={(r['map'],r['id']):r for r in starts}
    audit=[]
    for e in events:
        eid=e['id'];n=owner[eid];t=e['trigger'];m=e['map'];st=start.get((m,e['nation']))
        sysname,route,read=MAP[t['rule']]
        years=t.get('years')
        gone=bool(years and years[1] is not None and years[1]<m)
        mode='PAST_HISTORICAL_RECORD_ONLY' if gone else ('DIRECT_ELIGIBLE_START_UNVERIFIED' if st else 'NO_OWN_START_REQUIRE_LEGAL_ACTOR_OR_AI')
        # source fields only; visible baseline not proof of predicate
        seed={}
        if st:
            if t['rule']=='work':seed={'startingBuildings.CIV':st.get('buildings',{}).get('CIV'),'note':'仅存在建成数量；实际可用线未证明'}
            elif t['rule']=='government':seed={'startingPP':st.get('pp'),'note':'政治点余额不等于未预定可支配额度'}
            elif t['rule']=='low':seed={'stockKeys':sorted(st.get('stocks',{})),'note':'国家库存不能代替局部使用量'}
        risks=[]
        if gone:risks.append('HISTORICAL_BEFORE_START; normal modern run must not insert fake historical flag')
        if not st:risks.append('no direct country start; test only legal actor or lawful AI')
        if t.get('historyOrDecision'):risks.append('history must come from verified prior record OR explicitly documented independent scenario baseline')
        if t.get('boostIf'):risks.append('boostIf only raises priority, not required predecessor')
        if t.get('all') or t.get('check'):risks.append('verify each explicit predicate field, including exact scope')
        if t['rule'] not in ('open','neutral','merchant','work','service','government','local','border'):risks.append('compound condition; do not equate generic rule boolean with domain state')
        if t.get('clock'):risks.append('modern_start clock: use actual scenario-relative clock, not global turn')
        if isinstance(t['window'],str) and not years:risks.append('narrative-only window requires real calendar mapping')
        if t.get('month') or t.get('months'):risks.append('month guard independent of year')
        if any(t['rule'] == r for r in ('gateThreat','movingCore','winter','crisis','chapter','passSnow')):risks.append('condition text may be stricter than basic rule/fields; resolve against original event and task')
        choices=[]
        for c in e['choices']:
            assert c['effects']==vec[c['id']]['expected']
            effects=c['effects']; ops=[f['key'] for f in effects if f['op']=='command']
            assert all(o in o_cards for o in ops)
            choices.append({'id':c['id'],'text':c['text'],'expectedEffects':effects,'operatorCards':sorted({o_cards[o] for o in ops}),'followUpObserve':c['followUps'],'expectedNonFlagCount':sum(f['op']!='flag' for f in effects),'actualRuntime':'NOT_RUN'})
            if any(f.get('after')=='arrival' for f in effects):risks.append('arrival is actual receipt, not elapsed time')
            elif any(f.get('after',0)>0 for f in effects):risks.append('delayed outcome - scheduled is not settled')
            if any(f['op']=='command' for f in effects):risks.append('domain handler return not enough; verify real state/ledger')
        audit.append({'id':eid,'card':f'T{n:03}','title':e['title'],'scenario':m,'nation':e['nation'],'actorLabel':e['actor'],'placeRefs':[{'id':p,'name':places[m][p]['name'],'region':places[m][p]['region'],'originalMobileFlag':places[m][p].get('mobile'),'originalIsCity':places[m][p].get('isCity')} for p in e['places']],'trigger':t,'ruleSource':pred[t['rule']],'system':sysname,'normalProbePlan':route,'domainReadsRequired':read,'sourceStartAnchor': {'countryStart':bool(st),'seat':st.get('seat') if st else None,'startingDataHint':seed},'reachabilityCategory':mode,'normalStartStatus':'UNKNOWN_NOT_RUN','completedCardStatus':'CODEX_REPORTED_ONLY' if n<=87 else 'UPCOMING_NOT_RUN','fixtureStatus':'NOT_RUN','risks':list(dict.fromkeys(risks)),'choices':choices,'eventFollowups':e['followUps'],'afterText':e.get('afterText'),'expiry':e.get('expiry')})
    assert len(audit)==172 and all(len(x['choices'])==2 for x in audit)
    cand_files=['output/event_expansion_bundle/country_east/events_east_proposals.json','output/event_expansion_bundle/country_west/west_event_proposals.json','output/event_expansion_bundle/general/general_events.json','output/event_expansion_bundle/press/press_events.json','output/v6_events/events_v6.json','output/v7_event_coverage/events_ext7.json']
    cands=[]
    for k,f in enumerate(cand_files):
        data=json.loads((w/f).read_text())
        if isinstance(data,dict):data=data.get('events') or data.get('rows') or data.get('records')
        for x in data:
            era=x.get('eligibleScenarioYears') or x.get('era') or x.get('eraCondition')
            cands.append({'id':x['id'],'title':x['title'],'group':('V5' if k<4 else 'V6' if k==4 else 'EXT7'),'country':x.get('countrySelector') or [x.get('nation') or x.get('group')],'era':era,'conditionProposal':x.get('trigger') or x.get('triggerProposal') or x.get('triggerSpec'),'binding':'UNBOUND','activation':'DISABLED_PROPOSAL','normalStartStatus':'BLOCKED_UNTIL_REAL_BINDING_AND_AUTHORIZED_ACTOR','nextSteps':['map semantics to actual domain state and time/authority','legal state from clean normal start; fixture separately','A/B real receipts, replay and duplicate protection','natural occurrence report separate from configured candidate counts']})
    assert len(cands)==505 and len({x['id'] for x in cands})==505
    assert not {x['id'] for x in cands}&set(owner)
    def dump(name,v):(ROOT/name).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
    dump('original_event_audit.json',audit);dump('extension_gate_index.json',cands)
    future=[r for r in audit if int(r['card'][1:])>=88]
    report={'sourceZipSHA256':hashlib.sha256(path.read_bytes()).hexdigest(),'originalEvents':len(audit),'originalChoices':2*len(audit),'upcomingCards':30,'upcomingEvents':len(future),'upcomingChoices':2*len(future),'reportedCompletedEvents':len(audit)-len(future),'reportedNotIndependentVerification':True,'upcomingByRule':dict(collections.Counter(r['trigger']['rule'] for r in future)),'upcomingBySystem':dict(collections.Counter(r['system'] for r in future)),'upcomingByMap':dict(collections.Counter(str(r['scenario']) for r in future)),'upcomingByCategory':dict(collections.Counter(r['reachabilityCategory'] for r in future)),'historicalOnlyIds':[r['id'] for r in future if r['reachabilityCategory']=='PAST_HISTORICAL_RECORD_ONLY'],'extensionCounts':dict(collections.Counter(r['group'] for r in cands)),'normalPassed':0,'fixturePassedInActualGame':0,'status':'STATIC_PASS_GAME_NOT_RUN'}
    national=[r for r in audit if r['id'].startswith('N')]
    report['nationalQualityStatic']={'events':len(national),'deltaFlagOnlyEvents':sum(all(f['op']!='command' for c in r['choices'] for f in c['expectedEffects']) for r in national),'distinctRuleTypes':dict(collections.Counter(r['trigger']['rule'] for r in national)),'interpretation':'Original vectors only. Existing current engine may link deltas to real domain effects; actual implementation needs source/runtime confirmation.'}
    report['migrationEventOriginalRefs']=[{'id':r['id'],'places':r['placeRefs'],'rule':r['trigger']['rule'],'status':'SOURCE_FLAG_ONLY; current project actual UNKNOWN'} for r in audit if r['trigger']['rule'] in ('moving','movingCore','movedOffice','crisis36')]
    dump('audit_summary.json',report);print(json.dumps(report,ensure_ascii=False))
if __name__=='__main__':main()
