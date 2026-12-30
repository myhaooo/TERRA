import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {timelineAt,planLayers,coastalPatch,evaluateObjectives,reviewStatus,identityIndex,reconcileInheritance,crisisEligible,createCrisisClock,stepCrisisClock} from './history_objectives.mjs';
if(!process.env.V7_HISTORY_FIXTURE)throw Error('run via run_tests.py V7.zip');
const f=JSON.parse(fs.readFileSync(process.env.V7_HISTORY_FIXTURE)),{timeline,eras,layers,identities,grid,objectives,events}=f;
const B09=events.find(x=>x.id==='B09'),D11=events.find(x=>x.id==='D11');
const patch=eras.layers.find(x=>x.id==='south').coastalPatch;
const index=identityIndex(identities);
const status=(x,id)=>x.find(r=>r.id===id).status;
const flags={coreDetached:1,powered:1,headingToLungmen:1,alertHours:36};
const war=(n,m)=>evaluateObjectives(objectives,{map:1029,nation:n,metrics:m});
const modern=(n,m)=>evaluateObjectives(objectives,{map:1096,nation:n,metrics:m});
const base={meanStability:100,servedCityMonths:100,cityMonths:100,populationOnLiveRoutes:1000,population:1000,fulfilled:2,due:2};
test('timeline exact day range and yearly windows; descriptive only',()=>{
 assert.ok(timelineAt(timeline,'1031-10-17').some(r=>r.when==='1031-10-17/21'&&r.descriptiveOnly));
 assert.ok(timelineAt(timeline,'1031-10-21').some(r=>r.when==='1031-10-17/21'));
 assert.ok(!timelineAt(timeline,'1031-10-22').some(r=>r.when==='1031-10-17/21'));
 assert.ok(timelineAt(timeline,'1040-02-01').some(r=>r.when==='1038–1042'));
 assert.ok(timelineAt(timeline,'1097-01-01').some(r=>r.when==='1096-12/1097-01'));
 assert.ok(timelineAt(timeline,'1098-01-01').some(r=>r.when==='1097 以后'));
});
test('all 15 timeline records parse, 13 layers and underground/maritime refs separate',()=>{
 assert.equal(timeline.length,15);assert.equal(eras.layers.length,13);
 for(const r of timelineAt(timeline,'1096-12-01'))assert.equal(r.descriptiveOnly,true);
 assert.deepEqual(layers.map(x=>x.layer).sort(),['maritime','underground']);
 assert.throws(()=>timelineAt(timeline,'1097-02-30'));
});
test('settlement flag and explicit branch still cannot override treaties',()=>{
 const req={map:1029,date:'1031-10-21',mode:'inherited'};
 assert.equal(status(planLayers(eras,req),'settlement'),'missingFlag');
 assert.equal(status(planLayers(eras,{...req,flags:{GAU_CAPITULATES:true}}),'settlement'),'previewOnly');
 const p=planLayers(eras,{...req,flags:{GAU_CAPITULATES:true},confirmedLayers:['settlement']});
 assert.equal(status(p,'settlement'),'treatyVerificationRequired');assert.ok(p.every(x=>x.mayMutate===false));
});
test('modern renamed branch requires explicit new_court flag not year',()=>{
 const req={map:1096,date:'1096-11-01',mode:'inherited',confirmedLayers:['double']};
 assert.equal(status(planLayers(eras,req),'double'),'missingFlag');
 assert.equal(status(planLayers(eras,{...req,flags:{new_court:true}}),'double'),'candidate');
 assert.equal(status(planLayers(eras,{...req,mode:'independent',confirmedLayers:[],flags:{new_court:true}}),'double'),'previewOnly');
});
test('1038 ambiguous boundary stays undetermined; explicit historical before/after',()=>{
 const req={map:1096,date:'1038-01-01',mode:'inherited',flags:{sea_silence:true}};
 assert.equal(status(planLayers(eras,req),'south'),'undetermined');
 assert.equal(status(planLayers(eras,{...req,coastalSide:'before'}),'south'),'previewOnly');
 assert.equal(status(planLayers(eras,{...req,coastalSide:'before'}),'silence'),'future');
 assert.equal(status(planLayers(eras,{...req,coastalSide:'after'}),'south'),'superseded');
 assert.equal(status(planLayers(eras,{...req,coastalSide:'after'}),'silence'),'previewOnly');
});
test('H02 actual 1096 grid reverse+forward 174 cells exactly restores original',()=>{
 const before=coastalPatch(grid,patch,'reverse');assert.equal(before.changed,174);
 assert.equal(grid[patch[0][1]][patch[0][0]],'~');assert.equal(before.rows[patch[0][1]][patch[0][0]],'.');
 const after=coastalPatch(before.rows,patch,'forward');assert.deepEqual(after.rows,grid);
 assert.ok(after.requiresRevalidation.includes('ports'));assert.ok(after.requiresRevalidation.includes('landRoutes'));
});
test('coastal patch cannot reapply or override changed cell; failure leaves input',()=>{
 assert.throws(()=>coastalPatch(grid,patch,'forward'));
 const altered=[...grid], [x,y]=patch[0];altered[y]=altered[y].slice(0,x)+'f'+altered[y].slice(x+1);const original=[...altered];
 assert.throws(()=>coastalPatch(altered,patch,'reverse'));assert.deepEqual(altered,original);
 assert.throws(()=>coastalPatch(grid,[...patch,patch[0]],'reverse'));
});
for(const [nation,r]of Object.entries(objectives['1029'].rules))test('war '+nation+' exact thresholds, active gate and crisis',()=>{
 const all=Object.fromEntries(r.metrics.map(x=>[x.key,x.gte]));
 assert.equal(war(nation,all).outcome,'victory');assert.equal(war(nation,all).score,100);
 for(const i of r.activeAny){all[r.metrics.find(x=>x.index===i).key]=0;}
 assert.equal(war(nation,all).outcome,'conditional');assert.equal(war(nation,all).active,false);
 assert.equal(war(nation,Object.fromEntries(r.metrics.map(x=>[x.key,0]))).outcome,'crisis');
});
for(const [nation,r]of Object.entries(objectives['1096'].active))test('modern '+nation+' all thresholds and missing one active',()=>{
 const all={...base,...r.allGte};
 const win=modern(nation,all);assert.equal(win.score,100);assert.equal(win.outcome,'victory');
 const first=Object.keys(r.allGte)[0];all[first]=r.allGte[first]-1;
 const fail=modern(nation,all);assert.equal(fail.score,80);assert.equal(fail.outcome,'conditional');
});
test('modern round half up, no treaty no points and zero denominators',()=>{
 const r=objectives['1096'].active.URS;
 const score=modern('URS',{...base,...r.allGte,meanStability:52.5,servedCityMonths:0,cityMonths:0,populationOnLiveRoutes:0,population:0,fulfilled:0,due:0});
 assert.deepEqual(score.items.map(x=>x.points),[11,0,0,0,20]);assert.equal(score.score,31);
});
test('bad scores/metrics fail closed, no silent missing counts',()=>{
 for(const m of [{...base,meanStability:101},{...base,fulfilled:3},{...base,servedCityMonths:-1},{...base,population:2.5}])assert.throws(()=>modern('URS',{...m,supplyPaths:2}));
 assert.throws(()=>modern('URS',base));assert.throws(()=>war('UNKNOWN',{}));assert.throws(()=>modern('fake',base));assert.throws(()=>war('GAU',{}));
});
test('H01 stages 162→163→420→421 without hard end; exact check only',()=>{
 for(const [turn,due,stage]of [[161,false,'war'],[162,true,'war'],[163,false,'postwar'],[420,false,'postwar'],[421,false,'longRun'],[4854,false,'longRun']]){
  const r=reviewStatus(objectives,{map:1029,turn,turnCompleted:true});assert.equal(r.due,due);assert.equal(r.stage,stage);assert.ok(r.noHardEnd&&r.canContinue);
 }
 assert.equal(reviewStatus(objectives,{map:1029,turn:162,turnCompleted:false}).due,false);
 assert.equal(reviewStatus(objectives,{map:1029,turn:162,turnCompleted:true,reviewed:[162]}).due,false);
});
test('modern review 216 and 72-turn rolling thereafter',()=>{
 for(const [turn,due]of [[215,false],[216,true],[217,false],[288,true],[360,true]])assert.equal(reviewStatus(objectives,{map:1096,turn,turnCompleted:true}).due,due);
});
test('all 168 identities bidirectional, renamed L1 still LEI01',()=>{
 assert.equal(index.pairedCount,168);
 for(const p of index.pairedPlaceIds){
  const a=identities[p]['1029'].id,b=identities[p]['1096'].id;
  assert.equal(index.lookup(1029,a,1096).target.id,b);assert.equal(index.lookup(1096,b,1029).target.id,a);
  assert.ok(index.validateSite(1029,a,p));assert.ok(index.validateSite(1096,b,p));
 }
 const renamed=index.lookup(1029,'L1',1096);assert.equal(renamed.target.id,'LEI01');assert.equal(renamed.target.name,'崔林特尔梅');
});
test('unknown names/ids not inferred; duplicate identity rejected',()=>{
 assert.equal(index.lookup(1029,'圣骏堡',1096).status,'unknown');
 const one=Object.entries(identities).find(([k,v])=>v['1029']&&!v['1096']);
 assert.equal(index.lookup(1029,one[1]['1029'].id,1096).status,'unpaired');
 assert.throws(()=>identityIndex({...identities,duplicate:{'1029':identities.URS01['1029']}}));
});
const src=[{id:'a',siteId:'U1',placeId:'URS01',key:'population',amount:21,status:'anchored'},{id:'b',siteId:'L1',placeId:'LEI01',key:'debtCents',amount:6,status:'moved'},{id:'c',siteId:'U1',placeId:'URS01',key:'supplies',amount:7,status:'destroyed'}];
const props=[{id:'a',siteId:'URS01',placeId:'URS01',key:'population',amount:21,disposition:'match'},{id:'b',key:'debtCents',amount:6,disposition:'hold',reason:'moved needs real ledger mapping'},{id:'c',key:'supplies',amount:7,disposition:'hold',reason:'audit destruction'}].map(x=>({...x,origin:'inheritance',mode:'replaceNotAdd'}));
const params={mode:'inherited',fromMap:1029,toMap:1096,parentId:'old-game',source:src,proposed:props};
test('H04 inherited audit balances mapped and held, old data untouched',()=>{
 const before=structuredClone(params);const r=reconcileInheritance(index,params);
 assert.deepEqual(r.sourceTotals,{debtCents:6,population:21,supplies:7});assert.deepEqual(r.matchedTotals,{population:21});assert.deepEqual(r.heldTotals,{debtCents:6,supplies:7});assert.equal(r.apply,false);assert.deepEqual(params,before);
});
test('independent modern opening imports nothing; mismatched/duplicated/inflated transfer rejected',()=>{
 assert.ok(reconcileInheritance(index,{mode:'independent',fromMap:1029,toMap:1096}).ok);
 assert.throws(()=>reconcileInheritance(index,{...params,mode:'independent'}));
 for(const proposed of [[...props,props[0]],props.slice(0,2),[{...props[0],amount:22},...props.slice(1)],[{...props[0],siteId:'LEI01'},...props.slice(1)],[{...props[0],mode:'add'},...props.slice(1)],[props[0],{...props[1],disposition:'match',siteId:'LEI01',placeId:'LEI01'},props[2]]]){
  assert.throws(()=>reconcileInheritance(index,{...params,proposed}));
 }
});
test('B09 actual source requires four conditions and valid months; D11 distinct trigger',()=>{
 assert.ok(crisisEligible(B09,'1096-12-31',flags).eligible);
 for(const k of Object.keys(flags)){const m={...flags};delete m[k];assert.equal(crisisEligible(B09,'1096-12-31',m).eligible,false);}
 assert.equal(crisisEligible(B09,'1096-11-30',flags).eligible,false);assert.equal(D11.trigger.historyOrDecision,'B09');assert.throws(()=>crisisEligible(D11,'1096-12-31',flags));
});
function clock(){return createCrisisClock({event:B09,date:'1096-12-31',metrics:flags,epoch:[1096,11,1],parentTurn:12,offsetHours:132})}
test('H03 six 6-hour steps crossing month once with third-step save/restore',()=>{
 let s=clock();const original=structuredClone(s);for(let i=0;i<3;i++)s=stepCrisisClock(s);s=JSON.parse(JSON.stringify(s));for(let i=0;i<3;i++)s=stepCrisisClock(s);
 assert.equal(s.elapsedHours,36);assert.equal(s.steps,6);assert.equal(s.turn,13);assert.equal(s.offsetHours,24);assert.deepEqual(s.monthBoundaries,['1096-12']);assert.ok(s.closed);assert.equal(original.steps,0);assert.throws(()=>stepCrisisClock(s));
});
test('H03 early stop first step returns thirty hours unused; invalid start and clock rejected',()=>{
 const start=clock(),one=stepCrisisClock(start),stop=stepCrisisClock(one,{stop:true});
 assert.equal(stop.remainingHours,30);assert.equal(stop.returnedHours,30);assert.equal(stop.elapsedHours,6);assert.equal(stop.turn,12);assert.deepEqual(stop.monthBoundaries,[]);assert.ok(stop.closed);
 assert.throws(()=>createCrisisClock({event:B09,date:'1096-12-31',metrics:flags,epoch:[1096,11,1],parentTurn:1}));
 assert.throws(()=>stepCrisisClock({...start,remainingHours:0}));
});
