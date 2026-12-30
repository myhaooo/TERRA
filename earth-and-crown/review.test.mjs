import test from 'node:test'
import assert from 'node:assert/strict'
import {createOrders,openCampaign} from './warehouse.mjs'
import {reviewEnd,review,metrics} from './review.mjs'
import rules from './content/v7/objectives.json' with {type:'json'}
import {evaluateObjectives} from './vendor/dot/history.mjs'
const scenario=(actor,map)=>({map,actor,seed:1,epoch:[map,map===1029?8:11,1],name:map===1029?'四国战争':'泰拉大陆'})
const view=w=>w.economy(w.view().account,'review')
function advance(w,turn){for(let i=w.view().turn+1;i<=turn;i++)w.advance(i)}
function reload(w){
  const j=JSON.parse(w.checkpoint())
  const back=createOrders(j.scenario,j.gameId,j)
  assert.deepEqual(view(back),view(w))
  return back
}
test('T081 H01 all 22 openings have five objective rows and previews only',()=>{
  for(const map of [1029,1096])for(const nation of Object.keys(rules[map].rules??rules[map].active)){
    const w=createOrders(scenario(nation,map),'starts')
    const r=view(w)
    assert.equal(r.report.items.length,5)
    assert.ok(!r.report.key)
    if(map===1096)assert.equal(r.report.items[3].points,0)
    w.advance(2)
    assert.equal(view(w).all.length,0)
  }
})
test('T081 H01 score threshold alone does not award victory, partial scores and empty ratios',()=>{
  const score=x=>evaluateObjectives(rules,{map:1029,nation:'GAU',metrics:x})
  const m={selfRule:1,factories:3,peakTowers:3,wings:2,peaceOrEvac:0}
  assert.equal(score(m).score,80)
  assert.equal(score(m).outcome,'conditional')
  assert.equal(score({...m,peaceOrEvac:1}).outcome,'victory')
  const s=openCampaign(scenario('YEN',1096),'real')
  const row={...metrics(s),population:0,populationOnLiveRoutes:0,meanStability:100,settled:2,tradeLines:1}
  const result=evaluateObjectives(rules,{map:1096,nation:'YEN',metrics:row})
  assert.deepEqual(result.items.map(t=>t.points),[20,0,0,0,0])
  assert.equal(result.active,false)
})
test('T081 H01 actual 162, 163, 420 and 421 no forced transfer',()=>{
  let w=createOrders(scenario('GAU',1029),'war')
  advance(w,162)
  assert.equal(view(w).all.length,0)
  w.advance(163)
  const result=view(w)
  assert.equal(result.stage,'postwar')
  assert.equal(result.report.key,'1029:162')
  w=reload(w)
  advance(w,420)
  assert.equal(view(w).stage,'postwar')
  w.advance(421)
  assert.equal(view(w).stage,'longRun')
  assert.deepEqual(view(w).report,result.report)
  assert.ok(!w.economy('G1','historic').records.some(r=>r.id==='settlement'))
})
test('T081 H01 modern 216 and 288 hold snapshots exactly once across saves',()=>{
  let w=createOrders(scenario('YEN',1096),'modern')
  advance(w,216)
  assert.equal(view(w).next,216)
  w.advance(217)
  assert.equal(view(w).report.metrics.due,0)
  assert.equal(view(w).report.items[3].points,0)
  const first=view(w).report
  assert.equal(first.metrics.cityMonths,Object.keys(openCampaign(scenario('YEN',1096),'base').civic.cities).length*36)
  assert.ok(first.metrics.servedCityMonths>0)
  w=reload(w)
  advance(w,289)
  assert.deepEqual(view(w).all.map(t=>t.turn),[216,288])
  assert.equal(view(w).report.metrics.cityMonths,first.metrics.cityMonths)
})
test('T081 delivered aid, due terms and idempotent report on a live state',()=>{
  const s=openCampaign(scenario('VIC',1096),'terms')
  const agreement={parties:['VIC','URS'],id:'PACT',from:1,until:15,key:'VK',source:'D1'}
  s.civic.foreign.agreements.push(agreement,{...agreement},{...agreement,source:'D2',ended:3},{...agreement,source:'D3',until:500})
  s.turn=216
  reviewEnd(s);reviewEnd(s)
  const result=review.view(s)
  assert.equal(result.all.length,1)
  assert.equal(result.report.metrics.due,2)
  assert.equal(result.report.metrics.fulfilled,1)
  assert.equal(result.report.items[3].points,10)
})
