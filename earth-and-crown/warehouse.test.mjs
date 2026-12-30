import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {createOrders,indexDepots,canInspect} from './warehouse.mjs'
import data from './content/v7/depots.json' with {type:'json'}
import atlas from './atlas.json' with {type:'json'}
const v7=file=>JSON.parse(readFileSync('../大地与冠冕_开发预备包/'+file,'utf8'))
const sample=v7('09_技术设计与接口规范/sample_transaction.json')
const scenario={actor:'GAU',map:1029,seed:42,epoch:[1029,8,1]}
const game=()=>createOrders(scenario,'g-42')

test('V7 opening ownership, availability and cross-faction visibility',()=>{
  const starts=v7('04_国家与城市数据库/starts.json')
  assert.equal(data.depots.length,starts.length)
  for(const map of [1029,1096]){
    const sites=v7('02_地图与地理数据/'+map+'/places.json')
    for(const n of starts.filter(n=>n.map===map)){
      const opt={map,actor:n.id,epoch:map===1029?[1029,8,1]:[1096,11,1],seed:42}
      const w=createOrders(opt,n.id)
      const s=w.view(), place=sites.find(p=>p.id===s.account)
      assert.equal(s.stock,place.storage.supply)
      assert.equal(place.rights.admin,n.id)
      assert.equal(place.rights.occupier,null)
      assert.ok(w.quote(w.request('Reserve',12)).accepted)
      for(const city of atlas[map].cities){
        const p=sites.find(p=>p.id===city.id)
        assert.equal(canInspect(opt,city),p.rights.admin===n.id&&!p.rights.occupier)
      }
    }
  }
})
test('single ledger follows V7 sample without pretending to dispatch',()=>{
  const w=game(), r=w.request('Reserve',12), before=w.checkpoint()
  const q=w.quote(r)
  assert.equal(w.checkpoint(),before)
  assert.deepEqual(q.proposal.reservations.map(p=>[p.account,p.target,p.quantity]),
    sample.accepted.movements.map(p=>[p.source,p.target,p.amount]))
  const a=w.submit(r), replay=w.submit(r)
  assert.deepEqual(a.receipt,replay.receipt)
  assert.ok(replay.replayed)
  const {stock,reserved,free,revision,history}=w.view()
  assert.deepEqual([stock,reserved,free,revision,history.length],[21,12,9,1,1])
  assert.equal(w.submit({...r,idempotencyKey:'late'}).reason,'STALE')
  assert.equal(w.submit({...r,body:{...r.body,quantity:5}}).reason,'CORRUPT')
  assert.throws(()=>w.advance(2))
  const release=w.request('Withdraw')
  assert.ok(w.submit(release).accepted&&w.submit(release).replayed)
  assert.equal(w.view().free,21)
  assert.equal(w.view().history.length,2)
})
test('overspend, foreign identity, other depot and unimplemented actions never write',()=>{
  const w=game(), r=w.request('Reserve',12), before=w.checkpoint()
  for(const [request,code] of [
    [w.request('Reserve',22),'NO_STOCK'],[{...r,actor:'LEI'},'NO_RIGHT'],
    [{...r,body:{account:'L1',quantity:1}},'NO_RIGHT'],[{...r,kind:'Choose'},'UNSUPPORTED'],
    [{...r,gameId:'other'},'NO_RIGHT'],[w.request('Reserve',-2),'CORRUPT']]){
    for(const result of [w.quote(request),w.submit(request)]){
      assert.equal(result.reason,code)
      assert.ok(!('state' in result)&&!('receipt' in result))
    }
    assert.equal(w.checkpoint(),before)
  }
})
test('locked hold carries to the next turn and exact retry survives a new process',()=>{
  const w=game(), r=w.request('Reserve',12), receipt=w.submit(r).receipt
  const lock=w.request('Lock')
  assert.ok(w.submit(lock).accepted&&w.submit(lock).replayed)
  assert.equal(w.submit(w.request('Withdraw')).reason,'LOCKED')
  w.advance(2)
  const journal=w.checkpoint()
  const retry=spawnSync(process.execPath,['--input-type=module','-e',`
    import {createOrders} from './warehouse.mjs'
    import {readFileSync} from 'node:fs'
    const j=JSON.parse(readFileSync(0,'utf8'))
    const w=createOrders(j.scenario,j.gameId,j)
    const result=w.submit(j.requests[0])
    console.log(JSON.stringify([result.replayed,result.receipt,w.view().free,w.view().history.length]))
  `],{input:journal,encoding:'utf8'})
  assert.equal(retry.status,0,retry.stderr)
  assert.deepEqual(JSON.parse(retry.stdout),[true,receipt,9,2])
  const bad=JSON.parse(journal)
  bad.requests[0].body.quantity=3
  assert.throws(()=>createOrders(scenario,'g-42',bad),/回执/)
})
test('ordinary depot in a copy loads without changing active state, duplicates and dangling sites fail',()=>{
  const w=game(), before=w.checkpoint()
  const copy=structuredClone(data), maps=structuredClone(atlas)
  const extra={...copy.depots[0],actor:'TEST',account:'test-site',rights:{legal:'TEST',admin:'TEST',occupier:null}}
  maps[extra.map].countries.push({id:extra.actor})
  maps[extra.map].cities.push({id:extra.account,legal:'TEST',isCity:true})
  copy.depots.push(extra)
  assert.equal(indexDepots(copy,maps).size,23)
  copy.depots.push(extra)
  assert.throws(()=>indexDepots(copy,maps),/重复键/)
  copy.depots.pop()
  extra.account='missing'
  assert.throws(()=>indexDepots(copy,maps),/account/)
  assert.equal(w.checkpoint(),before)
})
