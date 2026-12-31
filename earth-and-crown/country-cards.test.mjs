import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import release from './content/v7/campaign.json' with {type:'json'}
import focus from './content/v7/focus.json' with {type:'json'}
import studies from './content/v7/supplies.json' with {type:'json'}
import officers from './content/v7/officers.json' with {type:'json'}
import openings from './content/v7/civic.json' with {type:'json'}
import moves from './content/v7/moves.json' with {type:'json'}
import atlas from './atlas.json' with {type:'json'}
import {localRights} from './transit.mjs'
import {controller} from './foreign.mjs'
import {fixture} from './story-fixtures.mjs'
import {events,table,eligible,scan,priority} from './events.mjs'
import {execute} from './vendor/dot/commands.mjs'
import {domainOrder} from './domains.mjs'
import {openingRecord,specialty,logisticsProbe,paths,techs} from './country-audit.mjs'
import {types} from './forces.mjs'
import {traffic} from './traffic.mjs'
import {openCampaign,ordersFrom} from './warehouse.mjs'
import {start} from './story-fixtures.mjs'
import {ability,bonus,towers} from './towers.mjs'
import {occupyTower} from './tower-grid.mjs'
import {options as moveOptions} from './relocation.mjs'
import {townPlan} from './towns.mjs'
import {modernSignals,gridRate} from './continental.mjs'
import {districtSignals,passState} from './local-events.mjs'
import {world} from './freight.mjs'
import {settle} from './decisions.mjs'
import {reach} from './finance.mjs'
import {metrics} from './review.mjs'
import {maneuver,opponents,point} from './maneuver.mjs'
import {update} from './relations.mjs'
import {hexDistance} from './vendor/dot/map.mjs'

for(const [i,[actor,ids]] of Object.entries(release.national).entries()){
  const card='T'+String(i+99).padStart(3,'0')
  const maps=openings.starts.filter(x=>x.id===actor).map(x=>x.map)
  for(const event of ids)for(const side of ['A','B']){
    const choice=event+'.'+side
    test(card+' '+choice+' rights, rollback, one receipt and correct successors',()=>{
      const e=table.get(event),c=e.choices.find(x=>x.id===choice),{s,city}=fixture(e,c)
      assert.equal(actor,e.nation)
      const req={schema:6,gameId:s.gameId,map:s.map,actor,kind:'National',turn:s.turn,phase:s.phase,
        expectedRevision:s.revision,idempotencyKey:choice,body:{domain:'events',action:'decide',city,event,choice}}
      const before=structuredClone(s),phase=e.trigger.phase
      assert.ok(eligible(s,e,phase))
      assert.ok(!eligible(fixture(e,c,'rule_false').s,e,phase))
      const row=events.view(s,city).rows.find(r=>r.id===event)
      assert.ok(row.actor&&row.places.length&&row.choices.every(x=>x.preview))
      assert.ok(!execute(s,{...req,actor:'OTHER'},domainOrder).accepted)
      assert.equal(execute(s,req,(draft,r,id)=>{domainOrder(draft,r,id);throw Error('rollback')}).reason,'rollback')
      assert.deepEqual(s,before)
      const result=execute(s,req,domainOrder)
      assert.ok(result.accepted,result.reason)
      const after=result.state,d=after.civic.events
      assert.equal(d.decisions[event].choice,choice)
      assert.equal(d.decisions[event].receiptId,result.receipt.id)
      assert.deepEqual(d.watch,[...new Set(c.followUps??e.followUps??[])].filter(k=>!d.expired.includes(k)))
      const snapshot=structuredClone(after)
      assert.ok(execute(after,req,domainOrder).replayed)
      assert.deepEqual(after,snapshot)
      assert.ok(!eligible(after,e,phase))
      if(e.trigger.window[1]){
        s.turn=e.trigger.window[1]+1
        scan(s,phase)
        assert.ok(s.civic.events.expired.includes(event)&&!s.civic.events.decisions[event])
      }
    })
  }
  test(card+' roster, seat, objective and actual starting unit',()=>{
    for(const start of openings.starts.filter(x=>x.id===actor)){
      const r=openingRecord(actor,start.map)
      assert.equal(r.seat,start.seat)
      assert.ok(r.objective_visible&&r.station)
      assert.equal(r.starting_unit,'SPEC_'+actor)
      assert.deepEqual(r.roster_ids,officers.rows.filter(o=>o.nation===actor&&o.period<=start.map&&o.availableUntil>=start.map).map(o=>o.id))
      for(const o of r.roles)assert.equal(o.available,o.unlock==='开局在册')
    }
  })
  test(card+' specialty isolated active and inactive',()=>{
    const type='SPEC_'+actor
    assert.equal(specialty(type,true).observed_bonus,types.get(type).ability.bonus)
    assert.equal(specialty(type,false).observed_bonus,0)
  })
  for(const map of maps){
    test(card+' ('+map+') focus choices and real permanent modifiers survive reload',()=>{
      const {out}=paths(actor,map)
      for(const node of focus.filter(x=>x.nation===actor)){
        const r=out[node.id+'/complete']
        assert.equal(r.turns,node.turns)
        assert.equal(r.pp_cost,node.pp)
        assert.equal(r.flag,node.setsFlag)
        assert.deepEqual(r.effects,node.effects)
        assert.deepEqual(r.on_complete,node.onComplete)
      }
    })
    test(card+' ('+map+') national research completes exactly once and applies to special units',()=>{
      const out=techs(actor,map)
      for(const topic of studies.topics.filter(x=>x.nation===actor)){
        const r=out[topic.id+'/complete']
        assert.equal(r.completion_count,1)
        assert.equal(r.turns,topic.turns)
        assert.deepEqual(r.applied_effect,topic.effect)
      }
    })
    test(card+' ('+map+') fulfilled transport against closed road and retry',()=>{
      const [clear,blocked]=logisticsProbe(actor,map)
      assert.ok(clear.signed?.id&&clear.delivery_count===1&&!clear.duplicate_debit_count)
      assert.ok(!blocked.signed&&blocked.wait&&blocked.delivery_count===0&&!blocked.duplicate_debit_count)
      assert.deepEqual(clear.route,blocked.route)
    })
  }
}

