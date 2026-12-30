import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createOrders} from './warehouse.mjs'
import atlas from './atlas.json' with {type:'json'}
import {openAccounts} from './civic.mjs'
import {openingStock,freshFreight} from './freight.mjs'
import {laborOrder} from './labor.mjs'
import * as shell from './vendor/dot/commands.mjs'
import forces from './content/v7/mobilization.json' with {type:'json'}
const game=(actor='GAU',map=1029,seed=73)=>createOrders({map,actor,seed,epoch:[map,map===1029?8:11,1]},'p0')
const restore=w=>{const j=JSON.parse(w.checkpoint());return createOrders(j.scenario,j.gameId,j)}
function accept(w,kind,body){
  const r=w.operation(kind,body),o=w.submit(r)
  assert.ok(o.accepted,o.reason)
  assert.ok(w.submit(r).replayed)
  return o.receipt
}
function advance(w,count=1){for(let i=0;i<count;i++)w.advance(w.view().turn+1)}
const read=file=>JSON.parse(readFileSync(new URL(file,import.meta.url)))
const audit=read('./content/v7/economic-audit.json')
test('24-01 24-02 25-01 25-02 actual openings, five restricted and five nonresident posts',()=>{
  let total=0
  for(const ref of audit.opening_checks){
    const {map,id}=ref,w=game(id,map),a=w.accounts()
    const s={map,actors:[id],ledger:{balances:openingStock(map,t=>t.legal===id)}}
    const check=openAccounts(s)
    assert.deepEqual([check.cityCount,check.population,check.workers,check.taxBaseCents],[ref.cities,ref.population,ref.workers,Math.round(ref.tax_base*100)])
    for(const c of Object.values(s.civic.cities)){
      const values=Object.values(c.workforce)
      assert.equal(c.available,Math.floor(c.population*42/100))
      assert.ok(values.length===7&&values.every(n=>n>=0)&&values.reduce((x,y)=>x+y)===c.available)
      total++
    }
    assert.deepEqual(a,restore(w).accounts())
    const posts=forces[map][id].groups.filter(g=>!s.civic.cities[g.at])
    assert.equal(posts.length,audit.nonresident_place_counts.find(x=>x.map===map&&x.nation===id)?.count??0)
    for(const p of posts)assert.equal(a.rows[p.at]?.population,undefined)
    if(map===1096)for(const city of audit.special_rights.filter(t=>t.region===id)){
      const before=w.checkpoint(),depot=w.view().account
      assert.equal(a.rows[city.id],undefined)
      for(const [kind,body] of [['Send',{source:depot,target:city.id,quantity:1}],['Recruit',{city:city.id,count:1}]]){
        assert.equal(w.submit(w.operation(kind,body)).reason,'NO_RIGHT')
      }
      assert.equal(w.checkpoint(),before)
      accept(w,'Reassign',{city:depot,from:'free',to:'farm',count:1,emergency:false})
    }
  }
  assert.equal(total,869)
})
test('24-03 rights fixture: changing control affects reload and restores the same stock',()=>{
  const w=game('YEN',1096),t=atlas[1096].cities.find(t=>t.id==='YEN03'),r=t.rights
  const before=w.accounts()
  try{
    t.rights={...r,admin:'LGD'}
    const blocked=restore(w)
    assert.equal(blocked.accounts().population,before.population-t.population)
    assert.equal(blocked.inventory(t.id),undefined)
    assert.equal(blocked.submit(blocked.operation('Recruit',{city:t.id,count:1})).reason,'NO_RIGHT')
  }finally{t.rights=r}
  assert.deepEqual(restore(w).accounts(),before)
})
test('25-03/04 real command handler at exact limits and replay',()=>{
  const w=game(),city='G4'
  for(const [emergency,limit] of [[false,210],[true,504]]){
    const c={...w.accounts().rows[city],population:10000,available:4200,active:0,fromMilitary:0,fromFree:0,
      workforce:{farm:3200,extract:0,factory:0,trade:0,build:0,military:0,free:1000}}
    let s=shell.createCommandState({gameId:'p0',map:1029,actors:['GAU'],epoch:[1029,8,1],seed:73,balances:{},phase:'orders'})
    s.civic={cities:{G4:c}};s.blocked=[]
    for(const count of [1,limit-1,1]){
      const req={...w.operation('Reassign',{city,from:'free',to:'farm',count,emergency}),expectedRevision:s.revision,idempotencyKey:'test'+s.revision}
      const res=shell.execute(s,req,laborOrder)
      if(s.revision===2){assert.equal(res.accepted,false);break}
      assert.ok(res.accepted,res.reason)
      s=res.state
      assert.ok(shell.execute(s,req,laborOrder).replayed)
    }
    assert.equal(s.civic.cities.G4.unrest,emergency?2:0)
    assert.equal(s.civic.cities.G4.used,limit)
  }
})
test('25-06 release after reload is idempotent',()=>{
  const w=game(),city='G4'
  accept(w,'Recruit',{city,count:1})
  const req=w.operation('Demobilize',{city,count:1}),first=w.submit(req)
  const again=restore(w),before=again.checkpoint(),second=again.submit(req)
  assert.ok(second.replayed);assert.deepEqual(first.receipt,second.receipt)
  assert.equal(again.checkpoint(),before)
  assert.equal(again.accounts().rows[city].workforce.free,game().accounts().rows[city].workforce.free+1)
})

