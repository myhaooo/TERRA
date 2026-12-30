// Independent reference rules for fictional V7. JSON-compatible immutable states.
const clone = x => JSON.parse(JSON.stringify(x));
const need = (ok, code) => { if (!ok) throw new Error(code); };
const integer = (n, min=0, max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n>=min && n<=max;
const cap = (x,min,max)=>Math.max(min,Math.min(max,x));
const unique = a => new Set(a).size===a.length;
const record = (rows,id)=>{const r=rows.find(r=>r.id===id); need(r,'UNKNOWN_ID');return r;};
const add = (o,k,v)=>{o[k]=(o[k]??0)+v;};
const canon = v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canon).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}';
export function validateTechGraph(rows) {
 const ids=new Map(rows.map(x=>[x.id,x]));need(ids.size===rows.length,'DUPLICATE_ID');
 const visiting=new Set(),done=new Set();
 function visit(id){need(ids.has(id),'MISSING_DEP');need(!visiting.has(id),'CYCLE');if(done.has(id))return;const r=ids.get(id);need(integer(r.turns,1)&&integer(r.minYear),'BAD_TECH');visiting.add(id);for(const d of r.requires){need(ids.get(d)?.nation==='*'||ids.get(d)?.nation===r.nation,'FOREIGN_DEP');visit(d);}visiting.delete(id);done.add(id);}
 for(const id of ids.keys())visit(id);
 return {universal:rows.filter(r=>r.nation==='*').length,national:rows.filter(r=>r.nation!=='*').length};
}
export function initResearch(nation,slots,completed=[]){need(integer(slots,1,6)&&unique(completed),'BAD_RESEARCH_STATE');return {nation,baseSlots:slots,slots:Math.min(6,slots+(completed.includes('T16')?1:0)),completed:[...completed],active:{},progress:{},switchMonth:null,switchCount:0};}
export function researchEligibility(state,rows,id,year){
 const r=record(rows,id);return {allowed:(r.nation==='*'||r.nation===state.nation)&&year>=r.minYear&&r.requires.every(x=>state.completed.includes(x))&&!state.completed.includes(id)&&!Object.values(state.active).includes(id),nation:r.nation==='*'||r.nation===state.nation,year:year>=r.minYear,missing:r.requires.filter(x=>!state.completed.includes(x))};
}
export function assignResearch(s,rows,slot,id,year,month,{paidSwitch=false}={}){
 need(integer(slot,0,s.slots-1)&&integer(month),'BAD_SLOT_OR_MONTH');
 const old=s.active[slot];if(old===id)return clone(s);
 need(researchEligibility(s,rows,id,year).allowed,'TECH_INELIGIBLE');
 const n=clone(s);if(n.switchMonth!==month){n.switchMonth=month;n.switchCount=0;}
 if(old){need(n.switchCount===0||paidSwitch,'SWITCH_PAYMENT_REQUIRED');n.switchCount++;const p=n.progress[old];p.units=Math.floor(p.units*9/10);}
 n.active[slot]=id;n.progress[id]??={units:0,elapsed:0,month:null,extraUsed:0};
 return n;
}
// Call once per actual turn; points are explicitly budgeted by caller per project.
export function researchTurn(s,rows,{month,points={},powered=true,laboratory=true,defaulted=false}){
 need(integer(month),'BAD_MONTH');const n=clone(s),completed=[],spent={};
 for(const [slot,id] of Object.entries(n.active)){
  const p=n.progress[id],r=record(rows,id),rp=points[id]??0;need(integer(rp),'BAD_POINTS');
  if(p.month!==month){p.month=month;p.extraUsed=0;}
  p.elapsed++;p.units+=1; // V7 design explicitly says outage/default pauses acceleration, not base.
  const extra=powered&&laboratory&&!defaulted?Math.min(2-p.extraUsed,Math.floor(rp/6),Math.max(0,r.turns-p.units)):0;
  p.extraUsed+=extra;p.units=Math.min(r.turns,p.units+extra);spent[id]=extra*6;
  if(p.units>=r.turns&&p.elapsed>=Math.ceil(r.turns*3/5)){
    n.completed.push(id);completed.push({id,nation:r.nation,effect:clone(r.effect)});delete n.active[slot];if(id==='T16')n.slots=Math.min(6,n.slots+1);
  }
 }
 return {state:n,completed,spent};
}
export function itemEligibility(item,{completed=[],tradeAllowed=false,stock=0,delivered=false,ownedIds=[]}){
 const eligible=item.tech.every(t=>completed.includes(t))&&tradeAllowed&&integer(stock,1)&&!ownedIds.includes(item.id);
 return {eligible,canApply:delivered&&item.tech.every(t=>completed.includes(t))&&!ownedIds.includes(item.id)};
}
export function monthlyPP({pp,stability,policyIncrement=0,defaults=0}){
 need(integer(pp,0,200)&&integer(stability,0,100)&&integer(policyIncrement,-10000,10000)&&integer(defaults),'BAD_PP');
 const income=Math.max(0,3+Math.floor(stability/25)+policyIncrement-defaults*2);return {income,credited:Math.min(200-pp,income),pp:Math.min(200,pp+income)};
}
export function vote(seats,support){
 need(seats.length===3&&support.length===3&&seats.every(n=>integer(n,0,100))&&seats.reduce((a,b)=>a+b,0)===100&&support.every(n=>integer(n,0,100)),'BAD_COUNCIL');
 const numerator=seats.reduce((sum,n,i)=>sum+n*support[i],0);return {support:numerator/100,status:numerator<3000?'blocked':numerator<4500?'negotiate':'pass',negotiationPP:numerator>=3000&&numerator<4500?10:0};
}
export function localSupport(value,pressure,clinicCoverage){need(integer(value,0,100)&&integer(pressure,0,100)&&integer(clinicCoverage,0,100),'BAD_SUPPORT');return cap(value-(pressure>60?3:0)+(clinicCoverage>80?2:0),0,100);}
export function initGovernment(nation,pp,stability=50,goodwill=0){need(integer(pp,0,200)&&integer(stability,0,100)&&integer(goodwill,-100,100),'BAD_PP');return {nation,pp,stability,goodwill,activePolicies:{},pendingPolicies:{},focus:null,completed:[],flags:[],permanent:{},receipts:{}};}
function pay(g,amount){need(integer(amount)&&g.pp>=amount,'INSUFFICIENT_PP');g.pp-=amount;}
function once(g,e){if(e.pp!==undefined)g.pp=cap(g.pp+e.pp,0,200);if(e.stability!==undefined)g.stability=cap(g.stability+e.stability,0,100);if(e.goodwill!==undefined)g.goodwill=cap(g.goodwill+e.goodwill,-100,100);}
function rates(e){return Object.fromEntries(Object.entries(e).filter(([k])=>!['pp','stability','goodwill'].includes(k)));}
function trans(s,token,payload,fn){need(typeof token==='string'&&token.length>0,'MISSING_TX');if(Object.hasOwn(s.receipts,token)){need(s.receipts[token]===canon(payload),'TX_CONFLICT');return {state:clone(s),replayed:true};}const n=clone(s);fn(n);Object.defineProperty(n.receipts,token,{value:canon(payload),enumerable:true,writable:true,configurable:true});return {state:n,replayed:false};}
export function startPolicy(s,rows,id,turn,token,extraPP=0){let r=record(rows,id);return trans(s,token,['policy-start',id,turn,extraPP],n=>{
 need(integer(turn)&&[0,10].includes(extraPP),'BAD_TURN_OR_COST');need(!n.pendingPolicies[r.portfolio],'POLICY_PENDING');
 let old=n.activePolicies[r.portfolio];need(!old||old.id!==id,'ALREADY_ACTIVE');need(!old||turn>=old.minUntil,'MIN_HOLD');
 pay(n,r.pp+extraPP);n.pendingPolicies[r.portfolio]={id,start:turn,end:turn+r.enact,cost:r.pp};
 });}