test('T099 empty c.followUps preserves [] in watch and priority never substitutes for prerequisites',()=>{
  for(const [prevId,nextId] of [['NURS01','NURS02'],['NURS03','NURS04'],['NURS07','NURS08'],['NURS09','NURS10']]){
    const prev=table.get(prevId),next=table.get(nextId)
    assert.deepEqual(prev.followUps,[nextId])
    assert.deepEqual(prev.choices[0].followUps,[nextId])
    assert.deepEqual(prev.choices[1].followUps,[])
    const basePriority=next.trigger.priority,boosted=basePriority+next.trigger.boostIf.priorityPlus
    for(const side of ['A','B']){
      const choice=prevId+'.'+side,c=prev.choices.find(x=>x.id===choice)
      const {s,city}=fixture(prev,c)
      const r=execute(s,{schema:6,gameId:s.gameId,map:s.map,actor:'URS',kind:'National',turn:s.turn,phase:s.phase,
        expectedRevision:s.revision,idempotencyKey:choice,body:{domain:'events',action:'decide',city,event:prevId,choice}},domainOrder)
      assert.ok(r.accepted,r.reason)
      const after=r.state,d=after.civic.events
      assert.deepEqual(d.watch,side==='A'?[nextId]:[])
      assert.equal(priority(d,next),side==='A'?boosted:basePriority)
      const bad=fixture(next,next.choices[0],'rule_false',structuredClone(after)).s
      assert.equal(priority(bad.civic.events,next),side==='A'?boosted:basePriority)
      assert.ok(!eligible(bad,next,next.trigger.phase))
      assert.ok(!bad.civic.events.queue.includes(nextId))
      const good=fixture(next,next.choices[0],'inside',structuredClone(after)).s
      assert.equal(priority(good.civic.events,next),side==='A'?boosted:basePriority)
      assert.ok(eligible(good,next,next.trigger.phase))
      assert.ok(good.civic.events.queue.includes(nextId))
    }
  }
})

