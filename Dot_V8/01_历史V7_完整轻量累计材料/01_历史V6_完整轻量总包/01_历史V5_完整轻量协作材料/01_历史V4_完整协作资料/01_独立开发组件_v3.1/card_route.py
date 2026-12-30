#!/usr/bin/env python3
"""Print the relevant module and exact V7 card without reading all module text."""
import argparse,json
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('card',help='T005 or 5')
a=p.parse_args();s=a.card.strip().upper()
try:
 n=int(s[1:] if s.startswith('T') else s)
 if not 1<=n<=137:raise ValueError()
except ValueError:
 p.error('card must be T001–T137')
root=Path(__file__).resolve().parent
cards=json.loads((root/'card_index.json').read_text(encoding='utf8'))
row=next(x for x in cards if x['card']==f'T{n:03}')
print(row['title'])
print('V7 task:',row['v7_task_name'])
if row['module'] is None:
 print('无本包专属模块；按原PROGRESS.md 和V7任务执行。')
else:
 print('可选复用目录:',row['module'])
 print('先读:',f"{row['module']}/README.md")
 print('支持类型:',row['support'])
 if n>=83 and n<=98: print('提取测试:',f'cd base_events && python event_acceptance.py list manifest.json --card T{n:03} --tier smoke --out current-cases.json')
 elif n>=99 and n<=117: print('提取测试:',f'cd national_events && python national_acceptance.py list manifest.json --card T{n:03} --tier smoke --out current-cases.json')
print('真实游戏进度以最新PROGRESS.md为准。只做当前卡，独立模块不代表该卡完成。')
