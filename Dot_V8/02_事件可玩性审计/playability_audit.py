#!/usr/bin/env python3
"""Original V7 event playability route and evidence-format consistency checker.
No game engine. Cannot establish trace origin or real run without human/artifact verification.
Normal-start, constructed fixture and historical-record-only are reported separately.
"""
import argparse,hashlib,math,json,pathlib,sys
ROOT=pathlib.Path(__file__).parent
AUDIT=ROOT/'original_event_audit.json'
def load(path):
    def pairs(x):
        d={}
        for k,v in x:
            if k in d:raise ValueError('duplicate JSON key '+k)
            d[k]=v
        return d
    return json.loads(path.read_text(),object_pairs_hook=pairs,parse_constant=lambda x:(_ for _ in ()).throw(ValueError(x)))
def num(x): return type(x) in (float,int) and math.isfinite(x)
def integer(x):return type(x) is int
def eq(a,b):return type(a) is type(b) and a==b or num(a) and num(b) and a==b
def sha(x):return isinstance(x,str) and len(x)==64 and all(c in '0123456789abcdef' for c in x)
def refs(x):return isinstance(x,list) and bool(x) and all(isinstance(i,str) and i.strip() for i in x)
def compare(a,op,b):
    aliases={'eq':'=','==':'=','gte':'>=','lte':'<=','gt':'>','lt':'<','ne':'!='}
    op=aliases.get(op,op)
    if op=='=':return eq(a,b)
    if op=='!=':return not eq(a,b)
    if not (num(a) and num(b)):return False
    return {'>=':a>=b,'<=':a<=b,'>':a>b,'<':a<b}.get(op,False)
def window_check(t,p):
    year=p.get('year');month=p.get('month');turn=p.get('turn')
    if not integer(year) or not integer(month) or not 1<=month<=12 or not integer(turn) or turn<1:return False
    years=t.get('years')
    if years and not (year>=years[0] and (years[1] is None or year<=years[1])):return False
    if 'month'in t and month!=t['month']:return False
    if 'months'in t and f'{year:04d}-{month:02d}' not in t['months']:return False
    if isinstance(t['window'],list):
        clock=p.get('modernStartTurn') if t.get('clock')=='modern_start' else turn
        if not integer(clock) or not t['window'][0]<=clock<=t['window'][1]:return False
    return True
def checkpoint(row,p,expect=True):
    t=row['trigger'];issues=[];missing=[];unknown=[]
    def need(k):
        if k not in p:missing.append('probe.'+k);return False
        return True
    mandatory=['scenario','nation','phase','year','month','turn','actorExists','onceChosen','authorized','ruleTrue','engineEligible','observedFields','placeIds','predicateReads','prehist','evidenceRefs','stateHash']
    if not all([need(k) for k in mandatory]):return issues,missing,unknown
    if not refs(p['evidenceRefs']) or not sha(p['stateHash']):missing.append('probe evidence refs/state hash')
    for k in ['actorExists','onceChosen','authorized','ruleTrue','engineEligible']:
        if type(p[k]) is not bool:issues.append('invalid boolean '+k)
    actualPlaceIds=p['placeIds'];required=[x['id'] for x in row['placeRefs']]
    if not isinstance(actualPlaceIds,list) or any(x not in actualPlaceIds for x in required):missing.append('all original place refs/actual scope linkage')
    fieldok=True
    for c in (t.get('all') or [])+([t['check']] if t.get('check') else []):
        f=c['field']
        if f not in p['observedFields']:
            missing.append('field '+f);fieldok=False
        elif not compare(p['observedFields'][f],c['op'],c['value']):fieldok=False
    ph=t.get('historyOrDecision')
    historyok=True
    if ph:
        h=p.get('prehist',{}).get(ph)
        if not h or h.get('kind') not in ('actual_initial_record','verified_prior_receipt','authorized_independent_baseline') or not refs(h.get('evidenceRefs')):
            missing.append('historyOrDecision '+ph+' from real receipt or explicit independent baseline');historyok=False
    # No boostIf gate. It is only a scheduler hint.
    reads=p.get('predicateReads')
    if not isinstance(reads,list) or not reads or any(not isinstance(d,dict) or not d.get('sourcePath') or 'value' not in d or not refs(d.get('evidenceRefs')) for d in reads):missing.append('domain rule read paths and values')
    result=(p['scenario']==row['scenario'] and p['nation']==row['nation'] and p['phase']==t['phase'] and window_check(t,p) and p['actorExists'] is True and p['authorized'] is True and p['onceChosen'] is False and p['ruleTrue'] is True and fieldok and historyok)
    if not missing and p['engineEligible'] is not result:issues.append('engine eligibility differs from explicit guards')
    if expect and not result:issues.append('positive checkpoint failed guards')
    if not expect and p['engineEligible'] is not False:issues.append('negative checkpoint eligible')
    unknown.append('actual domain-read truth, field scope, file hashes and provenance require independent source/replay review')
    return issues,missing,unknown