test('T102 NLEI07.A/B capacity command adjusts road capacity for exact duration and recovers',()=>{
  const e=table.get('NLEI07')
  for(const [side,delta,duration] of [['A',-1,6],['B',2,12]]){
    const choice='NLEI07.'+side,c=e.choices.find(x=>x.id===choice)
    const {s,city}=fixture(e,c)
    s.civic.network.adjustments=[{from:s.turn-1,until:s.turn+2,amount:1,choice:'prior'}]
    const roadId=[...traffic(s.map,s.turn,s.sky,s.civic.network).roads.values()].find(r=>r.capacity>=4).id
    const baseAt=turn=>traffic(s.map,turn,s.sky,s.civic.network).capacity({roadId})
    const beforeNow=baseAt(s.turn),beforeLater=baseAt(s.turn+2),beforeEnd=baseAt(s.turn+duration)
    const r=execute(s,{schema:6,gameId:s.gameId,map:s.map,actor:'LEI',kind:'National',turn:s.turn,phase:s.phase,
      expectedRevision:s.revision,idempotencyKey:choice,body:{domain:'events',action:'decide',city,event:'NLEI07',choice}},domainOrder)
    assert.ok(r.accepted,r.reason)
    const after=r.state
    const capAt=turn=>traffic(after.map,turn,after.sky,after.civic.network).capacity({roadId})
    assert.equal(capAt(after.turn),beforeNow+delta)
    assert.equal(capAt(after.turn+2),beforeLater+delta)
    assert.equal(capAt(after.turn+duration-1),beforeEnd+delta)
    assert.equal(capAt(after.turn+duration),beforeEnd)
  }
})

test('T108 NIBR01.B survey only records SEA2 survey without granting agreements or beacons',()=>{
  const e=table.get('NIBR01'),c=e.choices.find(x=>x.id==='NIBR01.B')
  const {s,city}=fixture(e,c)
  const r=execute(s,{schema:6,gameId:s.gameId,map:s.map,actor:'IBR',kind:'National',turn:s.turn,phase:s.phase,
    expectedRevision:s.revision,idempotencyKey:'NIBR01.B-survey',body:{domain:'events',action:'decide',city,event:'NIBR01',choice:'NIBR01.B'}},domainOrder)
  assert.ok(r.accepted,r.reason)
  const after=r.state
  assert.deepEqual(after.civic.network.surveys?.SEA2,{actor:'IBR',choice:'NIBR01.B',at:s.turn})
  assert.equal(after.civic.network.beacons,undefined)
  assert.deepEqual(after.civic.foreign.agreements,[])
  for(const hist of ['B02','D01','D02']){
    const he=table.get(hist)
    assert.ok(!eligible(after,he,he.trigger.phase))
  }
})

test('T112 SIE01 retains 1096 fixed-settlement property and SPEC_SIE disaster specialty toggles cleanly',()=>{
  assert.ok(!moves.modern.includes('SIE01'))
  assert.ok(!moveOptions(1096).includes('SIE01'))
  const w=ordersFrom(openCampaign,true)(start('SIE',1096),'t112-fixed-sie')
  const s=w.snapshot()
  assert.ok(s.civic.cities.SIE01)
  assert.equal(s.freight.moves.SIE01,undefined)
  assert.deepEqual(w.moveQuote({city:'SIE01',station:'SIE51',percent:50}),{ok:false,reason:'NO_RIGHT'})
  const before=w.checkpoint()
  const moveAttempt=w.submit(w.operation('Move',{city:'SIE01',station:'SIE51',percent:50}))
  assert.equal(moveAttempt.accepted,false)
  assert.equal(moveAttempt.reason,'NO_RIGHT')
  assert.equal(w.checkpoint(),before)

  const g=s.civic.forces.groups.find(x=>x.units.some(u=>u.type==='SPEC_SIE'))
  const u=g.units.find(x=>x.type==='SPEC_SIE')
  assert.equal(specialty('SPEC_SIE',true).observed_bonus,4000)
  assert.equal(specialty('SPEC_SIE',false).observed_bonus,0)
  s.sky={...s.sky,events:[]}
  assert.equal(bonus(s,g,u,'recoveryBP'),0)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_SIE').active,0)
  s.sky={...s.sky,events:[{id:'T112_D',kind:'火山',center:g.position.slice(),radius:1}]}
  assert.equal(bonus(s,g,u,'recoveryBP'),4000)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_SIE').active,4000)
})

