#!/usr/bin/env python3
"""Read-only V7 card slicer; standard library only. Never runs target game.
Examples:
 python route_remaining.py /path/to/V7.zip T061
 python route_remaining.py /path/to/V7.zip T099 --json
 python route_remaining.py /path/to/V7.zip --audit
Accepts an extracted V7 root or the original ZIP. Cross-check with active PROGRESS.md.
"""
import argparse,collections,json,pathlib,re,zipfile
class Source:
    def __init__(self,p):
        self.p=pathlib.Path(p)
        self.z=zipfile.ZipFile(self.p) if self.p.is_file() else None
        self.files=self.z.namelist() if self.z else [str(x.relative_to(self.p)).replace('\\','/') for x in self.p.rglob('*') if x.is_file()]
    def read(self,s):
        matches=[x for x in self.files if x==s or x.endswith('/'+s)]
        if len(matches)!=1: raise ValueError(f'{s}: expected one matching file, got {len(matches)}')
        q=matches[0]
        return (self.z.read(q) if self.z else (self.p/q).read_bytes()).decode('utf-8-sig')
    def obj(self,s): return json.loads(self.read(s))
def card(n): return f'T{n:03}'
def load(p):
    src=Source(p); index=src.obj('operation_index.json'); commands=src.obj('event_commands.json')
    vectors=src.obj('choice_vectors.json'); events=src.obj('events.json')
    vmap={v['id']:v for v in vectors}; emap={e['id']:e for e in events}
    assert len(vmap)==len(vectors) and len(emap)==len(events)
    tasks={n:src.read(f'tasks/{card(n)}.md') for n in range(54,138)}
    owner={}
    for n in range(54,79):
        ops=re.search(r'仅查 (.*?)。',tasks[n]).group(1).split('、')
        for op in ops:
            assert op in index and op not in owner, op
            owner[op]=n
    assert set(index)==set(owner)==set(commands),(set(index)-set(owner),set(owner)-set(index))
    evowner={}
    for n in range(83,118):
        if n<=98:
            lo,hi=re.search(r'([A-D]\d{2})[–—-]([A-D]\d{2})',tasks[n].splitlines()[0]).groups()
            ids=[x for x in emap if x[0]==lo[0] and x[:1] in "ABCD" and lo<=x<=hi]
        else: ids=list(dict.fromkeys(re.findall(r'\bN[A-Z]{3}\d{2}\b',tasks[n])))
        assert ids
        for i in ids:
            assert i in emap and i not in evowner,i
            evowner[i]=n
    assert set(evowner)==set(emap),(set(emap)-set(evowner))
    for o,r in index.items():
        assert set(r['options'])=={x['id'] for x in commands[o]},o
        assert set(r['options'])=={v['id'] for v in vectors if any(e['op']=='command' and e['key']==o for e in v['expected'])},o
    return src,index,commands,vmap,emap,tasks,owner,evowner
def snapshot(n,data):
    src,index,commands,vs,es,tasks,owners,evowners=data
    t=tasks[n]; ops=[o for o,k in owners.items() if k==n]
    eventids=[i for i,k in evowners.items() if k==n]
    if ops:
        choices=sorted({i for o in ops for i in index[o]['options']})
    elif eventids:
        choices=sorted(i for i in vs if i.split('.')[0] in eventids)
    else: choices=[]
    rows=[]
    for i in choices:
        v=vs[i]; actual=es[i.split('.')[0]]; c=next(c for c in actual['choices'] if c['id']==i)
        owner_cards=sorted({owners[e['key']] for e in v['expected'] if e['op']=='command'})
        assert c['effects']==v['expected'],i
        rows.append(dict(id=i,map=v['map'],nation=v['nation'],event_title=actual['title'],choice_text=c['text'],aiWeight=c.get('aiWeight'),trigger=v['trigger'],places=v['places'],expected=v['expected'],observe=v['observe'],retry=v['retry'],fail=v['fail'],eventCard=card(evowners[actual['id']]),operationCards=[card(k) for k in owner_cards],laterOperationCards=[card(k) for k in owner_cards if k>n and k<=78]))
    future={r['id']:r['laterOperationCards'] for r in rows if r['laterOperationCards']}
    retest=[]
    if ops:
        for r in rows:
            cards=[int(x[1:]) for x in r['operationCards']]
            if len(cards)>1 and max(cards)==n and min(cards)<n:
                retest.append({'id':r['id'],'allOperatorCards':r['operationCards'],'eventCard':r['eventCard']})

    return dict(card=card(n),title=t.splitlines()[0][2:],status="V7 specification only; check live PROGRESS.md",predecessor=card(n-1),originalCard=t,operations={o:{"index":index[o],"command_rows":commands[o]} for o in ops},eventIds=eventids,choices=rows,requiresLaterOperators=future,retestPreviouslyBlocked=retest)
def main():
    p=argparse.ArgumentParser();p.add_argument('v7');p.add_argument('card',nargs='?');p.add_argument('--audit',action='store_true');p.add_argument('--json',action='store_true');a=p.parse_args()
    D=load(a.v7);_,idx,cmd,vs,es,ts,own,eown=D
    if a.audit:
        rows=[snapshot(n,D) for n in range(56,138)]
        print(json.dumps(dict(operations=len(own),remaining_operations=sum(n>=56 for n in own.values()),events=len(eown),choices=len(vs),card_count=len(rows),cross_card_dependencies=[{"card":r['card'],"choice":i,"later":ks} for r in rows for i,ks in r['requiresLaterOperators'].items()],cards=[dict(card=r['card'],title=r['title'],operation_count=len(r['operations']),event_count=len(r['eventIds']),choice_count=len(r['choices']),later_dependency_choices=len(r['requiresLaterOperators']),retestPreviouslyBlocked=r['retestPreviouslyBlocked']) for r in rows]),ensure_ascii=False,indent=2));return
    if not a.card: p.error('card required, or --audit')
    n=int(a.card.upper().removeprefix('T'))
    if not 56<=n<=137: p.error('T056–T137 only')
    r=snapshot(n,D)
    if a.json: print(json.dumps(r,ensure_ascii=False,indent=2));return
    print(r['originalCard']); print('\n--- 当前卡只读数据切片（V7，非实测）---')
    for o,v in r['operations'].items():
        print(o, json.dumps(v['index']['signatures'],ensure_ascii=False),','.join(v['index']['options']))
    for row in r['choices']:
        print(json.dumps(row,ensure_ascii=False,separators=(',',':')))
    if r['retestPreviouslyBlocked']:print('本卡可能解锁的跨卡选项，先验证已实现全部依赖再重跑原子整项:',r['retestPreviouslyBlocked'])
    if r['requiresLaterOperators']:print('本卡相关选项仍依赖后续操作，严禁提前承诺完整成功:',r['requiresLaterOperators'])
    print('只验收当前卡能力；相关后续依赖保持阻塞，不能提前判定事件已通过。')
if __name__=='__main__': main()
