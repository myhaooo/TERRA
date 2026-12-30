#!/usr/bin/env python3
"""Portrait reference metadata, NOT copyrighted image bytes or automatic game bindings."""
import csv,json,urllib.request,urllib.parse,re,zipfile,pathlib,collections,html,concurrent.futures
ROOT=pathlib.Path(__file__).resolve().parents[2]
OUT=pathlib.Path(__file__).parent
BASE='https://prts.wiki/'
USER_AGENT='TerraReferenceIndex/1.0 (public metadata only)'
def fetch(url):
 req=urllib.request.Request(url,headers={'User-Agent':USER_AGENT})
 with urllib.request.urlopen(req,timeout=40) as res:return res.read()
def raw(title):
 return fetch(BASE+'index.php?'+urllib.parse.urlencode({'title':title,'action':'raw'})).decode('utf-8')
def page(title,anchor=''):
 return BASE+'w/'+urllib.parse.quote(title,safe=':')+('#'+urllib.parse.quote(anchor,safe='') if anchor else '')
roster=list(csv.DictReader(open(ROOT/'output/people_20261227/人物候选.tsv',encoding='utf-8'),delimiter='\t'))
with zipfile.ZipFile(ROOT/'terra_lore_full/overview.zip') as z:
 ops={f.split('/')[-1].split('_char_')[0]:'char_'+f.split('/')[-1].split('_char_')[1][:-4] for f in z.namelist() if '干员档案/' in f and '_char_' in f}
# Name aliases checked by game archive or PRTS named NPC data; exact special rows are manually verified against named entries in 剧情角色一览.
alias={
'勒内·莱托':'莱托中校','费奥多尔·弗拉基米罗维奇':'费奥多尔','维娜（推进之王/亚历山德莉娜·维多利亚）':'推进之王',
'阿勒黛·坎伯兰':'阿勒黛','希尔德加德·赫琳玛特':'赫琳玛特','洛里斯·博尔丁':'洛里斯',
'薇薇安娜':'薇薇安','玛嘉烈·临光':'临光','玛恩纳·临光':'玛恩纳',
'当朝真龙（姓名未核）':'真龙','陈晖洁':'陈','贝纳尔多·贝洛内':'贝纳尔多','莱昂图索·贝洛内（伺夜）':'莱昂图索',
'阿尔贝托·萨卢佐':'阿尔贝托','拉维妮娅':'斥罪','帕特里奇昂·波佐':'教宗骑士',
'阿方索':'船长阿方索','皮加尔·图拉':'皮加尔','里底娅·阿苏普欧洛':'里底娅',
'赫尔曼·道尔科斯':'赫尔曼','菈塔托丝·布朗陶':'菈塔托丝','阿克托斯·佩尔罗契':'阿克托斯','乔万娜·罗塞蒂':'乔万娜',
'西蒙娜（雪绒）':'寒檀'}
manual={
'莉泽洛特·伊维格娜德':('avg_npc_487','剧情角色一览#莉泽洛特·伊维格娜德；白女皇，勿与黑女皇互换'),
'万勤城':('avg_npc_1241','剧情角色一览#万勤城（万侍郎），身份同一；职务与时代仍需核验'),
'达里奥':('avg_npc_183','剧情角色一览#大审判官达里奥；避免同名通用立绘avg_npc_012'),
'马克·麦克斯':('avg_npc_898','剧情角色一览#马克·麦克斯；为总统本人，不是杰克逊avg_npc_897'),
'当朝真龙（姓名未核）':('avg_npc_2132','剧情角色一览#炎礼；后续公开名已核为炎礼，名录应纠正'),
}
extraops={'帕特里奇昂·波佐':'信仰搅拌机','爱布拉娜':'死芒','西蒙娜（雪绒）':'寒檀'}
blocked={
'科西嘉一世':'本批资料未核实名下个人立绘；不拿现实人物或另外的泰拉角色代替。',
'贝加尔大公':'本批资料未核实名下个人立绘；不使用通用贵族或内卫冒称。',
'鲍里斯侯爵':'本批资料未核实个人立绘。',
'弗雷德里克三世':'本批资料未核实个人立绘。',
'沃尔纳·霍赫贝格':'PRTS剧情角色一览列为沃尔纳·冯·霍赫贝格并明确暂无立绘；若将来新增才绑定。',
'西里尔·临光':'没有核对过的专属立绘；切勿拿玛嘉烈或玛恩纳头像。',
'赤冬的姑母/主上（未核姓名）':'真实姓名和专属立绘均未确认，暂挂未知身份。',
'杜林相关地方技术人员（先核姓名）':'未确认特定人物。不能因为杜林是种族就使用干员杜林头像。',
}
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
 f1=ex.submit(raw,'模块:GetNpcKeyData');f2=ex.submit(raw,'微件:Data_Char')
 mapping=f1.result(); image_data=f2.result()
