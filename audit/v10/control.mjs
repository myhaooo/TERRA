// Same seed, before V10, no policy activated. Match the single emergency reassignment in the GAU route journals.
import {createOrders as frozen} from '../../work/v10/base/earth-and-crown/warehouse.mjs'
import {createOrders as revised} from '../../earth-and-crown/warehouse.mjs'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
const rows=[]
for(const [map,actor] of [[1029,'GAU'],[1096,'URS']]) {
 const scenario={map,actor,seed:17,epoch:[map,map===1029?8:11,1]}
 const games=[frozen,revised].map(f=>f(scenario,'control-'+actor))
 if(actor==='GAU')for(const w of games)assert.ok(w.submit(w.operation('Reassign',{city:'G1',from:'free',to:'farm',count:1,emergency:true})).accepted)
 const record={map,actor,firstZeroStability:null,firstZeroTreasury:null,checkpoints:[]}
 for(let t=0;t<=300;t++){
  if(t)for(const w of games)w.advance(t+1)
  const a=games[0].accounts(),b=games[1].accounts()
  assert.deepEqual(a,b)
  if(!a.stability)record.firstZeroStability??=t
  if(!a.treasury)record.firstZeroTreasury??=t
  if([0,100,300].includes(t))record.checkpoints.push({elapsed:t,treasury:a.treasury,stability:a.stability,population:a.population})
 }
 record.accountComparison='PASS'
 rows.push(record); console.log(JSON.stringify(record))
}
writeFileSync(new URL('control.json',import.meta.url),JSON.stringify(rows,null,1))