test('T113 BOL01 vs BOL57 legal/admin/control/tax, SPEC_BOL cut_supply specialty, and B23/D05/D06 non-eligible at 1096 start',()=>{
  const b01=atlas[1096].cities.find(c=>c.id==='BOL01')
  const b57=atlas[1096].cities.find(c=>c.id==='BOL57')
  assert.equal(b01.legal,'BOL')
  assert.equal(b01.rights.admin,'DOS')
  assert.equal(localRights(b01).tax,'BOL')
  assert.equal(b57.legal,'BOL')
  assert.equal(b57.rights.admin,'BOL')
  assert.equal(localRights(b57).tax,'BOL')

  const w=ordersFrom(openCampaign,true)(start('BOL',1096),'t113-bol-rights')
  const s=w.snapshot()
  assert.equal(w.view().account,'BOL57')
  assert.ok(s.blocked.includes('BOL01'))
  assert.ok(!s.blocked.includes('BOL57'))
  assert.equal(controller(s,'BOL01'),'DOS')
  assert.equal(controller(s,'BOL57'),'BOL')
  const baseReq={schema:6,gameId:s.gameId,map:1096,actor:'BOL',kind:'Reserve',turn:s.turn,phase:s.phase,expectedRevision:s.revision}
  const q01=w.quote({...baseReq,idempotencyKey:'q-bol01',body:{account:'BOL01',quantity:1}})
  assert.equal(q01.accepted,false)
  assert.equal(q01.reason,'NO_RIGHT')
  const q57=w.quote({...baseReq,idempotencyKey:'q-bol57',body:{account:'BOL57',quantity:1}})
  assert.equal(q57.accepted,true)

  const g=s.civic.forces.groups.find(x=>x.units.some(u=>u.type==='SPEC_BOL'))
  const u=g.units.find(x=>x.type==='SPEC_BOL')
  assert.equal(specialty('SPEC_BOL',true).observed_bonus,12)
  assert.equal(specialty('SPEC_BOL',false).observed_bonus,0)
  u.hungry=0
  assert.equal(bonus(s,g,u,'morale'),0)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_BOL').active,0)
  u.hungry=1
  assert.equal(bonus(s,g,u,'morale'),12)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_BOL').active,12)

  for(const hist of ['B23','D05','D06']){
    const he=table.get(hist)
    assert.ok(!eligible(s,he,he.trigger.phase))
  }
})

test('T114 SPEC_COL new_town specialty toggles cleanly by age without altering 1096 town rules, and NCOL01/02 coexist with B12/D12',()=>{
  const w=ordersFrom(openCampaign,true)(start('COL',1096),'t114-spec-col')
  const s=w.snapshot()
  const reasons=[]
  townPlan(s,s.civic.cities.COL01,{},reasons)
  assert.ok(reasons.includes('无可用供水点'))

  const g=s.civic.forces.groups.find(x=>x.units.some(u=>u.type==='SPEC_COL'))
  const u=g.units.find(x=>x.type==='SPEC_COL')
  assert.equal(specialty('SPEC_COL',true).observed_bonus,2500)
  assert.equal(specialty('SPEC_COL',false).observed_bonus,0)
  assert.equal(bonus(s,g,u,'buildBP'),0)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_COL').active,0)

  const foundedAt=s.turn
  s.civic.migrations.push({id:'M-T114',city:'COL01',target:g.at,count:6000,turn:foundedAt,left:0,wait:'',receipt:foundedAt,roads:[],project:'P-T114'})
  assert.equal(bonus(s,g,u,'buildBP'),2500)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_COL').active,2500)
  s.turn=foundedAt+11
  assert.equal(bonus(s,g,u,'buildBP'),2500)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_COL').active,2500)
  s.turn=foundedAt+12
  assert.equal(bonus(s,g,u,'buildBP'),0)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_COL').active,0)

  const gState=openCampaign(start('COL',1096),'t114-grid-coexist')
  gState.turn=18
  gState.civic.cities.COL02.plan=['REC02','REC09']
  gState.civic.cities.COL03.clinic=true
  modernSignals(gState)
  scan(gState,'afterOrders')
  const decide=(state,event,choice,city='COL01')=>execute(state,{schema:6,gameId:state.gameId,map:1096,actor:'COL',kind:'National',
    turn:state.turn,phase:state.phase,expectedRevision:state.revision,idempotencyKey:choice,
    body:{domain:'events',action:'decide',city,event,choice}},domainOrder)

  const rB12=decide(gState,'B12','B12.A','COL02')
  assert.ok(rB12.accepted,rB12.reason)
  let cur=rB12.state
  assert.equal(cur.civic.gov.grants.gridLoad,52)
  assert.equal(gridRate(cur),1200)
  districtSignals(cur)
  assert.equal(cur.civic.events.fields.gridLoad,100)

  const rN1=decide(cur,'NCOL01','NCOL01.A','COL02')
  assert.ok(rN1.accepted,rN1.reason)
  cur=rN1.state
  assert.equal(cur.civic.gov.grants.gridLoad,46)
  assert.equal(gridRate(cur),600)
  assert.equal(cur.civic.gov.grants.study,-2)
  assert.equal(priority(cur.civic.events,table.get('NCOL02')),40)

  districtSignals(cur)
  scan(cur,'afterOrders')
  assert.equal(cur.civic.events.fields.gridLoad,94)
  assert.ok(eligible(cur,table.get('D12'),'afterOrders'))

  const rD12=decide(cur,'D12','D12.B','COL02')
  assert.ok(rD12.accepted,rD12.reason)
  cur=rD12.state
  assert.equal(cur.civic.gov.grants.study,-8)
  assert.equal(cur.civic.gov.grants.gridLoad,40)
  assert.equal(gridRate(cur),0)

  const rN2=decide(cur,'NCOL02','NCOL02.A','COL01')
  assert.ok(rN2.accepted,rN2.reason)
  cur=rN2.state
  const startCredit=cur.civic.finance.credit
  const baseTurn=cur.turn
  cur.turn=baseTurn+6
  settle(cur,table)
  assert.equal(cur.civic.finance.credit,startCredit+2)
  cur.turn=baseTurn+12
  settle(cur,table)
  assert.equal(cur.civic.gov.grants.study,-6)
})

