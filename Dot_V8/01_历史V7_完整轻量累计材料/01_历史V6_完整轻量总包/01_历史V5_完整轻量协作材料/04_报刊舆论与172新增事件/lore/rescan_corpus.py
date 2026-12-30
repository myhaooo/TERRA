import zipfile,json,re,collections,pathlib,hashlib
root=pathlib.Path(__file__).resolve().parent
src=pathlib.Path('terra_lore_full/overview.zip')
topics={
'press_public_opinion':r'报社|报刊|报纸|记者|新闻|舆论|编者|主编|头版|发行量|杂志|广播电台|求真报|四城竞技报|中央新闻报|红酒报',
'budget_tax':r'税收|税务|税率|关税|财政|预算|欠款|债务|债券|补贴|拨款|赔偿|贷款',
'market_labor':r'物价|失业|工资|劳工|工人|工会|罢工|商会|工业|工厂|工坊|企业|合同|订单|经营|垄断',
'food_water':r'粮仓|粮食|粮价|灾粮|饥荒|食物|农田|农场|收成|供水|饮用水|地下水|水源|蓄水',
'governance':r'行政|议会|国会|自治|听证|委员会|总督|市长|乡绅|公爵|王酋|选帝侯|法令|政令|选举|官署|公证',
'public_health':r'感染者|矿石病|诊所|医疗|医院|抑制剂|病历|隔离|救治|公共卫生|救助|赈济',
'education_science':r'技校|教育|学费|学校|大学|师资|图书馆|科研|研究院|研究所|实验室|学术|技术',
'belonging_culture':r'文化|传统|习俗|节日|语言|身份|社群|流民|难民|移民|流散|故乡|身份登记|纪念碑',
'city_disaster':r'移动城|城市地块|城邦地块|迁城|接驳|避难所|天灾预警|灾巡|天灾信使|疏散|撤离|城市引擎|避灾',
'energy_infra':r'能源|供能|电力|供暖|发电|储能|铁路|驳接|港口|车站|货运|运输|道路|物流|仓库',
'diplomacy_trade':r'外交|条约|协约|通行证|商路|通商|贸易|禁运|国际|海关|边境|跨境|使节|协定',
'knowledge_uncertainty':r'传闻|谣言|流言|消息|失实|误报|证据|采访|调查报告|澄清|辟谣|登记|通告|通报',
}
countries={'URS':'乌萨斯','VIC':'维多利亚','LEI':'莱塔尼亚','GAU':'高卢','KAZ':'卡西米尔','YEN':'炎国|大炎|龙门|玉门','HIG':'东国','KZD':'卡兹戴尔','SIR':'叙拉古','LAT':'拉特兰','IBR':'伊比利亚','RIM':'雷姆必拓','SAR':'萨尔贡','MIN':'米诺斯','SIE':'汐斯塔','BOL':'玻利瓦尔','COL':'哥伦比亚','KJE':'谢拉格','SAM':'萨米'}
compiled={k:re.compile(v) for k,v in topics.items()};cpat={k:re.compile(v) for k,v in countries.items()}
files=[];cat=collections.Counter();groups=collections.defaultdict(set);files_hit=collections.Counter();occ=collections.Counter();country=collections.Counter();country_theme=collections.Counter();rank=collections.defaultdict(list);chars=0;exact_terms=collections.Counter()
with zipfile.ZipFile(src) as z:
 for p in z.namelist():
  if not p.endswith('.txt'):continue
  t=z.read(p).decode('utf-8-sig');parts=p.split('/');g=parts[2] if len(parts)>3 else parts[-1].split('_')[0];cat[parts[1]]+=1;groups[parts[1]].add(g);chars+=len(t)
  hits={k:len(v.findall(t)) for k,v in compiled.items()};hits={k:n for k,n in hits.items() if n}
  nations={k:len(v.findall(t)) for k,v in cpat.items()};nations={k:n for k,n in nations.items() if n}
  for k,n in hits.items():files_hit[k]+=1;occ[k]+=n
  for c,n in nations.items():
   country[c]+=1
   for k,h in hits.items():
    country_theme[c,k]+=1;rank[c,k].append((min(n,20)*min(h,25),p))
  for k in ['求真报','今日评论','基尔萨宁乡土报','乌萨斯军锋报','四城竞技报','中央新闻报','红酒报','真理报']:
   if k in t:exact_terms[k]+=1
  files.append({'path':p,'chars':len(t),'themes':hits,'nationMentions':nations})
d={'source':'https://github.com/HX0922/ark_story/releases/tag/26-11-27-15-06-12-14016618','sha256':hashlib.sha256(src.read_bytes()).hexdigest(),'filesScanned':len(files),'unicodeCharacters':chars,'categoryCounts':cat,'groupCounts':{k:len(v) for k,v in groups.items()},'themes':{k:{'files':files_hit[k],'occurrences':occ[k]} for k in topics},'countryMentionCounts':country,'countryThemeCooccurrence':{c:{k:country_theme[c,k] for k in topics} for c in countries},'publicationNamesExactFileMatches':exact_terms,'limitations':'机械逐文件复扫，不是逐字语义精读；同文件共现只是候选，不能证明国家制度、剧情正典或事件日期。原始语料截止2026-11-27，附表数据截至12月8日。'}
(root/'rescan_summary.json').write_text(json.dumps(d,ensure_ascii=False,indent=2))
(root/'rescan_candidate_index.json').write_text(json.dumps({c:{k:[{'score':s,'path':p} for s,p in sorted(rank[c,k],reverse=True)[:3]] for k in topics} for c in countries},ensure_ascii=False,indent=2))
print(json.dumps({k:v for k,v in d.items() if k not in ('countryThemeCooccurrence',)},ensure_ascii=False,indent=2))
