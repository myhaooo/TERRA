// Earth and Crown V7: isolated pure calculations; no engine or network.
const int=(v,name='value',min=0)=>{if(!Number.isSafeInteger(v)||v<min) throw new RangeError(name+' invalid integer');return v};
const sum=a=>a.reduce((x,y)=>int(x+y,'sum',Number.MIN_SAFE_INTEGER),0);
const safe=b=>{const n=Number(b);if(!Number.isSafeInteger(n))throw new RangeError('overflow');return n};
const roundRatio=(n,d)=>{if(d<=0n)throw new RangeError('denominator');const sign=n<0n?-1n:1n;n=n<0n?-n:n;return sign*((n*2n+d)/(2n*d))};
const truncRatio=(n,d)=>n/d;
const big=v=>BigInt(int(v,'integer',Number.MIN_SAFE_INTEGER));
const scale=(a,n,d,round=false)=>safe((round?roundRatio:truncRatio)(big(a)*big(n),big(d)));
const clone=x=>JSON.parse(JSON.stringify(x));
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const cap=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export const WORKFORCE=['farm','extract','factory','build','trade','military','free'];
const add=(o,k,v)=>{o[k]=int((o[k]??0)+v,'sum:'+k)};
export function cents(value){
  const s=String(value), m=/^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if(!m)throw new RangeError('invalid decimal money');
  const digits=m[3]??'', den=10n**BigInt(digits.length);
  return safe(roundRatio((m[1]? -1n:1n)*(BigInt(m[2])*den+BigInt(digits||'0'))*100n,den));
}
export function initialLabor(pop){return scale(int(pop,'population'),42,100)}
export function checkWorkforce(w,available){
  int(available,'available');
  if(Object.keys(w).length!==WORKFORCE.length||WORKFORCE.some(k=>!own(w,k)))throw new Error('seven workforce keys required');
  if(sum(WORKFORCE.map(k=>int(w[k],k)))!==available)throw new Error('workforce total mismatch');
  return true;
}
export function aggregateCities(cities,{map,nation}){
  int(map,'map'); const group=cities.filter(c=>c.region===nation); const ids=new Set();
  const result={map,nation,cityCount:group.length,population:0,workers:0,workforce:Object.fromEntries(WORKFORCE.map(k=>[k,0])),stocks:{},buildings:{},taxBaseCents:0};
  for(const c of group){
    if(!c.isCity||!c.id||ids.has(c.id))throw new Error('duplicate/invalid city '+c.id);
    ids.add(c.id);int(c.population,'population');checkWorkforce(c.workforce,c.available);
    if(c.available!==initialLabor(c.population))throw new Error('initial labor mismatch');
    add(result,'population',c.population);add(result,'workers',c.available);
    for(const [src,dst] of [['workforce','workforce'],['storage','stocks'],['buildings','buildings']]){
      for(const [k,v] of Object.entries(c[src]))add(result[dst],k,int(v,k));
    }
    add(result,'taxBaseCents',cents(c.incomeBase));
  }
  return result;
}
export function verifyOpening(cities,start){
  const agg=aggregateCities(cities,{map:start.map,nation:start.id});
  for(const k of ['cityCount','population','workers'])if(agg[k]!==start[k])throw new Error(start.id+': '+k);
  for(const cat of ['workforce','stocks','buildings']){
    for(const k of new Set([...Object.keys(agg[cat]),...Object.keys(start[cat])])){
      if((agg[cat][k]??0)!==(start[cat][k]??0))throw new Error(start.id+': '+cat+'/'+k);
    }
  }
  if(agg.taxBaseCents!==cents(start.taxBase))throw new Error(start.id+': tax base');
  return agg;
}
// Stateless active registration; military pool first, then free. Does not change population.
export function registerActive(w,available,active){
  checkWorkforce(w,available);int(active,'active');
  const fromMilitary=Math.min(active,w.military),fromFree=active-fromMilitary;
  if(fromFree>w.free)throw new Error('NO_LABOR');
  return {active,fromMilitary,fromFree,unassignedMilitary:w.military-fromMilitary,unassignedFree:w.free-fromFree};
}
// Move a single group of unassigned people. perTurnUsed is total moved this turn.
export function reassign(w,available,{from,to,count,perTurnUsed=0,emergency=false,locked={}}){
  checkWorkforce(w,available);int(count,'count');int(perTurnUsed,'perTurnUsed');
  if(!WORKFORCE.includes(from)||!WORKFORCE.includes(to)||from===to)throw new Error('bad workforce move');
  const limit=scale(available,emergency?12:5,100);
  if(count>limit-perTurnUsed||count>w[from]-int(locked[from]??0,'locked'))throw new Error('NO_LABOR_OR_LIMIT');
  return {workforce:{...w,[from]:w[from]-count,[to]:w[to]+count},perTurnUsed:perTurnUsed+count,emergency};
}
// Natural population delta; foodShortageBP in [0,10000]. Remainder denominator 10^10 (ppm*bp).
export function populationGrowth({population,stability,market,foodShortageBP,infectionStress,remainder=0}){
  int(population,'population');int(stability,'stability');int(market,'market');int(foodShortageBP,'food shortage');
  int(infectionStress,'infection');if(stability>100||foodShortageBP>10000||infectionStress>100)throw new RangeError('out of bounds');
  int(remainder,'remainder',-9999999999);if(Math.abs(remainder)>=10000000000)throw new RangeError('remainder');
  const rate=big(750+3*(stability-50)+20*(market-3)-6*infectionStress)*10000n-1000n*big(foodShortageBP);
  const n=big(population)*rate+big(remainder),den=10000000000n,d=n/den;
  return {delta:safe(d),remainder:safe(n%den),denominator:Number(den)};
}
export function foodRequirement(population){return safe((big(int(population,'population'))+9999n)/10000n)}
export function farmOutput(farm,potential){
  return safe(big(int(farm,'farm'))*big(6+int(potential,'potential'))/12000n)
}
export function extractOutput(labor,potential,bonusBP=0){
  int(labor,'labor');int(potential,'potential');int(bonusBP,'bonus',-10000);
  const bonus=cap(bonusBP,-5000,6000);
  return safe(big(labor)*big(45+10*potential)*big(10000+bonus)/1000000000n)
}
export function infectionUpdate({pressure,oreOutput,mitigation,treated}){
  int(pressure,'pressure');if(pressure>100)throw new RangeError('pressure');
  return cap(pressure+Math.max(0,scale(int(oreOutput,'ore'),1,4)-int(mitigation,'mitigation'))-scale(int(treated,'treated'),1,500),0,100)
}
// Quantity units in input/output stocks; each line fraction applied uniformly.
// V7 does not prescribe fractional precision per line; caller provides common scale.
export function recipeBatch(recipe,{workers,stock,powerBP,conditionBP,scaleUnits=1000000,quantityScale=1}){
  int(workers,'workers');int(powerBP,'power');int(conditionBP,'condition');int(scaleUnits,'scale',1);int(quantityScale,'quantityScale',1);
  if(powerBP>10000||conditionBP>10000)throw new RangeError('rate');
  let rate=scaleUnits;
  const capRate=(a,b)=>{if(b>0)rate=Math.min(rate,scale(a,scaleUnits,b))};
  capRate(workers,int(recipe.workers,'recipe workers',1));
  capRate(powerBP,10000);capRate(conditionBP,10000);
  for(const [k,v] of Object.entries(recipe.input))capRate(int(stock[k]??0,k),int(int(v,k)*quantityScale,k));
  const input={},output={},inputRemainder={},outputRemainder={};
  for(const [items,amounts,remainders] of [[recipe.input,input,inputRemainder],[recipe.output,output,outputRemainder]]){
    for(const [k,v] of Object.entries(items)){const n=big(int(int(v,k)*quantityScale,k))*big(rate),d=big(scaleUnits);amounts[k]=safe(n/d);remainders[k]=safe(n%d)}
  }
  const exact=Object.values(inputRemainder).concat(Object.values(outputRemainder)).every(v=>v===0);
  return {rate,scaleUnits,input,output,inputRemainder,outputRemainder,exact,reason:rate===0?'NO_CAPACITY_OR_INPUT':rate<scaleUnits?'PARTIAL':'FULL'};
}
// Price in integer cents; rational fixed point. No implicit purchase or market mutation.
export function marketPrice({baseCents,previousCents,supply,demand,flow=0,reserved=0,marketCents=0}){
  for(const [k,v] of Object.entries({baseCents,previousCents,supply,demand,flow,reserved,marketCents}))int(v,k);
  let nr=big(demand)+4n,dr=big(supply)+4n;
  if(nr*100n<55n*dr){nr=55n;dr=100n}else if(nr>2n*dr){nr=2n;dr=1n}
  const targetN=big(baseCents)*nr,targetD=dr;
  const aN=reserved?65n*big(Math.min(flow,reserved)):0n,aD=reserved?100n*big(reserved):1n;
  const mixN=(aD-aN)*targetN+aN*big(marketCents)*targetD,mixD=aD*targetD;
  const final=roundRatio(7n*big(previousCents)*mixD+3n*mixN,10n*mixD);
  return {targetCents:safe(roundRatio(targetN,targetD)),priceCents:safe(final)};
}
export function tradeQuote({unitPriceCents,quantity,weightPerUnit,length,tariffBP=600,rail=false}){
  for(const [k,v]of Object.entries({unitPriceCents,quantity,weightPerUnit,length,tariffBP}))int(v,k);
  if(tariffBP>3000)throw new RangeError('tariff cap');
  const value=big(unitPriceCents)*big(quantity),weight=big(weightPerUnit)*big(quantity),segments=(big(length)+9n)/10n;
  const haul=roundRatio(15n*segments*weight*(rail?55n:100n),100n),tariff=roundRatio(value*big(tariffBP),10000n);
  return {valueCents:safe(value),weight:safe(weight),haulCents:safe(haul),tariffCents:safe(tariff),escrowCents:safe(value+haul+tariff)};
}
// Fiscal static baseline, exact rational arithmetic; all rounded only for reporting.
export function fiscalStatic({taxBaseCents,stability,map,workers,active,maintenanceCents,treasuryCents,taxFactorBP=10000}){
  for(const [k,v] of Object.entries({taxBaseCents,stability,map,workers,active,maintenanceCents,treasuryCents,taxFactorBP}))int(v,k);
  if(![1029,1096].includes(map)||stability>100)throw new RangeError('invalid era or stability');
  // revenue cents = base * (300+stability)/400 * era /100 * taxFactor /10000
  const den=400n*100n*10000n;
  const revenue=big(taxBaseCents)*big(300+stability)*big(map===1029?84:100)*big(taxFactorBP);
  // public service cents = workers/400; payroll cents = active/8. Both divide den.
  const services=big(workers)*den/400n,payroll=big(active)*den/8n,maint=big(maintenanceCents)*den;
  const net=revenue-maint-services-payroll;
  return {revenue:safe(roundRatio(revenue,den)),maintenance:maintenanceCents,services:safe(roundRatio(services,den)),payroll:safe(roundRatio(payroll,den)),net:safe(roundRatio(net,den)),cashAfter6Months:safe(roundRatio(big(treasuryCents)*den+6n*net,den))};
}
// Transactional JSON ledger. Positive integer units by account, use a distinct cash-cent key.
// Caller supplies unique id scoped by campaign. Never mutates input. Rejected operations
// leave the state untouched (no receipt); accepted receipts persist across JSON save/load.
export function createLedger(balances){
  const b={};for(const [account,amounts]of Object.entries(balances)){if(!validKey(account))throw Error('invalid account');b[account]={};for(const [k,v]of Object.entries(amounts)){if(!validKey(k))throw Error('invalid key');b[account][k]=int(v,k)}}
  return {balances:b,reservations:{},receipts:{}};
}
function stable(x){if(Array.isArray(x))return '['+x.map(stable).join(',')+']';if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';return JSON.stringify(x)}
const validKey=k=>typeof k==='string'&&k.length>0&&!['__proto__','constructor','prototype'].includes(k);
export function transact(state,request){
  try {
    const {id,actions}=request;if(!validKey(id)||!Array.isArray(actions)||!actions.length)throw Error('BAD_REQUEST');
    const fingerprint=stable(actions);
    if(own(state.receipts,id)){
      if(state.receipts[id].fingerprint!==fingerprint)return {accepted:false,reason:'KEY_CONFLICT',state};
      return {accepted:true,replayed:true,receipt:clone(state.receipts[id]),state};
    }
    const draft=clone(state);
    const balance=(a,k)=>{if(!validKey(a)||!validKey(k)||!own(draft.balances,a))throw Error('UNKNOWN_ACCOUNT');return int(draft.balances[a][k]??0,k)};
    for(const op of actions){
      const {type,account,key,quantity,reservation,to}=op;int(quantity,'quantity',1);
      if(type==='reserve'){
        if(!validKey(reservation)||own(draft.reservations,reservation))throw Error('BAD_RESERVATION');
        const available=balance(account,key);if(available<quantity)throw Error('NO_STOCK');
        draft.balances[account][key]=available-quantity;draft.reservations[reservation]={account,key,quantity};
      }else if(type==='release'||type==='consume'){
        if(!validKey(reservation)||!own(draft.reservations,reservation))throw Error('UNKNOWN_RESERVATION');
        const hold=draft.reservations[reservation];if(hold.account!==account||hold.key!==key||hold.quantity<quantity)throw Error('BAD_RESERVATION');
        if(type==='release')draft.balances[account][key]=int(balance(account,key)+quantity,'balance');
        else if(to!==undefined)draft.balances[to][key]=int(balance(to,key)+quantity,'destination');
        hold.quantity-=quantity;if(hold.quantity===0)delete draft.reservations[reservation];
      }else if(type==='transfer'){
        if(to===account)throw Error('SAME_ACCOUNT');const available=balance(account,key);if(available<quantity)throw Error('NO_STOCK');
        const dest=balance(to,key);draft.balances[account][key]=available-quantity;draft.balances[to][key]=int(dest+quantity,'balance');
      }else throw Error('UNSUPPORTED');
    }
    const receipt={id,fingerprint};draft.receipts[id]=receipt;
    return {accepted:true,replayed:false,receipt:clone(receipt),state:draft};
  } catch(e){return {accepted:false,reason:String(e.message||e),state}}
}
