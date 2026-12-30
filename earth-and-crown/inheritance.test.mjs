import test from 'node:test'
import assert from 'node:assert/strict'
import {createOrders,openCampaign} from './warehouse.mjs'
import {identities,transfer} from './inheritance.mjs'
import places from './content/v7/identities.json' with {type:'json'}
import {serviceDebt} from './finance.mjs'
const era=(map,actor='LEI')=>({map,actor,seed:1,epoch:[map,map===1029?8:11,1],name:map===1029?'四国战争':'泰拉大陆'})
const branch=(j,actor)=>createOrders(era(1096,actor),'child',undefined,j)
const receipt=w=>w.economy(w.view().account,'historic').inheritance
const journal=w=>JSON.parse(w.checkpoint())
function restore(w){
  const j=journal(w)
  const v=createOrders(j.scenario,j.gameId,j)
  assert.deepEqual(v.accounts(),w.accounts())
  assert.deepEqual(receipt(v),receipt(w))
  return v
}
test('T082 H04 168 exact round trips regardless of spelling',()=>{
  assert.equal(identities.pairedCount,168)
  for(const place of identities.pairedPlaceIds)for(const map of [1029,1096]){
    const other=2125-map,row=places[place]
    const result=identities.lookup(map,row[map].id,other)
    assert.equal(result.placeId,place)
    assert.deepEqual(result.target,row[other])
  }
})
test('T082 S01 branches retain holds only on parent and never sum old with modern stocks',()=>{
  const parent=createOrders(era(1029),'old')
  restore(parent)
  assert.equal(parent.submit(parent.request('Reserve',1)).accepted,true)
  const raw=restore(parent).checkpoint()
  const child=branch(JSON.parse(raw)),independent=createOrders(era(1096),'normal')
  const {rows,ledger}=receipt(child)
  assert.equal(receipt(independent),undefined)
  assert.equal(parent.checkpoint(),raw)
  assert.equal(rows.find(r=>r.id==='L1').name,'崔林特尔梅')
  assert.ok(rows.some(r=>r.reason==='无对应地点'))
  for(const k of Object.keys(ledger.sourceTotals))
    assert.equal(ledger.sourceTotals[k],(ledger.matchedTotals[k]??0)+(ledger.heldTotals[k]??0))
  for(const r of rows.filter(r=>!r.reason)){
    const after=child.accounts().rows[r.to],before=parent.accounts().rows[r.id]
    assert.deepEqual(after.storage,before.storage)
    assert.equal(after.population,before.population)
    assert.ok(Object.values(after.held).every(n=>!n))
  }
  const back=restore(child)
  for(let i=2;i<=7;i++)back.advance(i)
  restore(back)
  assert.equal(parent.checkpoint(),raw)
  assert.throws(()=>branch({...journal(parent),unknown:1}),/源档/)
  assert.throws(()=>branch(journal(child)),/源档/)
  assert.throws(()=>branch(journal(parent),'VIC'),/源档/)
  assert.throws(()=>branch({...journal(parent),history:[]}),/记录不完整/)
})
test('T082 H04 actual balance replacement, collection and no invented history, moved and destroyed held',()=>{
  const old=openCampaign(era(1029),'old'),s=openCampaign(era(1096),'child')
  old.freight.moves.L2={phase:'docked'}
  old.weather.damage.L1={facilities:0}
  old.civic.finance.debt.push({id:'D1',part:50,principal:300,interest:0})
  const original=structuredClone(old),stock=structuredClone(s.ledger.balances)
  transfer(old,s)
  assert.deepEqual(old,original)
  const h=s.civic.inheritance
  assert.deepEqual(s.civic.era.confirmed,[])
  assert.deepEqual(s.civic.events.history,[])
  assert.equal(s.civic.era.applied.double,undefined)
  for(const [to,reason] of [['LEI52','离开'],['LEI01','已毁']]){
    assert.ok(h.rows.find(r=>r.to===to).reason.includes(reason))
    assert.deepEqual(s.ledger.balances[to],stock[to])
  }
  assert.equal(s.civic.finance.debt[0].principal,300)
  serviceDebt(s)
  assert.equal(s.civic.finance.debt[0].principal,250)
  assert.equal(old.civic.finance.debt[0].principal,300)
  assert.throws(()=>transfer(old,s))
})
test('T082 unpaired Gaul can carry its history but cannot give modern Victoria its assets',()=>{
  const old=createOrders(era(1029,'GAU'),'gaul')
  const w=branch(journal(old),'VIC')
  assert.equal(receipt(w).matched,0)
  assert.equal(receipt(w).same,false)
  assert.deepEqual(w.accounts(),createOrders(era(1096,'VIC'),'fresh').accounts())
  restore(w)
})
test('T082 H04 S01 real decision and cargo survive departure, receipt, replay and transfer without refiring',()=>{
  const old=createOrders(era(1029,'GAU'),'convoy')
  const req=old.operation('National',{domain:'events',event:'A01',choice:'A01.B',action:'decide',city:'G4'})
  assert.ok(old.submit(req).accepted)
  for(let turn=1;turn<=60;turn++){
    if(turn>1)old.advance(turn)
    for(const m of old.freight().shipments.filter(x=>x.status==='arrived'))assert.ok(old.submit(old.operation('Receive',m)).accepted)
    if(turn===1||turn===2||journal(old).freight.shipments.some(x=>x.receipt)){
      restore(old)
      const w=branch(journal(old),'VIC')
      assert.deepEqual(Object.keys(receipt(w).decisions),['A01'])
      assert.equal(receipt(w).decisions.A01.choice,'A01.B')
      restore(w)
      if(turn>2)return
    }
  }
  assert.fail('shipment never received')
})