export function completePolicy(s,rows,id,turn,token){let r=record(rows,id);return trans(s,token,['policy-complete',id,turn],n=>{
 let p=n.pendingPolicies[r.portfolio];need(p?.id===id&&turn>=p.end,'NOT_READY');once(n,r.effects);n.activePolicies[r.portfolio]={id,from:turn,minUntil:turn+r.minHold,rates:rates(r.effects)};delete n.pendingPolicies[r.portfolio];
 });}
export function cancelPolicy(s,rows,id,turn,token,{unspentPP}){let r=record(rows,id);return trans(s,token,['policy-cancel',id,turn,unspentPP],n=>{
 let p=n.pendingPolicies[r.portfolio];need(p?.id===id&&turn>=p.start&&turn<p.end&&integer(unspentPP,0,p.cost),'BAD_CANCEL');n.pp=Math.min(200,n.pp+Math.floor(unspentPP/2));delete n.pendingPolicies[r.portfolio];
 });}
export function activeRates(g){const r={...g.permanent};for(const p of Object.values(g.activePolicies))for(const [k,v] of Object.entries(p.rates))add(r,k,v);return r;}
export function focusEligibility(g,rows,id,year){const r=record(rows,id),missing=r.allOf.filter(x=>!g.completed.includes(x)),anyMissing=r.anyOf.length>0&&!r.anyOf.some(x=>g.completed.includes(x)),locked=r.exclusive.filter(x=>g.completed.includes(x));return {allowed:r.nation===g.nation&&year>=r.minYear&&!g.completed.includes(id)&&!missing.length&&!anyMissing&&!locked.length,missing,anyMissing,locked};}
export function startFocus(s,rows,id,turn,year,token){let r=record(rows,id);return trans(s,token,['focus-start',id,turn,year],n=>{need(!n.focus,'FOCUS_SLOT_BUSY');need(focusEligibility(n,rows,id,year).allowed,'FOCUS_INELIGIBLE');pay(n,r.pp);n.focus={id,start:turn,end:turn+r.turns,cost:r.pp};});}
export function completeFocus(s,rows,id,turn,year,token){let r=record(rows,id);return trans(s,token,['focus-complete',id,turn,year],n=>{
 need(n.focus?.id===id&&turn>=n.focus.end,'NOT_READY');need(focusEligibility(n,rows,id,year).allowed,'FOCUS_INELIGIBLE');once(n,r.effects);for(const [k,v] of Object.entries(rates(r.effects)))add(n.permanent,k,v);n.completed.push(id);if(r.setsFlag&&!n.flags.includes(r.setsFlag))n.flags.push(r.setsFlag);n.focus=null;
 });}
