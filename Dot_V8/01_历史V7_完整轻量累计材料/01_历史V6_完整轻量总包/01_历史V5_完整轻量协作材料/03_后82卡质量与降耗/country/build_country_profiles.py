#!/usr/bin/env python3
"""Offline proposal compiler; not a patch to implementation. Run with V7 ZIP path."""
from pathlib import Path
import argparse, hashlib, json, zipfile, re
from collections import Counter
p=argparse.ArgumentParser()
p.add_argument("zip",type=Path)
a=p.parse_args()
base=Path(__file__).resolve().parent
z=zipfile.ZipFile(a.zip)
def get(s):
    paths=[n for n in z.namelist() if n.endswith('/'+s)]
    assert len(paths)==1,(s,paths)
    return json.loads(z.read(paths[0]))
politics='07_政治外交与国策数据库/'
events='08_国家事件与游戏文本/by_country/'
countries={x['id']:x for x in get('04_国家与城市数据库/polities.json')}
sources=get('01_世界观与原著考据/sources.json')
policy={x['id']:x for x in get(politics+'policies.json')}
culture={x['id']:x for x in get(politics+'culture.json')['policies']}
all_policies=policy|culture
axis_names={'G':'行政治理', 'I':'产业发展', 'C':'文化社会'}
seed=(base/'country_profiles_seed.txt').read_text()
lines=[l.split('|') for l in seed.splitlines() if l and not l.startswith('#')]
assert len(lines)==19*4
out=[]
for i in range(0,len(lines),4):
    cid,proof,admin,conflict,event_seeds,caveat=lines[i]
    row=countries[cid]
    data=get(politics+'by_country/'+cid+'.json')
    event_data={e['id']:e for e in get(events+cid+'.json')}
    focus=data['nationalFocus']
    focus_ids=[x['id'] for x in focus]
    prof={'countryId':cid,'name':row['name'],'eras':row['era'],
          'sourceId':row['source'],'sourcePointer':sources[row['source']],
          'supportFromPriorLoreReport':proof.split(','),
          'baselineGameDesign':{'factions':row['factions'],'system':row['system'],'objective':row['objective'],
              'adminRoleModelProposal':admin.split('；'),'mainConflict':conflict,
              'startData':[{k:s[k] for k in ['map','seat','specialty','cityCount','researchSlots']} for s in sorted(data['starts'],key=lambda s:s['map'])],
              'existingFocusNodes':[{'id':f['id'],'name':f['name'],'effects':f['effects'],'onComplete':f['onComplete'],'minYear':f['minYear']} for f in focus],
              'existingPreferredBranch':data['ai']['preferredBranch']},
          'eraConstraint':caveat,'integrationState':'proposal_not_enabled','existingEventHooks':[],'axes':[]}
    for j,eid in enumerate(event_seeds.split(',')):
        if eid=='MANUAL':
            prof['existingEventHooks'].append({'id':None,'title':'1096手动验收夹具（非新增事件）','map':1096,'originalWindow':None,'use':'原V7 LEI国别事件中1096仅B07历史1077年; NLEI01–10实际map=1029，不把它们误用到1096。以LEI现行国策和塔网的合法测试夹具验收，若后续真实事件已有新增则采用实际ID。'})
        elif eid:
            e=event_data[eid]
            assert e['map']==(1029,1096)[j],(eid,e['map'])
            assert isinstance(e['trigger']['window'],list), (eid,e['trigger']['window'])
            prof['existingEventHooks'].append({'id':eid,'title':e['title'],'map':e['map'],
              'originalWindow':e['trigger']['window'],'use':'复用既有事件作为前置测试入口；不修改事件触发、选择ID或结果、不强制重播。'})
    assert sorted([e['map'] for e in prof['existingEventHooks']])==sorted(row['era'])
    for axis in lines[i+1:i+4]:
        assert len(axis)==21 and axis[0] in axis_names,axis
        kind=axis[0]
        choices=[]
        for n in range(2):
            name,ref,pre,metric,amt,unit,trade,tamt,tunit,constraint=axis[n*10+1:n*10+11]
            assert ref in all_policies
            assert unit in {'BP','POINT','CASH'} and tunit in {'BP','POINT','CASH'}
            assert all(-700<=int(v)<=700 for v in [amt,tamt])
            plan_id=f"D82_{cid}_{kind}{'AB'[n]}"
            choices.append({'proposalId':plan_id,'label':name,'policyReferenceId':ref,'policyReferenceName':all_policies[ref]['name'],
             'eligibilityText':pre,
             'proposalEffects':[{'semanticMetric':metric,'delta':int(amt),'unit':unit,'effectRole':'benefit'},
              {'semanticMetric':trade,'delta':int(tamt),'unit':tunit,'effectRole':'tradeoff'}],
             'stopOrPrevent':constraint,
             'availability':'modern_1096_only_pending_history_check' if cid in {'URS','VIC','LEI'} else 'country_era_and_existing_dependencies',
            })
        prof['axes'].append({'id':kind,'name':axis_names[kind],'mode':'alternative_candidates_do_not_stack','choices':choices})
    assert {x['id'] for x in prof['axes']}==set(axis_names)
    out.append(prof)
