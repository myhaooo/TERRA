import zipfile,json,csv,io,collections,hashlib,random,statistics,re
from pathlib import Path
root=Path('lore_cities_v2')
z=zipfile.ZipFile('大地与冠冕_V7_含总指令.zip')
def read(s):return json.loads(z.read(next(x for x in z.namelist() if x.endswith(s))))
internal=list(csv.DictReader(io.StringIO(z.read(next(n for n in z.namelist() if n.endswith('names_internal.csv'))).decode('utf-8-sig'))))
nmap={(r['map'],r['id']):r for r in internal}
old=[r.split('|') for r in Path('lore_cities_20261227/catalog.tsv').read_text().splitlines()]
new=[r.split('|') for r in (root/'additional.tsv').read_text().splitlines()]
places={y:read(f'/cities_{y}.json') for y in [1029,1096]}
allrows=[dict(x,year=y) for y,arr in places.items() for x in arr]
nkey=lambda x: nmap[(str(x['year']),x['id'])]
orig_categories={'设定原名','名称简写','地图代称'}
old_origin={x['name'] for x in allrows}
# Source name data only. Avoid candidates colliding with any known display name.
known=set(old_origin)
for r in old:
 for group in r[3].split('、'):known.update(group.split('/'))
for r in new:
 known.add(r[2].split('（')[0])
