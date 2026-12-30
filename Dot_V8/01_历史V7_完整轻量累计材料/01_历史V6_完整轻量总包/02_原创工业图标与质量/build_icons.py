"""Original 24-grid icon family. No external images or trademarks."""
from pathlib import Path
import json, html, xml.etree.ElementTree as ET
from collections import Counter
ROOT=Path(__file__).parent
# id | label | domain | path geometry (each path is an original shape)
DATA = """
capital|首府|地图|M3 21V10l9-4 9 4v11ZM8 21v-7h8v7M12 6V2h6l-2 2 2 2h-6
city|城市|地图|M3 21V9h6V4h6v5h6v12ZM6 12v5m6-9v5m6-1v5
mobile-city|移动城市|地图|M3 16h18v3H3ZM5 16V7h5V4h6v12M18 8h2v8M5 21h4m6 0h4
village|聚落|地图|M3 21v-9l6-5 6 5v9ZM15 21h6v-9l-3-3-3 3M7 21v-5h4v5
factory|工业|经济|M3 21V10l6 4V9l6 5V4h4v17ZM6 17h3m3 0h3
research|科研|治理|M9 3h6M10 3v7L5 19v2h14v-2l-5-9V3M8 15h8m-6 3h4
port|港口|交通|M3 14h18l-3 5H6ZM12 3v11m0-10 6 6h-6M3 22h18
rail|铁路|交通|M6 3h12l2 3v10l-2 2H6l-2-2V6ZM4 11h16M8 18l-3 4m11-4 3 4M8 14h2m4 0h2
farm|农业|经济|M12 21V5M12 12C6 12 4 9 4 5c5 0 8 2 8 7M12 17c5 0 8-3 8-8-5 0-8 3-8 8
market|市场|经济|M3 9 6 4h12l3 5v3H3ZM5 12v9h14v-9M9 21v-6h6v6M3 9h18
medical|医疗|治理|M4 4h16v16H4ZM12 7v10m-5-5h10
administration|行政|治理|M3 9 12 4 21 9ZM4 21h16M6 12v6m4-6v6m4-6v6m4-6v6
culture|文化|治理|M4 7h16v14H4ZM8 7V3h8v4M8 11v6m4-6v6m4-6v6
logistics|物流|交通|M3 6h12v12H3ZM15 10h3l3 4v4h-6M5 18v3h4v-3m7 0v3h4v-3M6 10h6
warning|警报|状态|M12 3 22 21H2ZM12 9v5m0 3v1
info|信息|界面|M4 4h16v16H4ZM12 11v6m0-10v1
resource|资源|经济|M12 3 21 9l-3 12H6L3 9ZM12 3v18M3 9l9 5 9-5
heavy-industry|重工业|经济|M4 21V8h5v13m6 0V3h5v18M2 21h20M4 11h5m6-3h5M9 14l6-4
light-industry|轻工业|经济|M3 21V9h18v12ZM5 9V5h4v4m6 0V5h4v4M7 13h10m-10 4h10
energy|能源|经济|M13 2 5 13h6l-1 9 9-13h-6Z
originium|源石资源|经济|M10 21 5 9l4-6 5 5 2 13ZM14 13l4-7 4 4-3 11h-3M5 9l7 3 2-4m-2 4-2 9M1 15l3-5 4 11H2Z
water|供水|经济|M12 3s-7 9-7 13a7 7 0 0 0 14 0c0-4-7-13-7-13ZM8 17c0 2 2 3 4 3
grain|粮食|经济|M12 21V4m0 5-5-3m5 7-6-3m6 7-6-3m6-5 5-3m-5 7 6-3m-6 7 6-3
funds|财政|经济|M4 7h16v14H4ZM4 7 7 3h10l3 4M8 12h8m-6 4h4
trade|贸易|经济|M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4
warehouse|仓站|交通|M3 9 12 3 21 9v12H3ZM7 21v-9h10v9M7 15h10m-10 3h10
connection|能源接驳|交通|M4 6h6v12H4ZM14 6h6v12h-6M10 10h4m-4 4h4M7 3v3m10-3v3
route|迁城路线|交通|M3 5h5v5H3ZM16 14h5v5h-5M8 7h5l4 4v3M8 17h5m-10-4v6h5
bridge|跨区连接|交通|M3 18h18M4 7v11m16-11v11M4 10c4 10 12 10 16 0M8 14v4m8-4v4
road-closed|路网中断|状态|M4 6h16v12H4ZM4 10l4-4m0 12L20 6m-4 12 4-4M7 18v3m10-3v3
catastrophe|天灾|状态|M3 13 7 7h4l2-4 8 10H3ZM4 17h6m4 0h6m-12 4 2-2m4 2 2-2
forecast|预警|状态|M3 18h18M5 18a7 7 0 0 1 14 0M12 4v4M4 7l3 3m13-3-3 3M12 18l4-4
migration|迁移|交通|M3 5h10m-4-3 4 3-4 3M5 10h15v11H5ZM8 14h9m-9 3h9
population|人口|治理|M9 4h6v6H9ZM5 21v-6l3-3h8l3 3v6M3 9h2v4H3m16-4h2v4h-2
shelter|安置|治理|M3 11 12 4 21 11v10H3ZM6 18v-5m0 3h12v3M8 14h4v2m-6 2v3m12-5v5
stability|稳定度|治理|M12 3 21 7v10l-9 5-9-5V7ZM7 12l4 4 6-7
policy|国策|治理|M4 3h10l6 6v12H4ZM14 3v6h6M7 12h10m-10 4h7
diplomacy|外交|治理|M3 5h12v10H8l-4 4v-4H3ZM15 9h6v10h-4l-3 3v-3h-3v-4
science-slot|科研槽|治理|M3 4h18v16H3ZM7 8h4v4H7Zm6 0h4v4h-4M7 16h4m2 0h4
newspaper|报刊|信息|M4 3h16v17H4ZM7 6h10v4H7Zm0 7h4m2 0h4m-10 4h10
public-opinion|舆情|信息|M3 4h18v13H10l-5 4v-4H3ZM6 13l4-4 3 2 5-5
archive|战史与档案|信息|M3 8h18v13H3ZM2 3h20v5H2ZM9 12h6
clock|持续时间|界面|M4 4h16v16H4ZM12 7v5l4 2
save|存档|界面|M4 3h13l3 3v15H4ZM7 3v6h10V3M7 14h10v7
filter|筛选|界面|M3 4h18l-7 8v8l-4 1v-9Z
layers|图层|界面|M12 3 22 8 12 13 2 8ZM2 12l10 5 10-5M2 16l10 5 10-5
map-view|地图视图|界面|M3 6 9 3l6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15m6-12v15
location|位置|地图|M12 3a7 7 0 0 1 7 7c0 4-7 11-7 11S5 14 5 10a7 7 0 0 1 7-7ZM10 8h4v4h-4Z
selected|已选中|状态|M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M8 12l3 3 5-6
locked|暂不可用|状态|M5 10h14v11H5ZM8 10V6l4-3 4 3v4m-4 4v3
pending|待结算|状态|M6 3h12M6 21h12M7 3v5l5 4 5-4V3M7 21v-5l5-4 5 4v5
settled|已结算|状态|M3 4h18v16H3ZM7 12l3 3 7-7
"""
icons=[]
for line in DATA.strip().splitlines():
    ident, label, domain, d=line.split('|')
    icons.append(dict(id='ico-'+ident,label=label,domain=domain,d=d))