import {grow,migration,transitPeople,casualties} from './people.mjs'
import trafficRules from './content/v7/traffic.json' with {type:'json'}
function sampleCity(id,population=10000){
  const available=Math.floor(population*42/100)
  return {id,population,monthPopulation:population,available,workforce:{free:available,military:0,trade:0,build:0,farm:0,extract:0,factory:0},
    market:3,shortage:0,hungry:0,infectionStress:0,remainder:0,active:0,fromMilitary:0,fromFree:0,wounded:0,housing:population+100,departed:0}
}
test('T026 signed carry, zero rate, shortage on following month and losses',()=>{
  const c=sampleCity('A')
  grow(c,50,10000)
  assert.deepEqual([c.population,c.remainder],[10007,5e9])
  grow(c,50,0);assert.equal(c.lastGrowth.delta,-2)
  const d=sampleCity('B')
  d.shortage=10000;grow(d,50,0)
  assert.deepEqual([d.population,d.remainder],[9998,-5e9])
  d.shortage=7500;grow(d,50,0);assert.equal(d.lastGrowth.delta,0)
  const z=sampleCity('Z',0);grow(z,50,0);assert.equal(z.population,0)
  const s={turn:2,blocked:[],civic:{cities:{A:c},losses:{}}}
  c.active=c.fromFree=10
  for(let i=0;i<2;i++)casualties(s,{id:'loss',city:'A',killed:2,wounded:3})
  assert.deepEqual([s.civic.cities.A.population,s.civic.cities.A.active,s.civic.cities.A.wounded],[10003,5,3])
})
test('T026 limited housing, two sources, 1% aggregate cap and road interruption',()=>{
  const cities={G4:sampleCity('G4'),G3:sampleCity('G3',20000),G1:sampleCity('G1')}
  const s={turn:1,map:1029,actors:['GAU'],blocked:[],freight:{moves:{}},civic:{cities,migrations:[]}}
  const move=(city,count,target='G3')=>migration(s,{kind:'Migrate',body:{city,count,target}})
  move('G4',100)
  assert.throws(()=>move('G4',1,'G1'),/上限/)
  assert.throws(()=>move('G1',1),/住房/)
  const m=s.civic.migrations[0]
  assert.deepEqual([cities.G4.population,cities.G3.population,m.count],[9900,20000,100])
  s.sky={roads:[m.roads[0]]}
  const start=m.left
  for(let i=0;i<7;i++)transitPeople(s)
  assert.equal(m.left,start)
  s.sky={roads:[]}
  for(let i=0;i<start;i++)transitPeople(s)
  migration(s,{kind:'Settle',body:{batch:m.id}})
  assert.equal(cities.G3.population,20100)
  assert.equal(cities.G4.available,4158)
})
test('T026 E03 month-end reload at each stage and double sign',()=>{
  let w=restore(game())
  const total=w.population()
  accept(w,'Migrate',{city:'G4',target:'G3',count:100})
  assert.equal(w.population(),total)
  const uninterrupted=restore(w)
  const m=w.accounts().migrations[0]
  const changes=trafficRules[1029].changes
  changes.push({road:m.roads[0],closed:true,start:2,until:7})
  try{
    advance(w,7);w=restore(w)
    assert.equal(w.accounts().migrations[0].left,m.left-1)
    advance(w,m.left-2);w=restore(w);advance(w)
    advance(uninterrupted,m.left+6)
    assert.deepEqual(w.accounts(),uninterrupted.accounts())
    const before=w.population(),req=w.operation('Settle',{batch:m.id})
    assert.ok(w.submit(req).accepted);w=restore(w)
    assert.ok(w.submit(req).replayed)
    assert.equal(w.submit(w.operation('Settle',{batch:m.id})).accepted,false)
    assert.equal(w.population(),before)
  }finally{changes.pop()}
})