test('T115 SPEC_KJE mountain specialty toggles cleanly on m vs . terrain, and NKJE01-02 do not interfere with B10 or D07 three-condition probes',()=>{
  const w=ordersFrom(openCampaign,true)(start('KJE',1096),'t115-spec-kje')
  const s=w.snapshot()
  const g=s.civic.forces.groups.find(x=>x.units.some(u=>u.type==='SPEC_KJE'))
  const u=g.units.find(x=>x.type==='SPEC_KJE')
  const {grid}=world(1096,s.civic.network)
  let mPos=null,dotPos=null
  for(let col=0;col<400&&(!mPos||!dotPos);col++)for(let row=0;row<300&&(!mPos||!dotPos);row++){
    const c=grid.get(col,row)
    if(c?.terrain==='m'&&!mPos)mPos=[col,row]
    if(c?.terrain==='.'&&!dotPos)dotPos=[col,row]
  }
  assert.ok(mPos&&dotPos)
  assert.equal(specialty('SPEC_KJE',true).observed_bonus,2)
  assert.equal(specialty('SPEC_KJE',false).observed_bonus,0)
  assert.equal(grid.get(...g.position).terrain,'h')
  assert.equal(bonus(s,g,u,'ap'),0)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_KJE').active,0)

  g.position=mPos
  assert.equal(bonus(s,g,u,'ap'),2)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_KJE').active,2)

  g.position=dotPos
  assert.equal(bonus(s,g,u,'ap'),0)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_KJE').active,0)

  const c=ordersFrom(openCampaign,true)(start('KJE',1096),'t115-b10-d07')
  while(c.view().turn<10)c.advance(c.view().turn+1)
  assert.ok(!eligible(c.snapshot(),table.get('B10'),'afterOrders'))
  assert.ok(eligible(c.snapshot(),table.get('NKJE01'),'afterOrders'))
  const rN1=c.submit(c.operation('National',{city:'KJE01',domain:'events',action:'decide',event:'NKJE01',choice:'NKJE01.A'}))
  assert.ok(rN1.accepted,rN1.reason)

  while(c.view().turn<12)c.advance(c.view().turn+1)
  assert.ok(!c.economy('KJE01','events').rows.some(r=>r.id==='B10'))
  c.advance(13)
  assert.ok(c.economy('KJE01','events').rows.some(r=>r.id==='B10'))
  assert.ok(eligible(c.snapshot(),table.get('D07'),'afterOrders'))

  while(c.view().turn<18)c.advance(c.view().turn+1)
  assert.ok(eligible(c.snapshot(),table.get('NKJE02'),'afterOrders'))
  const rN2=c.submit(c.operation('National',{city:'KJE01',domain:'events',action:'decide',event:'NKJE02',choice:'NKJE02.A'}))
  assert.ok(rN2.accepted,rN2.reason)

  const snap=c.snapshot(),d07=table.get('D07'),p=passState(snap)
  assert.ok(p.snow>0&&p.closed&&p.low)
  assert.ok(eligible(snap,d07,'afterOrders'))
  for(const change of [
    probe=>{probe.sky.snow=0;districtSignals(probe)},
    probe=>{probe.sky.snow=5;probe.civic.network.gateRules=[];districtSignals(probe)},
    probe=>{probe.ledger.balances.KJE01.med=6;districtSignals(probe)},
    probe=>{probe.civic.events.fields.snowRisk=0;scan(probe,'afterOrders')}
  ]){
    const probe=structuredClone(snap)
    change(probe)
    assert.ok(!eligible(probe,d07,'afterOrders'))
  }
})