attrs='fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="bevel" stroke-linecap="square"'
def symbol(i):
    return f'<symbol id="{i["id"]}" viewBox="0 0 24 24" {attrs}><path d="{i["d"]}"/></symbol>'
sprite='<svg xmlns="http://www.w3.org/2000/svg" style="display:none">\n'+'\n'.join(map(symbol,icons))+'\n</svg>\n'
(ROOT/'terra_icons_v6.svg').write_text(sprite)
(ROOT/'icon_registry.json').write_text(json.dumps([{k:v for k,v in i.items() if k!='d'} for i in icons],ensure_ascii=False,indent=2))
legacy={'ico-'+s for s in 'capital city mobile-city village factory research port rail farm market medical administration culture logistics warning info resource'.split()}
assert legacy <= {i['id'] for i in icons}
assert len({i['id'] for i in icons})==len(icons)
assert len(ET.fromstring(sprite))==len(icons)
for i in icons:
    assert i['d'].startswith('M') and 'url(' not in i['d']
cards=''.join(f'<div class="sample"><svg aria-hidden="true"><use href="#{i["id"]}"/></svg><b>{html.escape(i["label"])}</b><small>{i["id"].removeprefix("ico-")}</small></div>' for i in icons)
preview='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>泰拉：帝国时代｜现代工业图标与界面</title><style>
:root{color-scheme:light;font-family:"Noto Sans CJK SC","Microsoft YaHei",sans-serif;color:#172f3c;background:#e8f3f7}
*{box-sizing:border-box}body{margin:0;padding:28px 24px}.sheet{max-width:1100px;margin:auto}header{background:#172f3c;color:#fff;padding:20px 24px;border-left:9px solid #007e95;display:flex;justify-content:space-between;align-items:end}h1{margin:0;font-size:27px;letter-spacing:1px}header p{margin:5px 0;color:#c7dce5;font:12px monospace}header small{letter-spacing:2px}.grid{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:7px;margin:14px 0}.sample{background:#fff;border:1px solid #bdd4dd;min-height:94px;text-align:center;padding:9px 4px}.sample svg{display:block;width:32px;height:32px;margin:1px auto 5px}.sample b{display:block;font-size:13px}.sample small{display:block;font:10px monospace;color:#526b78;overflow-wrap:anywhere}.bottom{display:grid;grid-template-columns:1fr 1fr;gap:12px}.panel{background:#fff;border:1px solid #b7cfd8;padding:17px;border-top:4px solid #172f3c}.panel h2{font-size:18px;margin:0 0 9px}.state{display:flex;align-items:center;gap:9px;border-bottom:1px solid #cedde4;padding:8px}.state svg{width:24px;height:24px;flex:none}.state span{font-size:14px}.state strong{margin-left:auto}.alert{color:#a32531}.active{color:#006d82}.bar{height:4px;background:#d5e4e9;width:100%;margin-top:12px}.bar i{display:block;width:64%;background:#007e95;height:100%}.news{border-left:4px solid #b48b18;padding-left:12px}.news p{font-size:14px;margin:8px 0}.tag{display:inline-block;font-size:12px;font-weight:bold;color:#006d82;background:#d7ebf0;padding:4px 8px}@media(max-width:640px){body{padding:14px 9px}.grid{grid-template-columns:repeat(4,minmax(0,1fr))}.bottom{grid-template-columns:1fr}header h1{font-size:21px}header small{display:none}}
</style><div class="sheet">'''+sprite+'''<header><div><p>TERRA: IMPERIAL ERA // VISUAL SYSTEM 06</p><h1>泰拉：帝国时代 · 现代工业符号</h1></div><small>24 × 24 GRID / ORIGINAL</small></header><div class="grid">'''+cards+'''</div><div class="bottom"><section class="panel"><h2>移动城市 // 示例状态栏</h2><div class="state"><svg><use href="#ico-mobile-city"/></svg><span>迁城进度</span><strong>6 / 9</strong></div><div class="state alert"><svg><use href="#ico-warning"/></svg><span>天灾预警</span><strong>需处理</strong></div><div class="state active"><svg><use href="#ico-connection"/></svg><span>能源接驳</span><strong>等待</strong></div><div class="bar"><i></i></div></section><section class="panel"><h2>国内事务 // 示意排版</h2><div class="news"><span class="tag">待结算 / 仅布局示例</span><p><b>地方运输合同即将到期</b></p><p>显示真实账本中的承诺、到期与实际签收，未结算不可显示奖励。</p></div></section></div></div></html>'''
(ROOT/'icon_preview.html').write_text(preview)
print(len(icons), 'icons; 17 legacy IDs preserved; new:',len(icons)-len(legacy),Counter(i['domain'] for i in icons))
# Standalone visual contact sheet: original vectors, not a game screenshot.
W,H=1200,1080
sheet=['<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1080" viewBox="0 0 1200 1080">',
'<rect width="1200" height="1080" fill="#e8f3f7"/><path d="M24 24H1176V119H24Z" fill="#172f3c"/><path d="M24 24h9v95h-9Z" fill="#007e95"/>',
'<text x="54" y="55" fill="#b1d0de" font-family="monospace" font-size="15" letter-spacing="2">TERRA: IMPERIAL ERA / VISUAL SYSTEM 06</text>',
'<text x="54" y="93" fill="#fff" font-family="Noto Sans CJK SC" font-size="29" font-weight="bold">泰拉：帝国时代 · 现代工业符号 / 52 枚</text>',
'<text x="1150" y="88" text-anchor="end" fill="#dce9ef" font-family="monospace" font-size="15">24 GRID / ORIGINAL</text>']
for n,i in enumerate(icons):
    x=24+(n%8)*144;y=136+(n//8)*115
    sheet.append(f'<rect x="{x}" y="{y}" width="136" height="107" fill="#fff" stroke="#bed4dd"/><path d="M{x} {y}h11v3h-11Z" fill="#007e95"/><g transform="translate({x+47} {y+9}) scale(1.75)" fill="none" stroke="#172f3c" stroke-width="1.65" stroke-linecap="square" stroke-linejoin="bevel"><path d="{i["d"]}"/></g><text x="{x+68}" y="{y+73}" font-size="14" text-anchor="middle" font-family="Noto Sans CJK SC" font-weight="bold" fill="#172f3c">{html.escape(i["label"])}</text><text x="{x+68}" y="{y+91}" font-size="10" text-anchor="middle" font-family="monospace" fill="#526b78">{i["id"].removeprefix("ico-")}</text>')
sheet.append('<path d="M24 959H1176v97H24Z" fill="#fff" stroke="#bed4dd"/><text x="48" y="989" font-family="Noto Sans CJK SC" font-size="16" font-weight="bold" fill="#172f3c">工业蓝 / 冰白 / 石墨 · 状态用图形 + 文字双重表达</text>')
for k,(color,label) in enumerate([('#172f3c','石墨深色'),('#e8f3f7','浅蓝底色'),('#007e95','交互青色'),('#b48b18','等待琥珀'),('#a32531','危险红色')]):
    x=48+k*215
    sheet.append(f'<rect x="{x}" y="1010" width="28" height="24" fill="{color}" stroke="#a5bac4"/><text x="{x+38}" y="1027" font-family="Noto Sans CJK SC" font-size="14" fill="#172f3c">{label}</text>')
sheet.append('</svg>')
(ROOT/'icon_contact_sheet.svg').write_text(''.join(sheet))