codes={'GAU':'高卢','LEI':'莱塔尼亚','URS':'乌萨斯','VIC':'维多利亚','YEN':'炎','HIG':'东','COL':'哥伦比亚','BOL':'玻利瓦尔','SIR':'叙拉古','KAZ':'卡西米尔','MIN':'米诺斯','SAR':'萨尔贡','SAM':'萨米','KJE':'谢拉格','RIM':'雷姆必拓','IBR':'伊比利亚','KZD':'卡兹戴尔','LAT':'拉特兰','SIE':'汐斯塔'}
# Original name candidates, phonology-inspired rather than copies of real cities.
# Word elements are invented or generic; do not claim linguistic etymology or official city names.
# f woodland, h hill, m mountain, i snow, d desert, w wetlands, . plain, other
lex={
'GAU':('阿维 贝洛 瑟兰 弗洛 玛维 莱昂特 维罗 赫兰 科尔维 洛讷 塞尔诺 朗维 奥尔桑 罗缇 艾勒 芙蕾 德沃 艾洛 兰瑟 卡洛', '维耶 蒙特 瓦尔 赛涅 布朗 涅尔 朗 维尔 贝勒', {'f':'布瓦 林奈 森维','h':'蒙特 洛坡 岩讷','m':'蒙特 岩涅 高尔','i':'雪维 冬讷','d':'萨布尔 旱维'}),
'LEI':('艾岑 洛温 维尔 施泰尔 格伦 奥瑟 赫恩 菲恩 诺岑 罗斯特 赫尔姆 林恩 柯伦 施林 莱恩 格劳德 沃森 纳赫 维森 菲尔', '海姆 贝格 塔尔 弗尔特 布伦 坎 施塔特 费尔德 林登', {'f':'瓦尔德 海姆 林登','h':'贝格 赫赫 施泰因','m':'费尔斯 贝格 施泰因','i':'弗罗斯特 海姆','d':'杜尔 费尔德'}),
'URS':('瓦列 沃洛 瑟维 扎洛 布林 维罗 卡尔多 诺瓦希 维尔霍 科斯 埃尔多 苏维 维特罗 亚尔诺 洛赞 奥瑞 沃尔恰 斯维多 佩雷 斯诺', '格勒 诺沃 斯克 维奇 罗夫 斯塔 沃德 别尔 维诺', {'f':'列斯 林诺 沃尔','h':'格勒 斯克 诺维','m':'戈尔 卡缅 格勒','i':'谢韦尔 莫拉 斯诺','d':'苏霍 罗夫'}),
'VIC':('艾尔登 灰榭 温布洛 哈勒维 奥德维 布莱顿特 罗文 维克尔 塞德林 诺思维 克莱温 赫洛林 阿什维 艾伦沃 弗恩 维斯特 梅洛 古德林 塔彭 莱斯温', '顿 布鲁克 维尔 福德 里 奇 洛克 赫斯特 威克', {'f':'伍德 赫斯特 格罗夫','h':'里奇 赫斯特 维克','m':'海茨 里奇 洛克','i':'弗罗斯特 伍德','d':'希斯 顿'}),
'YEN':('云岫 霁川 承岳 新澜 临漪 澄溪 长晏 栖霞 玄渚 松泠 鹤原 鸣柯 望舒 渟州 琅溪 照川 抚宁 含章 泽安 溪亭 崇岫 启明 曜川 岚渚', '城 府 州 镇 县 渡 关 浦 庄', {'f':'州 镇 村 林县','h':'城 镇 府','m':'关 城 山镇','i':'城 镇 府','d':'关 驿 城','w':'渡 浦 泽镇'}),
'HIG':('久澄 雾泽 月见 翠谷 葛见 森岬 朝川 青濑 霞守 鹿泉 夕凪 夏泊 白羽 雪守 鹿峰 枫坂 藤渡', '町 城 川 村 坂 泊 台 湊', {'f':'森 村 町','h':'坂 城 台','m':'峠 城 町','i':'町 村 城','d':'町 村 城'}),
'COL':('灰松 铜溪 星桥 赫温 远林 塞维 河湾 褐谷 银杉 艾拉斯 乔维 蓝崖 诺特 迪沃 朗维 希林 凯普 尤尔 柏岸 克罗林', '镇 城 福尔斯 溪 谷 维尔 港 台 原', {'f':'镇 维尔 林城','h':'谷 城 台','m':'峡 峰镇 高城','i':'镇 城 维尔','d':'荒原镇 谷 镇'}),
'BOL':('萨维 奥罗 贝纳 拉维 科林达 索尔维 阿玛尔 罗萨维 姆拉 塞雷 纳维亚 瓦伦索 卡西拉 塔维洛 维罗萨','拉 拉斯托 科拉 维亚 波尔托 德尔诺 格兰多 纳尔', {'f':'维亚 塞尔瓦 罗萨','h':'蒙特 维亚 拉','m':'塞拉 维亚','i':'维亚 拉','d':'塞科 索尔'}),
'SIR':('瓦莱 奥尔维 塞雷 阿维安 罗塞 富拉 诺维 塔利 贝洛 维图 科莱 安德罗 卡维 阿洛拉 费拉 洛伦萨','尼 亚 蒙泰 诺 拉 塞托 维亚 蒂亚 城', {'f':'塞尔瓦 蒂亚 尔诺','h':'蒙泰 塔 维亚','m':'蒙泰 诺 城','i':'拉 尼','d':'维亚 诺'}),
'KAZ':('布罗 维斯塔 佐维 克罗 茨维 奥谢林 斯特罗 伊尔诺 波拉维 米尔维 萨维 维洛泽','维采 斯科 维克 斯克 维诺 扎 泽 尼克', {'f':'列斯 维克 维诺','h':'维采 斯科 维克','m':'戈拉 斯科','i':'维诺 维克','d':'斯科 泽'}),
'MIN':('奥莱 纳希 埃拉 提洛 柯拉 塞弥 阿里奥 赫拉维 米洛 卡利 费洛 洛弥','波利斯 尼亚 代蒙 诺斯 利亚 斯提斯 罗斯', {'f':'尼亚 利亚','h':'波利斯 罗斯','m':'罗斯 代蒙 波利斯','i':'利亚 尼亚','d':'诺斯 代蒙'}),
'SAR':('哈扎 赛穆 塔兰 卡米尔 沙维 纳希 巴尔图 达拉 米尔萨 阿扎拉 卡桑 拉希姆 菲鲁 艾扎 赛拉','阿巴德 哈玛 迪尔 拉德 纳姆 萨尔 图姆', {'f':'尔哈 绿荫寨 纳希姆','h':'萨尔 迪尔 纳姆','m':'迪尔 达尔 塔哈','i':'萨尔 纳姆','d':'阿巴德 塔姆 泉镇'}),
'SAM':('阿拉赫 塔维 诺阿尔 维尔卡 赫瓦 赛奥 蒂尔 恩瓦','维达 乔克 莫特 弗达 雅尔', {'f':'维达 乔克','h':'雅尔 莫特','m':'雅尔 菲达','i':'维达 弗达','d':'乔克 莫特'}),
'KJE':('索尔维 艾斯塔 伊尔纳 维克林 洛塔 艾文 格林哈尔','谷 庄 斯维克 霍尔姆 达尔', {'f':'谷 庄 达尔','h':'谷 庄 达尔','m':'谷 庄 达尔','i':'谷 庄 斯维克'}),
'RIM':('赤砂 灰铁 铜钉 蓝矿 白砾 红桉 乌铸 鹅卵 石锚 银锤 铃木 斑岩 胡萝 铁砂 铁扣 风铃','镇 屯 坳 矿镇 城 工区 站', {'f':'镇 屯 坳','h':'矿镇 镇 屯','m':'矿镇 坳 屯','i':'镇 屯','d':'矿镇 坳 站'}),
'IBR':('维洛萨 阿尔维 洛萨 塞维亚尔 雷维斯 纳维拉 圣阿维 卡西洛 塔维 佩纳林 卡洛维 露梅拉 塞洛斯','安达 维拉 塞罗 维多 港 索拉 雷斯', {'f':'维拉 雷斯 安达','h':'塞罗 维拉 雷斯','m':'塞罗 维多','i':'维拉 雷斯','d':'索拉 安达'}),
'KZD':('塔尔维 诺拉 拉哈 萨雷 克拉希 苏塔 赫维 莱尔','营 地 镇 维尔 赫姆 营地', {'f':'镇 营 营地','h':'营 维尔 镇','m':'营 镇 赫姆','i':'营 地 镇','d':'营 营地 镇'}),
'LAT':('圣艾利 圣洛维 圣奥兰 圣赫米 圣维拉 圣莫洛','村 祷院 镇 堂镇', {'f':'村 堂镇 镇','h':'镇 村','m':'祷院 镇','i':'镇 村','d':'村 镇'}),
'SIE':('晴汐 蓝湾 椰风 晨浪 夕礁 白砂','镇 海湾 村', {'f':'镇 村 海湾','h':'镇 村','d':'村 镇'})
}
# map claim bounds & median, only describe V7 current sectors, not canon
bounds={}
grids={}
for y in (1029,1096):
 g=read(f'/{y}/grid.json');grids[y]=g
 c=collections.defaultdict(list)
 for j,s in enumerate(g['claims']):
  for i,a in enumerate(s):
   if a!=' ':c[g['codes'][ord(a)-65]].append((i,j))
 for k,v in c.items():
  xs=[x for x,_ in v];ys=[q for _,q in v];bounds[(y,k)]=(min(xs),max(xs),min(ys),max(ys),statistics.mean(xs),statistics.mean(ys))