import {initProduction,gather,harvest,landValue} from './production.mjs'
import {monthPeople} from './people.mjs'
import {world} from './freight.mjs'
function isolated(population=10000){
  const c={...game().accounts().rows.G4,...sampleCity('G4',population)}
  const s={turn:6,map:1029,blocked:[],weather:{damage:{},cold:0},civic:{cities:{G4:c},stability:50,treasury:10000},
    ledger:{balances:{G4:{...c.storage,food:0}},reservations:{}}}
  return {s,c,stock:s.ledger.balances.G4}
}
test('T027 ration rounding, two months, exactly 20%, recovery and labor allocation',()=>{
  for(const [p,need] of [[0,0],[10000,1],[10001,2],[40000,4],[50000,5]]){
    const {s,c,stock}=isolated(p)
    c.market=3
    for(let i=0;i<2;i++){
      stock.food=Math.max(0,need-1);c.population=p
      gather(s,c);monthPeople(s)
      assert.equal(c.harvest.need,need);assert.equal(stock.food,0)
    }
    assert.equal(s.civic.stability,need&&need<5?45:50)
    stock.food=20;gather(s,c);monthPeople(s);assert.equal(c.hungry,0)
  }
  const {c}=isolated()
  c.potential={food:6,timber:6,ore:6,iron:6}
  c.allocation=[0,0,100];c.workforce.farm=1200;c.workforce.extract=1000
  assert.deepEqual(harvest(c,100),{food:1,timber:0,iron:0,ore:1})
})
test('T027 pressure limits, shutdown, restoration, live resource cells',()=>{
  const {s,c}=isolated()
  c.allocation=[0,0,100];c.workforce.extract=40000;c.infectionStress=98;c.potential.ore=8;c.buildings.FILTER=1
  gather(s,c);assert.equal(c.infectionStress,100);assert.ok(c.harvest.mitigation)
  c.clinic=true;s.weather.damage.G4={facilities:0};gather(s,c)
  assert.equal(c.harvest.treated+c.harvest.mitigation,0)
  s.weather.damage.G4.facilities=100;c.workforce.extract=0;c.infectionStress=1
  gather(s,c);assert.equal(c.infectionStress,0)
  const {grid}=world(1096),values=new Set()
  for(let y=0;y<grid.height&&values.size<2;y++)for(let x=0;x<grid.width;x++){
    const value=landValue(1096,grid,x,y,'ore')
    if([2,3].includes(value))values.add(value)
  }
  assert.equal(values.size,2)
  const w=game()
  for(const clinic of [true,false,true]){
    accept(w,'Gather',{city:'G4',allocation:[30,35,35],clinic})
    advance(w,6);assert.equal(restore(w).accounts().rows.G4.harvest.treated,clinic?500:0)
  }
})

import {manufacture} from './production.mjs'
import inputs from './content/v7/production.json' with {type:'json'}
test('T028 nine recipes, exact fractional debits and one month limits',()=>{
  for(const workers of [0,200,400,800]){
    const {s,c,stock}=isolated()
    c.workforce.factory=workers;c.buildings.MILL=2;c.plan=['REC03']
    stock.iron=3;stock.energy=1
    manufacture(s,c);manufacture(s,c)
    const n=Math.min(1,workers/400)
    assert.equal(stock.steel,9+2*n)
    for(const [k,v] of [['iron',3],['energy',1]])assert.equal(stock[k]+(c.productionRemainders[k]??0)/1e6,v*(1-n))
  }
  const {s,c,stock}=isolated()
  c.workforce.factory=850;stock.ore=2;stock.iron=3;stock.energy=0;c.plan=['REC03','REC04']
  manufacture(s,c)
  assert.deepEqual([stock.ore,stock.iron,stock.energy,stock.steel],[0,0,5,11])
  const all=isolated()
  for(const r of inputs.recipes){all.c.buildings[r.facility]=1;assert.equal(r.period,6)}
  all.c.plan=inputs.recipes.map(r=>r.id)
  all.stock.food=2;all.c.workforce.factory=10000
  all.c.buildings.CIV=2;all.c.buildings.DEPOT=3
  manufacture(all.s,all.c)
  assert.ok(all.c.factory.lines.every(l=>l.rate>0))
  assert.deepEqual([all.c.factory.civil,all.c.factory.military],[2e6,1e6])
  all.s.turn+=6;all.c.plan=['REC05'];manufacture(all.s,all.c)
  assert.equal(all.c.factory.lines[0].rate,0)
})
test('T028 hands off reserved stock and restores production from turn 6',()=>{
  const w=game()
  accept(w,'Produce',{city:'G4',lines:['REC04','REC01','REC03']})
  advance(w,5);const v=restore(w)
  advance(w);advance(v)
  assert.deepEqual(v.accounts(),restore(w).accounts())
  const {s,c,stock}=isolated()
  c.plan=['REC03'];stock.energy=0;c.workforce.factory=500
  s.ledger.reservations.x={account:'G4',key:'energy',quantity:1}
  c.queue.energy=1
  manufacture(s,c);assert.equal(c.factory.lines[0].rate,0)
  s.weather.damage.G4={facilities:50};s.turn=12
  manufacture(s,c);assert.equal(c.factory.lines[0].rate,500000)
})

