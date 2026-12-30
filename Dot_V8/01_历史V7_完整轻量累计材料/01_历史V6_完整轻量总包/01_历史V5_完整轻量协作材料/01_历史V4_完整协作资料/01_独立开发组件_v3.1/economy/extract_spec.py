"""Read only economy JSON/CSV fixtures from V7 ZIP; write a single requested JSON."""
import zipfile, json, csv, io, sys
from pathlib import Path
source,out=sys.argv[1:]
result={}
with zipfile.ZipFile(source) as z:
    for fname in ['starts.json','cities_1029.json','cities_1096.json','starting_forces.json','buildings.json','recipes.json','resources.json','trade.json','财政敏感性.csv']:
        names=[n for n in z.namelist() if n.endswith('/'+fname) and '/02_地图' not in n]
        if len(names)!=1: raise ValueError((fname,names))
        s=z.read(names[0]).decode('utf-8-sig')
        result[fname]=list(csv.DictReader(io.StringIO(s))) if fname.endswith('.csv') else json.loads(s)
Path(out).write_text(json.dumps(result,ensure_ascii=False),encoding='utf8')
