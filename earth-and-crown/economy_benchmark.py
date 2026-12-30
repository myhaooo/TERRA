"""Same-process hot and separate-process cold timings for T025 vs T036. No UI timing."""
import sys,json,subprocess,tempfile,zipfile,statistics,math
from pathlib import Path
code="""
import { performance } from 'node:perf_hooks'
const load=performance.now()
const {createOrders}=await import('./warehouse.mjs')
const map=Number(process.argv[1]), actor=map===1096?'YEN':'GAU'
const start=()=>createOrders({actor,map,seed:map,epoch:[map,map===1029?8:11,1]},'probe')
const w=start()
const cold=performance.now()-load
const before=performance.now()
const hot=start()
const opening=performance.now()-before
for(let i=2;i<7;i++)w.advance(i)
const at=performance.now()
w.advance(7)
const month=performance.now()-at
const j=JSON.parse(w.checkpoint())
const resume=performance.now()
const v=createOrders(j.scenario,j.gameId,j)
const restore=performance.now()-resume
if(v.checkpoint()!==w.checkpoint())throw Error('different replay')
console.log(JSON.stringify({cold,opening,month,restore}))
"""
archive=Path(sys.argv[1] if len(sys.argv)>1 else '../checkpoints/T025_v0.1.24.zip')
with tempfile.TemporaryDirectory() as tmp:
    with zipfile.ZipFile(archive) as z:z.extractall(tmp)
    for year in (1029,1096):
        for version,cwd in [('T025',Path(tmp)/'earth-and-crown'),('T036',Path.cwd())]:
            points=[json.loads(subprocess.check_output(['node','--input-type=module','-e',code,str(year)],cwd=cwd)) for _ in range(5)]
            for key in points[0]:
                x=sorted(row[key] for row in points)
                print(year,version,key,round(statistics.median(x),2),round(x[math.ceil(.95*len(x))-1],2),round(x[-1],2),flush=True)