import {baseline,accrue,closeFinance,initFinance,borrow,serviceDebt} from './finance.mjs'
test('T029 E04 66 comparisons, monthly key, local cash, control and bonds',()=>{
  assert.equal(inputs.fiscal.length,66)
  for(const row of inputs.fiscal){
    const b=baseline(+row.map,row.nation,row.case)
    for(const k in b)assert.ok(Math.abs(Math.round(row[k]*100)-b[k])<=2,row.nation+' '+k)
  }
  const s={map:1029,actors:['GAU'],turn:1,epoch:[1029,8,1],ledger:{balances:openingStock(1029,t=>t.legal==='GAU')},blocked:[],weather:{cold:0}}
  s.freight=freshFreight()
  openAccounts(s);initProduction(s);initFinance(s)
  const f=s.civic.finance
  const t=atlas[1029].cities.find(t=>t.id==='G4'),r=t.rights
  try{
    for(;s.turn<=6;s.turn++){
      if(s.turn===4)t.rights={...r,occupier:'KMC'}
      accrue(s)
    }
  }finally{t.rights=r}
  s.turn=6;s.sky={roads:Array.from(traffic(s.map,s.turn).roads.keys())}
  closeFinance(s);closeFinance(s)
  assert.equal(f.months.length,1)
  const row=f.months[0].rows.G4
  assert.ok(row.localCash>0&&row.control===1500&&row.revenue===0)
  s.sky={roads:[]}
  for(s.turn=7;s.turn<=12;s.turn++)accrue(s)
  s.turn=12;closeFinance(s)
  assert.ok(f.months[1].rows.G4.revenue>row.localCash)
  f.months=Array.from({length:6},()=>({net:-1,revenue:10000}))
  assert.throws(()=>borrow(s,{body:{amount:30001}}))
  borrow(s,{body:{amount:30000}})
  assert.equal(serviceDebt(s).paid,5450)
  assert.equal(serviceDebt(s).paid,5375)
  s.civic.treasury=0
  serviceDebt(s);serviceDebt(s)
  assert.equal(f.credit,84);assert.throws(()=>borrow(s,{body:{amount:1}}))
  const w=game('URS',1096);advance(w,5)
  const v=restore(w);advance(v);advance(w)
  assert.deepEqual(v.economy('URS01','budget'),restore(w).economy('URS01','budget'))
})
import {traffic} from './traffic.mjs'


import {marketPrice} from './vendor/dot/economy.mjs'
import {marketLink} from './market.mjs'
test('T030 E02, extremes, restricted supply, closures and replay',()=>{
  const price=(supply,demand)=>marketPrice({baseCents:700,previousCents:700,supply,demand})
  assert.deepEqual(price(10,18),{targetCents:1100,priceCents:820})
  assert.deepEqual([[0,0],[0,100],[100,0]].map(x=>price(...x).targetCents),[700,1400,385])
  const w=game(),quote=()=>w.economy('G4','market').find(x=>x.key==='supply')
  assert.equal(quote().current.supply,21)
  w.submit(w.request('Reserve',12));assert.equal(quote().current.supply,9)
  w.submit(w.request('Withdraw'));advance(w,6)
  const before=w.checkpoint()
  assert.deepEqual(w.economy('G4','market'),restore(w).economy('G4','market'))
  assert.equal(before,w.checkpoint())
  const s={map:1029,actors:['GAU'],turn:6,blocked:[],civic:{cities:w.accounts().rows},freight:{shipments:[]}}
  for(const receipt of [null,{turn:6}])s.freight.shipments.push({cargo:'food',quantity:3,source:'G4',target:'G3',receipt})
  const flow=()=>marketLink(s,s.civic.cities.G4,'food')
  assert.equal(flow().reserved,6);assert.equal(flow().flow,3)
  s.sky={roads:[...traffic(1029,6).roads.keys()]};assert.equal(flow().flow,0)
  s.sky={roads:[]};assert.equal(flow().flow,3)
})