def branch(row,b,base):
    failures=[];missing=[];ch=next((c for c in row['choices'] if c['id']==b.get('choiceId')),None)
    if ch is None:return ['unknown choice'],[],{}
    for k in ('samePreStateHash','seed','selectionReceipt','evidenceRefs','effects','retry','failureProbe','actualEndStateHash'):
        if k not in b:missing.append('branch '+k)
    if missing:return failures,missing,{}
    if b['samePreStateHash']!=base['checkpoint']['stateHash'] or b['seed']!=base['seed']:failures.append('A/B must share pre-state hash and seed')
    if not refs(b['evidenceRefs']) or not sha(b['actualEndStateHash']) or not isinstance(b['selectionReceipt'],str) or not b['selectionReceipt']:missing.append('branch evidence, receipt & end hash')
    if b['selectionReceipt']!=b['retry'].get('selectionReceipt') or b['retry'].get('extraEffects')!=0 or not refs(b['retry'].get('evidenceRefs')):failures.append('duplicate submission is not same receipt, or extra effects not zero / evidence missing')
    if not refs(b['failureProbe'].get('evidenceRefs')) or b['failureProbe'].get('mutationCount')!=0 or b['failureProbe'].get('rejected') is not True or b['failureProbe'].get('beforeHash')!=b['failureProbe'].get('afterHash') or not sha(b['failureProbe'].get('beforeHash')):failures.append('denial probe must demonstrate no partial debit/no mutation')
    obs=b['effects']
    if not isinstance(obs,list) or collisions([x.get('index') for x in obs]):return failures+['duplicate effect index'],missing,{}
    rows={x.get('index'):x for x in obs};changes={};expected=ch['expectedEffects']
    if any(not integer(k) or not 0<=k<len(expected) for k in rows):failures.append('unexpected effect index')
    for i,e in enumerate(expected):
        v=rows.get(i)
        if v is None:missing.append('effect '+str(i));continue
        for k in ('op','key'):
            if v.get(k)!=e[k]:failures.append(f'effect {i} {k}')
        if not refs(v.get('evidenceRefs')) or not v.get('receiptId'):missing.append(f'effect {i} actual receipt & evidence')
        if v.get('status')!='applied':
            missing.append(f'effect {i} not actually settled ({v.get("status")})');continue
        delay=e.get('after',0);t0=base['checkpoint']['turn'];applied=v.get('appliedTurn')
        if delay=='arrival':
            if not refs(v.get('arrivalEvidenceRefs')) or not integer(v.get('arrivalTurn')) or applied!=v['arrivalTurn'] or applied<t0:failures.append(f'effect {i} missing genuine arrival settlement')
        elif not integer(applied) or applied!=t0+delay:failures.append(f'effect {i} wrong applied turn (use domain clock adapter if special clock)')
        if e['op']=='delta':
            actualPath=v.get('sourcePath');before=v.get('before');after=v.get('after')
            if not actualPath or not num(before) or not num(after):missing.append(f'effect {i} actual ledger scoped delta')
            elif not math.isclose(after-before,e['value'],rel_tol=0,abs_tol=1e-7):failures.append(f'effect {i} actual delta mismatch')
            else:changes[actualPath]=[before,after]
        elif e['op']=='flag':
            if not v.get('sourcePath') or not eq(v.get('after'),e['value']):failures.append(f'effect {i} missing real choice flag')
        elif e['op']=='command':
            if not eq(v.get('args'),e['args']):failures.append(f'effect {i} command args mismatch')
            writes=v.get('actualStateChanges')
            if not isinstance(writes,list) or not writes:missing.append(f'effect {i} domain state changes')
            else:
                for q in writes:
                    if not q.get('sourcePath') or 'before'not in q or 'after'not in q or eq(q['before'],q['after']) or q['sourcePath'].startswith('choice.'):
                        failures.append(f'effect {i} invalid domain before/after proof')
                    else:changes[q['sourcePath']]=[q['before'],q['after']]
        # Delayed replay equality against uninterrupted result; can be global ref but actual proof is required.
    if any(e.get('after',0)!=0 for e in expected):
        r=b.get('delayedReplay')
        if not r or not refs(r.get('evidenceRefs')) or not sha(r.get('uninterruptedHash')) or r['uninterruptedHash']!=r.get('reloadedHash') or r.get('duplicateSettlementCount')!=0:missing.append('scheduled work needs actual reload vs uninterrupted equality/unique settlement')
    if not changes:missing.append('actual non-flag game-world change')
    return failures,missing,changes
