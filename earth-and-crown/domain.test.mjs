import test from 'node:test'
import assert from 'node:assert/strict'
import {createOrders} from './warehouse.mjs'
import openings from './content/v7/civic.json' with {type:'json'}
import {purchase} from './purchase.mjs'
import {equipped,specialEffect} from './equipment.mjs'
import {createLedger} from './vendor/dot/ledger.mjs'

const game=(actor='GAU',map=1029,seed=1)=>createOrders({map,actor,seed,epoch:[map,map===1029?8:11,1]},'v7')
function resume(w){
  const j=JSON.parse(w.checkpoint())
  return createOrders(j.scenario,j.gameId,j)
}
function advance(w,n=1){for(let i=0;i<n;i++)w.advance(w.view().turn+1)}
function issue(w,kind,body,denied){
  const request=w.operation(kind,body)
  const before=denied&&w.checkpoint()
  const result=w.submit(request)
  if(denied){
    assert.equal(result.accepted,false)
    assert.match(result.reason,denied)
    assert.equal(w.checkpoint(),before)
    return
  }
  assert.ok(result.accepted,result.reason)
  assert.ok(w.submit(request).replayed)
  return result.receipt
}
const command=(w,domain,city,action,args={},denied)=>issue(w,'National',{domain,city,action,...args},denied)
test('T038 national research in 22 starts and exclusive scope',()=>{
  for(const {id,map} of openings.starts){
    const w=game(id,map),r=w.economy(w.view().account,'research')
    assert.equal(r.national.length,2)
    assert.ok(r.national.every(t=>t.nation===id))
    issue(w,'StartResearch',{slot:0,id:(id==='URS'?'VIC':'URS')+'_T1'},/外方/)
  }
  const w=game('URS',1096)
  issue(w,'StartResearch',{slot:0,id:'URS_T1'})
  advance(w,24)
  const r=resume(w).economy('URS01','research')
  const s={civic:{research:{special:r.special,nation:'URS'}}}
  assert.equal(specialEffect(s,'SPEC_URS','specialTrainBP'),-1200)
  assert.equal(specialEffect(s,'SPEC_VIC','specialTrainBP'),0)
})
test('T038 physical import, cancellation, shipment, installation, reload and expiry',()=>{
  let w=game('YEN',1096)
  const view=()=>w.economy('YEN63','purchase')
  const call=(action,body,denied)=>command(w,'purchase','YEN63',action,body,denied)
  const q=view().offers.find(o=>o.item==='AR8')
  assert.equal(q.valueCents,2200)
  const order={id:q.item,source:q.source,amount:q.escrowCents,until:q.until}
  const cash=w.accounts().treasury
  call('buy',order)
  call('CancelImport',{id:'I1'})
  assert.equal(w.accounts().treasury,cash)
  call('buy',order)
  call('buy',order,/限购/)
  const id='I2',target='YEN63'
  call('ShipImport',{id})
  call('equip',{id,target},/签收/)
  advance(w,8)
  w=resume(w)
  call('ReceiveImport',{id})
  call('ReceiveImport',{id},/关闭/)
  call('equip',{id,target})
  advance(w,1)
  call('remove',{id})
  call('equip',{id,target})
  w=resume(w)
  assert.equal(view().orders.at(-1).expires,33)
  advance(w,22)
  assert.equal(view().orders.at(-1).target,target)
  advance(w)
  assert.equal(view().orders.at(-1).consumed,32)
  call('equip',{id,target},/签收/)
  assert.deepEqual(resume(w).accounts(),w.accounts())
})
test('T038 one-use maintenance, no premature consumption or re-entry',()=>{
  const o={id:'I1',city:'G1',item:'AR5',status:'已签收',location:'G1',target:'G1'}
  const s={turn:2,blocked:[],ledger:createLedger({'@item/I1':{gear:1}}),weather:{damage:{}},civic:{trades:[o],cities:{G1:{id:'G1'}}}}
  const use=()=>purchase.order(s,{action:'repair',id:'I1',city:'G1'})
  assert.throws(use,/无需/)
  s.weather.damage.G1={hull:60}
  assert.equal(equipped(s,'repairTurns','G1'),-2)
  use()
  assert.throws(use,/签收/)
  s.turn=5
  purchase.turn(s)
  assert.equal(s.weather.damage.G1.hull,100)
  assert.equal(s.ledger.balances['@item/I1'].gear,0)
})
import {authorize,ballot,redistribute} from './council.mjs'
import {monthlyPP,localSupport} from './vendor/dot/government.mjs'
test('T039 voting and seats, strict thresholds, PP, monthly replay',()=>{
  for(const n of [29,30,44,45]){
    const g={seats:[40,35,25],support:[n,n,n],pp:20}
    if(n<30)assert.throws(()=>authorize(g,2,true),/否决/)
    else assert.equal(authorize(g,2,true),n<45?10:0)
  }
  assert.equal(ballot({seats:[40,35,25],support:[20,60,80]}).support,49)
  assert.equal(localSupport(50,61,81),49)
  assert.equal(localSupport(50,60,80),50)
  assert.deepEqual(redistribute([40,35,25],[1,1,1],[1,1,2]),[37,33,30])
  assert.equal(monthlyPP({pp:199,stability:50,defaults:1}).credited,1)
  const w=game()
  advance(w,18)
  const g=w.economy('G1','council')
  assert.equal(g.seats.reduce((x,y)=>x+y),100)
  assert.equal(g.months.length,3)
  assert.deepEqual(resume(w).economy('G1','council'),g)
})
test('T040 proportional cancellation, minimum term, real production and replacement',()=>{
  const w=game(),v=()=>w.economy('G1','policy')
  const act=(id,deny)=>command(w,'policy','G1','enact',{id,negotiate:true},deny)
  assert.equal(v().rows.length,12)
  act('P01')
  act('P02',/同组/)
  advance(w,3)
  const before=v().pp
  command(w,'policy','G1','cancel',{id:'P01'})
  assert.equal(v().pp,before+3)
  act('P01')
  advance(w,11)
  assert.equal(v().rates.laborBP,undefined)
  advance(w)
  assert.equal(v().rates.laborBP,200)
  assert.equal(w.accounts().rows.G1.laborBP,200)
  advance(w,35)
  act('P02',/任期/)
  advance(w)
  act('P02')
  advance(w,11)
  assert.equal(v().rates.laborBP,200)
  advance(w)
  assert.equal(v().rates.laborBP,700)
  assert.deepEqual(resume(w).economy('G1','policy'),v())
  const next=game()
  command(next,'policy','G1','enact',{id:'P09'})
  issue(next,'Produce',{city:'G8',lines:['REC01']})
  advance(next,18)
  assert.equal(next.accounts().rows.G8.factory.civil,4480000)
})
import {validateFocus} from './focus.mjs'
test('T041 P01 all 19 nations, both routes, exclusive receipt and delivery',()=>{
  const nations=new Set(openings.starts.map(o=>o.id))
  assert.equal(nations.size,19)
  for(const actor of nations)for(const branch of [2,3]){
    const w=game(actor,actor==='GAU'?1029:1096),city=w.view().account
    const v=()=>w.economy(city,'focus')
    const rows=v().rows
    assert.equal(rows.length,6)
    const id=n=>actor+'_F'+n
    const begin=(n,deny)=>command(w,'focus',city,'start',{id:id(n)},deny)
    begin(6,/任一/)
    for(const n of [1,branch,branch+2,6]){
      const row=rows.find(t=>t.id===id(n))
      let waited=0
      while(v().pp<row.pp&&waited++<24)advance(w,6)
      begin(n)
      if(n===branch)begin(5-branch,/已占用/)
      advance(w,row.turns)
      assert.equal(v().reports.at(-1).id,id(n))
      if(n===branch)begin(5-branch,/互斥/)
    }
    begin(6,/已完成/)
    assert.equal(v().reports.length,4)
    if(actor==='URS'||actor==='GAU')assert.deepEqual(resume(w).economy(city,'focus'),v())
    if(actor==='KZD'&&branch===3)assert.equal(v().reports[2].deliveries[0].status,'待接水源')
    assert.throws(()=>validateFocus([{...rows[0],allOf:['bad']}]),/bad/)
  }
})
import {relations,relation,permits} from './relations.mjs'
import {settle} from './foreign.mjs'
test('T042 negotiation delay, treaty tariff, transit scope, embargo and expiry',()=>{
  assert.equal(Object.keys(relations).length,159)
  const w=game('YEN',1096),city='YEN63',to='HIG'
  const propose=(id,denied)=>command(w,'foreign',city,'propose',{to,id},denied)
  command(w,'foreign',city,'propose',{to:'YEN',id:'REL'},/SAME/)
  const before=w.accounts().treasury
  propose('REL')
  propose('REL',/谈判/)
  assert.equal(w.accounts().treasury,before-200)
  propose('TRADE')
  advance(w,5)
  const r=w=>w.economy(city,'foreign',{to}).r
  assert.equal(r(w).relation,0)
  advance(w)
  assert.equal(r(w).tariffBP,300)
  assert.equal(r(w).militaryTransit,false)
  assert.equal(r(w).relation,12)
  propose('PASS')
  advance(w,6)
  assert.ok(r(resume(w)).militaryTransit)
  advance(w,36)
  assert.equal(r(w).militaryTransit,false)
  advance(w,30)
  assert.equal(r(w).tariffBP,600)
  const ban=game('YEN',1096)
  const q=ban.economy(city,'trade').quotes.find(x=>x.offer==='TR08')
  issue(ban,'Import',{city,offer:'TR08',amount:q.escrowCents,until:q.until})
  issue(ban,'ShipImport',{id:'I1'})
  command(ban,'foreign',city,'propose',{id:'BAN',to})
  advance(ban,9)
  assert.ok(r(ban).embargo)
  assert.ok(ban.economy(city,'trade').trades[0].blocked)
  assert.deepEqual(r(resume(ban)),r(ban))
})
test('T043 six-turn phases, claims, withdrawal, mediation, failed talks and replay',()=>{
  const city='G1',to='VIC'
  for(const outcome of ['withdrawn','mediated','failed']){
    let w=game()
    const v=()=>w.economy(city,'bargain',{to})
    const run=(action,args={},deny)=>command(w,'bargain',city,action,{to,id:'D1',...args},deny)
    run('open',{claim:'invalid'},/主张/)
    run('open',{claim:v().claims[0]})
    run('add',{demand:v().demands[0]})
    run('add',{demand:v().demands[1]},/ESCALATION/)
    advance(w,5)
    assert.equal(v().phase,1)
    advance(w)
    assert.equal(v().phase,2)
    run('add',{demand:v().demands[1]})
    if(outcome==='withdrawn')run('withdraw')
    if(outcome==='mediated')run('mediate')
    advance(w,6)
    w=resume(w)
    if(outcome==='failed')run('add',{demand:v().demands[2]},/锁定/)
    advance(w,6)
    assert.equal(v().p.status,outcome)
    assert.equal(v().p.tension,16)
    assert.equal(v().p.warUnlocked,outcome==='failed')
    assert.ok(!v().r.war)
    assert.deepEqual(resume(w).economy(city,'bargain',{to}),v())
  }
})
import {hostile,defenders} from './war.mjs'
test('T044 actual war authorization, truce scope, neutral third party, one peace settlement',()=>{
  const w=game(),city='G1'
  const act=(id,to,deny)=>command(w,'war',city,'submit',{to,id,amount:id==='PEACE'?100:0},deny)
  const get=to=>w.economy(city,'war',{to})
  act('WAR','VIC',/依据/)
  act('TRUCE','LEI')
  advance(w,6)
  assert.ok(get('LEI').r.active.some(t=>t.id==='TRUCE'))
  act('PEACE','LEI')
  advance(w,6)
  assert.equal(get('LEI').r.war,false)
  act('PEACE','LEI',/交战|冷却|有效期/)
  assert.equal(get('LEI').history.at(-1).paid,100)
  assert.equal(get('URS').r.war,false)
  assert.deepEqual(resume(w).economy(city,'war',{to:'LEI'}),get('LEI'))
  const x=game(),to='VIC'
  command(x,'bargain',city,'open',{to,claim:'议会观望'})
  advance(x,17)
  const late=x.operation('National',{domain:'war',city,to,id:'WAR',action:'submit'})
  command(x,'bargain',city,'mediate',{to,id:'D1'})
  assert.equal(x.submit(late).accepted,false)
  command(resume(x),'war',city,'submit',{to,id:'WAR'},/依据/)
  const z=game()
  command(z,'bargain',city,'open',{to,claim:'议会观望'})
  advance(z,30)
  command(z,'war',city,'submit',{to,id:'WAR'})
  advance(z)
  assert.ok(z.economy(city,'war',{to}).r.war)
  const s={actors:['GAU'],map:1029,turn:2,civic:{foreign:{changes:{},agreements:[
    {id:'ALLY',parties:['VIC','LEI'],from:1,until:5},
    {id:'TRUCE',key:JSON.stringify([1029,'GAU','LEI']),center:[1,1],radius:3,from:1,until:5}]}}}
  assert.equal(hostile(s,'LEI',[1,1]),false)
  assert.equal(hostile(s,'LEI',[8,1]),true)
  assert.deepEqual(defenders(s,'GAU','LEI',2),['VIC'])
  assert.deepEqual(defenders(s,'LEI','GAU',2),[])
  assert.deepEqual(defenders(s,'GAU','LEI',5),[])
})
import initialArmy from './content/v7/mobilization.json' with {type:'json'}
test('T045 army headcount, kit ledger, workshop, technology, retirement',()=>{
  for(const row of openings.starts){
    const w=game(row.id,row.map)
    const v=w.economy(w.view().account,'forces')
    const roster=v.groups.flatMap(g=>g.units)
    assert.ok(roster.some(u=>u.type==='SPEC_'+row.id))
    assert.equal(roster.reduce((n,u)=>n+u.people,0),initialArmy[row.map][row.id].active)
  }
  const w=game(),city='G4'
  command(w,'forces',city,'train',{id:'INF',group:'GAU1'},/缺武器/)
  command(w,'forces',city,'make',{id:'EQ_AIR'},/技术/)
  issue(w,'Produce',{city,lines:['REC02']})
  command(w,'forces',city,'make',{id:'EQ_INF'})
  advance(w,6)
  assert.equal(w.economy(city,'forces').kits.EQ_INF,1)
  const unit=w.economy(city,'forces').groups[0].units[0]
  command(w,'forces',city,'retire',{id:unit.id,group:'GAU1'})
  assert.equal(resume(w).economy(city,'forces').kits.EQ_INF,2)
})
import {maneuver} from './maneuver.mjs'
import {groupsAtStart} from './forces.mjs'
test('T046 march, hold, scout, contact, withdrawal and fog',()=>{
  const w=game(),read=()=>w.economy('G1','maneuver'),g=()=>read().groups[0]
  const go=(action,args={},reason)=>command(w,'maneuver','G1',action,{group:'GAU1',...args},reason)
  go('move',{target:[205,109]},/通行/)
  go('move',{target:[-1,0]},/不可达/)
  go('move',{target:[160,109],minimum:13,deadline:2})
  advance(w,2);assert.match(g().status,/待命/)
  advance(w);assert.match(g().status,/最晚/)
  go('move',{target:[205,109],stance:'attack',waypoints:[[160,109]]})
  for(let i=0;i<85&&g().remaining;i++)advance(w)
  assert.match(g().status,/遭遇/)
  go('scout')
  assert.deepEqual(Object.keys(read().contacts[0]).sort(),['actor','id','position','turn'])
  assert.deepEqual(resume(w).economy('G1','maneuver'),read())
  advance(w,3);assert.equal(read().contacts.length,0)
  go('retreat');advance(w,3);go('hold')
  assert.match(g().status,/待命/)
})
test('T046 invalid paths, revoked entry and same tile encounter',()=>{
  const g=groupsAtStart({map:1029},'GAU')[0],enemy=groupsAtStart({map:1029},'LEI')[0]
  const s={map:1029,actors:['GAU'],turn:1,freight:{moves:{}},civic:{forces:{groups:[g]},cities:{},foreign:{agreements:[],changes:{},control:{}}}}
  maneuver.open(s)
  enemy.position=g.position
  s.civic.maneuver.armies.LEI=[enemy]
  for(const [p,msg] of [[[158,109],/遭遇/],[[159,109],/中断/],[[205,109],/中断/]]){
    if(p[0]===205){g.position=[204,109];s.civic.foreign.agreements=[]}
    g.order={path:[p],stance:'normal',minimum:0}
    maneuver.turn(s)
    assert.match(g.status,msg)
  }
})
import {damage,lose} from './combat.mjs'
import {newUnit} from './forces.mjs'
function front(){
  const w=game()
  command(w,'maneuver','G4','move',{group:'GAU1',target:[205,109],stance:'attack'})
  for(let i=0;i<80&&w.economy('G4','maneuver').groups[0].remaining;i++)advance(w)
  command(w,'maneuver','G4','scout',{group:'GAU1'})
  return w
}
test('T047 M01 defense, counter, zero, prisoner',()=>{
  const a=newUnit('INF','a'),b=newUnit('GUARD','b')
  assert.equal(damage(a,b),18)
  assert.equal(damage(a,b,{counter:true}),12)
  assert.equal(damage(a,b,{cover:.8}),10)
  assert.equal(damage(newUnit('MED','m'),a),0)
  assert.equal(damage(newUnit('CAST','c'),a)>0,true)
  const s={actors:['GAU'],civic:{combat:{pool:[]}}}
  lose(s,{actor:'LEI',home:'T1'},b,b.people,true)
  assert.equal(s.civic.combat.pool[0].captured,newUnit('GUARD','b').people)
  assert.equal(damage(a,b),0)
})
test('T047 actual combat and replay',()=>{
  const w=front(),read=w=>w.economy('G4','combat'),opts=read(w).options
  const attack=args=>command(w,'combat','G4','attack',args)
  const a=opts.find(a=>a.target.endsWith('-2'))
  assert.ok(a)
  const pop=w.population(),r=attack(a)
  assert.ok(r.strike.hp&&r.back.hp)
  assert.equal(pop-w.population(),r.back.killed)
  command(w,'combat','G4','attack',a,/不可攻击/)
  const more=read(w).options.find(b=>b.target===a.target)
  assert.ok(!attack(more).back)
  assert.deepEqual(read(resume(w)),read(w))
})
import {rout,eligible} from './combat.mjs'
test('T047 encirclement, no distant retaliation and demobilization',()=>{
  const s={actors:['GAU'],map:1029,turn:5,civic:{combat:{pool:[]},maneuver:{armies:{LEI:[]}}}}
  const g=groupsAtStart(s,'LEI')[0]
  s.civic.maneuver.armies.LEI.push(g)
  const before=g.units.reduce((n,x)=>n+x.people,0)
  assert.ok(!eligible(s,g,g.units[1],2,true))
  g.units[1].morale=10
  rout(s,g)
  assert.equal(s.civic.combat.pool.reduce((n,x)=>n+x.captured,0),before)
  const w=game(),pop=w.population()
  command(w,'forces','G4','retire',{group:'GAU1',id:'1029-GAU-GAU1-1'})
  assert.equal(w.population(),pop)
})
import {nursing} from './logistics.mjs'
import freightRules from './content/v7/traffic.json' with {type:'json'}
test('T048 shared capacity on a closed road, medicine and food',()=>{
  const old=freightRules[1029].changes
  freightRules[1029].changes=[{road:'FR0740',closed:true,start:2,until:4}]
  try{
    const w=game()
    for(const cargo of ['med','supply'])command(w,'logistics','G13','send',{target:'DGAU01',quantity:1,cargo})
    issue(w,'Send',{source:'DGAU01',target:'G13',cargo:'food',quantity:1})
    advance(w)
    const progress=()=>w.freight().shipments.map(t=>t.pathIndex),before=progress()
    advance(w,3)
    assert.deepEqual(progress(),before)
    advance(w,2)
    assert.notDeepEqual(progress(),before)
  }finally{freightRules[1029].changes=old}
})
test('T048 supply depleted and restored without double charging',()=>{
  const w=game()
  advance(w,28)
  const before=w.inventory('G4').supply,info=()=>w.economy('G4','logistics').groups[0]
  assert.ok(info().hungry>=3)
  command(w,'logistics','G4','restock',{group:'GAU1'})
  assert.equal(w.inventory('G4').supply,Math.max(0,before-72))
  assert.deepEqual(resume(w).economy('G4','logistics').groups[0],info())
  const a=newUnit('INF','a'),b=newUnit('GUARD','b')
  assert.equal(damage({...a,hungry:2},b),13)
})
test('T048 delayed medicine and beds, overdue missing people',()=>{
  const stock={med:0,energy:3},row={actor:'GAU',city:'G4',wounded:700,missing:15,turn:1}
  const c={id:'G4',buildings:{CLINIC:1},flows:[]}
  const s={actors:['GAU'],blocked:[],weather:{damage:{}},ledger:{balances:{G4:stock}},turn:13,
    civic:{cities:{G4:c},combat:{pool:[row]},logistics:{resettle:[],beds:{}}}}
  nursing(s);assert.match(row.wait,/药品/)
  stock.med=2
  nursing(s);nursing(s)
  assert.equal(row.wounded,200);assert.equal(stock.med,1);assert.equal(s.civic.logistics.resettle.length,1)
})
import {aviation,interception} from './aviation.mjs'
import {fortifications} from './fortifications.mjs'
test('T049 anti-air deduplication, landing slots, abort and weather',()=>{
  const aa=id=>({id,observed:true,ammo:1,rate:.22})
  assert.ok(Math.abs(interception([aa(1),aa(1),aa(2),{...aa(3),ammo:0},{...aa(4),observed:false}]).p-.3916)<1e-9)
  const w=game()
  command(w,'aviation','G4','sortie',{},/仅现代/)
  const s={seed:1,map:1096,turn:1,actors:['URS'],sky:{events:[]},freight:{moves:{}},civic:{foreign:{control:{},agreements:[],changes:{}},
    research:{completed:['T13'],effects:{sortieRange:2}},maneuver:{armies:{},lastSeen:{}}}}
  const g=groupsAtStart(s,'URS')[0],city=g.at,c={id:city,buildings:{STRIP:1,TRENCH:1,BUNKER:2},flows:[]}
  s.civic.cities={[city]:c};s.civic.forces={groups:[g]}
  const stock={energy:10,supply:10};s.ledger={balances:{[city]:stock}}
  aviation.open(s)
  const u=newUnit('EYE','eye');g.units.push(u)
  const b={action:'sortie',city,group:g.id,id:u.id,target:g.position}
  assert.equal(fortifications(s,{...g,at:null}).cover,0)
  assert.equal(fortifications(s,g).cover,.44)
  const bad=[{center:g.position,radius:1,start:1,end:2}]
  s.sky.events=bad
  assert.throws(()=>aviation.order(s,b),/危险天气/)
  s.sky.events=[]
  aviation.order(s,b)
  assert.throws(()=>aviation.order(s,b),/起降位/)
  s.sky.events=bad;aviation.turn(s);aviation.turn(s)
  assert.equal(s.civic.aviation.flights[0].status,'中断返航')
  assert.equal(stock.energy,8)
  s.sky.events=[];s.turn++
  aviation.order(s,b);aviation.turn(s);aviation.turn(s)
  assert.equal(s.civic.aviation.flights[1].status,'侦察完成')
  assert.equal(stock.supply,8)
})
test('T049 actual defensive works',()=>{
  const w=game()
  issue(w,'Produce',{city:'G4',lines:['REC01']})
  issue(w,'Build',{city:'G4',type:'TRENCH'})
  advance(w,8)
  assert.equal(w.economy('G4','aviation').sites[0].cover,.1)
})
import {components,ability} from './towers.mjs'
test('T050 M02 split network and 19 conditional specialties',()=>{
  const w=game(),{nodes,parts}=w.economy('G4','towers')
  assert.equal(parts[0].length,8)
  nodes.T2.broken=true;nodes.T4.broken=true
  assert.deepEqual(components(nodes,1).map(x=>x.length),[3,2,1])
  nodes.T7.power=false;nodes.T3.tuned=false
  assert.equal(components(nodes,1)[0].length,1)
  const samples={URS:{terrain:'i'},KAZ:{steps:2,terrain:'.'},VIC:{runningFactory:true},LEI:{network:true},YEN:{legal:true,admin:true},
    HIG:{terrain:'f'},KZD:{escort:'refugees',together:true},SIR:{city:true},LAT:{escort:'envoy',together:true},IBR:{sea:true,light:true},
    RIM:{repairing:true,railDamage:true},SAR:{terrain:'d',water:1},MIN:{ally:true},SIE:{disaster:true},BOL:{hungry:1},COL:{age:11},
    KJE:{terrain:'m'},SAM:{stale:6},GAU:{participated:true,sinceCapture:1}}
  for(const [k,input] of Object.entries(samples)){
    assert.ok(ability('SPEC_'+k,input)>0,k)
    assert.equal(ability('SPEC_'+k,{terrain:'.'}),0,k)
  }
  assert.ok(game('LEI').economy('L1','towers').spec.some(t=>t.active===1))
})
import roster from './content/v7/officers.json' with {type:'json'}
import {eligibleOfficer,growOfficer,trigger,officerEffect} from './officers.mjs'
test('T051 roster and handover across starts',()=>{
  assert.equal(new Set(roster.rows.map(o=>o.id)).size,54)
  for(const {id,map} of openings.starts){
    const w=game(id,map),list=w.economy(w.view().account,'officers')
    assert.ok(list.rows.some(o=>o.available),id)
  }
  const w=game(),b={group:'GAU1',id:'GAU_O1',roleId:'chief'}
  command(w,'officers','G4','appoint',b)
  command(w,'officers','G4','appoint',{...b,group:'GAU2'},/任职/)
  command(w,'officers','G4','recall',b)
  command(w,'officers','G4','appoint',b,/交接/)
  advance(w);command(w,'officers','G4','appoint',b)
  advance(w);assert.deepEqual(resume(w).economy('G4','officers'),w.economy('G4','officers'))
})
test('T051 officer expiration, skill maximum and XP cap',()=>{
  const o={...roster.rows[0],ready:0,group:'URS1',roleId:'chief',xp:0,level:1}
  const s={actors:['URS'],turn:1,epoch:[1029,8,1],civic:{gov:{completed:[]},officers:[o,{...o,roleId:'deputy'}]}}
  const g=groupsAtStart({map:1029},'URS')[0]
  trigger(s,g,o.skill.when)
  assert.equal(officerEffect(s,g,o.skill.stat),o.skill.value)
  growOfficer(o,1,5);growOfficer(o,1,5);assert.equal(o.xp,6)
  for(let i=2;i<=60;i++)growOfficer(o,i,6)
  assert.equal(o.level,6);assert.ok(Math.max(o.command,o.planning,o.logistics)<=10)
  s.turn=72*34;assert.ok(!eligibleOfficer(s,o))
})
test('T051 real battle grants XP once',()=>{
  const w=front()
  command(w,'officers','G4','appoint',{group:'GAU1',id:'GAU_O1',roleId:'chief'})
  advance(w)
  const b=w.economy('G4','combat').options[0]
  command(w,'combat','G4','attack',b)
  assert.equal(w.economy('G4','officers').rows[0].xp,5)
})
import {events,eligible as eventReady,scan,table} from './events.mjs'
test('T052 phase, priority, actor, end of window and missing power',()=>{
  const w=game(),read=()=>w.economy('G4','events')
  assert.equal(read().rows[0].id,'A01')
  assert.ok(read().rows[0].choices.every(c=>!c.reason))
  advance(w);assert.ok(read().expired.includes('A01'))
  const s={turn:6,map:1096,actors:['URS'],epoch:[1096,11,1],blocked:[],civic:{gov:{nation:'URS'},cities:{URS01:{id:'URS01'}}}}
  events.open(s)
  const d=s.civic.events,e=table.get('B09'),ready=()=>eventReady(s,e,'interrupt')
  d.fields={coreDetached:1,headingToLungmen:1,alertHours:36,powered:1}
  assert.ok(!ready());s.turn++;assert.ok(ready())
  assert.ok(!eventReady(s,e,'beforeOrders'))
  delete d.fields.powered;assert.ok(!ready())
  d.fields.powered=1;delete s.civic.gov.nation;assert.ok(!ready())
  s.civic.gov.nation='URS';scan(s,'interrupt');scan(s,'interrupt')
  assert.deepEqual(d.queue,['B09'])
  s.turn=18;assert.ok(ready());s.turn++;assert.ok(!ready())
  assert.ok(!eventReady(s,{...e,trigger:{rule:'open',phase:'interrupt',window:'第 19 回合'}},'interrupt'))
  assert.ok(!eventReady(s,{...e,trigger:{rule:'open',phase:'interrupt',window:[1,25],historyOrDecision:'N0'}},'interrupt'))
})
import {arrived} from './decisions.mjs'
test('T053 C09 transaction, delayed settlement, restart and rollback',()=>{
  let w=game('LEI')
  const read=()=>w.economy('L1','events')
  advance(w,203)
  const draft=table.get('C09').choices[0]
  const choose=(choice,denied)=>command(w,'events','L1','decide',{event:'C09',choice},denied)
  draft.effects.push({op:'command',key:'NOT_REGISTERED',after:0,args:[]})
  try{choose('C09.A',/未接入/);assert.deepEqual(read().values,{})}finally{draft.effects.pop()}
  choose('C09.B')
  choose('C09.B',/已决/)
  assert.equal(read().pending.length,3)
  advance(w,4);w=resume(w);advance(w,1)
  assert.ok(read().pending.every(t=>!t.done))
  advance(w)
  assert.deepEqual(read().pending.map(t=>!!t.done),[true,false,false])
  advance(w,12)
  assert.deepEqual(read().pending.map(t=>t.done),[210,216,222])
})
test('T053 real receipt required, delivery and duplicate decision',()=>{
  const w=game(),job={shipments:['S1'],meta:{turn:1,choice:'A17.A'}}
  const check=()=>arrived({freight:w.freight(),civic:{events:{bound:{S1:'A17.A'}}}},job)
  command(w,'events','G1','decide',{event:'A01',choice:'A01.A'},/NO_STOCK/)
  issue(w,'Send',{source:'G1',target:'G18',quantity:1})
  assert.ok(!check());advance(w,9);assert.ok(!check())
  issue(w,'Receive',{shipmentId:'S1'})
  assert.ok(check())
  job.meta.choice='A17.B';assert.ok(!check())
})