import {tradeLoss,tradeOrder,tradeView} from './trade.mjs'
import {tradeQuote} from './vendor/dot/economy.mjs'
import {openEconomy} from './economy.mjs'
function contract(w,city){
  const q=w.economy(city,'trade').quotes[0]
  assert.ok(q.source,q.reason)
  return {city,offer:q.offer,amount:q.escrowCents,until:q.until}
}
test('T031 E02 trade escrow, cancellation, receipt and resume',()=>{
  const sample={unitPriceCents:820,quantity:3,weightPerUnit:2,length:49}
  assert.deepEqual(tradeQuote(sample),{valueCents:2460,weight:6,haulCents:450,tariffCents:148,escrowCents:3058})
  for(const tariffBP of [-1,3001])assert.throws(()=>tradeQuote({...sample,tariffBP}))
  const city='YEN63'
  let w=game('YEN',1096),req=contract(w,city)
  const cash=w.accounts().treasury
  accept(w,'Import',req);w=restore(w)
  assert.equal(w.accounts().treasury,cash-req.amount)
  accept(w,'CancelImport',{id:'I1'});w=restore(w)
  assert.equal(w.accounts().treasury,cash)
  accept(w,'Import',req);accept(w,'ShipImport',{id:'I2'});w=restore(w)
  assert.equal(w.submit(w.operation('Receive',{shipmentId:'S1'})).accepted,false)
  assert.equal(w.submit(w.operation('ReceiveImport',{id:'I2'})).accepted,false)
  advance(w,8);w=restore(w)
  const stock=w.inventory(city).timber
  accept(w,'ReceiveImport',{id:'I2'});w=restore(w)
  assert.equal(w.inventory(city).timber,stock+5)
  assert.equal(w.freight().inTransit,0)
  const o=w.economy(city,'trade').trades[1]
  assert.equal(Object.values(o.payout.fees).reduce((a,b)=>a+b,0)+o.payout.seller+o.payout.tariff,req.amount)
})
test('T031 changed authorization, reversal, insufficient cash, protected and unprotected losses',()=>{
  const city='YEN63',w=game('YEN',1096),req=contract(w,city)
  assert.equal(w.submit(w.operation('Import',{...req,city:'YEN02'})).accepted,false)
  accept(w,'Import',req);accept(w,'ShipImport',{id:'I1'});advance(w)
  const rel=inputs.relations.find(x=>x.map===1096&&x.parties.includes('HIG')&&x.parties.includes('YEN'))
  rel.embargo=true
  try{
    const pos=w.freight().shipments[0].pathIndex
    advance(w);assert.equal(w.freight().shipments[0].pathIndex,pos)
    accept(w,'ReturnImport',{id:'I1'});advance(w)
    accept(w,'ReceiveImport',{id:'I1'})
    assert.equal(w.accounts().treasury,game('YEN',1096).accounts().treasury)
  }finally{rel.embargo=false}
  for(const insurance of [0,500]){
    const s={turn:1,map:1096,actors:['YEN'],blocked:['YEN02'],freight:{shipments:[],moves:{}},
      ledger:{balances:openingStock(1096,t=>t.legal==='YEN'),reservations:{},receipts:{}}}
    openAccounts(s);openEconomy(s)
    s.civic.insurance=insurance
    const q=tradeView(s,city).quotes[0]
    s.civic.treasury=q.escrowCents-1
    assert.throws(()=>tradeOrder(s,{kind:'Import',body:req}),/国库不足/)
    s.civic.treasury++
    tradeOrder(s,{kind:'Import',body:req});tradeOrder(s,{kind:'ShipImport',body:{id:'I1'}})
    assert.equal(tradeLoss(s,'I1',insurance),true)
    assert.equal(tradeLoss(s,'I1',insurance),false)
    const p=s.civic.trades[0].payout
    assert.equal(p.sellerLoss+p.buyerLoss+p.insurance,q.valueCents)
    assert.equal(s.ledger.balances['@cargo'].timber,0)
  }
})

