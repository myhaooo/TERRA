"""Build design reference metadata only. No images downloaded or plot text copied.
Uses PRTS chapter CG identifiers and Aceship's previously verified public file index.
"""
from pathlib import Path
from urllib.parse import quote
import json,csv,re,html
from collections import Counter
ROOT=Path(__file__).parent;BASE=ROOT.parents[1]
arcs=[json.loads(ln) for ln in (ROOT/'cg_arcs.ndjson').read_text().splitlines() if ln]
gl=json.loads((BASE/'terra_visuals/gallerylist.json').read_text());files={Path(v).stem.lower():v for v in gl['images']}
bg={Path(v).stem.lower():v for v in gl['backgrounds']}
gith={Path(v['name']).stem.lower():v for v in json.loads((BASE/'terra_visuals/new_assets.json').read_text())}
old={r['sourceFilename'].lower() for r in json.loads((BASE/'terra_visuals/deliverable/visual_asset_manifest.json').read_text())['assets']}
old|={r['filename'].lower() for r in json.loads((BASE/'output/v6_art/reference_assets.json').read_text())['records']}
review=json.loads((BASE/'terra_lore_full/story_review_table.json').read_text())
categories={
"城市景观与迁城":r"城市|城邦|新城|市区|街[道景区巷]|俯瞰|城门|城墙|高塔|瞭望|车站|火车|港[口湾]|船坞|码头|舰船|灯塔|迁[徙移城]|区块|都市|城镇|街头|夜[景色]|城中|城外|城下|边界|家园|避[灾难]|远行|运输|道路|道路图|地图",
"政务与人物":r"议会|会议|法典|审判|法庭|裁决|决议|盟约|协议|使[节者]|谈判|领袖|王[冠座位]|皇帝|公爵|总统|国王|宣言|典礼|加冕|授权|合约|众议|投票|使馆|谈话|文书|法则",
"产业科技与建设":r"实验|科研|源石|炉|机器|装置|机械|系统|能源|工业|工厂|研究|科学|工程|生产|架构|工坊|修[建复理]|发[电射]|矿[山场井]|星辰|星空|航[船行]|升降|设备|设计|平面图|粮|农[田场]|牧场|贸易|债|商[业店]|市场|货物|货运",
"民生医疗与文化":r"医[疗院生药]|家[庭人]|教[室育学]|学[校堂生院]|食[物堂]|宴|饭|餐|聚[会餐]|节[日庆]|演[出奏唱]|艺术|剧[场院团]|音乐|广场|书[籍信店]|画[卷展]|报纸|新闻|播报|祝福|收养|重[逢聚]|日常|生活|旅人|劳动|居民|田野|田里|湖泊|童年|校园|博物馆",
"自然生态与灾害":r"天灾|灾[难后]|风暴|雪[原山地]|冰[原山冻]|黑森林|森林|山林|山谷|荒[野原]|沙漠|水[源下]|海[浪底]|火山|烈火|污染|雨[中夜云]|旷野|观测|重建|废墟|裂隙"
}
def cats(title,group):
 return [k for k,p in categories.items() if re.search(p,title)] or ['叙事CG／其他（需逐图确认）']
semantic=dict(json.loads(x) for x in (ROOT/"cg_semantic_tags.ndjson").read_text().splitlines() if x)
rows=[];seen=set()
for a in arcs:
 for g in a['groups']:
  group=g['group'] or review.get(g.get('activityId'),{}).get('name') or f"资料组 {g.get('activityId') or g.get('storySetId')}"
  for i in g['items']:
   for cg in i.get('cgs') or []:
    key=cg.lower()
    if key in seen:continue
    seen.add(key)
    stem=key.removeprefix('avg_'); rel=files.get(stem) or files.get(key); evidence='prts_cg_metadata_only'; url=None; repeat=False; filename=None
    if rel:
     filename=Path(rel).name;url='https://raw.githubusercontent.com/Aceship/Arknight-Images/main/avg/'+quote(rel,safe='/');evidence='PRTS exact CG id + Aceship indexed filename'
    elif stem in bg:
     rel=bg[stem];filename=Path(rel).name;url='https://raw.githubusercontent.com/Aceship/Arknight-Images/main/avg/'+quote(rel,safe='/');evidence='PRTS exact CG id + older background index'
    elif stem in gith:
     q=gith[stem];filename=q['name'];url=q['download_url'];evidence='PRTS exact CG id + public background API metadata'
    if filename:repeat=filename.lower() in old
    rows.append({'id':f'VIS-CG-{len(rows)+1:04d}','cgId':cg,'galleryTitle':i.get('name'),'storyGroup':group,'activityId':g.get('activityId'),'stageCode':i.get('story'),'stageTitle':i.get('stageName'),'stageTag':i.get('tag'),'sourcePage':a['url'],'indexedFile':filename,'directImageReference':url,'evidence':evidence,'priorAssetFilenameOverlap':repeat,'visualUseCandidates':semantic.get(key,{}).get('derivedThemes') or cats(i.get('name',''),group),'sensitiveNarrativeHeuristic':semantic.get(key,{}).get('sensitiveNarrative',False),'visualReview':'NOT_INSPECTED; title/ID metadata only','usage':'REFERENCE_ONLY_UNVERIFIED','entityBinding':None,'activate':False})
