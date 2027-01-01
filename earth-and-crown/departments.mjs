import {items} from './equipment.mjs'
export function controls(ui,domain){
  const execute=(action,values={})=>ui.send('National',{domain,city:ui.city,action,...values})
  const button=(id,title,action,values,blocked=false)=>ui.action(id,title,()=>execute(action,typeof values==='function'?values():values),blocked)
  return {...ui,execute,button}
}
function procurement(ui){
  const {button,view,line,node,select,money}=controls(ui,'purchase')
  const {offers,orders}=view()
  line('本月采购 · 每种限购一件，订单托管后发车，到站签收后安装。')
  if(!offers.length)line('暂无满足技术、货源与商路条件的商品。')
  for(const q of offers){
    const t=items.get(q.item)
    line(t.id+' '+t.name+' · '+t.text+' · '+(t.oneUse?'一次性':t.duration?t.duration+' 回合':'装备期间'))
    node('small',q.source+' → '+q.city+' · '+q.distance+' 格 · 含运税 '+money(q.escrowCents))
    button('buy-'+t.id,q.sold?'本月已购':'托管采购','buy',{id:t.id,source:q.source,amount:q.escrowCents,until:q.until},q.sold)
  }
  for(const o of orders.slice().reverse()){
    const id=o.id,t=items.get(o.item)
    line(id+' '+t.name+' · '+(o.consumed?'已耗尽':o.target?'已安装 '+o.target:o.status)+(o.expires?' · 至第 '+o.expires+' 回合':''))
    if(o.consumed)continue
    const op=(kind,title)=>button(kind+id,title,kind,{id})
    if(o.status==='已托管'){op('ShipImport','发车');op('CancelImport','取消')}
    if(['在途','退运中'].includes(o.status)){
      node('small',o.loads.map(row=>row.join(' / ')).join('，'))
      op('ReceiveImport','签收')
      if(o.status==='在途')op('ReturnImport','退运')
    }
    if(o.status==='已签收'){
      if(o.target){
        op('remove','卸下')
        if(t.oneUse)op('repair','维修行城')
      }else if(o.targets.length){
        const target=select('equip-target'+id,o.targets.map(k=>[k,k]))
        button('equip'+id,'安装','equip',()=>({id,target:target.value}))
      }else line('本地暂无适用的安装对象')
    }
  }
}
export const departments={review,historic,events,officers,towers,aviation,logistics,combat,maneuver,forces,war,bargain,foreign,focus,policy,council,purchase:procurement,fieldTasks}
function council({view,line,node}){
  const g=view()
  line(g.factions+' · 政治点 '+g.pp+' / 200 · 信誉 '+g.goodwill)
  for(const [i,title] of ['中央','产业','地方'].entries())line(title+' · '+g.seats[i]+' 席 · 支持 '+g.support[i]+'%')
  line('议案支持 '+g.vote.support+'% · '+({pass:'可表决',negotiate:'延后或支付 10 点谈判',blocked:'低于 30，禁止强推'})[g.vote.status])
  line('本城感染压力 '+g.pressure+' · 未履约 '+g.defaults)
  for(const m of g.months.slice().reverse()){
    line('第 '+m.turn+' 回合 · 收入 '+m.income+' · 入账 '+m.credited+' · 溢出 '+m.overflow+' · 余额 '+m.pp)
    node('small','稳定 '+m.stability+' · 修正 '+m.policyIncrement+' · 失约 '+m.defaults+' · 最高压力 '+m.pressure+' · 诊所覆盖 '+m.coverage.toFixed(1)+'% · 地方支持变动 '+m.local+' · 席次 '+m.seats.join('/'))
  }
}
const names={laborBP:'劳动',stability:'稳定',infectionStress:'感染压力',recoveryBP:'救护',monthlyCash:'月收支',taxBP:'税率',tariffBP:'关税',goodwill:'信誉',tradeRiskBP:'贸易风险',civilIPBP:'民用工时',milIPBP:'军用工时',foodYield:'粮食',mineBP:'采矿',pp:'政治点'}
function describe(effects){
  return Object.entries(effects).map(([k,n])=>(names[k]??k)+(n>0?' +':' ')+(k.endsWith('BP')?n/100+'%':n)).join(' · ')
}
function policy(ui){
  const {view,button,node,line}=controls(ui,'policy')
  const g=view()
  line('政治点 '+g.pp+' · 支持 '+g.vote.support+'% · 稳定 '+g.stability+' · 信誉 '+g.goodwill)
  for(const p of g.rows){
    line(p.portfolio+' · '+p.name+'　'+describe(p.effects))
    if(p.pending){
      button('cancel-'+p.id,'第 '+p.pending.end+' 回合生效 · 取消返 '+p.pending.refund+' 点','cancel',{id:p.id})
    }else{
      node('small','推行 '+p.enact+' 回合 · 最低任期 '+p.minHold+' 回合')
      button('enact-'+p.id,p.reason||((p.old?'替换':'推行')+' '+p.pp+' 点'+(p.extra?' + 谈判 10 点':'')),'enact',{id:p.id,negotiate:!!p.extra},!!p.reason)
    }
  }
}
Object.assign(names,{heat:'供暖',intel:'情报',repair:'维修',steel:'钢铁',food:'粮食',energy:'能源',med:'医疗',supply:'军需',water:'水源',study:'研究',forecast:'预警',credit:'信用',guardNeed:'卫戍需求',justice:'公正',beds:'床位',rescue:'救助',reserve:'预备',tradeLicense:'商照',autonomy:'自治',mandate:'授权',shelter:'安置',quarantine:'隔离',mobilizeBP:'动员',upkeepBP:'维护',winterCostBP:'冬季消耗',researchBP:'科研',debtRateBP:'债息',railCapacity:'铁路容量',repairBP:'维修',housing:'住房',towerPowerBP:'塔网供能',desertCapacity:'荒漠运量',taxLeakBP:'漏税',surveyTurns:'测量耗时',intelAge:'情报时效',jointTurns:'联合行动'})
function focus(ui){
  const {view,button,line,node}=controls(ui,'focus')
  const {pp,current,rows,reports}=view()
  line('政治点 '+pp+' · 单槽国策')
  if(current&&!rows.some(p=>p.id===current.id))line('增补国策推行中，前往国策树查看或撤回。')
  for(const p of rows){
    line(p.id+' '+p.name+' · '+p.turns+' 回合')
    node('small',p.description)
    node('small',describe(p.effects)+(Object.keys(p.onComplete).length?' · 交付 '+describe(p.onComplete):''))
    if(current?.id===p.id) button('stop-focus','撤回 · '+(current.reason||'第 '+current.end+' 回合完成'),'cancel',{id:p.id})
    else button('focus-'+p.id,p.reason||'推行 · '+p.pp+' 点','start',{id:p.id},!!p.reason)
  }
  for(const r of reports)line('第 '+r.turn+' 回合 · '+r.id+' 已完成 · 实付 '+r.paid+' 点 · '+(r.applied?describe(r.applied):'返还 '+r.credited+' 点')+' '+r.deliveries.map(d=>names[d.key]+' '+d.n+' '+d.status).join(' '))
}
function partner(ui,mode){
  const {view,choices,select,render,line}=ui
  const v=view({to:choices[mode]})
  const list=select(mode+'-to',v.options.map(t=>[t.id,t.name+' · '+t.id]))
  list.value=v.to
  list.onchange=()=>{choices[mode]=list.value;render()}
  line('关系 '+v.r.relation+' · 政治点 '+v.pp+' · '+(v.r.war?'交战':v.r.embargo?'制裁中':'和平')+' · 关税 '+v.r.tariffBP/100+'%')
  for(const t of v.r.active)line(t.scope+(t.neutralOnly?' · 中立期间仅限民车':' · 第 '+t.from+' 至 '+(t.until-1)+' 回合'))
  return v
}
function foreign(ui){
  const {line,node,button}=controls(ui,'foreign')
  const {to,history,actions}=partner(ui,'foreign')
  for(const a of history){
    line(a.key+' '+a.id+' · '+a.status+' · 第 '+a.ready+' 回合答复')
    if(a.status==='待签收')button('aid-'+a.key,'核验签收','deliver',{key:a.key})
  }
  for(const a of actions){
    line(a.name+' · '+a.pp+' 点 · '+a.cash+' 资金 · 谈判 '+a.negotiation+' 回合')
    node('small',a.description+(a.id==='AID'?' · 托管本城军需 1':''))
    button('diplomacy-'+a.id,a.reason||'提交','propose',{id:a.id,to},!!a.reason)
  }
}
function bargain(ui){
  const {button,select,line}=controls(ui,'bargain')
  const {p,claims,cost,to,phase,demands,orders}=partner(ui,'bargain')
  const names={open:'磋商',failed:'未达成协议，取得宣战依据',mediated:'调停达成',withdrawn:'撤回',accepted:'对方让步'}
  if(p)line(p.id+' · '+p.main+' · '+names[p.status]+' · 紧张 '+p.tension+' · '+p.extra.join('、'))
  if(p?.status!=='open'){
    if(!claims.length)return line('双方暂无已登记争议。')
    const claim=select('claim',claims.map(c=>[c,c]))
    button('bargain-open',cost.reason||'公开要求 · 18 点与 4 资金','open',()=>({to,claim:claim.value}),!!cost.reason)
    return
  }
  line('第 '+phase+' 期 · 第 '+(p.start+17)+' 回合截止 · 担保 '+(p.supporters.map(t=>t.country).join('、')||'无'))
  const id=p.id
  if(phase<3){
    const demand=select('demand',demands.filter(d=>!p.extra.includes(d)).map(d=>[d,d]))
    button('escalate','追加要求 · 紧张 +8','add',()=>({id,to,demand:demand.value}),p.escalated.includes(phase))
  }
  if(phase===2)for(const o of orders)button('invite-'+o.key,'以 '+o.key+' 邀请 '+o.to,'invite',{id,to,key:o.key})
  if(phase>1)button('mediate','请求调停','mediate',{id,to})
  button('backdown','撤回 · 信誉 −4','withdraw',{id,to})
}
function war(ui){
  const {line,node,button,number,money}=controls(ui,'war')
  const {to,actions,history}=partner(ui,'war')
  for(const a of history){
    line(a.key+' '+a.id+' · '+a.status+(a.center?' · 中心 '+a.center.join(',')+' 半径 3':''))
    if(a.handover)node('small','移交 '+(a.handover.join('、')||'无')+' · 撤军 '+(a.withdrawals.join('、')||'无')+' · 已付 '+money(a.paid??0)+' · 复核运单 '+a.rechecked.length+(a.breach??''))
  }
  for(const a of actions){
    line(a.name+' · '+a.pp+' 点 · '+a.cash+' 资金 · '+a.negotiation+' 回合')
    node('small',a.description+(a.id==='TRUCE'?' · 本城周围 3 格':a.id==='GUAR'?' · 另押 5 资金':''))
    let input
    if(a.id==='PEACE'&&!a.reason){
      node('small','赔偿资金 · 双方按原法理边界撤回')
      input=number('reparation',0)
      input.min='0'
    }
    button('war-'+a.id,a.reason||'确认提交','submit',()=>({to,id:a.id,amount:input?Number(input.value)*100:0}),!!a.reason)
  }
}
import army from './content/v7/forces.json' with {type:'json'}
const unitName=id=>army.units.find(t=>t.id===id)?.name??id
function forces(ui){
  const {view,line,select,node,button,city,label}=controls(ui,'forces')
  const {groups,jobs,kits,spare,actor,ready,training}=view()
  line('本地待编 '+spare+' 人 · 先排产军用加工，再加工套件。')
  const weapon=select('weapon',army.weapons.map(k=>[k.id,k.name+' · 装备 '+k.gear+' 钢 '+k.steel+' 工时 '+k.ip+(kits[k.id]?' · 库存 '+kits[k.id]:'')+(k.requires.some(t=>!ready.includes(t))?' · 缺技术 '+k.requires.join('、'):'')]))
  button('make-kit','领取材料并生产','make',()=>({id:weapon.value}))
  for(const j of jobs)line(j.id+' · '+(j.done?'已完工':'投入 '+j.work/1e6+' 工时'))
  for(const t of training.filter(t=>!t.done))line(t.group+' · '+unitName(t.type)+' · 预计第 '+t.end+' 回合入列')
  for(const g of groups){
    line(g.id+' · '+(g.at?label(g.at):g.position.join(',')))
    const alive=g.units.filter(u=>u.hp>0)
    node('small',alive.map(u=>unitName(u.type)+' '+u.people+' 人').join(' · '))
    if(g.at!==city)continue
    if(alive.length){
      const pick=select('unit-'+g.id,alive.map(u=>[u.id,unitName(u.type)+' · '+u.kit]))
      button('retire-'+g.id,'退役回库','retire',()=>({group:g.id,id:pick.value}))
    }
    const type=select('train-'+g.id,army.units.filter(u=>['*',actor].includes(u.nation)).map(u=>[u.id,u.name+' · '+u.labor+' 人']))
    button('enlist-'+g.id,'训练','train',()=>({group:g.id,id:type.value}))
  }
}
function maneuver(ui){
  const {line,node,select,view,button,number,choices}=controls(ui,'maneuver')
  const {groups,contacts,turn}=view()
  if(!groups.length)return line('无可调度编组')
  for(const g of groups)line(g.id+' · '+g.position+' · 行动 '+g.ap+' · 疲劳 '+g.fatigue+' · '+(g.status??'驻防')+(g.remaining?' · 剩 '+g.remaining+' 格':''))
  const team=select('march-group',groups.map(g=>[g.id,g.id]))
  if(groups.some(g=>g.id===choices.march))team.value=choices.march
  team.onchange=()=>choices.march=team.value
  const stance=select('stance',[['normal','一般行军'],['attack','战区推进 · 遇敌停步']])
  line('留空集结到所选城市。可输入途经点和终点，例如 157,109 160,110')
  const path=node('input','','march-path')
  path.placeholder='列,行  列,行'
  node('small','最低军需 / 最晚出发回合')
  const min=number('march-min',0),due=number('march-due',turn+6)
  min.min='0'
  button('march-start','下达军令','move',()=>{
    const a=path.value.trim()?path.value.trim().split(/\s+/).map(p=>p.split(/[,，]/).map(Number)):[]
    return {group:team.value,stance:stance.value,minimum:+min.value,deadline:+due.value,target:a.pop(),waypoints:a}
  })
  for(const [action,title] of [['hold','原地待命'],['retreat','撤至友城'],['scout','侦察五格']])
    button('march-'+action,title,action,()=>({group:team.value}))
  for(const t of contacts)line('第 '+t.turn+' 回合目击 '+t.id+' · '+t.position)
}
function combat(ui){
  const {view,line,select,button}=controls(ui,'combat')
  const {options,log,pool}=view()
  if(options.length){
    const attack=select('duel',options.map((a,i)=>[i,a.id+' → '+a.target+' · '+a.d+' 格 · 预计 '+a.hp+(a.risk?' · 可能反击':' · 无反击')]))
    button('attack','攻击','attack',()=>options[+attack.value])
  }else line('无可交战目标。先用战区推进接近敌军，再侦察。')
  for(const t of log)line('第 '+t.turn+' 回合 '+t.from+(t.counter?' 反击 ':' 攻击 ')+t.to+' · 伤害 '+t.hp+' · 阵亡 '+t.killed+' · 伤 '+t.wounded+' · 失散 '+t.missing)
  for(const t of pool.slice(-6))line(t.city+' · 伤员 '+t.wounded+' · 被俘 '+t.captured+' · 失散 '+t.missing)
}
function logistics(ui){
  const {line,select,number,view,button,city,label}=controls(ui,'logistics')
  const {free,inCare,cases,orders,queue,groups,targets,forage}=view()
  if(forage)line('牧场补饲 · 军需不足时，驻地骑兵可从当地仓库领用至多 '+forage+' 份粮食')
  line('可用床位 '+free+' · 收治 '+inCare+' · 待安置 '+queue.reduce((n,r)=>n+r.count,0))
  for(const r of cases)line(r.unit+' · '+r.wounded+' 人 · '+(r.wait??'待分诊'))
  for(const g of groups){
    line(g.id+' · 待补 '+g.need+' · 缺补 '+g.hungry+' 回合'+(g.hungry>=2?' · 输出 −25%':''))
    if(g.at===city)button('refill-'+g.id,'驻地领用','restock',{group:g.id},!g.need)
  }
  const dest=select('field-to',targets.map(t=>[t,label(t)])),what=select('field-load',[['supply','军需'],['med','药品']]),count=number('field-count',1)
  button('field-send','由本城发车','send',()=>({target:dest.value,cargo:what.value,quantity:+count.value}))
  for(const t of orders){
    line(t.shipmentId+' → '+label(t.target)+' · '+(t.wait||(t.status==='arrived'?'待签收':'在途')))
    if(t.target===city&&t.status==='arrived')button('sign-'+t.shipmentId,'入库','receive',{shipmentId:t.shipmentId})
  }
}
function aviation(ui){
  const {view,line,button,select,number}=controls(ui,'aviation')
  const {sites,slots,licensed,position,flights,foes,units}=view()
  line('在建设页修建城格工事。炮楼与掩护需驻军，防空需弹药和观测。')
  for(const f of sites)line(f.id+' · 掩护 '+Math.round(100*f.cover)+'% · 要塞 '+f.fort+' · 视野 +'+f.sight+' · 防空 '+Math.round(100*f.aa)+'%')
  line(licensed?'可用起降位 '+slots+' · 每航次能源 2、军需 1':'仅现代剧本，须完成低空导航')
  if(licensed&&units.length){
    const plane=select('aircraft',units.map((u,i)=>[i,u.id+' 往返 '+u.range+' 格']))
    const x=number('air-x',position[0]),y=number('air-y',position[1])
    x.min=y.min='0'
    const t=select('air-target',foes.map((a,i)=>[i,a.victim]))
    button('launch','预约侦察或支援','sortie',()=>{
      const u=units[+plane.value]
      return {...u,...(u.type==='AIR'?foes[+t.value]:{target:[+x.value,+y.value]})}
    },slots<1)
  }else if(licensed)line('请先在本城训练低空机组。')
  for(const f of flights)line(f.sortieId+' · '+f.target+' · '+f.status)
}
function towers(ui){
  const {line,view,button,node,select}=controls(ui,'towers'),{actor,spec,nodes,parts,turn,links,log,cut,service,delay}=view()
  for(const u of spec)line(u.id+' · '+unitName(u.type)+' · '+u.text+' · '+(u.active?'生效 +'+u.active:'条件未满足'))
  line('在线塔网 · 最大连续 '+(parts[0]?.length??0)+' 座')
  for(const p of parts)line(nodes[p[0]].owner+' · '+p.join('、'))
  const own=Object.entries(nodes).filter(([,t])=>t.owner===actor&&!t.dismantled)
  if(own.length){
    const station=select('relay-station',own.map(([id,t])=>[id,id+(t.power?' · 有电':' · 断电')]))
    node('small','断电将中断本站的预警和共鸣。复电后仍须满足校准与维修条件。')
    button('relay-power','切换供电','power',()=>({id:station.value,power:!nodes[station.value].power}))
  }
  for(const [id,t] of Object.entries(nodes)){
    if(t.shield)line(id+' · 谐振器保护 '+t.shield+' 次')
    if(t.warningOnly)line(id+' · 仅预警')
    else if(t.offUntil>turn)line(id+' · 停用，剩 '+(t.offUntil-turn)+' 回合')
    else if(!parts.flat().includes(id))line(id+' · '+(t.broken?'损坏':!t.power?'断电':!t.tuned?'失谐':'受干扰'))
  }
  if(cut)line('低温停线 · '+cut.join(' ↔ ')+' · 回暖恢复')
  if(service)line(service.station+' · '+(service.kind==='civil'?'民用预警 · 提前六回合':'军用通信 · 军令延误减少一回合')+(service.active?'':' · 暂停'))
  if(delay)line('战后中继中断 · 新军令延误一回合')
  for(const link of links)line(link.ends.join(' ↔ ')+' 临时接通，剩 '+(link.until-turn)+' 回合')
  for(const item of log)line('第 '+item.turn+' 回合 · '+item.text)
}
function officers(ui){
  const {line,node,button,select,view}=controls(ui,'officers')
  const {groups,rows,turn}=view()
  const g=select('post',groups.map(id=>[id,id])),role=select('rank',[['chief','主官'],['deputy','副官 · 技能减半']])
  for(const o of rows){
    const status=o.injuredUntil>=turn?'伤停至 '+o.injuredUntil:o.ready>turn?'交接至第 '+o.ready+' 回合':!o.available?'需 '+o.unlock:o.group?'已到岗':'可任命'
    line(o.name+' · '+(o.group?o.group+(o.roleId==='chief'?' 主官 ':' 副官 '):'')+status+' · 等级 '+o.level+' · 经验 '+o.xp)
    node('small','指挥 '+o.command+' · 筹划 '+o.planning+' · 后勤 '+o.logistics+' · '+o.specialties.map(unitName).join('、')+' · '+o.skill.text+(o.cooldown>turn?' 冷却至 '+o.cooldown:''))
    if(o.group)button('recall-'+o.id,'免职','recall',{id:o.id,group:o.group})
    else button('appoint-'+o.id,'任命','appoint',()=>({id:o.id,group:g.value,roleId:role.value}),!o.available)
  }
}
function events(ui){
  const {view,line,button,node,number,label,city}=controls(ui,'events')
  const {guide,rows,watch,expired,decisions,pending,actions,corridors,turn,lane,haul,industry,crews,district,tow,medical}=view()
  const {depart,approaching,active,parent:p,left,closedMonths}=ui.crisis()
  const local=controls(ui,'crisis')
  if(depart){
    line('切尔诺伯格 · 转移八成居民，沿境内走廊向龙门方向行驶。接近边界可能触发 36 小时预警。')
    if(depart.reason)node('small',depart.reason)
    else local.button('core-depart','分离核心并转移 · 预计能源 '+depart.fuel+' · 约 '+depart.approachTurns+' 回合进入预警区','depart')
  }
  if(approaching)line('核心转移中 · 接近龙门方向时核验预警条件')
  if(p){
    line((active?'局部危机':'危机结束')+' · 第 '+p.steps+' / 6 段 · 已用 '+p.elapsedHours+' 小时')
    node('small',p.monthKey+' · 起始回合 '+p.parentTurn+' · '+(active?'尚余 '+p.remainingHours:'归还 '+p.returnedHours)+' 小时'+(turn===p.turn?' · 本回合余 '+left+' 小时':''))
    if(active&&p.interrupted)line('处置已中断，可存档或继续。')
    if(active&&!p.interrupted&&p.steps===5&&rows.some(e=>e.id==='B09'))line('进入最后一段前，请选择停机或疏散。')
    node('small','已结月份 · '+(closedMonths.slice(-3).join('、')||'暂无'))
    if(active){
      local.button('alert-step','处置 6 小时','step',{},p.interrupted)
      local.button('alert-pause',p.interrupted?'继续处置':'中断并保留进度',p.interrupted?'resume':'pause')
      if(p.interrupted)return
    }
  }
  function locations(e){
    if(!e.places)return
    node('small',e.date+' · '+e.actor+' · '+e.condition+(e.id?.startsWith('N')?' · 优先级 '+e.priority:''))
    for(const p of e.places)ui.action('locate-'+(e.event??e.id)+'-'+p.id,'定位 '+p.name,()=>{
      document.dispatchEvent(new CustomEvent('story-place',{detail:p.id}))
    })
  }
  if(!rows.length)line('当前没有待决事项。')
  for(const text of guide??[])node('small',text)
  for(const e of rows){
    if(active&&!['B09','D11'].includes(e.id))continue
    line(e.id+' · '+e.title+(e.until?' · 截止第 '+e.until+' 回合':''))
    locations(e)
    node('p',e.body)
    if(e.afterText)node('small',e.afterText)
    for(const c of e.choices){
      button('event-'+c.id.replace('.','-'),c.text,'decide',{event:e.id,choice:c.id},!!c.reason)
      if(c.reason)node('small',c.reason)
      if(c.preview)node('small','预计 · '+c.preview)
    }
  }
  for(const t of decisions){
    line('第 '+t.turn+' 回合 · 已决 '+t.choice)
    locations(t)
    for(const item of t.evidence)node('small',item.text)
    if(t.afterText)node('small',t.afterText)
    if(t.front)line(t.front)
  }
  for(const t of pending){
    line(t.meta.choice+' · '+(t.cancelled?'第 '+t.cancelled+' 回合已终止':t.done?'第 '+t.done+' 回合已结算':t.wait??(t.at?'第 '+t.at+' 回合到期':'等待签收')))
    if(t.evidence)node('small',t.evidence.text)
  }
  for(const a of actions){
    const timing=a.status==='谈判中'?' · 第 '+a.ready+' 回合答复':
      a.until?(a.until<=turn?' · 已到期':' · 有效至第 '+(a.until-1)+' 回合'):''
    line(a.key+' · '+a.status+timing+(a.signatures?.length?' · '+a.signatures.join('、'):''))
  }
  for(const route of corridors){
    line(label(route.source)+' 经 '+label(route.via)+' → '+label(route.target)+' · '+route.length+' 格')
    if(route.source!==city)continue
    const count=number('evac-'+route.via,100)
    button('leave-'+route.via,'经安全通道迁出','evacuate',()=>({via:route.via,count:+count.value}))
  }
  if(district){
    line('临时街区 · 余 '+district.slots+' 批安置名额')
    for(const m of district.families)node('small','第 '+m.turn+' 回合 · '+m.batch+' · '+m.from+' → '+m.to+' · 已安置 '+m.people+' 人')
  }
  if(tow){
    line(tow.n+' 辆牵引车 · '+(tow.used?'已于第 '+tow.used+' 回合出动':'待命'))
    if(!tow.used)button('tow-stalled','牵引受阻车队','useTow')
  }
  if(medical)node('small',medical.breach?(medical.pending?'医疗运输承诺已违反，下一次表决扣四点授权':'医疗运输违约已扣四点授权'):'医疗承诺适用站点 · '+medical.sites.join('、'))
  if(haul||industry)line('可用工业额度 '+industry+' · 补足在建项目的工时缺口，也可用于事件')
  if(haul){
    line('运输欠单 · '+haul.names.join(' → ')+' · '+haul.state+' · 尚欠 '+haul.balance+' 次')
    node('small',haul.paid?'第 '+haul.paid+' 回合由收货站签收 '+haul.shipmentId:
      '第 '+haul.due+' 回合到期 · 返程空车占一份运力，签收后偿付。撤销排车仍须履约。'+(haul.wait??''))
    if(!haul.shipmentId){
      const ref={order:haul.order}
      if(haul.booked==null)button('haul-book','安排返程','bookHaul',ref)
      else button('haul-cancel','撤销排车','cancelHaul',ref)
      if(!haul.deferred&&turn<=haul.due)button('haul-defer','延期六回合','deferHaul',ref)
    }else if(haul.state==='待签收')ui.action('haul-sign','签收返程空车',()=>ui.send('Receive',{shipmentId:haul.shipmentId}))
    else if(!haul.paid)node('small','运单 '+haul.shipmentId+' · 可在运输面板查看进度')
  }
  for(const p of crews??[])line(p.city+' 矿道修坡 · '+(!p.done?'预计第 '+p.until+' 回合完工':p.frozen?'通路中断，停产':'月产工业 +4'))
  if(lane){
    line('凡尔登重载道 · 当前运量 '+lane.capacity)
    node('small','封路会暂停重载通行，徒步不受影响。解除检修后仍须遵守战时限载。')
    ui.action('heavy-road',lane.closed?'解除检修':'封路检修',()=>ui.send('RoadControl',{city,edge:'gate/B3',closed:!lane.closed}))
  }
  if(watch.length)line('后续观察 · '+watch.join('、'))
  if(expired.length)line('窗口已结束 · '+expired.join('、'))
}
function historic(ui){
  const {view,line,node,button}=controls(ui,'historic')
  const x=view()
  line(x.date+' · '+(x.mode==='independent'?'独立开局':'继承分支')+' · '+x.layers.filter(l=>l.applied).length+' 组已加载')
  const h=x.inheritance
  if(h){
    line('源战役 '+h.parentId+' · 第 '+h.turn+' 回合 · '+h.actor)
    line('原址承接 '+h.matched+' 处 · 挂账 '+(h.rows.length-h.matched)+' 处 · '+(h.same?'承接':'挂账')+'国库 '+h.treasury/100+' · 债务 '+(h.finance.arrears+h.finance.debt.reduce((n,b)=>n+b.principal+b.interest,0))/100)
    for(const d of Object.values(h.decisions))node('small','前章第 '+d.turn+' 回合 · '+d.choice+' · '+d.city)
    const list=document.createElement('details')
    const title=document.createElement('summary')
    title.textContent='地区交接与挂账明细'
    list.append(title)
    for(const r of h.rows){
      const p=document.createElement('p')
      p.textContent=r.region+' · '+r.oldName+' '+r.id+' → '+(r.name??'未匹配')+' · '+r.placeId+' · '+r.population+' 人 · '+(r.reason??'')+(r.reason?'，挂账':'已替换')
      list.append(p)
    }
    for(const item of h.ledger.held.filter(x=>x.amount&&x.key!=='population')){
      const p=document.createElement('small')
      p.textContent=item.id+' × '+item.amount+' · '+item.reason
      list.append(p)
    }
    document.getElementById('econ-body').append(list)
  }
  if(x.wait)node('small',x.wait)
  for(const title of x.timeline)line('同期背景 · '+title)
  if(x.background)node('small',x.background+' 项早年史实仅供查阅，不会重演。')
  for(const row of x.archive??[]){
    const card=document.createElement('details')
    card.id='archive-'+row.id
    const heading=document.createElement('summary')
    heading.textContent=row.period+' · '+row.id+' '+row.title
    card.append(heading)
    for(const text of [row.actor+' · '+row.body,...row.prior?['前事 · '+row.prior+'（未代选）']:[],row.condition,'当时可选方案（未代选）',...row.alternatives.map((s,i)=>(i?'乙 · ':'甲 · ')+s),row.note]){
      const p=document.createElement('p')
      p.textContent=text
      card.append(p)
    }
    for(const site of row.places){
      const locate=document.createElement('button')
      locate.id='archive-'+row.id+'-'+site.id
      locate.type='button'
      locate.textContent='定位 '+site.name
      locate.onclick=()=>document.dispatchEvent(new CustomEvent('story-place',{detail:site.id}))
      card.append(locate)
    }
    document.getElementById('econ-body').append(card)
  }
  if(x.side){
    line('南岸 · '+(x.side==='before'?'旧港':'大静谧后')+' · 变更 '+x.changed+' 格')
    node('small','旧港时期，沿岸与南线可试行。大静谧后须重新核验测绘、两端航标、港权和航行协定。')
    button('coast-trial','申请沿岸试航','trial',{route:'SEA2'})
  }
  const reason={otherMap:'另一底图',future:'尚未到期',undetermined:'分界待定',superseded:'已过时点',missingFlag:'分支条件未满足',previewOnly:'未确认',treatyVerificationRequired:'待核对条约'}
  for(const l of x.layers)node('small',l.at.replace('-before',' 年前期').replace('-after',' 年后期')+' · '+l.name+' · '+(l.applied?'已加载':'预览 · '+(reason[l.status]??'待核实')))
  for(const r of x.records)for(const row of r.transfers??[])line('已交接 · '+row.city+' → '+row.owner+' · '+row.treaty)
}
function review(ui){
  const {line,node,view,action}=ui
  const {report:r,modern,activeAny,stage,next,all,goal}=view()
  const title={war:'四国战争',postwar:'战后重建',longRun:'长期发展',modern:'大陆发展'}
  const verdict={victory:'阶段胜利',conditional:'有条件停战',crisis:'危局'}
  line(title[stage]+' · '+(r.key?'第 '+r.turn+' 回合评定':'当前预估')+' · '+r.score+' / 100')
  line((r.key?verdict[r.outcome]+' · ':'')+(r.active?'主动目标已完成':'主动目标未完成')+' · 达 70 分且完成主动目标可获胜')
  const labels=['平均稳定度','基本需求满足城月','通路覆盖人口','已履行 / 到期承诺']
  for(const item of r.items){
    const isActive=modern?item.index===5:activeAny.includes(item.index)
    const ratio=item.conditions?'':' · '+Number(item.value.toFixed(2))+' / '+item.target
    line((isActive?'主动 · ':'')+(item.label??labels[item.index-1])+ratio+' · '+item.points+' 分')
    if(item.conditions)node('small',goal+' · '+item.conditions.map(t=>t.value+' / '+t.target).join('，'))
  }
  if(modern)node('small','首评统计前三年，之后每年更新近三年数据。未到期且尚无交付的条约不计入履约分。')
  if(next)node('small','下次评定在第 '+next+' 回合结束时')
  if(all.length>1)node('small','历次成绩 · '+all.map(t=>'第 '+t.turn+' 回合 '+t.score+' 分').join('、'))
  if(!r.key)return
  const back=()=>{document.getElementById('books').close();document.getElementById('stock-panel').close()}
  action('report-continue','继续本局',back)
  action('report-save','另存副本',()=>{
    back()
    document.getElementById('files').click()
    document.getElementById('save-copy').click()
  })
}
function fieldTasks(ui){
  const {view,button,line,node,action}=controls(ui,'fieldTasks')
  const {active,reports,history,turn}=view()
  line('地方事务与军报 · 第 '+turn+' 回合 · 待办 '+active.length+' · 军报 '+reports.length)
  if(!active.length)line('当前没有待办地方事务。')
  for(const t of active){
    line(t.title+' · '+t.city+(t.stale?'（地点已失效或易手）':''))
    node('small',t.condition+' · '+t.choice+' · '+t.consequence+' · 冷却 '+t.cooldown+' 回合')
    if(t.stale)node('small','地点已失效或易手，无法执行奖惩，请跳过。')
    for(const c of t.choices){
      const btnId=c.choice==='A'?'fieldtask-a-'+t.id:'fieldtask-b-'+t.id
      button(btnId,c.label,'resolve',{id:t.id,choice:c.choice},t.stale||!!c.reason)
      if(c.reason&&!t.stale)node('small',c.reason)
    }
    button('fieldtask-skip-'+t.id,'跳过','skip',{id:t.id})
  }
  line('军报与消息通知')
  if(!reports.length)line('暂无未读军报。')
  for(const n of reports.slice().reverse()){
    line('第 '+n.turn+' 回合 · '+n.title+(n.stale?'（已失效）':''))
    node('small',n.text+' · 目标 '+n.entity+' · 面板 '+n.action)
    action('notice-jump-'+n.id,'前往查看',()=>{
      const modeEl=document.getElementById('econ-mode')
      const cityEl=document.getElementById('book-city')
      const booksEl=document.getElementById('books')
      const hasMode=!!(n.action&&n.action!=='fieldTasks'&&modeEl&&Array.from(modeEl.options).some(o=>o.value===n.action))
      document.dispatchEvent(new CustomEvent('story-place',{detail:n.entity}))
      if(hasMode){
        if(cityEl&&Array.from(cityEl.options).some(o=>o.value===n.entity)){
          cityEl.value=n.entity
          cityEl.dispatchEvent(new Event('change'))
        }
        modeEl.value=n.action
        modeEl.dispatchEvent(new Event('change'))
        if(booksEl&&!booksEl.open)booksEl.showModal()
      }
    })
    button('notice-skip-'+n.id,'跳过通知','skip',{id:n.id})
  }
  if(history.length){
    line('最近已办')
    for(const h of history.slice(-6).reverse()){
      node('small','第 '+h.turn+' 回合 · '+h.title+'（'+h.city+' · '+h.choice+'）· '+h.summary)
    }
  }
}