import {estimate,survey} from './construction.mjs'
test('T032 survey, pause, held materials, locked workers, cancellation and completion',()=>{
  const city='G4'
  assert.deepEqual(estimate('CIV',0),{cost:{cash:2400,steel:5,timber:6,labor:900,ip:18},turns:12})
  const w=game()
  accept(w,'Produce',{city,lines:['REC01']})
  const before=w.checkpoint()
  assert.match(w.submit(w.operation('Build',{city,type:'CIV'})).reason,/钢铁缺 1/)
  assert.equal(w.checkpoint(),before)
  accept(w,'Build',{city,type:'DEPOT'})
  assert.equal(w.accounts().rows.G4.held.steel,3)
  assert.equal(w.submit(w.operation('Build',{city,type:'DEPOT'})).accepted,false)
  assert.equal(w.submit(w.operation('Reassign',{city,count:4384,from:'build',to:'farm',emergency:true})).accepted,false)
  advance(w,6)
  const v=restore(w)
  accept(v,'PauseBuild',{id:'P1'});advance(v,6)
  assert.equal(v.accounts().rows.G4.buildings.DEPOT,1)
  accept(v,'CancelBuild',{id:'P1'})
  assert.equal(v.accounts().rows.G4.construction,0)
  assert.equal(v.accounts().rows.G4.held.steel,0)
  assert.equal(v.submit(v.operation('CancelBuild',{id:'P1'})).accepted,false)
  advance(w,6)
  assert.equal(restore(w).accounts().rows.G4.buildings.DEPOT,2)
  const u=game('URS',1096)
  accept(u,'Produce',{city:'URS03',lines:['REC01','REC04']})
  accept(u,'Build',{city:'URS03',type:'CIV'})
  advance(u,48)
  const row=u.accounts().rows.URS03
  assert.equal(row.buildings.CIV,2)
  assert.equal(row.construction,0)
  assert.equal(row.factory.civil,1800000)
  assert.equal(u.weather().impacts.some(i=>i.city==='URS03'&&i.facilities===80),true)
  advance(u,6)
  assert.equal(u.accounts().rows.URS03.factory.civil,6400000)
  const s=isolated()
  s.s.actors=['GAU'];s.s.epoch=[1029,8,1];s.s.civic.projects=[];s.s.freight={moves:{}}
  s.c.buildings.CIV=6
  assert.ok(survey(s.s,city,'CIV').reasons.includes('达到等级上限'))
})

test('T033 one changed facility per pair, grid prerequisites, damage and restart',()=>{
  for(const type of ['FARM','CLINIC']){
    const city='G4',a=game(),b=game()
    for(const w of [a,b]){
      accept(w,'Produce',{city,lines:['REC01']})
      if(type==='CLINIC')accept(w,'Gather',{city,allocation:[30,35,35],clinic:true})
    }
    if(type==='FARM'){
      const plots=b.economy(city,'build',{type}).plots
      const low=b.economy('G3','build',{type}).plots.find(t=>t.value===2)
      assert.ok(low)
      assert.match(b.submit(b.operation('Build',{city:'G3',type,target:{plot:low.key}})).reason,/潜力低于/)
      assert.equal(plots[0].value,3)
      assert.match(b.economy(city,'build',{type:'IRON'}).plan.reasons.join(),/技术/)
    }
    accept(b,'Build',{city,type})
    const months=type==='FARM'?2:3
    advance(a,months*6);advance(b,months*6)
    const h=a.accounts().rows.G4.harvest,r=restore(b).accounts().rows.G4.harvest
    if(type==='FARM')assert.equal(r.out.food-h.out.food,3)
    else assert.equal(r.treated-h.treated,500)
  }
  const {s,c,stock}=isolated()
  c.plan=['REC09'];c.workforce.factory=500;c.buildings.LAB=1;stock.energy=0
  manufacture(s,c);assert.equal(c.researchWork,0)
  stock.energy=1;s.turn=12;manufacture(s,c);assert.equal(c.researchWork,6180000)
})