def collisions(x):
    try:return len(set(x))!=len(x)
    except:return True
def verify(row,doc):
    failures=[];missing=[];caveats=[]
    def report(status,**extra):return {'eventId':row['id'],'card':row['card'],'status':status,'actualGamePass':False,'normalStartPass':False,'failures':failures,'missing':missing,'caveats':list(dict.fromkeys(caveats+['Tool checks exported trace consistency only; real origin, actual engine behavior, gameplay accessibility and artifact authenticity NOT independently verified.'])) ,**extra}
    if doc.get('eventId')!=row['id']:return report('TRACE_WRONG_EVENT')
    mode=doc.get('mode')
    if mode=='historical':
        if row['reachabilityCategory']!='PAST_HISTORICAL_RECORD_ONLY':return report('TRACE_WRONG_HISTORICAL_CLASS')
        if not refs(doc.get('evidenceRefs')) or doc.get('engineEligibleAtNormal1096Start') is not False or not doc.get('historyReadOnly') is True:
            missing.append('historical archive read-only / no active event proof')
            return report('TRACE_INCOMPLETE')
        return report('HISTORICAL_TRACE_CONSISTENT_REVIEW')
    if mode not in ('normal','fixture'):return report('TRACE_INVALID_MODE')
    if row['reachabilityCategory']=='PAST_HISTORICAL_RECORD_ONLY' and mode=='normal':
        failures.append('event window predates 1096 start; cannot certify natural play');return report('TRACE_CONTRADICTION')
    if not isinstance(doc.get('engineBuild'),str) or not doc['engineBuild'] or not refs(doc.get('evidenceRefs')):missing.append('actual build + artifacts')
    if doc.get('singlePlayerFaction')!=row['nation']:missing.append('actor control/AI trace adapter; this checker validates direct one-faction branches only')
    if type(doc.get('seed')) not in (int,str):missing.append('seed')
    p=doc.get('checkpoint')
    if not isinstance(p,dict):missing.append('checkpoint');return report('TRACE_INCOMPLETE')
    f,m,c=checkpoint(row,p);failures+=f;missing+=m;caveats+=c
    if mode=='normal':
        start=doc.get('start');steps=doc.get('steps')
        if not isinstance(start,dict) or start.get('kind')!='new_game_ui' or start.get('scenario')!=row['scenario'] or start.get('playerFaction')!=row['nation'] or not sha(start.get('stateHash')) or not refs(start.get('evidenceRefs')):missing.append('clean normal start and immutable state hash')
        elif not isinstance(steps,list) or not steps:missing.append('full replay step chain from new game')
        else:
            current=start['stateHash'];lastTurn=0
            for k,s in enumerate(steps):
                if s.get('kind') not in ('advance','legalUICommand','AIAdvance','eventChoice','save','load','legalNotice'):
                    failures.append('normal path contains unsupported/direct-state-edit step '+str(k))
                if s.get('beforeHash')!=current or not sha(s.get('afterHash')) or not integer(s.get('turn')) or s['turn']<lastTurn or not refs(s.get('evidenceRefs')):
                    failures.append('discontinuous/unreferenced step '+str(k))
                current=s.get('afterHash');lastTurn=s.get('turn',0)
            if current!=p.get('stateHash') or lastTurn!=p.get('turn'):failures.append('normal path does not reach checkpoint')
    if mode=='fixture':
        if not doc.get('fixtureSetupDescription') or not refs(doc.get('fixtureSetupEvidenceRefs')):missing.append('fixture construction provenance; never natural coverage')
    negatives=doc.get('negativeProbes',{})
    required=['wrong_map','wrong_phase','already_chosen','rule_false','before_window','after_window']
    if row['trigger'].get('years') and row['trigger']['years'][1] is None and not isinstance(row['trigger']['window'],list):required.remove('after_window')
    if isinstance(row['trigger']['window'],list) and row['trigger']['window'][0]==1: required.remove('before_window')
    for k in required:
        q=negatives.get(k)
        if not q:missing.append('negative probe '+k);continue
        f,m,c=checkpoint(row,q,expect=False);failures+=['negative '+k+' '+x for x in f];missing+=['negative '+k+' '+x for x in m]
        # For named probe check the intended guard actually failed, not some irrelevant guard.
        field={'wrong_map':q.get('scenario')!=row['scenario'],'wrong_phase':q.get('phase')!=row['trigger']['phase'],'already_chosen':q.get('onceChosen') is True,'rule_false':q.get('ruleTrue') is False,'before_window':not window_check(row['trigger'],q),'after_window':not window_check(row['trigger'],q)}
        if not field[k]:failures.append('incorrect negative fixture '+k)
        if k in ('before_window','after_window'):
            t=row['trigger'];yy=t.get('years');before=(yy is not None and q.get('year',99999)<yy[0]);after=(yy is not None and yy[1] is not None and q.get('year',0)>yy[1])
            if isinstance(t['window'],list):
                tt=q.get('modernStartTurn') if t.get('clock')=='modern_start' else q.get('turn')
                if integer(tt):
                    before=before or tt<t['window'][0];after=after or tt>t['window'][1]
            elif yy:
                if t.get('month') and q.get('year')==yy[0]:
                    before=before or q.get('month',99)<t['month'];after=after or q.get('month',0)>t['month']
                if t.get('months') and integer(q.get('year')) and integer(q.get('month')):
                    ym=f"{q['year']:04d}-{q['month']:02d}";before=before or ym<min(t['months']);after=after or ym>max(t['months'])
            if (k=='before_window' and not before) or (k=='after_window' and not after):failures.append('bad time-direction negative '+k)
        if not refs(q.get('noMutationEvidenceRefs')) or not sha(q.get('afterProbeHash')) or q['afterProbeHash']!=q.get('stateHash'):missing.append('negative fail path no mutation '+k)
    # Guard field false cases must each fail the actual declared constraint.
    switches=doc.get('constraintNegatives',{})
    for c in (row['trigger'].get('all') or [])+([row['trigger']['check']] if row['trigger'].get('check') else []):
        f=c['field'];v=switches.get(f)
        if not v or 'actualValue' not in v or compare(v['actualValue'],c['op'],c['value']) or v.get('engineEligible') is not False or not refs(v.get('evidenceRefs')):missing.append('constraint negative '+f)
    bs=doc.get('branches',[])
    if not isinstance(bs,list) or {b.get('choiceId') for b in bs}!={x['id'] for x in row['choices']} or len(bs)!=2:missing.append('both branches A/B required')
    elif not missing or 'seed' not in missing:
        changes=[]
        for b in bs:
            f,m,ch=branch(row,b,doc);failures+=f;missing+=m;changes.append(ch)
        if changes[0]==changes[1]:failures.append('A/B no proven distinct non-flag world result')
        if bs[0].get('actualEndStateHash')==bs[1].get('actualEndStateHash'):failures.append('A/B end hashes indistinguishable')
    if failures:return report('TRACE_CONTRADICTION')
    if missing:return report('TRACE_INCOMPLETE')
    return report('FIXTURE_TRACE_CONSISTENT_REVIEW' if mode=='fixture' else 'NORMAL_TRACE_CONSISTENT_REVIEW')
