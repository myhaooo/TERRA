import test from 'node:test'
import assert from 'node:assert/strict'
import release from './content/v7/campaign.json' with {type:'json'}
import focus from './content/v7/focus.json' with {type:'json'}
import studies from './content/v7/supplies.json' with {type:'json'}
import officers from './content/v7/officers.json' with {type:'json'}
import openings from './content/v7/civic.json' with {type:'json'}
import {fixture} from './story-fixtures.mjs'
import {events,table,eligible,scan} from './events.mjs'
import {execute} from './vendor/dot/commands.mjs'
import {domainOrder} from './domains.mjs'
import {openingRecord,specialty,logisticsProbe,paths,techs} from './country-audit.mjs'
import {types} from './forces.mjs'

for(const [i,[actor,ids]] of Object.entries(release.national).entries()){
  const card='T'+String(i+99).padStart(3,'0')
  const map=actor==='GAU'?1029:1096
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
  test(card+' focus choices and real permanent modifiers survive reload',()=>{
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
  test(card+' national research completes exactly once and applies to special units',()=>{
    const out=techs(actor,map)
    for(const topic of studies.topics.filter(x=>x.nation===actor)){
      const r=out[topic.id+'/complete']
      assert.equal(r.completion_count,1)
      assert.equal(r.turns,topic.turns)
      assert.deepEqual(r.applied_effect,topic.effect)
    }
  })
  test(card+' fulfilled transport against closed road and retry',()=>{
    const [clear,blocked]=logisticsProbe(actor,map)
    assert.ok(clear.signed?.id&&clear.delivery_count===1&&!clear.duplicate_debit_count)
    assert.ok(!blocked.signed&&blocked.wait&&blocked.delivery_count===0&&!blocked.duplicate_debit_count)
    assert.deepEqual(clear.route,blocked.route)
  })
}