test('T034 build, rights, duplicate crew, reroute and retained lorry',()=>{
  let w=game()
  const city='G4',target={edge:'built-G4-G51'},body={city,type:'ROAD',target}
  const trip={source:city,target:'G51',quantity:1}
  assert.equal(w.preview(trip).rounds,3)
  accept(w,'Produce',{city,lines:['REC01']})
  assert.match(w.submit(w.operation('Build',{city,type:'RAIL'})).reason,/技术/)
  assert.match(w.submit(w.operation('Build',{city,type:'BRIDGE'})).reason,/咽喉/)
  assert.equal(w.submit(w.operation('Build',{...body,target:{edge:'FR0019'}})).accepted,false)
  accept(w,'Build',body)
  assert.equal(w.submit(w.operation('Build',body)).accepted,false)
  advance(w,6)
  assert.equal(w.preview(trip).rounds,2);assert.equal(game().preview(trip).rounds,3)
  accept(w,'Send',trip)
  advance(w);assert.equal(w.freight().shipments[0].pathIndex,6)
  accept(w,'RoadControl',{city,edge:target.edge,closed:true})
  w=restore(w);advance(w)
  assert.equal(w.preview(trip).rounds,3)
  assert.equal(w.freight().shipments[0].pathIndex,6)
  accept(w,'RoadControl',{city,edge:target.edge,closed:false})
  advance(w);assert.equal(w.freight().shipments[0].status,'arrived')
  assert.equal(restore(w).network().version,3)
})

import fields from './content/v7/fields.json' with {type:'json'}
import opening from './content/v7/civic.json' with {type:'json'}
test('T035 1029 genuine road plot, authorized fixture, town isolation and BLOCK capacity',()=>{
  const prod=inputs.ready['1029/GAU'],site=fields[1029].info.G1
  const nation=opening.starts.find(t=>t.map===1029&&t.id==='GAU')
  const old=[structuredClone(site),structuredClone(nation)]
  const city='G1',type='TOWN',target={name:'青柳埠',site:'68,100'}
  const a=game()
  assert.match(a.submit(a.operation('Build',{city,type,target})).reason,/T09/)
  assert.match(a.submit(a.operation('Build',{city:'G4',type,target})).reason,/供水/)
  assert.match(a.submit(a.operation('Build',{city,type,target:{name:'兰斯'}})).reason,/名称重复/)
  try{
    prod.push('T09')
    for(const [group,k,n] of [['storage','steel',18],['storage','timber',28],['storage','energy',120],['buildings','CIV',1],['buildings','DEPOT',4]]){
      site[group][k]+=n;nation[group==='storage'?'stocks':group][k]+=n
    }
    const w=game()
    accept(w,'Produce',{city,lines:['REC01']})
    const early=restore(w)
    const req=w.operation('Build',{city,type,target})
    assert.ok(w.submit(req).accepted)
    assert.equal(w.submit(w.operation('Build',{city,type,target})).accepted,false)
    advance(w,53)
    const before=w.population()
    advance(w)
    assert.equal(w.towns().length,1)
    const v=restore(w),id=v.towns()[0].id
    assert.ok(v.submit(req).replayed)
    assert.equal(v.accounts().rows[id].population,6000)
    assert.equal(v.population(),before+Object.values(v.accounts().rows).reduce((n,x)=>n+(x.lastGrowth?.delta??0),0))
    assert.equal(v.inventory(id).food,1)
    assert.equal(restore(early).towns().length,0)
    advance(v,6)
    assert.ok(v.accounts().rows[id].population>6000)
  }finally{prod.pop();Object.assign(site,old[0]);Object.assign(nation,old[1])}
  const b=game(),home=b.accounts().rows.G4
  accept(b,'Produce',{city:'G4',lines:['REC01']})
  accept(b,'Build',{city:'G4',type:'BLOCK'});advance(b,18)
  assert.equal(restore(b).accounts().rows.G4.housing,home.housing+8000)
  assert.ok(b.accounts().rows.G4.population<home.population+8000)
})

