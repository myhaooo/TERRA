import policies from './content/v7/policies.json' with {type:'json'}
import {activeRates} from './vendor/dot/government.mjs'
import {authorize,ballot,shiftSupport} from './council.mjs'
import {residents,resize} from './people.mjs'

// Only explicit transfers between constituencies affect the vote.
const groups={P05:[[2],[0]],P06:[[0],[2]],P09:[[1],[0]],P10:[[0],[1]]}
export function refund(p,turn){
  return Math.floor(p.cost*(p.end-turn)/(2*(p.end-p.start)))
}
export function applyEffects(s,effects){
  const a=s.civic,g=a.gov
  a.stability=Math.max(0,Math.min(100,a.stability+(effects.stability??0)))
  g.goodwill=Math.max(-100,Math.min(100,g.goodwill+(effects.goodwill??0)))
  g.pp=Math.min(200,g.pp+(effects.pp??0))
  g.modifiers=activeRates(g)
  for(const c of residents(s)){
    const rate=g.modifiers.laborBP??0
    if((c.laborBP??0)!==rate){
      c.laborBP=rate
      resize(c,0)
    }
  }
}
function plan(s,p){
  const g=s.civic.gov,old=g.activePolicies[p.portfolio],pending=g.pendingPolicies[p.portfolio]
  const vote=ballot(g)
  const reason=pending?'同组推行中':old?.id===p.id?'施行中':
    old&&s.turn<old.minUntil?'任期至第 '+old.minUntil+' 回合':
    vote.status==='blocked'?'支持不足 30':g.pp<p.pp+vote.negotiationPP?'政治点不足':''
  return {...p,reason,extra:vote.negotiationPP,old:old?.id,pending:pending?.id===p.id?{...pending,refund:refund(pending,s.turn)}:null}
}
function order(s,{action,id,negotiate}){
  const g=s.civic.gov,p=policies.find(t=>t.id===id)
  if(!p)throw Error('未知施政')
  const q=plan(s,p)
  if(action==='cancel'&&q.pending){
    const value=Math.min(q.pending.refund,200-g.pp)
    g.pp+=value
    delete g.pendingPolicies[p.portfolio]
    return '已撤回，返还 '+value+' 点'
  }
  if(action!=='enact'||q.reason)throw Error(q.reason||'当前无法取消')
  const fee=authorize(g,p.pp,negotiate===true)
  g.pendingPolicies[p.portfolio]={id,cost:p.pp,start:s.turn,end:s.turn+p.enact}
  return '开始推行 '+p.name+' · 扣除 '+(p.pp+fee)+' 点'
}
function after(s){
  const g=s.civic.gov,turn=s.turn+1
  for(const [key,pending] of Object.entries(g.pendingPolicies)){
    if(pending.end!==turn)continue
    const p=policies.find(t=>t.id===pending.id)
    const {stability,goodwill,pp,...rates}=p.effects
    g.activePolicies[key]={id:p.id,from:turn,minUntil:turn+p.minHold,rates}
    delete g.pendingPolicies[key]
    applyEffects(s,p.effects)
    if(groups[p.id])shiftSupport(g,...groups[p.id])
  }
}
export const policy={order,after,view(s){
  const g=s.civic.gov
  return {pp:g.pp,stability:s.civic.stability,goodwill:g.goodwill,vote:ballot(g),rates:g.modifiers,rows:policies.map(p=>plan(s,p))}
}}
