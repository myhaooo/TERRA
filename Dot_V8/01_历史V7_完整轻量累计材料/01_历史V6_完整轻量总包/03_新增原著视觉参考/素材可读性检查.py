"""Static check of the portable V6 index (no downloading or network calls)."""
import json
from pathlib import Path
from urllib.parse import urlparse
p=Path(__file__).with_name('reference_assets.json')
d=json.loads(p.read_text()); rows=d['records']; assert len(rows)==d['count']==162
for key in ('referenceId','filename'):
 assert len({r[key].lower() for r in rows})==len(rows)
assert len({r['group'] for r in rows})==21
assert all(r['integrate'] is False and r['actualFileAvailable'] is False and r['cityId'] is None for r in rows)
assert all(r['rights']=='REFERENCE_ONLY_UNVERIFIED_REUSE' for r in rows)
assert all(urlparse(r['sourcePage']).scheme=='https' and urlparse(r['imageURL']).scheme=='https' for r in rows)
print('PASS: 162 unique reference-only rows, 21 groups, HTTPS source URLs; no live downloads or rights verification claimed.')
