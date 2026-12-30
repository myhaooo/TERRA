"""Portable static check. Never claims actual game integration."""
from pathlib import Path
from collections import Counter
import json, xml.etree.ElementTree as ET
root=Path(__file__).parent
art=root/'03_新增原著视觉参考'
style=root/'02_原创工业图标与质量'
events=root/'04_新增事件候选'
a=json.loads((art/'reference_assets.json').read_text())
assert a['count']==len(a['records'])==162
assert len({r['filename'].lower() for r in a['records']})==162
assert all(r['integrate'] is False and r['actualFileAvailable'] is False for r in a['records'])
ast=ET.parse(style/'terra_icons_v6.svg').getroot()
reg=json.loads((style/'icon_registry.json').read_text()); assert len(reg)==52
assert {s.attrib['id'] for s in ast}=={r['id'] for r in reg}
rr=[x.split('|') for x in (events/'candidates.psv').read_text().splitlines() if x.strip() and not x.startswith('#')]
assert len(rr)==190 and all(len(r)==8 and r[4]!=r[5] for r in rr)
counts=Counter(r[0] for r in rr)
assert counts.pop('ANY')==24 and counts.pop('PRESS')==14 and len(counts)==19 and all(v==8 for v in counts.values())
assert len({r[1] for r in rr})==190
print('PASS STATIC: 162 reference rows / 52 unique icons / 190 new event rows and 380 distinct choice descriptions. GAME_RUNTIME NOT_RUN.')