def sector(x):
 a,b,c,d,*_=bounds[(x['year'],x['region'])]
 nx=(x['col']-a)/max(1,b-a);ny=(x['row']-c)/max(1,d-c)
 return ('北' if ny<1/3 else '南' if ny>2/3 else '')+('西' if nx<1/3 else '东' if nx>2/3 else '') or '中部'
def pick_name(x):
 code=x['region']; seed=int(hashlib.sha256(x['placeId'].encode()).hexdigest()[:14],16)
 r=random.Random(seed);roots,suffix,terrain=lex[code]
 p=roots.split();s=terrain.get(x['terrain'],suffix).split();pool=[a+b for a in p for b in s if a!=b]+[a+b for a in p for b in suffix.split() if a!=b];r.shuffle(pool)
 # favor terrain-compatible if possible; randomized stable and then fallback
 primary=[a+b for a in p for b in s];r.shuffle(primary)
 for name in primary+pool:
  if name not in known and len(name)>2:
   known.add(name);return name
 # Long compound as fallback, no index or real city borrowing.
 for a in p:
  for b in p:
   for t in suffix.split():
    name=a+b[:2]+t
    if name not in known:known.add(name);return name
 raise Exception(code)
# If source identifies a name elsewhere in shared placeId, do not invent a different name.
groups=collections.defaultdict(list)
for x in allrows:groups[x['placeId']].append(x)
fiction={}
known_extra={'朴次茅斯':'Portsmouth','布里斯托':'Bristol'}
for key,arr in groups.items():
 arr.sort(key=lambda x:x['year'])
 if all(nkey(x)['basis'] not in orig_categories for x in arr) and not any(x['region']=='VIC' and x['name'] in known_extra for x in arr):
  fiction[key]=pick_name(arr[0])