import {updatePrices} from './market.mjs'
import {travel} from './freight.mjs'
import {forecast,weatherState} from './weather.mjs'
test('T036 E02 isolated legal 49-hex invoice through actual market, ledger and shipment',()=>{
  const actor='VIC',map=1096,city='VIC03'
  const s=shell.createCommandState({map,gameId:'e02',actors:[actor],seed:36,epoch:[1096,11,1],
    balances:openingStock(map,t=>t.legal===actor),phase:'orders'})
  s.blocked=['VIC01'];s.freight={shipments:[],moves:{}}
  openAccounts(s);openEconomy(s)
  s.weather=weatherState(1);s.sky=forecast(s)
  const c=s.civic.cities[city]
  c.targets={steel:28};s.ledger.balances[city].steel=10
  updatePrices(s)
  assert.equal(c.prices.steel.priceCents,820)
  const ref=game(actor,map,36)
  const command=(kind,body)=>({...ref.operation(kind,body),gameId:'e02',expectedRevision:s.revision,turn:s.turn,idempotencyKey:'e'+s.revision})
  inputs.trade.offers.push({id:'E02',buyer:'VIC',origin:'LEI',quantity:3,good:'steel',maxPriceBP:16000,recheck:6,contractTurns:36})
  try{
    const q=tradeView(s,city).quotes.find(o=>o.offer==='E02')
    assert.equal(q.distance,49)
    assert.equal(q.escrowCents,3058)
    const req=command('Import',{city,offer:'E02',amount:3058,until:6})
    s.civic.treasury=3057
    assert.equal(shell.execute(s,req,tradeOrder).accepted,false)
    assert.equal(s.civic.trades.length,0)
    s.civic.treasury=3058
    Object.assign(s,shell.execute(s,req,tradeOrder).state)
    assert.equal(s.civic.treasury,0)
    assert.ok(shell.execute(s,req,tradeOrder).replayed)
    Object.assign(s,shell.execute(s,command('ShipImport',{id:'I1'}),tradeOrder).state)
    assert.equal(s.ledger.balances[city].steel,10)
    for(let i=0;i<36&&s.freight.shipments.some(x=>x.status!=='arrived');i++){travel(s);s.turn++}
    const receiptRequest=command('ReceiveImport',{id:'I1'})
    assert.match(shell.execute(s,receiptRequest,tradeOrder).reason,/容量不足/)
    assert.equal(s.ledger.balances['@cargo'].steel,3)
    s.civic.cities[city].buildings.DEPOT++
    const received=shell.execute(s,receiptRequest,tradeOrder)
    assert.ok(received.accepted,received.reason)
    Object.assign(s,received.state)
    assert.equal(s.ledger.balances[city].steel,13)
    assert.equal(s.civic.trades[0].payout.seller,2460)
  }finally{inputs.trade.offers.pop()}
})
test('T036 E03 three-city residents, labor at limit, active and migrants separate',()=>{
  const w=game(),city='G4'
  for(const from of ['free','military']){
    while(true){
      const c=w.accounts().rows[city]
      const n=c.workforce[from]-(from==='free'?c.fromFree:c.fromMilitary)
      if(!n)break
      const limit=Math.floor(c.available*0.12)-c.used
      if(!limit){advance(w);continue}
      accept(w,'Reassign',{city,from,to:'farm',count:Math.min(limit,n),emergency:true})
    }
  }
  assert.equal(w.submit(w.operation('Recruit',{city,count:1})).accepted,false)
  const total=()=>{
    const a=w.accounts()
    return ['G4','G3','G1'].reduce((n,k)=>n+a.rows[k].population,0)+a.migrations.filter(m=>!m.receipt).reduce((n,m)=>n+m.count,0)
  }
  const before=total(),active=w.accounts().rows.G4.active
  accept(w,'Migrate',{city,target:'G3',count:100})
  assert.equal(total(),before)
  for(let i=0;i<7;i++){
    const p=total()
    advance(w)
    const a=w.accounts()
    assert.equal(total()-p,(a.turn-1)%6?0:['G4','G3','G1'].reduce((n,k)=>n+a.rows[k].lastGrowth.delta,0))
  }
  const prev=total()
  accept(w,'Settle',{batch:'M1'})
  assert.equal(total(),prev);assert.equal(w.accounts().rows.G4.active,active)
})

test('T028 limited winter power serves clinic before heating and production, once after reload',()=>{
  const w=game('URS',1096),city='URS01'
  advance(w,11)
  accept(w,'Gather',{city,allocation:[30,35,35],clinic:true})
  accept(w,'Produce',{city,lines:['REC01']})
  const stock=w.inventory(city)
  advance(w)
  const c=restore(w).accounts().rows[city]
  assert.equal(c.harvest.treated,500)
  assert.equal(w.weather().heating[city].energy,stock.energy-1)
  assert.equal(c.factory.civil,0)
  assert.equal(c.storage.med,stock.med-1)
})