export function focusDelivery(g,rows,id){need(g.completed.includes(id),'FOCUS_NOT_COMPLETE');return {deliveryId:'focus:'+g.nation+':'+id,items:clone(record(rows,id).onComplete)};}
export function cancelFocus(s,turn,token,{unspentPP}){return trans(s,token,['focus-cancel',turn,unspentPP],n=>{const p=n.focus;need(p&&turn>=p.start&&turn<p.end&&integer(unspentPP,0,p.cost),'BAD_CANCEL');n.pp=Math.min(200,n.pp+Math.floor(unspentPP/2));n.focus=null;});}
export function relationKey(map,a,b){need(a!==b,'SAME_COUNTRY');return JSON.stringify([map,...[a,b].sort()]);}
export function relationIndex(rows){let out={};for(const r of rows){const k=relationKey(r.map,...r.parties);need(!Object.hasOwn(out,k),'DUPLICATE_RELATION');need(integer(r.relation,-100,100),'BAD_RELATION');out[k]=clone(r);}return out;}
export function validateAction(def,{from,to,relation,pp,cashCents,turn,cooldownUntil=0,conditions={}}){
 need(from!==to,'SAME_COUNTRY');need(integer(relation,-100,100)&&integer(pp,0,200)&&integer(cashCents)&&integer(turn)&&integer(cooldownUntil),'BAD_ACTION_STATE');
 const errors=[];if(relation<def.relationMin)errors.push('RELATION');if(turn<cooldownUntil)errors.push('COOLDOWN');if(pp<def.pp)errors.push('PP');if(cashCents<def.cash*100)errors.push('CASH');
 if(!(conditions[def.requires]===true||(def.id==='WAR'&&conditions.historicalAuthorization===true)))errors.push('REQUIREMENT');
 return {allowed:errors.length===0,errors,ppCost:def.pp,cashCentsCost:def.cash*100};
}
export function submitAction(s,def,context,token){return trans(s,token,['diplomacy',def.id,context],n=>{
 const check=validateAction(def,{...context,pp:n.pp,cashCents:n.cashCents});need(check.allowed,check.errors.join(','));n.pp-=check.ppCost;n.cashCents-=check.cashCentsCost;n.actions??={};Object.defineProperty(n.actions,token,{value:{id:def.id,from:context.from,to:context.to,submitted:context.turn,ready:context.turn+def.negotiation,cooldownUntil:context.turn+def.cooldown},enumerable:true});
 });}
