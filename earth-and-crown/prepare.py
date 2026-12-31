"""Rebuild only the map projections from the sibling V7 input. No source edits."""
from pathlib import Path
import json
root=Path(__file__).resolve().parent
pack=root.parent/'大地与冠冕_开发预备包'
geo=pack/'02_地图与地理数据'
content=root/'content/v7'
def read(file): return json.loads(file.read_text(encoding='utf-8'))
def write(file,data): file.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
atlas=read(root/'atlas.json')
names=read(geo/'identities.json')
orgs=read(pack/'07_政治外交与国策数据库/organizations.json')
write(content/'organizations.json',{o['id']:o['name'] for o in orgs})
relations=read(pack/'07_政治外交与国策数据库/relations.json')
write(content/'transit.json',{
    'organizations':{o['id']:o['authority'] for o in orgs},
    'relations':[{k:r[k] for k in ('map','parties','war','militaryTransit')} for r in relations]
})
fields={}
networks={}
rail=next(x for x in read(next(pack.glob('05_*/buildings.json'))) if x['id']=='RAIL')
tech=read(next(pack.glob('06_*/tech.json')))
networks['rail']={'capacity':rail['effect']['railCapacity'],'requires':[{'id':t['id'],'name':t['name'],'minYear':t['minYear']} for t in tech if t['id'] in rail['requires']]}
assert len(networks['rail']['requires'])==len(rail['requires'])
infantry=next(u for u in read(pack/'06_军事与科研数据库/units.json') if u['id']=='INF')
for year,view in atlas.items():
    routes=read(geo/year/'routes.json')
    if year=='1029':
        event=next(e for e in read(next(pack.glob('08_*/events.json'))) if e['id']=='A02')
        effects=event['choices'][0]['effects']
        cost=-next(e['value'] for e in effects if e['key']=='energy')
        linz,prep=next(e['args'] for e in effects if e['key']=='move')
        moves={'preparation':prep,'docking':2,'loadCosts':{linz:cost},'fixed':['DEPOT'],
               'presets':routes['moves'],'modern':[p['id'] for p in read(geo/'1096/places.json') if p['mobile']]}
        write(content/'moves.json',moves)
    if year=='1096':
        layers=read(geo/'layers.json')
        eras=read(geo/'eras.json')['layers']
        write(content/'sea.json',{'routes':routes['sea'],'layers':layers,
              'historical':[ {k:e[k] for k in ('id','at','seaRoutesEnabled')} for e in eras if 'seaRoutesEnabled' in e]})
    assert routes['river'] is None
    view['roads']=[r['path'] for r in routes['roads']]
    networks[year]={'infantryAP':infantry['ap'],'roads':[{k:r[k] for k in ('id','ends','capacity','length','rail','grade','gates','through')} for r in routes['roads']],
                    'corridors':routes.get('corridors',[]),'river':None,'seaCount':len(routes['sea'] or [])}
    ranks=read(geo/year/'priority.json')
    fields[year]={'resource':read(geo/year/'resources.json'),'priority':[item['id'] for item in sorted(ranks,key=lambda r:-r['value'])],'info':{}}
    sites=read(geo/year/'places.json')
    # Preserve the prototype's table key. isCity alone determines the subset.
    view['cities']=[]
    for p in sites:
        row={k:p.get(k) for k in 'id placeId name col row terrain population industry market infrastructure type isCity region rights strategic'.split()}
        row['legal']=p['rights']['legal']
        row['historical']=[v['name'] for era,v in names[p['placeId']].items() if era!=year]
        row['otherNames']=sorted((set(p.get('otherNames',[]))|{v['name'] for v in names[p['placeId']].values()})-{p['name']})
        fields[year]['info'][p['id']]={k:p.get(k) for k in ('industry','railLinks','port','buildings','storage','potential','sector')}
        view['cities'].append(row)
write(content/'fields.json',fields)
write(content/'network.json',networks)
write(root/'atlas.json',atlas)

# 04 supplies opening checksums and demography, never a second stock account.
civic={'resources':{r['id']:r['name'] for r in read(next(pack.glob('05_*/resources.json'))) if r['kind']=='仓储'},
       'starts':read(next(pack.glob('04_*/starts.json'))),'cities':{}}