test('T116 SAM01 non-city seat & SAM51 depot handling, SPEC_SAM stale_intel bounded scout, and NSAM01-02 do not interfere with B16/D08 watchPost',()=>{
  const s01=atlas[1096].cities.find(c=>c.id==='SAM01')
  const s51=atlas[1096].cities.find(c=>c.id==='SAM51')
  assert.equal(s01.isCity,false)
  assert.equal(s51.isCity,true)

  const rec=openingRecord('SAM',1096)
  assert.equal(rec.seat,'SAM01')
  assert.ok(rec.objective_visible&&rec.station)

  const w=ordersFrom(openCampaign,true)(start('SAM',1096),'t116-sam-seat')
  assert.equal(w.view().account,'SAM51')
  const s=w.snapshot()
  assert.equal(s.civic.cities.SAM01,undefined)
  assert.ok(s.civic.cities.SAM51)
  const reached=reach(s,'SAM01')
  for(const id of ['SAM01','SAM51','SAM52','SAM53','SAM54','DSAM01','DSAM02'])assert.ok(reached.has(id))
  const rev=metrics(s)
  assert.equal(rev.populationOnLiveRoutes,rev.population)

  const nsam01=table.get('NSAM01')
  const s10=structuredClone(s)
  s10.turn=10
  scan(s10,'afterOrders')
  assert.equal(s10.civic.events.fields.localOpen,1)
  assert.ok(eligible(s10,nsam01,'afterOrders'))
  const blocked01=structuredClone(s10)
  blocked01.blocked.push('SAM01')
  scan(blocked01,'afterOrders')
  assert.equal(blocked01.civic.events.fields.localOpen,0)
  assert.ok(!eligible(blocked01,nsam01,'afterOrders'))
  const occupied01=structuredClone(s10)
  occupied01.civic.foreign.control.SAM01={occupier:'URS'}
  scan(occupied01,'afterOrders')
  assert.equal(occupied01.civic.events.fields.localOpen,0)
  assert.ok(!eligible(occupied01,nsam01,'afterOrders'))

  assert.equal(specialty('SPEC_SAM',true).observed_bonus,3)
  assert.equal(specialty('SPEC_SAM',false).observed_bonus,0)
  const g=s.civic.forces.groups.find(x=>x.units.some(u=>u.type==='SPEC_SAM'))
  const u=g.units.find(x=>x.type==='SPEC_SAM')
  update(s,'URS',{war:true})
  const foes=opponents(s)
  assert.ok(foes.length>=2)
  const [fNear,fFar]=foes
  fNear.position=[g.position[0]+7,g.position[1]]
  fFar.position=[g.position[0]+12,g.position[1]]
  assert.equal(hexDistance(g.position,fNear.position),7)
  assert.equal(hexDistance(g.position,fFar.position),12)

  s.turn=5
  assert.equal(bonus(s,g,u,'sight'),0)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_SAM').active,0)
  maneuver.order(s,{group:g.id,action:'scout'})
  assert.deepEqual(Object.keys(s.civic.maneuver.lastSeen),[])

  s.turn=6
  delete g.scouted
  assert.equal(bonus(s,g,u,'sight'),3)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_SAM').active,3)
  maneuver.order(s,{group:g.id,action:'scout'})
  assert.ok(s.civic.maneuver.lastSeen[fNear.id])
  assert.equal(s.civic.maneuver.lastSeen[fFar.id],undefined)

  s.civic.maneuver.lastSeen.recent={id:'recent',actor:'URS',position:g.position.slice(),turn:4}
  s.turn=9
  assert.equal(bonus(s,g,u,'sight'),0)
  s.turn=10
  assert.equal(bonus(s,g,u,'sight'),3)

  const c=ordersFrom(openCampaign,true)(start('SAM',1096),'t116-watchpost')
  while(c.view().turn<10)c.advance(c.view().turn+1)
  const beforeN1=structuredClone(c.snapshot().civic.logistics.watchPost)
  assert.ok(beforeN1&&beforeN1.reports?.length>=2)
  assert.ok(eligible(c.snapshot(),table.get('B16'),'afterOrders'))
  assert.ok(eligible(c.snapshot(),table.get('D08'),'afterOrders'))
  const rN1=c.submit(c.operation('National',{city:'SAM51',domain:'events',action:'decide',event:'NSAM01',choice:'NSAM01.A'}))
  assert.ok(rN1.accepted,rN1.reason)
  assert.deepEqual(c.snapshot().civic.logistics.watchPost,beforeN1)
  assert.ok(eligible(c.snapshot(),table.get('B16'),'afterOrders'))
  assert.ok(eligible(c.snapshot(),table.get('D08'),'afterOrders'))

  while(c.view().turn<18)c.advance(c.view().turn+1)
  const beforeN2=structuredClone(c.snapshot().civic.logistics.watchPost)
  assert.equal(priority(c.snapshot().civic.events,table.get('NSAM02')),40)
  const rN2=c.submit(c.operation('National',{city:'SAM51',domain:'events',action:'decide',event:'NSAM02',choice:'NSAM02.A'}))
  assert.ok(rN2.accepted,rN2.reason)
  assert.deepEqual(c.snapshot().civic.logistics.watchPost,beforeN2)
  assert.ok(eligible(c.snapshot(),table.get('B16'),'afterOrders'))
  assert.ok(eligible(c.snapshot(),table.get('D08'),'afterOrders'))
})