mp=collections.defaultdict(set)
for l in mapping.splitlines():
 if l.lstrip().startswith('--'):continue
 m=re.search(r'\["([^"]+)"\]\s*=\s*"([^"]+)"',l)
 if m:mp[m.group(1)].update(m.group(2).split(','))
aindex={}
for l in image_data.splitlines():
 if ',' not in l:continue
 k,url=l.split(',',1);url=url.strip()
 if url.startswith('https://media.prts.wiki/') and url.endswith('.png'):aindex[k.lower()]=(k,url)
def picopts(prefix):
 p=prefix.lower()
 if p in ('doctor',):return []
 prefixes=[p]
 if p.startswith('char_'):
  prefixes+=['avg_'+p[5:], 'avgnew_'+p[5:]]
 def match(k):
  return any(re.match(re.escape(q)+r'(?:$|[_-])',k) for q in prefixes)
 # prioritize first neutral/default variant and avoid costumes or speculative art
 def rank(k):
  d=next((k[len(q):] for q in prefixes if k.startswith(q)),k)
  pref={'':0,'_1':1,'_1-1$1':2,'_1$1':3,'_1-1':4,'_1-1$2':5,'_1$2':6}
  return (pref.get(d,100), len(d),k)
 keys=sorted((k for k in aindex if match(k) and 'summer' not in k and 'skin' not in k),key=rank)
 # one per exact source family, two max across alternates; applicant chooses era based original scene
 return [aindex[k] for k in keys[:1]]
prepared=[]
for i,row in enumerate(roster,1):
 n=row['姓名']
 variants=list(dict.fromkeys([n,*[v for v in re.split('[（）/]',n) if v],alias.get(n,'')]))
 if n=='西蒙娜（雪绒）':
  variants=[n,'西蒙娜','寒檀'] # crucial: 雪绒 is a different person, exclude
 if n=='当朝真龙（姓名未核）':variants=['炎礼','真龙']
 if n in extraops:variants.append(extraops[n])
 namedmatches=[v for v in variants if v in mp]
 ids=sorted(set().union(*(mp[v] for v in namedmatches))) if namedmatches else []
 if n in manual and manual[n][0] not in ids:ids.insert(0,manual[n][0])
 opmatches=list(dict.fromkeys(v for v in variants if v in ops))
 if n in blocked:
  ids=[];opmatches=[]
 # never use same-name general avatar or later playable form without approval
 prepared.append((i,row,ids,opmatches,namedmatches))
opnames=sorted({o for _,_,_,oo,_ in prepared for o in oo})
def query_titles(titles):
 q={'action':'query','format':'json','prop':'imageinfo','iiprop':'url|size','titles':'|'.join(titles),'redirects':1}
 data=json.loads(fetch(BASE+'api.php?'+urllib.parse.urlencode(q)))
 rr={}
 for _,p in data.get('query',{}).get('pages',{}).items():
  if 'imageinfo' in p:
   ii=p['imageinfo'][0];rr[p['title'].replace('_',' ')]=dict(url=ii['url'],width=ii.get('width'),height=ii.get('height'),size=ii.get('size'),descriptionurl=ii.get('descriptionurl'))
 return rr
wanted=[('文件:头像 '+n+'.png') for n in opnames]+[('文件:半身像 '+n+' 1.png') for n in opnames]+[('文件:立绘 '+n+' 1.png') for n in opnames]
imeta={}
# modest sequential calls to official community API, metadata only
for j in range(0,len(wanted),35):
 imeta.update(query_titles(wanted[j:j+35]))
