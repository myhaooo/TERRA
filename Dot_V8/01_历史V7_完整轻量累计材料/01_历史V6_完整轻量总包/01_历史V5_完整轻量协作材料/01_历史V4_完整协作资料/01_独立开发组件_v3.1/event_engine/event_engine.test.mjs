import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {EventEngine,initialState} from './event_engine.mjs';
const data=JSON.parse(fs.readFileSync(process.env.V7_EVENT_DATA??'/tmp/v7-event-engine-data.json'));
const base=(turn=1,phase='beforeOrders')=>({map:1029,turn,year:1029,month:1,phase});
const modern=(turn=1,year=1096,month=12,phase='interrupt')=>({map:1096,turn,modernTurn:turn,year,month,phase});
const event=id=>data.events.find(e=>e.id===id);
const starting=()=>initialState({live:true,fields:{},statistics:Object.fromEntries(Object.keys(data.stats).map(k=>[k,100])),orders:[],arrived:[],history:[]});
const handler=(game,args,meta)=>{game.orders.push({args,meta});return {ok:true,evidenceId:'stub:'+meta.effectId,arrivalToken:'stub-arrival:'+meta.effectId}};
const adapters=()=>({
 canDecide:g=>g.live, predicates:Object.fromEntries(Object.keys(data.predicates).map(k=>[k,()=>true])),
 readField:(g,f)=>g.fields[f],history:(g,id)=>g.history.includes(id),
 stats:{read:(g,k)=>g.statistics[k],write:(g,k,v)=>{g.statistics[k]=v;return true}},
 handlers:Object.fromEntries(Object.keys(data.commands).map(k=>[k,(g,args,meta)=>{const r=handler(g,args,meta);if(!["cargo","sendMessengers","recall","deliverOre"].includes(k))delete r.arrivalToken;return r}])),
 validate:()=>true,arrived:(g,token)=>g.arrived.includes(token)
});
const choose=(engine,state,id,c)=>engine.choose(state,id,'key:'+id,c);
const get=(engine,state,id,c)=>engine.check(state,event(id),c);
test('all V7 source records and 25 card command mappings validate',()=>{
 const e=new EventEngine(data);assert.equal(e.events.size,172);assert.equal(e.choices.size,344);
 assert.equal(Object.keys(data.commands).length,132);assert.equal(Object.keys(data.cards).length,25);
 assert.equal(new Set(Object.values(data.cards).flat()).size,132)
});
test('A01 window inclusive, wrong map, phase, actor and predicate deny',()=>{
 const a=adapters(),e=new EventEngine(data,a),s=starting();
 assert.equal(get(e,s,'A01',base(1)).eligible,true);
 for(const c of [base(0),base(2),base(1,'afterOrders'),modern()])assert.equal(get(e,s,'A01',c).eligible,false);
 s.game.live=false;assert.equal(get(e,s,'A01',base()).reason,'actorUnavailable');
 s.game.live=true;delete a.predicates.open;assert.equal(get(e,s,'A01',base()).reason,'predicate:open')
});
test('A01 same receipt and opposite option rejection; follow-up only observed',()=>{
 const e=new EventEngine(data,adapters()),s=starting(),r=choose(e,s,'A01.A',base());
 assert.equal(s.game.orders.length,0);assert.equal(r.state.game.orders.length,1);
 assert.equal(r.state.events.observations.includes('A11'),true);
 assert.equal(r.state.events.decisions.A11,undefined);
 const retry=choose(e,JSON.parse(JSON.stringify(r.state)),'A01.A',base(9));
 assert.deepEqual(retry.receipt,r.receipt);assert.equal(retry.state.game.orders.length,1);
 const retry2=e.choose(retry.state,'A01.A','new-key',base(20));assert.equal(retry2.replayed,true);
 assert.throws(()=>choose(e,r.state,'A01.B',base()),/already decided/);
 assert.throws(()=>e.choose(r.state,'A01.B','key:A01.A',base()),/reused/);
});
test('B09 month, interrupt, power and all structured gates',()=>{
 const e=new EventEngine(data,adapters()),s=starting();
 s.game.fields={coreDetached:1,powered:1,headingToLungmen:1,alertHours:36};
 for(const c of [modern(1,1096,12),modern(2,1097,1)])assert.equal(get(e,s,'B09',c).eligible,true);
 for(const c of [modern(1,1096,11),modern(1,1097,2),modern(1,1096,12,'afterOrders')])assert.equal(get(e,s,'B09',c).eligible,false);
 for(const key of Object.keys(s.game.fields)){const v=s.game.fields[key];delete s.game.fields[key];assert.equal(get(e,s,'B09',modern()).eligible,false);s.game.fields[key]=v}
 s.game.fields.powered=0;assert.equal(get(e,s,'B09',modern()).eligible,false);
 s.game.fields.powered=1;const r=choose(e,s,'B09.A',modern());assert.equal(r.state.game.statistics.ip,92);assert.equal(r.state.events.observations.includes('D11'),true)
});
test('missing handler: observed but not offered, selection fails closed',()=>{
 const a=adapters();delete a.handlers.dispatch;const e=new EventEngine(data,a),s=starting();const r=e.eligible(s,base()).find(x=>x.id==='A01');assert.deepEqual(r.readyChoices,[]);
 assert.throws(()=>choose(e,s,'A01.A',base()),/unconnected/);assert.deepEqual(s,starting())
});
test('A02 rollback when command rejects after delta',()=>{
 const a=adapters();a.handlers.move=(g)=>{g.orders.push({bad:true});return {ok:false}};
 const e=new EventEngine(data,a),s=starting(),snapshot=structuredClone(s);assert.throws(()=>choose(e,s,'A02.A',base(4,'afterOrders')),/rejected/);assert.deepEqual(s,snapshot)
});
test('A02 insufficient warehouse inventory',()=>{
 const e=new EventEngine(data,adapters()),s=starting();s.game.statistics.energy=3;const snapshot=structuredClone(s);
 assert.throws(()=>choose(e,s,'A02.A',base(4,'afterOrders')),/negative/);assert.deepEqual(s,snapshot)
});
test('late command exception rolls back first domain mutation',()=>{
 const a=adapters();a.handlers.taxLoss=()=>{throw Error('bad target')};
 const e=new EventEngine(data,a),s=starting();assert.throws(()=>choose(e,s,'A04.A',base(13,'afterOrders')),/bad target/);assert.deepEqual(s,starting())
});
test('A04 numeric delay, reload, retry and exactly once',()=>{
 const a=adapters(),e=new EventEngine(data,a),s=starting(),r=choose(e,s,'A04.B',base(13,'afterOrders'));
 assert.equal(r.state.game.statistics.cash,97);assert.equal(r.state.game.orders.length,0);assert.equal(r.state.events.pending[0].due,19);
 assert.equal(e.settle(r.state,base(18)).applied.length,0);
 const loaded=JSON.parse(JSON.stringify(r.state));a.handlers.militia=()=>({ok:false});
 const failure=e.settle(loaded,base(19));assert.equal(failure.blocked.length,1);assert.deepEqual(failure.state,loaded);
 a.handlers.militia=handler;const done=e.settle(failure.state,base(19));assert.equal(done.applied.length,1);assert.equal(done.state.game.orders.length,1);assert.equal(e.settle(done.state,base(20)).applied.length,0)
});
test('A08 staggered delta effects fire separately; late catch-up only once',()=>{
 const e=new EventEngine(data,adapters()),r=choose(e,starting(),'A08.A',base(67,'afterOrders'));
 assert.equal(r.state.game.statistics.cash,106);
 const t=e.settle(r.state,base(79));assert.equal(t.applied.length,2);assert.equal(t.state.game.statistics.cash,102);
 const end=e.settle(t.state,base(85));assert.equal(end.applied.length,1);assert.equal(end.state.game.statistics.cash,100);assert.equal(e.settle(end.state,base(100)).applied.length,0)
});
test('expiry archives after boundary, not before; no automatic choice',()=>{
 const e=new EventEngine(data,adapters()),s=starting();
 const r=e.observe(s,base(2));assert.ok(r.state.events.expired.includes('A01'));assert.equal(r.state.events.decisions.A01,undefined);assert.equal(get(e,r.state,'A01',base()).reason,'terminal');assert.equal(s.events.expired.length,0)
});
test('relative modern window does not use absolute turn',()=>{
 const e=new EventEngine(data,adapters()),s=starting();s.game.fields.reachable=1;
 const c={...modern(600,1096,12,'afterOrders'),modernTurn:10};assert.equal(get(e,s,'NMIN01',c).eligible,true);
 assert.equal(get(e,s,'NMIN01',{...c,modernTurn:9}).eligible,false);assert.equal(get(e,s,'NMIN01',{...c,modernTurn:71}).eligible,false);assert.equal(get(e,s,'NMIN01',{...c,modernTurn:undefined}).eligible,false)
});
test('history or actual prior decision, not follow-up observation',()=>{
 const e=new EventEngine(data,adapters()),s=starting(),c=modern(3,1038,1,'afterOrders');
 s.game.fields.beaconUnknown=1;s.game.fields.silence=1;s.events.observations.push('B02');
 assert.equal(get(e,s,'D01',c).reason,'history');s.game.history.push('B02');assert.equal(get(e,s,'D01',c).eligible,true);
 s.game.history=[];const b=choose(e,s,'B02.B',c);assert.equal(get(e,b.state,'D01',c).eligible,true)
});
test('national choice flag boosts priority and missing field denies',()=>{
 const e=new EventEngine(data,adapters()),s=starting();s.game.fields.reachable=1;s.game.fields.totalCIV=1;
 const c=base(22,'afterOrders');assert.equal(get(e,s,'NGAU02',c).priority,25);
 const r=choose(e,s,'NGAU01.A',base(12,'afterOrders'));assert.equal(get(e,r.state,'NGAU02',c).priority,40);delete r.state.game.fields.totalCIV;assert.equal(get(e,r.state,'NGAU02',c).eligible,false);
});
test('arrival A17 cannot settle merely from elapsed turn or wrong token',()=>{
 const e=new EventEngine(data,adapters()),s=starting(),a=event('A17'),c=base(a.trigger.window[0],a.trigger.phase),r=choose(e,s,'A17.A',c);
 const p=r.state.events.pending.find(p=>p.arrival);assert.ok(p.token);assert.equal(r.state.game.statistics.supply,96);assert.equal(r.state.game.statistics.stability,100);
 const loaded=JSON.parse(JSON.stringify(r.state));loaded.game.arrived.push('other');assert.equal(e.settle(loaded,base(c.turn+100)).applied.length,0);
 loaded.game.arrived.push(p.token);const done=e.settle(loaded,base(c.turn+100));assert.equal(done.state.game.statistics.stability,108);assert.equal(e.settle(done.state,base(c.turn+101)).applied.length,0)
});
test('arrival missing correlation rolls back transaction',()=>{
 const a=adapters();a.handlers.cargo=(g,args,meta)=>{g.orders.push(args);return {ok:true,evidenceId:meta.effectId}};
 const e=new EventEngine(data,a),s=starting(),x=event('A17');assert.throws(()=>choose(e,s,'A17.A',base(x.trigger.window[0],x.trigger.phase)),/correlated/);assert.deepEqual(s,starting())
});
test('bad/mismatched source vectors and final unknown command rejected',()=>{
 const d=structuredClone(data);const a=d.events[0].choices[0];a.effects.push({op:'command',key:'UNREGISTERED',args:[],after:0});
 d.vectors.find(v=>v.id===a.id).expected=a.effects;assert.throws(()=>new EventEngine(d),/unknown command/);
 const mismatch=structuredClone(data);mismatch.vectors[0].expected=[];assert.throws(()=>new EventEngine(mismatch),/vector mismatch/)
});
test('domain validation mandatory and writer must produce real readback',()=>{
 const a=adapters(),s=starting();a.validate=()=>false;let e=new EventEngine(data,a);assert.throws(()=>choose(e,s,'A01.A',base()),/validation/);assert.deepEqual(s,starting());
 a.validate=()=>true;a.stats.write=()=>true;e=new EventEngine(data,a);assert.throws(()=>choose(e,s,'A02.A',base(4,'afterOrders')),/not observed/)
});
test('expiry cannot archive other map; calendar event date not numeric window',()=>{
 const e=new EventEngine(data,adapters()),s=starting();s.game.fields.silence=1;
 assert.equal(get(e,s,'B02',modern(1038,1037,12,'afterOrders')).eligible,false);
 assert.equal(get(e,s,'B02',modern(1,1038,1,'afterOrders')).eligible,true);
 assert.equal(get(e,s,'B02',modern(1,1039,1,'afterOrders')).eligible,false);
 assert.equal(e.observe(s,base(900)).state.events.expired.includes('B02'),false)
});
test('missing stat adapter means future delta choice is not offered',()=>{
 const a=adapters();delete a.stats;const e=new EventEngine(data,a);
 assert.deepEqual(e.readyChoices('A04'),['A04.A']);assert.throws(()=>choose(e,starting(),'A04.B',base(13,'afterOrders')),/unconnected/)
});
test('all six actual arrival vectors use independent arrival correlations with test adapter',()=>{
 const e=new EventEngine(data,adapters());
 let count=0;
 for(const x of data.events)for(const c of x.choices)if(c.effects.some(f=>f.after==='arrival')){
   const s=starting(),ctx=base(x.trigger.window[0],x.trigger.phase);
   const r=choose(e,s,c.id,ctx);const p=r.state.events.pending.find(p=>p.arrival);assert.ok(p.token);
   assert.equal(e.settle(r.state,{...ctx,turn:ctx.turn+300}).applied.filter(q=>q.effectId===p.effectId).length,0);
   r.state.game.arrived.push(p.token);const d=e.settle(r.state,{...ctx,turn:ctx.turn+300});assert.equal(d.applied.filter(q=>q.effectId===p.effectId).length,1);
   assert.equal(e.settle(d.state,{...ctx,turn:ctx.turn+301}).applied.length,0);count++;
 }
 assert.equal(count,6)
});
test('tampered pending due rejected, no early settlement',()=>{
 const e=new EventEngine(data,adapters()),r=choose(e,starting(),'A04.B',base(13,'afterOrders'));r.state.events.pending[0].due=14;
 const settled=e.settle(r.state,base(14));assert.equal(settled.blocked.length,1);assert.equal(settled.applied.length,0)
});