test('T117 GAU is 1029-only across loadScenario, openCampaign/ordersFrom and events',async t=>{
  assert.equal(openings.starts.some(x=>x.id==='GAU'&&x.map===1096),false)
  assert.equal(openings.starts.some(x=>x.id==='GAU'&&x.map===1029),true)

  const server=await createServer({server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true},configFile:false})
  t.after(()=>server.close())
  const {loadScenario}=await server.ssrLoadModule('/scenario.ts')
  await assert.rejects(loadScenario(1096,[1096,11,1],'GAU',1),/年代/)
  const ok1029=await loadScenario(1029,[1029,8,1],'GAU',1)
  assert.equal(ok1029.map,1029)
  assert.equal(ok1029.actor,'GAU')

  assert.throws(()=>ordersFrom(openCampaign,true)(start('GAU',1096),'t117-gau-1096'),/depots\.json/)

  const s1096=openCampaign(start('VIC',1096),'t117-1096-events')
  s1096.actors=['GAU']
  for(const id of release.national.GAU){
    const e=table.get(id)
    const probe=structuredClone(s1096)
    probe.turn=e.trigger.window[0]
    scan(probe,e.trigger.phase)
    assert.equal(eligible(probe,e,e.trigger.phase),false,id+' must not trigger on 1096')
    assert.equal(probe.civic.events.queue.includes(id),false)
    assert.equal(events.view(probe,'V1').rows.some(r=>r.id===id),false)
  }
})

test('T117 SPEC_GAU after_capture specialty toggles cleanly by participated and sinceCapture === 1',()=>{
  assert.equal(specialty('SPEC_GAU',true).observed_bonus,2400)
  assert.equal(specialty('SPEC_GAU',false).observed_bonus,0)
  assert.equal(ability('SPEC_GAU',{participated:true,sinceCapture:1}),2400)
  assert.equal(ability('SPEC_GAU',{participated:true,sinceCapture:0}),0)
  assert.equal(ability('SPEC_GAU',{participated:false,sinceCapture:1}),0)

  const w=ordersFrom(openCampaign,true)(start('GAU',1029),'t117-spec-gau')
  const s=w.snapshot()
  const g=s.civic.forces.groups.find(x=>x.units.some(u=>u.type==='SPEC_GAU'))
  const u=g.units.find(x=>x.type==='SPEC_GAU')
  assert.equal(u.captureTurn,undefined)
  assert.equal(bonus(s,g,u,'defenseBP'),0)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_GAU').active,0)

  g.at='T2'
  g.position=point(s,'T2')
  g.order={stance:'attack'}
  occupyTower(s,g)
  assert.equal(u.captureTurn,s.turn)
  assert.equal(bonus(s,g,u,'defenseBP'),0)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_GAU').active,0)

  s.turn+=1
  assert.equal(bonus(s,g,u,'defenseBP'),2400)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_GAU').active,2400)

  s.turn+=1
  assert.equal(bonus(s,g,u,'defenseBP'),0)
  assert.equal(towers.view(s).spec.find(x=>x.type==='SPEC_GAU').active,0)
})

