// Only a cross-module interface smoke test, not real-game play.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {calendar, phaseSchedule, PHASES} from './turn_system/turn_system.mjs';
import {EventEngine,initialState} from './event_engine/event_engine.mjs';
const data=JSON.parse(fs.readFileSync(process.env.V7_EVENT_DATA));
const adapters={canDecide:()=>true,predicates:{open:()=>true,movingCore:()=>true},readField:(s,k)=>s[k],validate:()=>true};
const eng=new EventEngine(data,adapters);
const event=id=>eng.events.get(id);
const ctx=(map,epoch,turn,phase)=>({map,...calendar(epoch,turn),modernTurn:map===1096?turn:undefined,phase});
test('turn T005 date output plugs into A01 event window; no domain handler means no available choice',()=>{
 let a=ctx(1029,[1029,8,1],1,'beforeOrders');
 assert.equal(a.year,1029);assert.equal(a.month,8);assert.equal(a.day,1);
 const state=initialState({});
 assert.equal(eng.check(state,event('A01'),a).eligible,true);
 assert.deepEqual(eng.readyChoices('A01'),[]);
 assert.throws(()=>eng.choose(state,'A01.A','test-key',a),/unconnected/);
 assert.equal(eng.check(state,event('A01'),ctx(1029,[1029,8,1],2,'beforeOrders')).eligible,false);
});
test('turn T005 later calendar date can evaluate B09; interrupt phase injected, false condition fails closed',()=>{
 const a=ctx(1096,[1096,11,1],7,'interrupt');
 assert.deepEqual([a.year,a.month,a.day],[1096,12,1]);
 const state=initialState({coreDetached:1,powered:1,headingToLungmen:1,alertHours:36});
 assert.equal(eng.check(state,event('B09'),a).eligible,true);
 const noPower=initialState({...state.game,powered:0});
 assert.equal(eng.check(noPower,event('B09'),a).eligible,false);
 assert.equal(eng.check(state,event('B09'),{...a,phase:'beforeOrders'}).eligible,false);
});
test('calendar scheduler explicitly distinguishes global turn stage and event phase',()=>{
 const phases=phaseSchedule([1029,8,1],1).map(x=>x.phase);
 assert.deepEqual(phases,PHASES);
 assert(phases.includes('dispatchAndSnapshot'));
 assert(!phases.includes('afterOrders')); // project adapter must map the actual event stage
});