assert len(seen)==len(rows)
assert all(r['usage']=='REFERENCE_ONLY_UNVERIFIED' and not r['activate'] for r in rows)
counts=Counter(c for r in rows for c in r['visualUseCandidates'])
summary={'sources':len(arcs),'storyGroups':sum(len(x['groups']) for x in arcs),'galleryEntries':sum(len(g['items']) for a in arcs for g in a['groups']),'uniqueCGIdentifiers':len(rows),'directFileIndexMatches':sum(bool(r['directImageReference']) for r in rows),'previousFilenameCollisions':sum(r['priorAssetFilenameOverlap'] for r in rows),'candidateCategoryDistribution':dict(counts),'actualNewImageFiles':0,'status':'PUBLIC_REFERENCE_INDEX_ONLY; not inspected/downloaded; no permissions; source pages verified and metadata extracted. Per-chapter data sampled from visible entries, not a guarantee of total game CG coverage.'}
(ROOT/'CG_REFERENCE_INDEX.json').write_text(json.dumps({'summary':summary,'records':rows},ensure_ascii=False,indent=2))
with (ROOT/'CG_REFERENCE_INDEX.tsv').open('w',encoding='utf-8-sig',newline='') as f:
 w=csv.DictWriter(f,fieldnames=list(rows[0]),delimiter='\t');w.writeheader();w.writerows({**r,'visualUseCandidates':'/'.join(r['visualUseCandidates'])} for r in rows)
(ROOT/'CG_REFERENCE_SUMMARY.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
# Select candidate direct-image references for useful scenes, not any event specific binding.
# Prefer visual-regions/municipal/industry and do not include gore or scenes that would misrepresent event context.
excluded=re.compile(r'死亡|遗体|尸|血|尸骸|击杀|处刑|猛兽|屠杀|决斗|残骸|遗骸|杀|战斗|武装|袭击')
short=[r for r in rows if r['directImageReference'] and not r['priorAssetFilenameOverlap'] and r['visualUseCandidates']!=['叙事CG／其他（需逐图确认）'] and not r['sensitiveNarrativeHeuristic'] and not excluded.search(r['galleryTitle'] or '')]
(ROOT/'CG_应用候选精选.json').write_text(json.dumps({'count':len(short),'status':'title/description theme-keyword-filtered candidate, visually unaudited; choose only after visual and permission review','records':short},ensure_ascii=False,indent=2))
def esc(x):return html.escape(str(x or ''),quote=True)
sections=[]
for r in rows:
 cat=' / '.join(r['visualUseCandidates'])
 url=r['directImageReference']
 img=(f'<a href="{esc(url)}" target="_blank" rel="noopener noreferrer">原图索引</a>' if url else '<small>无直链已核</small>')
 sections.append(f'<tr data-category="{esc(cat)}" data-shortlist="{str(r in short).lower()}"><td>{esc(r["galleryTitle"])}</td><td>{esc(r["storyGroup"])}<small>{esc(r["stageCode"])} {esc(r["cgId"])}</small></td><td>{esc(cat)}</td><td>{img} · <a href="{esc(r["sourcePage"])}" target="_blank" rel="noopener noreferrer">剧情画集</a></td></tr>')
opts=''.join(f'<option>{esc(k)}</option>' for k in counts)
page='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>泰拉：帝国时代｜事件CG与剧情美术参考</title><style>body{font:14px system-ui,sans-serif;background:#e8f3f7;color:#172f3c;margin:0;padding:12px}header{background:#172f3c;color:white;padding:16px}h1{margin:0;font-size:22px}input,select{font:inherit;margin:8px 5px 8px 0;padding:8px;max-width:90%}table{width:100%;border-collapse:collapse;background:white}td,th{padding:7px;border:1px solid #bed4dd;vertical-align:top;overflow-wrap:anywhere}small{color:#526b78;display:block}a{color:#006d82}tr[hidden]{display:none}@media(max-width:480px){body{padding:6px}td,th{font-size:11px;padding:4px}}</style><header><h1>泰拉：帝国时代 / 事件 CG 参考目录</h1><p>剧情画集精准CG编号与可核对的旧图库文件索引。只供内部美术参考，非授权资产；没有自动加载或下载。含剧透。</p></header><input id="q" placeholder="标题、国家剧情、CG ID"><select id="c"><option value="">全部主题</option>'''+opts+'''</select><label><input type="checkbox" id="s" checked>优先应用候选</label><p id="n"></p><table><thead><tr><th>画集题名</th><th>所属剧情</th><th>可能用途</th><th>打开链接</th></tr></thead><tbody>'''+''.join(sections)+'''</tbody></table><script>const rows=[...document.querySelectorAll('tbody tr')],q=document.getElementById('q'),c=document.getElementById('c'),s=document.getElementById('s');function f(){let n=0;rows.forEach(r=>{r.hidden=Boolean((c.value&&!r.dataset.category.includes(c.value))||(s.checked&&r.dataset.shortlist!=='true')||!r.textContent.toLowerCase().includes(q.value.toLowerCase()));if(!r.hidden)n++});document.getElementById('n').textContent='当前显示 '+n+' / '+rows.length+' 项'}q.oninput=c.onchange=s.onchange=f;f()</script></html>'''
(ROOT/'CG视觉参考目录.html').write_text(page)
print(json.dumps(summary,ensure_ascii=False,indent=2));print('shortlist',len(short))