test('T117 NGAU01-12 special deltas (ip:+4, tax:-2, mandate:-2) and post-162 windows do not interfere with A01-A48 or C01-C12',()=>{
  const decide=(state,event,choice,city='G2')=>execute(state,{schema:6,gameId:state.gameId,map:1029,actor:'GAU',kind:'National',
    turn:state.turn,phase:state.phase,expectedRevision:state.revision,idempotencyKey:choice,
    body:{domain:'events',action:'decide',city,event,choice}},domainOrder)

  let cur=openCampaign(start('GAU',1029),'t117-no-interfere')
  const startCredit=cur.civic.gov.industryCredit??0
  const startSupport=cur.civic.gov.support.slice()

  for(const [event,choice,city] of [
    ['NGAU04','NGAU04.B','G1'],
    ['NGAU08','NGAU08.A','G2'],
    ['NGAU09','NGAU09.A','G1'],
    ['NGAU11','NGAU11.B','G17'],
    ['NGAU12','NGAU12.A','G34']
  ]){
    const e=table.get(event),c=e.choices.find(x=>x.id===choice)
    const {s,city:picked}=fixture(e,c,'inside',cur)
    cur=s
    assert.ok(eligible(cur,e,e.trigger.phase),event+' should be eligible at turn '+cur.turn)
    const r=decide(cur,event,choice,picked||city)
    assert.ok(r.accepted,choice+' '+r.reason)
    cur=r.state
  }

  assert.equal(cur.civic.gov.industryCredit,startCredit+4e6)
  assert.equal(cur.civic.gov.grants.unrest,3)
  assert.equal(cur.civic.gov.grants.tax,-4)
  assert.equal(cur.civic.gov.grants.rescue,4)
  assert.equal(cur.civic.gov.grants.shelter,3)
  assert.deepEqual(cur.civic.gov.support,startSupport.map(n=>n-2))
  assert.equal(cur.civic.events.flags['choice.NGAU04'],'B')
  assert.equal(cur.civic.events.flags['choice.NGAU08'],'A')
  assert.equal(cur.civic.events.flags['choice.NGAU09'],'A')
  assert.equal(cur.civic.events.flags['choice.NGAU11'],'B')
  assert.equal(cur.civic.events.flags['choice.NGAU12'],'A')

  for(const key of Object.keys(cur.civic.events.decisions))assert.ok(key.startsWith('NGAU'))
  for(const flag of Object.keys(cur.civic.events.flags))assert.ok(flag.startsWith('choice.NGAU'))

  // Verify C01 and C12 remain clean and unaffected by NGAU* deltas/flags, including post-162 turns
  const c01=table.get('C01')
  const probeC01=fixture(c01,c01.choices[0],'inside',openCampaign(start('GAU',1029),'t117-c01')).s
  probeC01.civic.events.decisions={...cur.civic.events.decisions}
  probeC01.civic.events.flags={...cur.civic.events.flags}
  probeC01.civic.gov.grants={...cur.civic.gov.grants}
  assert.ok(eligible(probeC01,c01,c01.trigger.phase))
  const rC01=decide(probeC01,'C01','C01.A','G1')
  assert.ok(rC01.accepted,rC01.reason)
  assert.equal(rC01.state.civic.events.flags['choice.C01'],'A')
  assert.equal(rC01.state.civic.events.flags['choice.NGAU11'],'B')

  const c12=table.get('C12')
  cur.turn=301
  scan(cur,'afterOrders')
  assert.ok(eligible(cur,c12,'afterOrders'))
  const rC12=decide(cur,'C12','C12.A','G1')
  assert.ok(rC12.accepted,rC12.reason)
  assert.equal(rC12.state.civic.events.flags['choice.C12'],'A')
  assert.equal(rC12.state.civic.events.decisions.NGAU12.choice,'NGAU12.A')
})
