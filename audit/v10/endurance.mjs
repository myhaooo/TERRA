// Resume the validated A and B journals or start URS at turn 1, without new orders.
// Inspect balances after every new turn. Replay after 100 and 300 elapsed turns.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createOrders} from '../../earth-and-crown/warehouse.mjs'
const results=[]
const round=n=>Math.round(n*100)/100
const focus=w=>w.economy('G1','focus',{catalog:'v10'}).charter
for(const branch of ['A','B','URS']){
 const old=branch==='URS'?null:JSON.parse(readFileSync(new URL('./route-'+branch+'.json',import.meta.url)))
 const j=old?.journal
 let w=j?createOrders(j.scenario,j.gameId,j):createOrders({map:1096,actor:'URS',epoch:[1096,11,1],seed:17},'audit-modern')
 const r={branch,seed:17,firstObservedTurn:w.view().turn,months:[],checkpoints:[]}
 for(let t=r.firstObservedTurn;t<=300;t++){
  const start=performance.now()
  w.advance(t+1)
  const ms=round(performance.now()-start)
  if(t%6===0)r.months.push({t,ms})
  const a=w.accounts()
  assert.equal(a.turn,t+1)
  assert.ok(a.treasury>=0&&Number.isSafeInteger(a.treasury))
  const sums={}
  for(const c of Object.values(a.rows))for(const [k,n] of Object.entries(c.storage)){
   assert.ok(Number.isSafeInteger(n)&&n>=0&&c.held[k]>=0&&c.held[k]<=n)
   sums[k]=(sums[k]??0)+n
  }
  for(const [k,n] of Object.entries(a.stocks))assert.equal(sums[k],n)
  if(j)assert.deepEqual(focus(w).history,old.h.history)
  if(t===100||t===300){
   const saved=JSON.parse(w.checkpoint()),copy=createOrders(saved.scenario,saved.gameId,saved)
   assert.deepEqual(copy.accounts(),a)
   const char=j?focus(w):null
   if(j)assert.deepEqual(focus(copy),char)
   const times=r.months.map(o=>o.ms).sort((a,b)=>a-b)
   const check={elapsed:t,turn:a.turn,treasury:a.treasury,stability:a.stability,population:a.population,monthlyP95:times[Math.ceil(.95*times.length)-1],max:times.at(-1),fulfilled:char?.fulfilled,missed:char?.failures,reason:char?.lastIssue?.reason,archiveAndAccounts:'PASS'}
   r.checkpoints.push(check)
   console.log(branch,JSON.stringify(check))
   w=copy
  }
 }
 results.push(r)
 writeFileSync(new URL('endurance.json',import.meta.url),JSON.stringify(results,null,1))
}