for year in (1029,1096):
    cities=read(next(pack.glob(f'04_*/cities_{year}.json')))
    extra={}
    for c in cities:
        key=c['id']
        assert key not in extra and c['isCity']
        for field in ('storage','buildings'):
            assert c[field]==fields[str(year)]['info'][key][field]
        extra[key]={k:c[k] for k in ('incomeBase','workforce','available','infectionStress')}
    civic['cities'][year]=extra
write(content/'civic.json',civic)

units={u['id']:u['labor'] for u in read(next(pack.glob('06_*/units.json')))}
forces={}
for row in read(next(pack.glob('06_*/starting_forces.json'))):
    groups=[dict(id=g['id'],at=g['at'],labor=sum(units[t] for t in g['units'])) for g in row['groups']]
    assert sum(g['labor'] for g in groups)==row['active']
    forces.setdefault(row['map'],{})[row['nation']]={**{k:row[k] for k in ('active','fromMilitary','fromFree')},'groups':groups}
write(content/'mobilization.json',forces)

import csv
economy=next(pack.glob('05_*'))
inputs={key:read(economy/(key+'.json')) for key in ('buildings','resources','recipes','trade')}
inputs['fiscal']=list(csv.DictReader((economy/'财政敏感性.csv').open(encoding='utf-8-sig')))
inputs['ready']={str(x['map'])+'/'+x['nation']:x['readyTech'] for x in read(next(pack.glob('06_*/starting_forces.json')))}
inputs['relations']=[{k:r[k] for k in ('map','parties','embargo','war','tariffBP')} for r in relations]
inputs['years']={t['id']:t['minYear'] for t in tech}
write(content/'production.json',inputs)

# T037 uses the same national openings as the production and civic projections.
write(content/'research.json', {
    'version':'V7',
    'topics':[row for row in tech if row['nation']=='*'],
    'repeatSwitchCents':100
})

write(content/'supplies.json',{
    'topics':[row for row in tech if row['nation']!='*'],
    'items':read(economy/'items.json')
})

politics=next(pack.glob('07_*'))
write(content/'policies.json',read(politics/'policies.json'))
write(content/'focus.json',read(politics/'focus.json'))
write(content/'diplomacy.json',{k:read(politics/(k+'.json')) for k in ['diplomacy','relations']})
write(content/'ai.json',read(politics/'ai.json'))
army=next(pack.glob('06_*'))
units=read(army/'units.json')
groups=read(army/'starting_forces.json')
for row,tree in zip(groups,read(army/'starting_hierarchy.json')):
    assert (row['map'],row['nation'])==(tree['map'],tree['nation'])
    ids={n['id']:n for n in tree['nodes']}
    for g in row['groups']:
        for i,t in enumerate(g['units'],1):
            n=ids[f"{row['map']}-{row['nation']}-{g['id']}-{i}"]
            assert (n['unit'],n['at'])==(t,g['at'])
write(content/'forces.json',{'units':units,'weapons':read(army/'weapons.json'),
    'groups':{str(a['map'])+'/'+a['nation']:a['groups'] for a in groups}})
write(content/'towerLinks.json',{'links':read(next(pack.glob('02_*/1029/routes.json')))['towers'],'conditions':read(army/'ability_conditions.json')})
write(content/'officers.json',{'rows':read(army/'officers.json'),'lines':read(next(pack.glob('08_*/officer_lines.json')))})
evdir=next(pack.glob('08_*'))
write(content/'field_tasks.json',read(evdir/'field_tasks.json'))
towerKeys=['shield','breakTower','pulse','towerOff','repairTower','link','winterLinkLoss','civilWarn','militaryLink']
spec=next(pack.glob('09_*'))
index=read(spec/'operation_index.json')
commands=read(spec/'event_commands.json')
diplomacyKeys=['war','requestPass','aid','openCorridor','civilPass','proposeCease']
towerOps={}
foreignOps={}
eventIDs={'A01','B09','C09'}
for key in towerKeys+diplomacyKeys:
    entry=index[key]
    assert entry['domain']==('塔网与中继' if key in towerKeys else '法理外交')
    targets={v['id']:v['args'] for v in commands[key]}
    assert set(entry['options'])==set(targets)
    eventIDs.update(choice.split('.')[0] for choice in targets)
    ops=towerOps if key in towerKeys else foreignOps
    ops[key]={'signatures':entry['signatures'],'targets':targets}
