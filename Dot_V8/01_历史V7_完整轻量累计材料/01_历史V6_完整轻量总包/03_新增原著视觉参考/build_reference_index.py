"""Build V6 reference-only manifest from previously captured public indexes.
Index evidence, not live availability, image identity, or reuse authorization.
Can regenerate on this workstation; portable JSON and TSV require no source files.
"""
import json,csv
from pathlib import Path
from urllib.parse import quote
ROOT=Path(__file__).parent
B=ROOT.parents[1]/'terra_visuals'
idx={x['name'].lower():x for x in json.load(open(B/'new_assets.json'))}
oldidx={Path(x).name.lower():Path(x).name for x in json.load(open(B/'gallerylist.json'))['backgrounds']}
old={x['sourceFilename'].lower() for x in json.load(open(B/'deliverable/visual_asset_manifest.json'))['assets']}
GROUPS={
"维多利亚/工业民政":"27_g13_lightinduarea_indoor 27_g2_inexport 27_g15_customs 32_g4_ordnancefactory 32_g5_ordnancefactory_ex 32_g6_controltower_street 32_g7_controltower 32_g3_school_indoor 55_g4_victoriaconferencehall 55_g7_repairedlentiavenue 55_g8_siegeoffice 80_g1_resettlementhouse 80_g13_rebuildingarea",
"炎国/国政农业":"25_g06_mountainroad_d 25_g09_teahouse 35_g5_swordcastingworkshop 35_g15_supermarket 35_g9_yumensuburb 47_g3_fieldpath 47_g4_factory_outside 47_g5_factory_inside 47_g6_civilengineermasteroffice 47_g11_shuresearchoffice 47_g13_pollutedfield 58_g2_downtownarea 58_g8_baizaoacademy 58_g9_dalitemple 70_g2_tjlibrary 70_g4_tjdiscussionroom",
"乌萨斯/城市工业":"66_g2_farnorthgovernment 66_g3_miningarea 66_g4_miningarea_polluted 66_g5_deepmine 66_g10_instituteinterior 66_g13_reunionfarm 72_g1_sjbstreet_d 72_g10_hallway 72_g11_schoolway 72_g13_nobleroom 73_g1_exurbstreet_d 73_g5_megastructure 73_g7_newinstitutelaboratory 73_g8_reactor 73_g16_illegalclinics 79_g5_smeltingfac 79_g9_gardensqu_d 79_g17_road_d",
"莱塔尼亚":"28_g4_embassy 28_g9_auditorium 44_g3_ludwigsuniv_outside 44_g7_ludwigsuniv_inside 44_g6_towerterrace 44_g8_towersquare",
"谢拉格":"24_g10_manorhouse 24_g1_snowyforest 24_g12_mountpath 45_g1_kjeragtrainstation 45_g2_trainwalkway 45_g3_traincarriage 45_g6_lakescenery_d 45_g11_karlanheadquarters 67_g2_rhineobservatory_o 67_g3_rhineobservatory_i 67_g13_observationpoint 67_g14_miningarea",
"哥伦比亚":"38_g1_rhinemeetingroom 38_g2_colombiaoffice 38_g5_rhinelab_indoor 38_g10_ecolab 38_g14_energywell 42_g1_mine 42_g4_bank 42_g9_modernoffice 62_g7_mobileplotstreet_d 62_g9_outsidestudio_d 68_g1_groundparkstreet_d 68_g3_highelevatorplaza 68_g4_floatingplatform 68_g5_floatingstation 68_g6_floatinglabmodule",
"拉特兰":"26_g12_laterano_office 26_g7_laterano_ward 26_g8_laterano_dwelling 61_g1_nurserytemplesquare 61_g7_pcsserverroom 77_g3_schoolgate 77_g4_classroom",
"叙拉古":"33_g3_srccourt 33_g4_srctheater 33_g9_conferencehall 56_g3_newvolsiniialley_d 56_g8_governmentoffice_d 56_g11_newvolsiniipier 56_g12_saluzzowinery",
"伊比利亚":"27_g19_lighthouse_front 27_g20_lighthouse_core 57_g1_saltdesert_d 57_g9_community_d 74_g3_seasidest_d 74_g5_gdsquare_d 74_g8_shipatelier",
"阿戈尔":"51_g3_beaconctrlroom 51_g7_consuloffice 51_g8_oldinstitute 74_g10_underseacorr 74_g12_underseahall_d",
"雷姆必拓":"46_g1_transporter 46_g2_rmbttransporter 46_g4_rmbtwild_d 76_g1_wildhighway_d 76_g8_dtturban_d 76_g15_dttsuburb_d",
"卡兹戴尔":"49_g5_furnaceplatform 49_g7_councilchamber 52_mini01_katzdalesquare_d 52_mini03_sarkazfurnace 49_g6_babeloffice",
"萨尔贡":"53_g10_grandbazaar_d 53_g12_gemexchange 53_g4_ctizengarden 53_g5_museum 75_mini01_plantation",
"米诺斯":"69_g2_pasture 69_g5_athenusalley 69_g7_firsttemple 69_g8_templetheater",
"东国":"64_g3_jindaalley 64_g9_higashigarden_d 64_g14_mifuneoffice 64_g16_jindadike 63_mini01_market 63_mini03_privateschool",
"玻利瓦尔":"48_g8_slums 48_g5_galleries 48_g12_privatebeach",
"汐斯塔":"41_g5_siestaunbuiltland_d 41_g7_siestahightechtouristzone 41_g8_siestavolcanomuseum_inside 41_g11_volcanomountainside",
"萨米":"40_g1_blackforest 40_g2_glacier 40_g6_mountaincave 30_g9_collapsedtunnel",
"通用":"bg_infirmary bg_labcorridor bg_labentrance bg_school bg_schoolyard bg_storehouse bg_warehouse bg_motorroom bg_motorway bg_bridge bg_canteen bg_aircraft bg_corridor",
"卡西米尔候选":"bg_arena_2 bg_sportsbar bg_nearllivingroom",
"高卢通用历史风格（非原著实景）":"bg_manorgarden bg_manorgate bg_manorindoor"
}
rows=[]; seen=set(); missing=[]; skipped=[]
for group,names in GROUPS.items():
 for stem in names.split():
  key=(stem+'.png').lower()
  if key in old or key in seen:
   skipped.append(key); continue
  if key in idx:
   q=idx[key]; name=q['name']; src=q['html_url']; raw=q['download_url']; size=q['size']; sha=q['sha']; ev='github_public_index_metadata'
  elif key in oldidx:
   name=oldidx[key]; raw='https://raw.githubusercontent.com/Aceship/Arknight-Images/main/avg/backgrounds/'+quote(name); src='https://github.com/Aceship/Arknight-Images/blob/main/avg/backgrounds/'+quote(name); size=None; sha=None; ev='aceship_public_gallery_index'
  else:
   missing.append(key); continue
  seen.add(key)
  rows.append(dict(referenceId=f'V6-REF-{len(rows)+1:03}',group=group,filename=name,sourcePage=src,imageURL=raw,sizeBytes=size,gitBlobSHA=sha,evidence=ev,rights='REFERENCE_ONLY_UNVERIFIED_REUSE',identity='FILENAME_PROVISIONAL',artist='未核实；原作资产权利归原权利人',actualFileAvailable=False,integrate=False,cityId=None,era='待审核1029/1096；仅参考，不自动绑定'))