# candidate for each node (including existing canon labels and pending review)
out=[]; counts=collections.Counter()
terrainmap={'.':'平原','f':'林地','h':'丘陵','m':'山地','i':'雪地','d':'荒漠','w':'湿地','c':'结晶区','p':'隘口'}
for x in sorted(allrows,key=lambda x:(x['year'],x['region'],x['id'])):
 n=nkey(x);basis=n['basis'];source=n['sourceName'];flag='';cand=x['name']
 if x['region']=='VIC' and x['name'] in known_extra:
  flag='新增英文证据：保留原名，中文/时代待核';cand=x['name']
 elif basis in orig_categories:
  if basis=='设定原名':
   flag='既有设定原名：再核类别/年代'
  else:
   flag='恢复依据名候选：原类型/时代需核'
   cand=source or x['name']
 elif x['placeId'] in fiction:
  flag='D原创备选（不属正典；可被原著新增名覆盖）'
  cand=fiction[x['placeId']]
 else:
  flag='跨时代同placeId有原著依据，先核再命名'
  for v in groups[x['placeId']]:
   k=nkey(v)
   if k['basis'] in orig_categories:
    cand=k['sourceName'] or v['name'];break
 counts[flag]+=1
 out.append((x['year'],codes[x['region']],x['id'],x['placeId'],x['name'],f'{x["col"]},{x["row"]}',sector(x),terrainmap.get(x['terrain'],x['terrain']),x['type'],str(x['population']),basis,source or '-',cand,flag))
p=Path('output/大地与冠冕_869城节点替换候选与地理位置_仅供审核.txt')
p.write_text('《大地与冠冕》V7 869个现有城市节点逐行替换候选（非修改脚本）\n1029=360、1096=509，共757个不同placeId，112个跨时代共享。所有坐标和国土方位均为V7现表，非原著坐标。方位按各国家现有国界包络三等分；国家细碎疆域下仅作粗筛。人口为原案模拟数值，非原著。原著已有名称优先，来源名是原包内部标注，不等于核实通过，需和主报告一起使用。D原创备选是为了不降869规模而构造的非官方命名候选，语音风格及地貌相关，可能偶然同名现实地点；未经人工检查、用户批准和实际工程审核不替换。跨时代同一个placeId共用原创名；已知历史更名除外；不得直接覆盖旧存档或调整人口、地点、资产与国界。不要在游戏内显示D或出处标签。\n\n分类统计：'+str(dict(counts))+'\n原创备选涉及'+str(len(fiction))+'个不同placeId。\n\n年份 | 国家 | 当前ID | placeId | V7显示名 | 现格点列,行 | 国内粗方位 | 现地形 | 当前类型 | 模拟人口 | 原V7依据类别 | 原V7依据名 | 候选名 | 审核状态\n'+'\n'.join(' | '.join(map(str,row)) for row in out)+'\n',encoding='utf-8')
assert len(out)==869 and len({(v[0],v[2]) for v in out})==869
assert len(set(fiction.values()))==len(fiction)
assert all(x[12] for x in out)
assert all(len({fiction[x['placeId']] for x in arr})==1 for key,arr in groups.items() if key in fiction)
print(len(out),len(fiction),counts,p.stat().st_size)
