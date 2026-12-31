import test from 'node:test'
import assert from 'node:assert/strict'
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
import {bonus,towers} from './towers.mjs'
import {options as moveOptions} from './relocation.mjs'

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