assert {x['countryId'] for x in out}==set(countries)
assert len(out)==19
plans=[c for x in out for axis in x['axes'] for c in axis['choices']]
assert len(plans)==len(set(c['proposalId'] for c in plans))==114
assert len({f['id'] for x in out for f in x['baselineGameDesign']['existingFocusNodes']})==114
fcounts=Counter((f['id'].rsplit('_F',1)[-1],json.dumps(f['effects'],sort_keys=True)) for x in out for f in x['baselineGameDesign']['existingFocusNodes'])
assert all(any(k[0]==str(n) and ct==19 for k,ct in fcounts.items()) for n in range(1,6))
report={
 'version':'D82.countryProfiles.v1','status':'design_data_not_integrated',
 'sourceZipSha256':hashlib.sha256(a.zip.read_bytes()).hexdigest(),
 'sourceCoverage':'原V7 19政区、各自政策/国策/AI/事件与开局数据；此前已交付原著研究Lxx；没有访问最新T056实际源代码，不是实装检验，也不重复121人物名单。',
 'counts':{'countries':len(out),'countryEraHooks':sum(len(x['existingEventHooks']) for x in out),'actualEventHooks':sum(e['id'] is not None for x in out for e in x['existingEventHooks']),'manualFixtureHooks':sum(e['id'] is None for x in out for e in x['existingEventHooks']),'axes':sum(len(x['axes']) for x in out),'proposalChoices':len(plans),'existingFocusNodesRead':114,'sharedEffectTemplateFocusPositions':[1,2,3,4,5]},
 'sourceNotes':{'originalV7':'国家及行动主体.md、sources.json、polities.json、by_country/*.json；链接为既有资料索引，未重新独立网页核验。','loreIds':'此前《泰拉原著考据_第一轮全量索引与设计依据.txt》中 L01–L30。行政层级和路径标签为拟议设计，不自动属于正典。','factualBoundary':'名称和初始属性来自原V7，不代表最新Codex实际状态。所有建议参数和冲突均为原创可配置草案。'},
 'sharedChoiceContract':{'referenceUse':'复用现行法律或文化程序为映射线索，不代表取代现有制度或叠加其数值。两方案同一ID时可由既有条件/国策分支决定，无法区分则先仅选一方案。','scope':'authorized_jurisdiction_or_funded_activity_only','expectedOracle':['未授权/无资金/前置失败：状态、账本、授权范围不变','资格满足并实际服务/履约：收益与成本同步真实入账并可追溯','保存加载/重复提交：不得重复获得政策收益或重复扣款','许可失效/活动结束/未支付维持成本：临时收益停止；合法已完成成果不倒扣'],'effectBindings':'UNBOUND: 只有核对现有实装effect registry及合法scope后才能映射；未实现指标仍标BLOCKED，不可把文字当有效果。'},
 'controlRules':[
 '只在既有对应国家扩展任务或系统已接通时读取此国数据；当前T056不新增任务，不改F1–F6或旧事件/存档ID。',
 '按固定seed对比同一国家的A/B分支，保持其余条件一致；三维每轴最多选择一项候选，既有法律互斥、持有期、政治点、文化经费、AI和国家玩家权限规则优先。',
 '这些方案不是六个独立新国策，不强制扩大任务清单；优先替换模板化效果为与国家特色系统相匹配的既有实现或复用配置。未存在对应实装接口则BLOCKED并记原卡号。',
 'BP=万分比，500即+5%；POINT=指标点，CASH=V7资金建议单位。所有值为试调建议、不能当作当前注册效果字段；点数要先识别流量或存量，文化信任变化只在真实一次性/周期事务，不能每回合无限叠加。',
 '加成仅作用于所有权/权限/位置/活动已确认的实际实例或合法资金流；同指标既有国策、部长、文化等总效果必须统一体系计算，避免累加与乘数混杂；建议可额外限制相对裸基数±15%，若既有平衡规则已有上限则遵循现行，不全局改动旧版。',
 '如某候选参照民品优先P09但目标是民用重工业/维修/基础设施，不计军事产能；两候选同参照ID并不代表要新增互斥槽。',
 '历史1029优先复用已存在国策和事件，现代行政/文化候选默认不反填1029。对历史机制做实际证据核实后才可按era显式开关启用。',
 'AI、玩家共用条件与扣款逻辑；AI不能操作未获授权城市。决策UI展示收益、代价、期限、停止原因和对应实际变化。',
 '零业务/零供应不能制造收益：运输到货后入账、能源真实消耗、工人/人口不复制、税和合同只记一次；未验证效果不伪造通过。'
 ],
 'countries':out
}
(base/'country_profiles_proposals.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(report['counts'],ensure_ascii=False))
print('bytes',(base/'country_profiles_proposals.json').stat().st_size,'sha256',hashlib.sha256((base/'country_profiles_proposals.json').read_bytes()).hexdigest())