assert all(x['filename'].lower() not in old for x in rows)
assert len({x['filename'].lower() for x in rows})==len(rows)
assert not missing,missing
doc={'schemaVersion':1,'status':'REFERENCE_ONLY; 依据公开索引筛选，未逐图目视/未逐URL实时重新下载/未经授权集成','count':len(rows),'old88Overlap':0,'groups':len({r['group'] for r in rows}),'records':rows}
(ROOT/'reference_assets.json').write_text(json.dumps(doc,ensure_ascii=False,indent=2))
with (ROOT/'reference_assets.tsv').open('w',newline='',encoding='utf-8-sig') as f:
 w=csv.DictWriter(f,fieldnames=list(rows[0]),delimiter='\t');w.writeheader();w.writerows(rows)
print(len(rows), 'references',len(seen),'unique',len(skipped),'skipped',sum(r['evidence']=='github_public_index_metadata' for r in rows),'API records')
# Simple offline link finder; thumbnails are not loaded automatically.
import html
trs=[]
for r in rows:
 trs.append(f'<tr data-group="{html.escape(r["group"],quote=True)}"><td>{r["referenceId"]}</td><td>{html.escape(r["group"])}</td><td><a target="_blank" rel="noopener noreferrer" href="{html.escape(r["imageURL"],quote=True)}">{html.escape(r["filename"])}</a></td><td><a target="_blank" rel="noopener noreferrer" href="{html.escape(r["sourcePage"],quote=True)}">来源</a></td></tr>')
opts=''.join(f'<option>{html.escape(g)}</option>' for g in GROUPS)
page='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>V6 美术参考索引</title><style>body{font:15px system-ui,sans-serif;background:#e8f3f7;color:#172f3c;padding:18px}header{background:#172f3c;color:white;padding:14px}h1{font-size:23px}input,select{font:inherit;padding:9px;margin:8px 0;max-width:100%}table{width:100%;border-collapse:collapse;background:white}td,th{border:1px solid #bdd3dd;padding:7px;text-align:left;overflow-wrap:anywhere}a{color:#006d82}small{color:#526b78}td:first-child{font-size:11px}@media(max-width:550px){body{padding:6px}td{padding:4px;font-size:12px}}</style><header><h1>泰拉：帝国时代 / 美术参考索引</h1><p>仅参考。链接点开后查看源图，不进行后台自动加载；国别是候选分类，不代表原著认定。</p></header><input id="q" placeholder="搜索文件名或场景"><select id="g"><option value="">所有分组</option>'''+opts+'''</select><p id="n"></p><table><thead><tr><th>ID</th><th>候选分类</th><th>打开原图链接</th><th>源文件页</th></tr></thead><tbody>'''+''.join(trs)+'''</tbody></table><p>图像权利属于权利人，未经许可不得作为发行素材；未逐图检查，不保证所有链接当前可打开。</p><script>const q=document.querySelector("#q"),g=document.querySelector("#g"),rows=[...document.querySelectorAll("tbody tr")];function filter(){let n=0;rows.forEach(r=>{r.hidden=Boolean((g.value&&r.dataset.group!==g.value)||!r.textContent.toLowerCase().includes(q.value.toLowerCase()));if(!r.hidden)n++});document.querySelector("#n").textContent="显示 "+n+" / "+rows.length+" 个参考项"}q.addEventListener("input",filter);g.addEventListener("change",filter);filter()</script></html>'''
(ROOT/'reference_gallery.html').write_text(page)