out=[]
for idx,row,ids,opnames,names in prepared:
 n=row['姓名']; pics=[]; seen=set()
 for k in ids:
  for fn,url in picopts(k):
   if url in seen:continue
   seen.add(url)
   pics.append(dict(type='story_sprite',key=fn,sourceKey=k,url=url,sourceFilePage=page('文件:'+urllib.parse.unquote(url.split('/')[-1])),evidence='PRTS Data_Char exact present metadata; not image visually inspected'))
 profiles=[]
 for op in opnames:
  profile={'name':op,'charID':ops[op],'page':page(op),'assets':[]}
  for tp,fn in [('avatar','文件:头像 '+op+'.png'),('bust','文件:半身像 '+op+' 1.png'),('full_art','文件:立绘 '+op+' 1.png')]:
   if fn in imeta:
    ii=imeta[fn]
    profile['assets'].append(dict(type=tp,file=fn,sourceFilePage=ii.get('descriptionurl'),url=ii['url'],width=ii['width'],height=ii['height'],size=ii['size'],evidence='PRTS imageinfo exact title metadata'))
  profiles.append(profile)
 available=bool(pics) or any(p['assets'] for p in profiles)
 condition=row['条件']
 canonical='炎礼' if n=='当朝真龙（姓名未核）' else '西蒙娜（寒檀）' if n=='西蒙娜（雪绒）' else '沃尔纳·冯·霍赫贝格' if n=='沃尔纳·霍赫贝格' else n
 notes=blocked.get(n,'')
 if n in manual:notes=manual[n][1]
 if n=='西蒙娜（雪绒）':notes='纠正旧名：西蒙娜对应寒檀（PRTS原名→立绘及干员档案），雪绒是另一个人，严禁绑定雪绒。'
 if n=='帕特里奇昂·波佐':notes='教宗骑士与干员信仰搅拌机身份一致，干员立绘可能为后期形象；按日期审核。'
 if n=='爱布拉娜':notes='死芒与爱布拉娜同一人物；以原任职日期及该剧情时代形象为准。'
 if n=='特蕾西娅':notes='1094既有死亡，不等于魔王干员可以作为真实特蕾西娅任职；用剧情立绘，历史分支另行处理。'
 if n=='马克·麦克斯':notes='总统本人为非普通人形象；必须核当前真身，勿用杰克逊或普通人像。'
 if n=='科西切':notes='原科西切贵族形像与黑蛇附身塔露拉的形象分离，不共用头像。'
 if n=='西里尔·临光':notes=blocked[n]
 if n=='博士':notes='不创造所谓官方脸，使用已公开遮面或相符剧情形象；不要猜性别。'
 era='不可自动进入任一剧本；以原著身份、出生/生存、阵营、职位授权和图像对应剧情年代校核'
 if 'H' in condition:era+='；1029仅为原名册历史候选，不证明任职年龄或现成视觉版本'
 if any(k in condition for k in ['M','C','L']):era+='；1096需核存活、法定职位与后续剧情时间，不强制加入'
 if 'L' in condition:era+='；已离世/后续年份人物或形象默认不启用'
 rowout=dict(candidate_id=f'P{idx:03d}',nation=row['阵营'],rosterName=n,canonicalName=canonical,role=row['建议职位/作用域'],roleIdentityClue=row['身份线索（原著概括）'],rosterCondition=condition,verifiedNamedAliases=names,npcPrefixes=ids,storySprites=pics,operatorProfiles=profiles,sourceCharacterIndex=page('剧情角色一览'),sourceIdentityModule=page('模块:GetNpcKeyData'),sourceImageIndex=page('微件:Data_Char'),
  visualStatus= 'SOURCE_LINKED_UNREVIEWED' if available else 'NO_VERIFIED_PORTRAIT',
  visualNote=notes or ('在公开剧情/干员元数据中找到原作图像候选；不表示已逐张目检。' if available else '由所查公开源暂未核实到个人图像。'),
  rightsStatus='REFERENCE_ONLY_UNVERIFIED_REUSE',integrate=False,actualImageDownloaded=False,eraGate=era,defaultFallback='original_generic_unidentified_role_silhouette; do not claim canon or reuse another person')
 out.append(rowout)
# Distinguish art coverage per original row, not hypothetical role count.
assert len(out)==121
assert all(not r['integrate'] and not r['actualImageDownloaded'] for r in out)
summary={'count':len(out),'withNamedArtURL':sum(r['visualStatus']=='SOURCE_LINKED_UNREVIEWED' for r in out),'unresolved':sum(r['visualStatus']!='SOURCE_LINKED_UNREVIEWED' for r in out),
 'actualStorySpriteLinks':sum(len(r['storySprites']) for r in out),'operatorProfiles':sum(len(r['operatorProfiles']) for r in out),'operatorFiles':sum(len(p['assets']) for r in out for p in r['operatorProfiles']),'allImagesAreReferenceOnly':True,'actualImagesDownloaded':0,'sources':[page('剧情角色一览'),page('模块:GetNpcKeyData'),page('微件:Data_Char'),BASE+'api.php (imageinfo exact-title metadata)']}
