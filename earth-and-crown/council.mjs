import {monthlyPP,vote,localSupport} from './vendor/dot/government.mjs'
import census from './content/v7/civic.json' with {type:'json'}
import polities from './content/v7/polities.json' with {type:'json'}
import {equipped} from './equipment.mjs'
import {residents} from './people.mjs'
export const ballot=g=>vote(g.seats,g.ballotPenalty?g.support.map(n=>Math.max(0,n-g.ballotPenalty)):g.support)
export function castBallot(g){
  const result=ballot(g)
  if(g.ballotPenalty){delete g.ballotPenalty;g.medicalVote=result.support}
  return result
}
export function authorize(g,cost,negotiate){
  const v=castBallot(g)
  if(v.status==='blocked')throw Error('支持不足 30，议案被否决')
  if(v.negotiationPP&&!negotiate)throw Error('需支付 10 点谈判或延期')
  const payment=cost+v.negotiationPP
  if(g.pp<payment)throw Error('政治点不足')
  g.pp-=payment
  return v.negotiationPP
}
export function shiftSupport(g,benefits=[],losses=[]){
  for(const i of benefits)g.support[i]=Math.min(100,g.support[i]+8)
  for(const i of losses)g.support[i]=Math.max(0,g.support[i]-6)
}
function portions(weights,n){
  const total=weights.reduce((a,b)=>a+b,0)
  if(!total)return weights.map(()=>0)
  const share=weights.map(w=>w*n/total)
  const assigned=share.map(Math.floor)
  const order=share.map((x,i)=>({i,fraction:x-assigned[i]})).sort((a,b)=>b.fraction-a.fraction||a.i-b.i)
  const left=n-assigned.reduce((a,b)=>a+b,0)
  for(let i=0;i<left;i++)assigned[order[i].i]++
  return assigned
}
export function redistribute(seats,before,now){
  const change=now.map((x,i)=>(x-before[i])/Math.max(1,before[i]))
  const mean=change.reduce((a,b)=>a+b)/3
  const give=change.map((x,i)=>seats[i]?Math.max(0,mean-x):0)
  const take=change.map(x=>Math.max(0,x-mean))
  const count=Math.min(5,Math.round(100*take.reduce((a,b)=>a+b,0)))
  const from=portions(give,count).map((n,i)=>Math.min(n,seats[i]))
  const to=portions(take,from.reduce((a,b)=>a+b))
  return seats.map((n,i)=>n-from[i]+to[i])
}
function indicators(s){
  const cities=residents(s),f=s.civic.finance.months.at(-1)
  const sum=fn=>cities.reduce((n,c)=>n+fn(c),0)
  return [f?Math.round(f.payroll*10000/Math.max(1,f.payroll+f.maintenance+f.services)):0,
    Math.round(10000*(1-sum(c=>c.workforce.free)/Math.max(1,sum(c=>c.available)))),
    Math.round(10000*sum(c=>c.localCash??0)/Math.max(1,f?.revenue+sum(c=>c.localCash??0)||1))]
}
function open(s){
  const nation=s.actors[0]
  const {pp}=census.starts.find(t=>t.id===nation&&t.map===s.map)
  s.civic.gov={nation,pp,seats:[40,35,25],support:[50,50,50],goodwill:0,defaults:0,
    months:[],modifiers:{},activePolicies:{},pendingPolicies:{},flags:[],permanent:{},completed:[],focus:null}
}
function month(s){
  const g=s.civic.gov
  if(g.months.at(-1)?.turn===s.turn)return
  const cities=residents(s)
  const pressure=Math.max(0,...cities.map(c=>c.infectionStress))
  const coverage=cities.filter(c=>c.buildings.CLINIC&&c.clinic&&(s.weather.damage[c.id]?.facilities??100)>0).length*100/Math.max(1,cities.length)
  const prior=g.support[2]
  g.support[2]=localSupport(prior,pressure,coverage>80?81:0)
  const stability=Math.max(0,s.civic.stability-s.weather.cold)
  const policyIncrement=(g.modifiers.monthlyPP??0)+equipped(s,'monthlyPP')
  const pp=monthlyPP({pp:g.pp,stability,policyIncrement,defaults:g.defaults})
  g.pp=pp.pp
  const metrics=indicators(s)
  g.baseline??=metrics
  if(s.turn%18===0){
    g.seats=redistribute(g.seats,g.baseline,metrics)
    g.baseline=metrics
  }
  g.months.push({...pp,turn:s.turn,overflow:pp.income-pp.credited,policyIncrement,stability,defaults:g.defaults,
    pressure,coverage,local:g.support[2]-prior,metrics,seats:[...g.seats],support:[...g.support]})
}
export const council={open,month,view(s,city){
  const g=s.civic.gov
  return {...g,vote:ballot(g),pressure:s.civic.cities[city].infectionStress,
    factions:polities.find(p=>p.id===g.nation).factions}
}}
