from pathlib import Path
import json
try:
    from jsonschema import Draft202012Validator as V
except ImportError as e:
    raise SystemExit('This optional check requires jsonschema >= 4.18. validate.py uses only the Python standard library.') from e
base=Path(__file__).resolve().parent
def read(p):return json.loads(p.read_text(encoding='utf-8'))
idx=read(base/'schema_index.json')
for s in idx:
    schema=read(base/s['schema'])
    V.check_schema(schema)
    data=read(base.parent/s['data'])
    error=next(V(schema).iter_errors(data),None)
    if error:raise ValueError((s['data'],error.json_path,error.message[:200]))
print('OK',len(idx),'files against',len({i['schema'] for i in idx}),'schemas')