(OUT/'portrait_manifest.json').write_text(json.dumps({'schema':'TERRA-PORTRAIT-REFERENCE-V1','summary':summary,'records':out},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
fields=['candidate_id','nation','rosterName','canonicalName','role','rosterCondition','visualStatus','firstStoryImage','operatorAvatar','operatorFullArt','visualNote','eraGate','rightsStatus','integrate']
with open(OUT/'portrait_manifest.tsv','w',encoding='utf-8-sig',newline='') as f:
 w=csv.DictWriter(f,fieldnames=fields,delimiter='\t');w.writeheader()
 for r in out:
  def opimg(t):return next((a['url'] for p in r['operatorProfiles'] for a in p['assets'] if a['type']==t),'')
  w.writerow({**{k:r[k] for k in fields if k in r},'firstStoryImage':r['storySprites'][0]['url'] if r['storySprites'] else '', 'operatorAvatar':opimg('avatar'),'operatorFullArt':opimg('full_art')})
print(json.dumps(summary,ensure_ascii=False))
for r in out:
 if r['visualStatus']!='SOURCE_LINKED_UNREVIEWED':print('GAP',r['rosterName'],r['visualNote'])
# Browseable links; no external image requests until a user clicks.
def esc(x):return html.escape(str(x),quote=True)
rows=[]
for r in out:
 links=[]
 for p in r['operatorProfiles']:
  links.append(f'<a href="{esc(p["page"])}" target="_blank" rel="noopener">{esc(p["name"])}资料</a>')
  for a in p['assets']:
   links.append(f'<a href="{esc(a["url"])}" target="_blank" rel="noopener">{esc({"avatar":"头像","bust":"半身","full_art":"完整立绘"}[a["type"]])}</a>')
 for a in r['storySprites']:
  links.append(f'<a href="{esc(a["url"])}" target="_blank" rel="noopener">剧情 {esc(a["key"])}</a>')
 rows.append(f'<tr data-nation="{esc(r["nation"])}"><td>{esc(r["candidate_id"])}</td><td>{esc(r["nation"])}</td><td>{esc(r["canonicalName"])}<br><small>{esc(r["role"])}</small></td><td>{" · ".join(links) or "暂无确认的个人图像"}</td><td>{esc(r["visualNote"])}</td></tr>')
doc='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>泰拉：帝国时代｜人物美术参考目录</title><style>body{font:16px/1.5 system-ui,sans-serif;color:#233445;background:#f0f5f7;margin:16px}h1{font-size:24px}header{background:white;padding:16px;border-left:6px solid #186c85}table{width:100%;border-collapse:collapse;margin-top:16px;background:white}td,th{border:1px solid #bacbd2;padding:9px;text-align:left;vertical-align:top}a{color:#13637b;display:inline-block;margin:2px 3px}input,select{padding:8px;margin:8px 4px;max-width:95%}small{color:#61727c}</style><header><h1>泰拉：帝国时代｜人物美术参考目录</h1><p>原名册121项；图像元数据链接 '+str(summary['withNamedArtURL'])+'项，未确认 '+str(summary['unresolved'])+'项。无实时图片请求，点击链接才打开原站。所有原作美术仅参考；没有许可不得发行，所有角色与肖像均须按真实时期授权后才启用。</p><input id="q" placeholder="搜索角色或职务" oninput="filter()"><select id="nation" onchange="filter()"><option value="">所有阵营</option>'+''.join('<option>'+esc(v)+'</option>' for v in sorted({r['nation'] for r in out}))+'</select><span id="count"></span></header><table><thead><tr><th>ID</th><th>阵营</th><th>名称 / 建议职位</th><th>来源链接</th><th>审核事项</th></tr></thead><tbody>'+''.join(rows)+'</tbody></table><script>function filter(){let q=document.querySelector("#q").value;let n=document.querySelector("#nation").value;let c=0;for(let r of document.querySelectorAll("tbody tr")){let yes=r.textContent.includes(q)&&(!n||r.dataset.nation===n);r.hidden=!yes;if(yes)c++}document.querySelector("#count").textContent=c+" 项";}filter()</script></html>'
(OUT/'portrait_index.html').write_text(doc,encoding='utf-8')

