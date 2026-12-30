import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {LocalAffairs,initialLocalState,fieldPredicates,trainingQuota,taxAllocation,tradePolicyGain,migrationCap,rankMigrationDestinations} from './local_affairs.mjs';
const data=JSON.parse(fs.readFileSync(process.env.V7_LOCAL_DATA));
const ctx=(turn=1,monthIndex=0)=>({map:1029,turn,monthIndex,monthEnd:true});
const start=()=>initialLocalState({places:{G4:{owner:'GAU',civilians:8000},G3:{owner:'GAU',civilians:3000}},pp:100,cash:100,paid:[],observations:{},facts:{foodShort:false,forcedRelocation:false,clinicCovered:false,peacefulTradeSixTurns:false},tech:['T01','T05'],factory:true,arrived:[],orders:{}});
const fakeHandler=(g,row,i,notice)=>{g.orders[notice.noticeId]=i;return {ok:true,evidenceId:'test:'+notice.noticeId}};
const adapters=()=>({
 resolve:(g,map,entity)=>g.places[entity]?{exists:true,map,entity,kind:'city',owner:g.places[entity].owner,ownershipEpoch:g.places[entity].epoch??0}:null,
 canGovern:()=>true,metrics:(g,k)=>g.observations[k]??{},cityMetrics:g=>g.facts,hasTech:(g,n,k)=>g.tech.includes(k),cityHasFactory:g=>g.factory,
 account:(g,p,kind)=>g[kind],pay:(g,p,kind,q,k)=>{if(g[kind]<q)return false;g[kind]-=q;g.paid.push(k);return true},validate:()=>true,
 fieldHandlers:Object.fromEntries(data.tasks.map(t=>[t.id,fakeHandler])),
 migrationSource:(g,p)=>({civilians:g.places[p.entity].civilians,monthStartCivilians:p.entity==='G4'?8000:3000,foodShort:g.facts.foodShort}),
 migrationDestinations:(g,p)=>[{id:'G3',trust:80,cost:2,neighbor:true,housing:true,food:true,crossBorder:g.places.G3.owner!==p.owner,pass:true,quota:g.quota??100}],
 migrationDepart:(g,o)=>{g.places[o.source.entity].civilians-=o.quantity;g.orders[o.orderId]=o.quantity;return {ok:true,evidenceId:'departure:'+o.orderId,arrivalToken:'token:'+o.orderId}},
 migrationArrived:(g,o)=>g.arrived.includes(o.token),
 migrationReceive:(g,o,p)=>{g.places[p.entity].civilians+=o.quantity;delete g.orders[o.orderId];return {ok:true,evidenceId:'received:'+o.orderId}}
});
const sample={
 season:{stockWarningStreakBattleTurns:4},convoy:{waitTurns:3},bridge:{continuousRain:true,gateUseRatio:.81},farm:{requisitionedLaborRatio:.26},
 hosp:{wounded:11,beds:10},storm:{disasterForecastOverlapsCityConvoy:true},refuge:{cityDeparted:true,remainingResidents:1},labor:{unpaidRequisitionContracts:1},
 recon:{turnsSinceLastObservation:13},cliff:{lowTemperature:true,mountainRoadContinuouslyFull:true},mine:{overMiningMonths:3},
 relief:{ceasefireZone:true,mobileWounded:1},charter:{occupiedMonths:3,unstablePublicOrder:true},diesel:{currentJourneyDistance:25},
 renew:{treatyTurnsRemaining:6},census:{consecutiveRecruitmentQuarters:2},rebuild:{postConflict:true,warehouseDamaged:true,workshopDamaged:true},succession:{officerLongInjured:true}
};
test('actual V7 registry 18 conditions, every task cooldown/reload and missing metric',()=>{
 const e=new LocalAffairs(data,adapters());
 for(const t of data.tasks){
   const s=start();assert.equal(e.eligible(s,t.id,'G4',ctx()).eligible,false);
   s.game.observations[t.id]=sample[t.id];const a=e.trigger(s,t.id,'G4',ctx());
   assert.equal(a.notice.taskId,t.id);assert.equal(a.notice.entity,'G4');assert.equal(a.notice.action,'openFieldTask');
   assert.equal(e.trigger(a.state,t.id,'G4',ctx(1)).notice,null);
   const loaded=JSON.parse(JSON.stringify(a.state));
   assert.equal(e.trigger(loaded,t.id,'G4',ctx(t.cooldown,2)).notice,null);
   const next=e.trigger(loaded,t.id,'G4',ctx(t.cooldown+1,3));
   assert.ok(next.notice);assert.equal(next.state.notices[a.notice.noticeId].status,'superseded');
 }
});
test('strict threshold comparisons',()=>{
 assert.equal(fieldPredicates.convoy({waitTurns:2}),false);
 assert.equal(fieldPredicates.bridge({continuousRain:true,gateUseRatio:.8}),false);
 assert.equal(fieldPredicates.farm({requisitionedLaborRatio:.25}),false);
 assert.equal(fieldPredicates.hosp({wounded:10,beds:10}),false);
 assert.equal(fieldPredicates.recon({turnsSinceLastObservation:12}),false);
 assert.equal(fieldPredicates.diesel({currentJourneyDistance:24}),false);
 assert.equal(fieldPredicates.renew({treatyTurnsRemaining:5}),false);
 assert.equal(fieldPredicates.season({stockWarningStreakBattleTurns:3}),false)
});
test('place changes ownership do not reset cooldown; stale notice skipped',()=>{
 const e=new LocalAffairs(data,adapters()),s=start();s.game.observations.convoy=sample.convoy;
 const r=e.trigger(s,'convoy','G4',ctx());r.state.game.places.G4.owner='LEI';
 assert.equal(e.noticeTarget(r.state,r.notice.noticeId,ctx()).reason,'OWNER_CHANGED');
 assert.equal(e.trigger(r.state,'convoy','G4',ctx(2)).notice,null);
 assert.equal(e.dismissNotice(r.state,r.notice.noticeId,ctx()).notices[r.notice.noticeId].status,'dismissed');
 assert.throws(()=>e.resolveNotice(r.state,r.notice.noticeId,0,'r',ctx()),/OWNER_CHANGED/)
});
test('place gone, condition gone and location scoped duplicate prevention',()=>{
 const e=new LocalAffairs(data,adapters()),s=start();s.game.observations.convoy=sample.convoy;
 const r=e.trigger(s,'convoy','G4',ctx());assert.ok(e.trigger(r.state,'convoy','G3',ctx()).notice);
 delete r.state.game.observations.convoy;assert.equal(e.noticeTarget(r.state,r.notice.noticeId,ctx()).reason,'CONDITION_CLEARED');
 delete r.state.game.places.G4;assert.equal(e.noticeTarget(r.state,r.notice.noticeId,ctx()).reason,'PLACE_MISSING')
});
test('same receipt returns same result, other choice cannot double reward',()=>{
 const e=new LocalAffairs(data,adapters()),s=start();s.game.observations.convoy=sample.convoy;
 const a=e.trigger(s,'convoy','G4',ctx()),r=e.resolveNotice(a.state,a.notice.noticeId,0,'A',ctx());
 const loaded=JSON.parse(JSON.stringify(r.state)),retry=e.resolveNotice(loaded,a.notice.noticeId,0,'A',ctx(20,3));
 assert.equal(retry.replayed,true);assert.deepEqual(retry.receipt,r.receipt);assert.equal(Object.keys(retry.state.game.orders).length,1);
 assert.throws(()=>e.resolveNotice(loaded,a.notice.noticeId,1,'A',ctx()),/CONFLICT/);
 assert.throws(()=>e.resolveNotice(loaded,a.notice.noticeId,0,'B',ctx()),/NOTICE_INACTIVE/)
});
test('missing or rejected field adapter does not mutate original',()=>{
 const a=adapters(),e=new LocalAffairs(data,a),s=start();s.game.observations.convoy=sample.convoy;
 const r=e.trigger(s,'convoy','G4',ctx()),before=structuredClone(r.state);delete a.fieldHandlers.convoy;
 assert.throws(()=>e.resolveNotice(r.state,r.notice.noticeId,0,'x',ctx()),/FIELD_HANDLER_MISSING/);
 a.fieldHandlers.convoy=g=>{g.pp=0;return {ok:false}};assert.throws(()=>e.resolveNotice(r.state,r.notice.noticeId,0,'x',ctx()),/FAILED/);
 assert.deepEqual(r.state,before)
});
test('three official quota examples and rounding',()=>{
 assert.deepEqual([trainingQuota(8000,50),trainingQuota(8000,50,1200),trainingQuota(8000,20,1200)],[200,224,190]);
 assert.equal(trainingQuota(1,50),0);assert.throws(()=>trainingQuota(8000,101),/INVALID/);
});
test('policy PP, tech and factory gates, cooldown and monthly activation',()=>{
 const e=new LocalAffairs(data,adapters()),s=start();s.game.tech=[];assert.throws(()=>e.startPolicy(s,'G4','C02','p',ctx()),/TECH/);
 s.game.tech=['T01'];s.game.factory=false;assert.throws(()=>e.startPolicy(s,'G4','C02','p',ctx()),/FACTORY/);
 s.game.factory=true;
 const a=e.startPolicy(s,'G4','C02','p',ctx());assert.equal(a.state.game.pp,86);
 assert.deepEqual(a.state.cities['1029:G4'].activeGain,{});
 assert.throws(()=>e.startPolicy(a.state,'G4','C04','q',ctx(18)),/COOLDOWN/);
 const month=e.settleMonth(a.state,'G4',ctx(6));assert.equal(month.state.game.cash,95);assert.deepEqual(month.receipt.gain,{factoryBP:400,researchBP:200});
 const retry=e.settleMonth(JSON.parse(JSON.stringify(month.state)),'G4',ctx(6));assert.equal(retry.replayed,true);assert.equal(retry.state.game.cash,95);
 assert.equal(e.startPolicy(a.state,'G4','C04','q',ctx(19)).state.game.pp,78)
});
test('no maintenance, no positive or negative policy effects, arrears retained; partial adapter rollback',()=>{
 const a=adapters(),e=new LocalAffairs(data,a),s=start();const r=e.startPolicy(s,'G4','C01','p',ctx());r.state.game.cash=2;
 a.pay=(g,p,kind,q)=>{g.cash=0;return false};
 const m=e.settleMonth(r.state,'G4',ctx(6));assert.equal(m.receipt.policyStatus,'unfunded');assert.equal(m.receipt.trust,50);
 assert.equal(m.receipt.arrears,3);assert.equal(m.state.game.cash,2);assert.deepEqual(m.receipt.gain,{});
});
test('trust cap and environmental effects independent of policy; C04 negative trust',()=>{
 const e=new LocalAffairs(data,adapters()),s=start();const r=e.startPolicy(s,'G4','C04','p',ctx());r.state.cities['1029:G4'].trust=2;
 r.state.game.facts={foodShort:true,forcedRelocation:true,clinicCovered:false,peacefulTradeSixTurns:false};
 const low=e.settleMonth(r.state,'G4',ctx(6));assert.equal(low.receipt.trust,0);assert.equal(low.receipt.previousTrust,2);assert.equal(low.receipt.callUpBP,1200);
 const high=e.startPolicy(s,'G4','C01','h',ctx());high.state.cities['1029:G4'].trust=99;high.state.game.facts.clinicCovered=true;high.state.game.facts.peacefulTradeSixTurns=true;
 assert.equal(e.settleMonth(high.state,'G4',ctx(6)).receipt.trust,100)
});
test('ownership change prevents prior policy maintenance or effects',()=>{
 const e=new LocalAffairs(data,adapters()),s=start();const r=e.startPolicy(s,'G4','C01','p',ctx());r.state.game.places.G4.owner='LEI';
 const m=e.settleMonth(r.state,'G4',ctx(6));assert.equal(m.receipt.policyStatus,'ownerChanged');assert.equal(m.state.game.cash,100);assert.deepEqual(m.receipt.gain,{})
});
test('tax allocation conserved and treaty tariff cut cannot go negative',()=>{
 assert.deepEqual(taxAllocation(100,500),{local:5,central:95});
 assert.deepEqual(tradePolicyGain(.02,true,false,true),{tariff:0,relationMonthlyCap:1});
 assert.deepEqual(tradePolicyGain(.1,true,true,true),{tariff:.1,relationMonthlyCap:0})
});
test('migration cap, ranking and no receiving quota',()=>{
 assert.equal(migrationCap(8000,29,true),24);assert.equal(migrationCap(8000,30,true),0);assert.equal(migrationCap(8000,20,false),0);
 const rows=[{id:'G3',trust:80,cost:2,neighbor:true,housing:true,food:true,crossBorder:true,pass:true,quota:0},{id:'G4',trust:60,cost:2,neighbor:true,housing:true,food:true,crossBorder:false}];
 assert.deepEqual(rankMigrationDestinations(rows).map(r=>r.id),['G4']);
 const e=new LocalAffairs(data,adapters()),s=start();s.game.facts.foodShort=true;s.game.places.G3.owner='LEI';s.game.quota=0;
 const r=e.startPolicy(s,'G4','C01','p',ctx());r.state.cities['1029:G4'].trust=20;
 assert.throws(()=>e.departMigration(r.state,'G4','G3',24,'o','d',ctx()),/DESTINATION_INELIGIBLE/)
});
test('migration departure/arrival separated, cap enforced, replay and total population',()=>{
 const e=new LocalAffairs(data,adapters()),s=start();s.game.facts.foodShort=true;
 const r=e.startPolicy(s,'G4','C01','p',ctx());r.state.cities['1029:G4'].trust=20;
 const d=e.departMigration(r.state,'G4','G3',24,'o','d',ctx());
 assert.equal(d.state.game.places.G4.civilians,7976);assert.equal(d.state.game.places.G3.civilians,3000);
 assert.throws(()=>e.departMigration(d.state,'G4','G3',1,'z','z',ctx()),/CAP/);
 assert.throws(()=>e.arriveMigration(d.state,'o','a',ctx(5)),/ARRIVAL_NOT_CONFIRMED/);
 const loaded=JSON.parse(JSON.stringify(d.state));loaded.game.arrived.push('token:o');
 const f=e.arriveMigration(loaded,'o','a',ctx(5));assert.equal(f.state.game.places.G3.civilians,3024);
 assert.equal(f.state.game.places.G4.civilians+f.state.game.places.G3.civilians,11000);
 const again=e.arriveMigration(f.state,'o','a',ctx(6));assert.equal(again.replayed,true);assert.equal(again.state.game.places.G3.civilians,3024);
 assert.throws(()=>e.arriveMigration(f.state,'o','b',ctx(6)),/NOT_IN_TRANSIT/)
});
test('ownership epoch invalidates stale notice after same-owner recapture',()=>{
 const e=new LocalAffairs(data,adapters()),s=start();s.game.observations.convoy=sample.convoy;
 const r=e.trigger(s,'convoy','G4',ctx());r.state.game.places.G4.epoch=2;
 assert.equal(e.noticeTarget(r.state,r.notice.noticeId,ctx()).reason,'OWNER_CHANGED');
});
test('fake payment success without actual account debit is rejected',()=>{
 const a=adapters();a.pay=()=>true;const e=new LocalAffairs(data,a),s=start();
 assert.throws(()=>e.startPolicy(s,'G4','C01','p',ctx()),/PAYMENT_NOT_OBSERVED/);assert.equal(s.game.pp,100)
});
