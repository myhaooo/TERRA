#!/usr/bin/env python3
"""Read-only V7 resource layer audit. Never changes source zip or game save."""
import argparse,collections,hashlib,json,pathlib,string,zipfile
RESOURCES=('food','timber','iron','ore')
COUNTRIES={1029: {'GAU','LEI','VIC','URS'},1096:set('URS KAZ VIC LEI YEN HIG KZD SIR LAT IBR RIM SAR MIN SIE BOL COL KJE SAM'.split())}
def require(ok,message):
    if not ok: raise ValueError(message)
def audit_scenario(era,grid,resources,places):
    require(era in COUNTRIES,'unsupported era')
    w,h=grid['width'],grid['height']
    require(type(w) is int and type(h) is int and w>0 and h>0,'bad dimensions')
    codes=grid['codes']
    require(set(codes)<=COUNTRIES[era] and len(codes)==len(set(codes)), 'bad era country')
    claims_map=dict(zip(string.ascii_uppercase,codes))
    require(len(codes)<=26,'too many claim codes')
    require(resources.get('scale')==[0,9], 'not V7 scale')
    require(set(resources['layers'])==set(RESOURCES),'unexpected resource layers')
    rows,claims=grid['rows'],grid['claims']
    layers=resources['layers']
    def check(arr,alphabet,label):
        require(len(arr)==h and all(type(s) is str and len(s)==w and set(s)<=alphabet for s in arr),f'invalid {label}')
    check(rows,set(grid['key']),'grid')
    check(claims,set(claims_map)|{' '},'claims')
    for k,a in layers.items(): check(a,set('0123456789'),k)
    stats={c:{'eligibleLandTiles':0,'hist':{k:[0]*10 for k in RESOURCES},'places':0,'cities':0,'mobileFlags':0} for c in codes}
    for y in range(h):
        for x,claim in enumerate(claims[y]):
            if claim not in claims_map or grid['key'][rows[y][x]][1] is None: continue
            s=stats[claims_map[claim]]
            s['eligibleLandTiles']+=1
            for k in RESOURCES: s['hist'][k][int(layers[k][y][x])]+=1
    result=[]; ids=set(); coords=set()
    for p in places:
        id=p['id']; y,x=p['row'],p['col']; nation=p['region']
        require(id not in ids,f'duplicate id {id}');ids.add(id)
        require(type(y) is int and type(x) is int and 0<=x<w and 0<=y<h,f'bad coordinates {id}')
        require((y,x) not in coords,f'duplicate coordinates {id}');coords.add((y,x))
        require(claims_map.get(claims[y][x])==nation,f'claim mismatch {id}')
        require(type(p['mobile']) is bool and type(p['isCity']) is bool,f'wrong flags {id}')
        s=stats[nation];s['places']+=1;s['cities']+=int(p['isCity']);s['mobileFlags']+=int(p['mobile'])
        current={k:int(layers[k][y][x]) for k in RESOURCES}
        pot=p.get('potential',{})
        require(set(pot)<=set(RESOURCES) and all(type(v) is int and 0<=v<=9 for v in pot.values()),f'bad potential {id}')
        diff={k:{'raster':current[k],'place':v} for k,v in pot.items() if current[k]!=v}
        land=grid['key'][rows[y][x]][1] is not None
        result.append(dict(scenario=era,id=id,placeId=p['placeId'],name=p['name'],nation=nation,startRow=y,startCol=x,
            isCity=p['isCity'],mobileFlag=p['mobile'],rights=p['rights'],landAnchorStatus=('MOBILE_CURRENT_STOP_ONLY' if p['mobile'] else 'FIXED_SITE_CANDIDATE' if land else 'NON_LAND_BLOCKED'),
            rasterAtStart=current,placePotential=pot,potentialDifferences=diff,
            source='V7_DESIGN_GRID_NOT_CANON',activate=False))
    for s in stats.values():
        n=s['eligibleLandTiles']
        s['layers']={k:{'histogram':a,'mean':round(sum(i*v for i,v in enumerate(a))/n,3) if n else None,
            'highTiles6to9':sum(a[6:]),'max':max((i for i,v in enumerate(a) if v),default=None)} for k,a in s.pop('hist').items()}
    return dict(scenario=era,status='DESIGN_ONLY_UNBOUND',width=w,height=h,countryStats=stats,sites=result,
        mismatchCount=sum(bool(x['potentialDifferences']) for x in result),cityCount=sum(x['isCity'] for x in result),
        mobileFlagCount=sum(x['mobileFlag'] for x in result),placeCount=len(result))
def read_scenario(z,y):
    def read(name):
        names=[n for n in z.namelist() if n.endswith(f'/02_地图与地理数据/{y}/{name}.json')]
        require(len(names)==1,f'missing or duplicate {y}/{name}')
        return json.loads(z.read(names[0]))
    return read('grid'),read('resources'),read('places')
def build_report(zip_path):
    zip_path=pathlib.Path(zip_path)
    with zipfile.ZipFile(zip_path) as z:
        scenarios=[audit_scenario(y,*read_scenario(z,y)) for y in COUNTRIES]
    return dict(sourceArchive=zip_path.name,sourceSha256=hashlib.sha256(zip_path.read_bytes()).hexdigest(),
                status='DESIGN_ONLY_UNBOUND',warning='Raster intensities are 0-9 authored potentials; not deposits, tonnage or canonical coordinates. Place potential/terrain conflicts need review; do not overwrite.',
                scenarios=scenarios)
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('archive',type=pathlib.Path)
    p.add_argument('--output',type=pathlib.Path,help='optional fresh separate report file; source is never changed')
    args=p.parse_args()
    report=build_report(args.archive)
    if args.output:
        if args.output.exists(): raise SystemExit('output already exists; choose another filename')
        args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps([{k:v for k,v in s.items() if k not in ('sites','countryStats')} for s in report['scenarios']],ensure_ascii=False))
if __name__=='__main__': main()