export function treatyActive(t,turn,a,b){return a!==b&&t.parties.length===2&&t.parties.includes(a)&&t.parties.includes(b)&&turn>=t.effective&&turn<t.expires&&!t.breached&&!t.terminated;}
export function transitPermission(t,turn,a,b,kind){if(!treatyActive(t,turn,a,b))return false;if(t.id==='PASS')return ['military','civilian','medical'].includes(kind);if(t.id==='MED')return kind==='medical';return false;}
export function defensiveResponse(t,turn,{attacker,defender,ally,passive}){return t.id==='ALLY'&&attacker!==ally&&attacker!==defender&&passive===true&&treatyActive(t,turn,defender,ally);}
export function playPhase(start,turn){need(integer(start)&&integer(turn)&&turn>=start,'BAD_TURN');const elapsed=turn-start;return elapsed>=18?4:Math.floor(elapsed/6)+1;}
export function initPlay(id,from,to,main,evidence,start,tension=0){need(from!==to&&main&&evidence&&integer(start)&&integer(tension),'BAD_PLAY');return {id,from,to,main,evidence,start,tension,extra:[],escalated:[],supporters:[],status:'open',war:false,warUnlocked:false};}
export function addDemand(s,turn,demand){const n=clone(s),phase=playPhase(s.start,turn);need(n.status==='open'&&phase<=3&&n.extra.length<2&&!n.escalated.includes(phase)&&demand&&!n.extra.includes(demand)&&demand!==n.main,'ILLEGAL_ESCALATION');n.extra.push(demand);n.escalated.push(phase);n.tension+=8;return n;}
export function addSupporter(s,turn,country,{orderId,inventoryReserved,routeValid}){const n=clone(s);need(n.status==='open'&&playPhase(n.start,turn)===2&&country!==n.from&&country!==n.to&&orderId&&inventoryReserved===true&&routeValid===true&&!n.supporters.some(x=>x.country===country||x.orderId===orderId),'ILLEGAL_SUPPORT');n.supporters.push({country,orderId});return n;}
export function resolvePlay(s,turn,outcome){const n=clone(s);need(n.status==='open','CLOSED_PLAY');const phase=playPhase(n.start,turn);need(['accepted','mediated','withdrawn','sanctioned','failed','rejected'].includes(outcome),'BAD_OUTCOME');need(phase===4||['accepted','mediated','withdrawn'].includes(outcome),'TOO_EARLY');n.status=outcome;n.war=false;n.warUnlocked=outcome==='failed';return {state:n,goodwillDelta:outcome==='withdrawn'?-4:0};}