lastOperationCard=78
eventOps={}
for card in range(57,lastOperationCard+1):
    task=next(pack.glob(f'10*/tasks/T{card:03}.md')).read_text(encoding='utf-8')
    for key in task.split('仅查')[1].split('。')[0].strip().split('、'):
        entry=index[key]
        targets={}
        for row in commands[key]:targets.setdefault(row['id'],[]).append(row['args'])
        assert key not in eventOps and set(entry['options'])==set(targets)
        eventIDs.update(choice.split('.')[0] for choice in targets)
        eventOps[key]={'card':card,'signatures':entry['signatures'],'targets':targets}
write(content/'eventOps.json',eventOps)
write(content/'foreignOps.json',foreignOps)
write(content/'towerOps.json',towerOps)
# Only signed cards and the card being exercised enter the campaign UI.
storyCard=117
limits={'A':min(48,6*(storyCard-82)), 'C':max(0,min(12,6*(storyCard-90))), 'B':max(0,min(24,6*(storyCard-92))), 'D':max(0,min(12,6*(storyCard-96)))}
eventIDs.update(f'{series}{i:02}' for series,end in limits.items() for i in range(1,end+1))
import re
national={}
politics=next(pack.glob('07_*'))
for i in range(99,storyCard+1):
    task=next(pack.glob(f'10*/tasks/T{i:03}.md')).read_text(encoding='utf-8')
    nation=re.findall(r'SPEC_([A-Z]{3})',task)[-1]
    keys=list(dict.fromkeys(re.findall(r'N[A-Z]{3}\d{2}',task)))
    data=read(politics/f'by_country/{nation}.json')
    country=read(evdir/f'by_country/{nation}.json')
    assert keys and set(keys)=={e['id'] for e in country if e['id'].startswith('N')}
    assert data['unit']['id']=='SPEC_'+nation
    national[nation]=keys
    eventIDs.update(keys)
write(content/'campaign.json',{'through':limits['A'],'limits':limits,'national':national})
events=[e for e in read(evdir/'events.json') if e['id'] in eventIDs]
conditions=read(evdir/'predicates.json')
assert len(events)==len(eventIDs)
write(content/'country-costs.json',{c['id']:x['value'] for e in events if e['id'] in national.get(e['nation'],[]) for c in e['choices'] for x in c['effects'] if x['key']=='ip'})
write(content/'events.json',{'rows':events,'rules':{e['trigger']['rule']:conditions[e['trigger']['rule']] for e in events}})
vectors={v['id']:v['expected'] for v in read(spec/'choice_vectors.json')}
stats=read(spec/'stat_registry.json')
uses=read(spec/'event_stats.json')
used=set()
for e in events:
    for c in e['choices']:
        assert vectors[c['id']]==c['effects']
        for x in c['effects']:
            if x['op']=='delta':
                assert c['id'] in uses[x['key']]
                used.add(x['key'])
            if x['op']=='command':
                assert any(row['id']==c['id'] and row['args']==x['args'] for row in commands[x['key']])
write(content/'eventStats.json',{k:stats[k] for k in sorted(used)})
# Timeline descriptors and explicit historical windows, never a second campaign ledger.
write(content/'eras.json',read(geo/'eras.json'))
write(content/'timeline.json',read(next(pack.glob('01_*/timeline.json'))))
write(content/'historicalWindows.json',{e['id']:e['trigger']['years'] for e in read(evdir/'events.json')
    if e['map']==1096 and (e['trigger'].get('years',[None,None])[1] or 1096)<1096})
write(content/'objectives.json',read(spec/'objectives.json'))
write(content/'identities.json',read(geo/'identities.json'))
