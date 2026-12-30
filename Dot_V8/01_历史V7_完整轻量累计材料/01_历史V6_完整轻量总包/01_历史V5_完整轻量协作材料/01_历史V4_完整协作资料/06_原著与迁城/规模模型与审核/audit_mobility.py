"""Audit original V7 data only. Output review candidates; never rewrite source or auto assign mobile status."""
import argparse,zipfile,json,collections,math
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument("v7");p.add_argument("--out",default="mobility_review.json")
args=p.parse_args()
z=zipfile.ZipFile(args.v7)
def get(s): return json.loads(z.read(next(n for n in z.namelist() if n.endswith(s))))
# dated facts, clear scenario caveats. L numbers refer to prior lore file.
facts={
(1029,'林贡斯'):('MOBILE','L02; 833–858迁城建设，https://arknights.wiki.gg/wiki/Gaul'),
(1029,'伦蒂尼姆'):('MOBILE_OR_COMPLETING','约1028已进行迁城与城墙建设，需按开局日期判断，https://arknights.wiki.gg/wiki/Timeline'),
(1029,'圣骏堡'):('FIXED','1033迁城，https://arknights.wiki.gg/wiki/Timeline'),
(1096,'伦蒂尼姆'):('MOBILE','L17; https://arknights.wiki.gg/wiki/Londinium'),
(1096,'圣骏堡'):('MOBILE','1033已迁城，https://arknights.wiki.gg/wiki/Timeline'),
(1096,'切尔诺伯格'):('MOBILE','原著1096天灾事件；灾前/灾后区分'),
(1096,'百灶'):('MOBILE','L06；辞岁行'),
(1096,'尚蜀'):('MOBILE','L06; 左乐档案，https://arknights.wiki.gg/wiki/Shangshu'),
(1096,'龙门'):('MOBILE','L01，原游戏TIP'),
(1096,'玉门'):('MOBILE','L06，左乐档案'),
(1096,'大荒城'):('MIXED_REVIEW','L07，农业基地、地块改造，开局年份另核查'),
(1096,'特里蒙'):('MOBILE','L03/L18；绿野幻梦、松果密录'),
(1096,'卡瓦莱利亚基'):('COMPOSITE_MOBILE','L04；长夜临光；核心+三座临时接驳城市'),
(1096,'拉特兰城'):('MOBILE','L20/L02；圣城为移动城'),
(1096,'卡兹戴尔城'):('MOBILE','L09；巴别塔'),
(1096,'多索雷斯'):('MOBILE','L02，丛林症结/大流行'),
(1096,'雅赛努斯'):('MOBILE','L10；雅赛努斯复仇记'),
(1096,'科林尼亚'):('MOBILE','L10；雅赛努斯复仇记'),
(1096,'拉刻代蒙'):('MOBILE','L10；雅赛努斯复仇记'),
(1096,'汐斯塔'):('FIXED','L12；1097开始迁移，1096不提前'),
(1096,'图里卡姆'):('FIXED_REVIEW','L11；谢拉格多固定，具体城市仍待独立核对'),
(1096,'雷亚-伊比利亚'):('RUIN_REVIEW','L13；1038大静谧后的旧都状态需核查，不当作正常移动城'),
(1096,'沃尔西尼'):('EXISTING_CITY_REVIEW','L05；旧城与1099后新沃尔西尼不同，不能提前生成新城市'),
(1096,'沃伦姆德'):('MOBILE','L18；生于黑夜/沃伦姆德相关原著条目，https://arknights.wiki.gg/wiki/Wolumonde'),
(1096,'维谢海姆'):('MOBILE','L18；尘影余音相关原著条目，https://arknights.wiki.gg/wiki/Vyseheim'),
}
fixed_priority={'KJE','SAM','SIE','LAT','MIN','IBR','KZD'}
all_rows=[];stage={}
for y in (1029,1096):
 rows=get(f'cities_{y}.json');r=get(f'{y}/routes.json')
 ids={a['id']:a for a in rows}; routes={a['id']:a for a in r['moves']}
 hist=[]
 for a in r['moves']:
  assert a['id'] in ids and len(a['path'])-1==a['length'] and a['path'][0]==[ids[a['id']]['col'],ids[a['id']]['row']] and a['path'][-1]==a['stop']
  hist.append({'cityId':a['id'],'name':ids[a['id']]['name'],'distance':a['length'],'legacy_total_turns':4+math.ceil(a['length']/2),'legacy_energy':4+math.ceil(a['length']/6),'stop':a['stop']})
 for a in rows:
  key=(y,a['name']); fact=facts.get(key); cur=bool(a.get('mobile'))
  if fact:
   status,why=fact; priority='P0_VERIFY_EVIDENCE'
  elif cur: status,why='LEGACY_MOBILE','现有mobile=true，仅保留回归，不代表原著已核实';priority='P0_PRESERVE'
  elif a['region'] in fixed_priority: status,why='MIXED_OR_FIXED_REVIEW','地区有较多固定/附属/特殊聚落可能，先看国家制度与原著';priority='P1_REVIEW'
  else:
   status='REVIEW_UNKNOWN'
   why='候选审核排序，仅由既有项目人口、产业、设施和行政角色推导；不代表原著类型'
   priority='P1_REVIEW' if a.get('population',0)>=80000 or a.get('type') not in ['城镇','矿镇','商镇'] else 'P2_REVIEW'
  score=round(a.get('population',0)/10000+a.get('industry',0)+a.get('infrastructure',0)+a.get('strategic',0)/10,1)
  all_rows.append({'year':y,'cityId':a['id'],'placeId':a['placeId'],'nation':a['region'],'name':a['name'],'currentType':a['type'],'currentMobile':cur,'col':a['col'],'row':a['row'],'population':a['population'],'reviewPriority':priority,'reviewStatus':status,'evidenceOrHeuristic':why,'reviewOrderScore':score,'hasLegacyRoute':a['id'] in routes})
 stage[str(y)]={'nodes':len(rows),'mobile':sum(a['mobile'] for a in rows),'routeCount':len(r['moves']),'seaRoutes':len(r['sea']),'closedSeaRoutes':sum(not s['open'] for s in r['sea']),'landCorridors':len(r.get('corridors',[])),'legacyExamples':hist}
assert len(all_rows)==869 and len(set((a['year'],a['cityId']) for a in all_rows))==869
data={'scope':'Original V7 only; candidate review, NOT a patch. Every unverified city remains REVIEW, no auto assignment or precomputed new routes.', 'stages':stage,'rows':all_rows}
Path(args.out).write_text(json.dumps(data,ensure_ascii=False,indent=1),encoding='utf-8')
print('869 rows,',sum(a['reviewPriority']=='P0_VERIFY_EVIDENCE' for a in all_rows),'evidence review rows;',sum(len(x['legacyExamples']) for x in stage.values()),'legacy routes checked')
print('evidence change candidates:',[(a['year'],a['cityId'],a['name'],a['reviewStatus']) for a in all_rows if a['reviewPriority']=='P0_VERIFY_EVIDENCE' and not a['currentMobile'] and 'MOBILE' in a['reviewStatus']])