def main():
    p=argparse.ArgumentParser();p.add_argument('--card');p.add_argument('--event');p.add_argument('--system');p.add_argument('--country');p.add_argument('--summary',action='store_true');p.add_argument('--verify',type=pathlib.Path);p.add_argument('--json',action='store_true');a=p.parse_args()
    rows=load(AUDIT)
    if a.verify:
        try:
            d=load(a.verify);r=next(x for x in rows if x['id']==d['eventId']);out=verify(r,d)
        except (ValueError,KeyError,StopIteration,TypeError,AttributeError,IndexError) as exc:
            out={'status':'TRACE_MALFORMED','actualGamePass':False,'normalStartPass':False,'error':str(exc)}
        print(json.dumps(out,ensure_ascii=False,indent=2));return 1 if out['status'] in ('TRACE_MALFORMED','TRACE_CONTRADICTION','TRACE_INCOMPLETE','TRACE_INVALID_MODE','TRACE_WRONG_EVENT','TRACE_WRONG_HISTORICAL_CLASS') else 0
    if a.summary:print((ROOT/'audit_summary.json').read_text());return 0
    if a.card:rows=[r for r in rows if r['card']==a.card.upper()]
    if a.event:rows=[r for r in rows if r['id']==a.event.upper()]
    if a.system:rows=[r for r in rows if a.system in r['system']]
    if a.country:rows=[r for r in rows if a.country.upper()==r['nation']]
    if not rows: p.error('no matching original event')
    if a.json:print(json.dumps(rows,ensure_ascii=False,indent=2));return 0
    for x in rows:
        print(x['card'],x['id'],x['title'],'|',x['nation'],x['scenario'],x['system'],x['reachabilityCategory'])
        print('原触发:',json.dumps(x['trigger'],ensure_ascii=False),'地点:',','.join(f"{p['name']}({p['id']})" for p in x['placeRefs']))
        print('正常路径:',x['normalProbePlan'],'实际证据:',x['domainReadsRequired'])
        print('A/B:',','.join(c['id']+':'+str(c['expectedNonFlagCount'])+'非标志效果' for c in x['choices']));print('风险:',';'.join(x['risks']),'\n')
    print('STATIC ONLY; normal and fixture actual game NOT_RUN.')
    return 0
if __name__=='__main__':sys.exit(main())
