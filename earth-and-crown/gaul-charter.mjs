// V10 extension. No balances here: all charges use the existing treasury,
// and jobs share the same lock used by reassignment, conscription and projects.
import proposals from './content/v10/gaul.json' with {type:'json'}
import {cash} from './finance.mjs'
import {ballot,shiftSupport} from './council.mjs'
import {controller} from './foreign.mjs'
import {refund} from './policy.mjs'

const rules={
  R:'听证选定当前城市，核对实控、地方预算、居民及表决支持。后续条款在同一城市办理。',
  A1:'法典通过后，产业债权人支持下降 6 点。城市章程路线关闭。',
  B1:'由本城代表议定服务与税收分账。皇权法典路线关闭，后续需在本城核对预算。',
  A2:'巡回审理署审核本城已结算的公共开支。须有真实收入、足额服务支出和通过的议案。',
  B2:'代表会议核对本城实收和公共服务。在议案通过、服务已支付时签订分账契约。',
  A3:'每月复核本城服务议案。可对距通过线不超过 4.5 个百分点的议案复议。通过后处置 1 点已有动荡，不产生负动荡。',
  B3:'按本城实收的 3% 下拨地方服务，降低中央可支配余额。仅在当月足额支付后增加本城 1 点信任，最高 100。',
  A4:'在协调期连续两个有实际开支的月结核对通过率。未通过需复议，连续期重新计算。',
  B4:'在协调期连续两个有效月结核对服务拨款。未履约须重新协商，连续期重新计算。',
  Z:'根据立项基线、制度支出、执行期数和未解决的问题形成历史记录，现行制度继续按月审核。'
}
const unsupported={
  FINANCE:'债权人同意和合同还款记录',INDUSTRY:'排产、用电及实单验收',MINERAL:'采矿许可和固定矿藏台账',
  AGRICULTURE:'粮仓、地块和季节结算',SCIENCE:'师资与科研机构资格',SOCIETY:'地方身份及服务记录',
  CITY:'工程许可、容量和竣工验收',LOGISTICS:'运力及到货履约',DIPLOMACY:'对方独立授权和合约'
}
export const candidates=proposals.map(r=>{
  const enabled=r.branch==='GOVERNANCE'&&Object.hasOwn(rules,r.stage)
  if(enabled&&(r.role!=='admin'||Object.keys(r.budget).join()!=='cash'||!Number.isSafeInteger(r.budget.cash)||r.budget.cash<0))
    throw Error('未校准的预算或岗位 '+r.id)
  return {...r,description:r.action,binding:enabled?'BOUND':'UNBOUND',effects:{},onComplete:{},
    implementation:enabled?rules[r.stage]:'未绑定 · '+(unsupported[r.branch]??'待核实际接口')}
})
const byId=new Map(candidates.map(r=>[r.id,r]))
const amount=r=>r.budget.cash*100
const money=v=>(v/100).toFixed(2)
function siteProblem(s,city){
  const c=s.civic.cities[city]
  if(!c||s.blocked.includes(city)||controller(s,city)!=='GAU')return '未取得本城实控与地方授权'
  if(!c.population)return '本城没有可服务居民'
  const motion=s.freight.moves[city]
  if(motion&&motion.phase!=='docked')return '城体迁移期间暂停办理'
  if((s.weather.damage[city]?.facilities??100)<100)return '灾害损伤未修复'
  return ''
}
function available(c){return c.workforce.free-c.fromFree-(c.lockedLabor??0)}
function localBudget(s,city){
  const period=s.civic.finance.months.at(-1),row=period?.rows[city]
  if(!row||!row.control||row.revenue<=0||row.services<=0||period.arrears)return null
  return {month:period.monthKey,revenue:row.revenue,services:row.services}
}
function ongoing(s,r,city){
  const g=s.civic.gov,h=g.charter
  if(h?.city&&h.city!==city)return '请切换至听证城市 '+h.city
  const problem=siteProblem(s,city)
  if(problem)return problem
  if(['R','A1','B1','A2','B2'].includes(r.stage)&&ballot(g).status!=='pass')return '地方议案支持不足 45%'
  if((r.stage==='A2'||r.stage==='B2')&&!localBudget(s,city))return '须有本城实收、已支付的公共服务和无欠款月报'
  if(r.stage==='Z'&&!h?.coordination)return '缺少连续履约核验记录'
  return ''
}
export function checkCharter(s,r,city){
  if(s.map!==1029||s.actors[0]!=='GAU'||s.civic.gov.nation!=='GAU')return '非本剧本或阵营'
  if(r.binding!=='BOUND')return r.implementation
  const problem=ongoing(s,r,city)
  if(problem)return problem
  const g=s.civic.gov
  if(r.stage!=='R'&&!g.charter?.baseline)return '缺少听证记录'
  if(available(s.civic.cities[city])<r.workers)return '待命人员不足，需 '+r.workers+' 人'
  if(s.civic.treasury<amount(r))return '国库不足，需 '+money(amount(r))
  return ''
}
export function startCharter(s,r,city){
  const error=checkCharter(s,r,city)
  if(error)throw Error(error)
  const a=s.civic,g=a.gov,c=a.cities[city]
  if(g.focus||g.pp<r.pp)throw Error('国策槽或政治点不足')
  cash(s,-amount(r),r.name+' · 服务预算',city)
  c.lockedLabor=(c.lockedLabor??0)+r.workers
  g.pp-=r.pp
  g.focus={id:r.id,start:s.turn,end:s.turn+r.turns,cost:r.pp,city,progress:0,workers:r.workers,
    budget:amount(r),streak:0,lastChecked:0,reason:''}
  return '推行 '+r.name+' · 政治点 −'+r.pp+' · 预算 −'+money(amount(r))+' · 在岗 '+r.workers+' 人'
}
function release(s,p){
  const c=s.civic.cities[p.city]
  if(!(c?.lockedLabor>=p.workers))throw Error('国策岗位记录缺失')
  c.lockedLabor-=p.workers
}
export function cancelCharter(s,r){
  const g=s.civic.gov,p=g.focus
  const unspent=Math.floor(p.budget*(r.turns-p.progress)/r.turns)
  const credit=Math.min(200-g.pp,refund({cost:p.cost,start:0,end:r.turns},p.progress))
  release(s,p)
  if(unspent)cash(s,unspent,r.name+' · 未用服务预算退回',p.city)
  g.pp+=credit;g.focus=null
  return '撤回 · 退还 '+credit+' 政治点、'+money(unspent)+' 预算 · 释放 '+p.workers+' 人'
}
function month(s,h){
  if(!h?.institution||s.turn%6||h.last?.turn===s.turn)return
  const r=byId.get(h.institution),city=h.city,c=s.civic.cities[city],path=h.path
  const account=localBudget(s,city)
  const result={turn:s.turn,passed:false,monthly:0,retained:0}
  h.last=result
  // The public account has already closed. These charges are the first
  // entries of the next ledger, based only on the closed city's actuals.
  const hold=why=>{result.reason=why;h.streak=0;h.failures++;h.lastIssue={turn:s.turn,reason:why}}
  const problem=siteProblem(s,city)
  if(problem)return hold(problem)
  if(!account)return hold('缺少足额履约月报')
  if(available(c)<r.workers)return hold('长期服务人员不足')
  if(account.month===h.processed)return hold('无新月报')
  h.processed=account.month
  result.account=account
  const bp=Math.min(r.criterion.target,r.criterion.cap)
  const retained=path==='B'?Math.floor(account.revenue*bp/10000):0
  if(path==='B'&&!retained)return hold('本城无可分账税款')
  if(s.civic.treasury<r.monthly*100+retained)return hold('制度经费不足')
  const support=ballot(s.civic.gov).support
  h.sessions++
  result.support=support
  // This month's review consumes the authorized administration budget
  // even for a failed vote. No treasury income or residents are generated.
  cash(s,-100*r.monthly,r.name+' · 月度审理',city)
  h.spending+=result.monthly=r.monthly*100
  if(path==='A'){
    if(support*100+bp<4500)return hold('法典复议未通过')
    result.appeal=support<45
    result.relief=Math.min(1,c.unrest)
    c.unrest-=result.relief
    h.resolved+=result.relief
  }else{
    if(support<45)return hold('城市代表未同意本期分账')
    cash(s,-retained,'城市代表会议 · 税款留作地方服务',city)
    h.retained+=result.retained=retained
    result.trust=Math.min(1,100-c.trust)
    c.trust+=result.trust
    h.resolved+=result.trust
  }
  result.passed=true
  h.fulfilled++;h.streak++
}
function complete(s,h,r,p){
  const a=s.civic,g=a.gov,c=a.cities[p.city],turn=s.turn+1
  const vote=ballot(g).support
  let summary
  switch(r.stage){
    case 'R':
      h=g.charter={city:p.city,baseline:{turn,population:c.population,treasury:a.treasury,trust:c.trust,
        unrest:c.unrest,support:vote},spending:0,retained:0,sessions:0,fulfilled:0,failures:0,streak:0,resolved:0}
      summary='听证登记 '+p.city+' · 居民 '+c.population+' · 支持 '+vote+'%'
      break
    case 'A1':case 'B1':
      h.path=r.stage[0];h.signed={turn,support:vote,city:p.city}
      if(h.path==='A')shiftSupport(g,[],[2])
      summary=h.path==='A'?'法典通过，产业债权人支持 −6':'城市代表签署服务分账章程'
      break
    case 'A2':case 'B2':
      h.office={id:r.id,turn,city:p.city,...localBudget(s,p.city),support:vote}
      summary='核验实收 '+money(h.office.revenue)+' · 公共服务 '+money(h.office.services)
      break
    case 'A3':case 'B3':
      h.institution=r.id
      summary='自下一个月结起复核 · 每月经费 '+r.monthly
      break
    case 'A4':case 'B4':
      h.coordination={turn,streak:p.streak,lastPeriod:h.last.account.month}
      summary='连续 '+p.streak+' 期已履约'
      break
    case 'Z':
      h.history={turn,city:p.city,path:h.path,completed:h.fulfilled,failed:h.failures,retained:h.retained,
        resolved:h.resolved,spending:h.spending+p.budget,lastIssue:h.lastIssue??null,unresolved:h.last?.reason??null}
      summary='履约 '+h.fulfilled+' 期 · 暂停/复议 '+h.failures+' 期 · '+(h.last?.reason??'本期已核验')
      break
    default:throw Error('未绑定的国策')
  }
  h.spending+=p.budget
  g.completed.push(r.id)
  release(s,p)
  g.focus=null
  ;(g.reports??=[]).push({id:r.id,turn,paid:p.cost,credited:0,deliveries:[],city:p.city,budget:p.budget,
    workerTurns:p.workers*r.turns,summary})
}
export function charterTurn(s){
  const g=s.civic.gov,h=g.charter,p=g.focus,r=byId.get(p?.id)
  month(s,h)
  if(!r||p.lastChecked===s.turn)return
  p.lastChecked=s.turn
  const c=s.civic.cities[p.city]
  const reason=ongoing(s,r,p.city)||(c.lockedLabor<p.workers||available(c)<0?'岗位不足':'')
  if(r.stage==='A4'||r.stage==='B4'){
    if(h.last?.turn===s.turn)p.streak=h.last.passed?p.streak+1:0
  }
  if(reason){p.reason=reason;p.end++;return}
  p.progress=Math.min(r.turns,p.progress+1)
  p.reason=''
  if(p.progress<r.turns)return
  if(r.criterion.kind==='consecutive_periods'&&p.streak<r.criterion.minimum){
    p.reason=(h.last?.reason??'待月结')+' · 连续履约 '+p.streak+'/'+r.criterion.minimum;p.end++;return
  }
  complete(s,h,r,p)
}
export function charterView(s){
  const g=s.civic.gov,h=g.charter,p=g.focus,notes=[]
  if(p&&byId.has(p.id))notes.push('执行城市 '+p.city+' · 在岗 '+p.workers+' 人 · 已用 '+p.progress+' / '+byId.get(p.id).turns+' 回合')
  if(h){
    notes.push(h.city+' 听证基线 · 支持 '+h.baseline.support+'% · 人口 '+h.baseline.population)
    if(h.institution)notes.push((h.path==='A'?'巡回审理 · 消解动荡 ':'代表会议 · 本城信任增加 ')+h.resolved+
      ' · 实际履约 '+h.fulfilled+' 期 · 暂停或复议 '+h.failures+' 期 · 服务开支 '+money(h.spending)+' · 地方留用 '+money(h.retained))
    if(h.last?.reason)notes.push('本期暂停 · '+h.last.reason)
    if(h.history)notes.push('第 '+h.history.turn+' 回合已归档 · '+(h.history.unresolved??'无未决事项'))
  }
  return {review:notes,charter:h??null}
}
